import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { db } from './db.js';
import { generateWithGemini, isGeminiConfigured } from './services/gemini.js';
import {
    createTutorService,
    TUTOR_NODE_IDS
} from './services/tutor.js';
import { createSessionRepository } from './repositories/sessions.js';
import { createReinforcementRepository } from './repositories/reinforcement.js';
import { createAssessmentRepository } from './repositories/assessment.js';
import {
    AssessmentGenerationUnavailableError,
    AssessmentNotReadyError,
    createAssessmentService
} from './services/assessment.js';
import {
    createReinforcementService,
    ReinforcementActivityUnavailableError,
    ReinforcementDeltaUnavailableError,
    ReinforcementGenerationUnavailableError,
    ReinforcementNotReadyError
} from './services/reinforcement.js';
import {
    analyzeDiagnosticSource,
    DiagnosticGenerationUnavailableError,
    DIAGNOSTIC_QUESTION_COUNT,
    generateDiagnosticQuestions,
    hasLocalCatalogForTopic,
    normalizeConfirmedSubtopics
} from './services/diagnostic.js';


const app = express();
const PORT = Number(process.env.PORT || 3001);
const sessionRepository = createSessionRepository(db);
const reinforcementRepository = createReinforcementRepository(db);
const reinforcementService = createReinforcementService({
    sessionRepository,
    reinforcementRepository
});
const assessmentRepository = createAssessmentRepository(db);
const assessmentService = createAssessmentService({
    sessionRepository,
    assessmentRepository,
    reinforcementService
});
const tutorService = createTutorService({ sessionRepository });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
    path: path.join(__dirname, '.env'),
    quiet: true
});

const audioCacheDir = path.join(__dirname, 'audio-cache');
fs.mkdirSync(audioCacheDir, { recursive: true });

app.use(cors());
app.use(express.json({ limit: '64kb' }));
app.use('/audio-cache', express.static(audioCacheDir));

const SESSION_STATUSES = new Set([
    'diagnostic_pending',
    'diagnostic_in_progress',
    'reinforcement_available',
    'reinforcement_in_progress',
    'assessment_available',
    'assessment_in_progress',
    'reinforcement_required',
    'support_recommended',
    'paused',
    'completed'
]);
const STAGE_IDS = new Set(['diagnostic', 'reinforcement', 'assessment']);
const STAGE_STATUSES = new Set(['locked', 'available', 'in_progress', 'completed']);

function cleanRequiredString(value, maxLength) {
    if (typeof value !== 'string') return null;
    const cleaned = value.trim();
    if (!cleaned || cleaned.length > maxLength) return null;
    return cleaned;
}

function validateSourceMetadata(source) {
    if (source === undefined) return { value: undefined };
    if (source === null) return { value: null };
    if (typeof source !== 'object' || Array.isArray(source)) {
        return { error: 'La fuente debe ser un objeto de metadatos.' };
    }

    const forbiddenSourceFields = ['content', 'data', 'bytes', 'base64', 'file'];
    if (forbiddenSourceFields.some(field => Object.hasOwn(source, field))) {
        return { error: 'Sólo se aceptan metadatos de la fuente, no el archivo completo.' };
    }

    const type = source.type;
    if (!['text', 'pdf'].includes(type)) {
        return { error: 'La fuente debe ser de tipo text o pdf.' };
    }

    const name = source.name === undefined
        ? null
        : cleanRequiredString(source.name, 255);
    if (source.name !== undefined && !name) {
        return { error: 'El nombre de la fuente no es válido.' };
    }

    const size = source.size === undefined || source.size === null
        ? null
        : Number(source.size);
    if (size !== null && (!Number.isInteger(size) || size < 0 || size > 50_000_000)) {
        return { error: 'El tamaño de la fuente no es válido.' };
    }

    const hash = source.hash === undefined || source.hash === null
        ? null
        : String(source.hash).trim().toLowerCase();
    if (hash !== null && !/^[a-f0-9]{64}$/.test(hash)) {
        return { error: 'El hash debe ser SHA-256 hexadecimal.' };
    }

    return { value: { type, name, size, hash } };
}

function validateCreateSession(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }

    const studentId = cleanRequiredString(body.studentId, 100);
    const topic = cleanRequiredString(body.topic, 300);
    const studentName = body.studentName === undefined
        ? undefined
        : cleanRequiredString(body.studentName, 150);
    const source = validateSourceMetadata(body.source);

    if (!studentId) return { error: 'studentId es obligatorio.' };
    if (!topic) return { error: 'El tema es obligatorio.' };
    if (body.studentName !== undefined && !studentName) {
        return { error: 'El nombre del estudiante no es válido.' };
    }
    if (source.error) return source;

    return {
        value: {
            studentId,
            studentName,
            topic,
            source: source.value
        }
    };
}

function containsPromptKey(value) {
    if (!value || typeof value !== 'object') return false;
    if (Array.isArray(value)) return value.some(containsPromptKey);

    return Object.entries(value).some(([key, nestedValue]) =>
        key.toLowerCase().includes('prompt') || containsPromptKey(nestedValue)
    );
}

function validateSessionUpdate(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }

    const changes = {};

    if (body.topic !== undefined) {
        const topic = cleanRequiredString(body.topic, 300);
        if (!topic) return { error: 'El tema no es válido.' };
        changes.topic = topic;
    }

    if (body.status !== undefined) {
        if (!SESSION_STATUSES.has(body.status)) {
            return { error: 'El estado de sesión no es válido.' };
        }
        if (['assessment_available', 'assessment_in_progress']
            .includes(body.status)) {
            return { error: 'Demuestra sólo se desbloquea al completar Refuerza.' };
        }
        if (['reinforcement_required', 'support_recommended', 'paused']
            .includes(body.status)) {
            return {
                error: 'Esta transición sólo puede realizarla el flujo validado del backend.'
            };
        }
        changes.status = body.status;
    }

    if (body.source !== undefined) {
        const source = validateSourceMetadata(body.source);
        if (source.error) return source;
        changes.source = source.value;
    }

    if (body.stage !== undefined) {
        const stage = body.stage;
        if (!stage || typeof stage !== 'object' || Array.isArray(stage) ||
            !STAGE_IDS.has(stage.id) || !STAGE_STATUSES.has(stage.status)) {
            return { error: 'La actualización de etapa no es válida.' };
        }

        if ((stage.id === 'reinforcement' && stage.status === 'completed') ||
            (stage.id === 'assessment' && stage.status !== 'locked')) {
            return {
                error: 'Esta transición sólo puede realizarla el flujo validado del backend.'
            };
        }

        const hasProgress = Object.hasOwn(stage, 'progress');
        const progress = hasProgress ? stage.progress : undefined;
        if (hasProgress &&
            (!progress || typeof progress !== 'object' || Array.isArray(progress))) {
            return { error: 'El progreso de etapa debe ser un objeto.' };
        }
        if (hasProgress && containsPromptKey(progress)) {
            return { error: 'El progreso debe contener estado estructurado, no prompts.' };
        }
        if (hasProgress && JSON.stringify(progress).length > 12000) {
            return { error: 'El progreso de etapa excede el límite permitido.' };
        }

        changes.stage = {
            id: stage.id,
            status: stage.status,
            ...(hasProgress ? { progress } : {})
        };
    }

    if (!Object.keys(changes).length) {
        return { error: 'No hay cambios válidos para aplicar.' };
    }

    return { value: changes };
}

function validateDiagnosticAnalysis(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }

    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const forbiddenPdfFields = [
        'pdfText', 'pdfPages', 'file', 'data', 'bytes', 'base64', 'blob'
    ];
    if (forbiddenPdfFields.some(field => Object.hasOwn(body, field))) {
        return {
            error: 'Envía únicamente título, encabezados y fragmentos derivados del PDF.'
        };
    }

    let pdfContext = null;
    if (body.pdfContext !== undefined) {
        const input = body.pdfContext;
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
            return { error: 'El contexto derivado del PDF no es válido.' };
        }
        const documentTitle = typeof input.documentTitle === 'string'
            ? input.documentTitle.trim()
            : '';
        if (documentTitle.length > 160) {
            return { error: 'El título del PDF excede el límite permitido.' };
        }
        if (!Array.isArray(input.headings) || input.headings.length > 16) {
            return { error: 'Los encabezados derivados del PDF no son válidos.' };
        }
        const headings = input.headings.map(item => {
            const page = Number(item?.page);
            const title = typeof item?.title === 'string'
                ? item.title.trim()
                : '';
            if (!Number.isInteger(page) || page < 1 || !title ||
                title.length > 120) return null;
            return { page, title };
        });
        if (headings.some(item => !item)) {
            return { error: 'Un encabezado derivado del PDF no es válido.' };
        }
        if (!Array.isArray(input.fragments) || input.fragments.length > 6) {
            return { error: 'Los fragmentos derivados del PDF no son válidos.' };
        }
        const fragments = input.fragments.map(item => {
            const page = Number(item?.page);
            const heading = typeof item?.heading === 'string'
                ? item.heading.trim().slice(0, 120)
                : null;
            const excerpt = typeof item?.excerpt === 'string'
                ? item.excerpt.trim()
                : '';
            if (!Number.isInteger(page) || page < 1 || !excerpt ||
                excerpt.length > 700) return null;
            return { page, heading: heading || null, excerpt };
        });
        if (fragments.some(item => !item)) {
            return { error: 'Un fragmento derivado del PDF no es válido.' };
        }
        const pageCount = Number(input.pageCount);
        if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > 80) {
            return { error: 'El número de páginas procesadas no es válido.' };
        }
        if (!documentTitle && !headings.length && !fragments.length) {
            return { error: 'El PDF no produjo contenido derivado útil.' };
        }
        pdfContext = {
            documentTitle: documentTitle || null,
            headings,
            fragments,
            pageCount
        };
    }

    if (!topic && !pdfContext) {
        return { error: 'Escribe un tema o adjunta un PDF con texto.' };
    }
    if (topic.length > 300) {
        return { error: 'El tema excede 300 caracteres.' };
    }

    return {
        value: {
            topic,
            ...(pdfContext ? { pdfContext } : {})
        }
    };
}

function validateDiagnosticStart(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }
    if (!Array.isArray(body.subtopics)) {
        return { error: 'Los subtemas confirmados son obligatorios.' };
    }
    if (body.subtopics.length > 4) {
        return { error: 'Confirma entre dos y cuatro subtemas.' };
    }

    const subtopics = normalizeConfirmedSubtopics(body.subtopics);
    if (subtopics.length < 2 || subtopics.length > 4) {
        return { error: 'Confirma entre dos y cuatro subtemas.' };
    }

    if (body.sourceContext !== undefined && !Array.isArray(body.sourceContext)) {
        return { error: 'La evidencia del documento debe enviarse como una lista.' };
    }
    const sourceContext = (body.sourceContext || []).slice(0, 6)
        .map(item => {
            const page = Number(item?.page);
            const excerpt = typeof item?.excerpt === 'string'
                ? item.excerpt.trim().slice(0, 700)
                : '';
            const subtopic = typeof item?.subtopic === 'string'
                ? item.subtopic.trim().slice(0, 120)
                : null;
            if (!Number.isInteger(page) || page < 1 || !excerpt) return null;
            return { page, excerpt, subtopic };
        })
        .filter(Boolean);

    return { value: { subtopics, sourceContext } };
}

function validateDiagnosticAnswer(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }

    const questionId = cleanRequiredString(body.questionId, 100);
    const unknown = body.unknown === true;
    const selectedIndex = body.selectedIndex;
    if (!questionId) return { error: 'questionId es obligatorio.' };
    if (!unknown && !Number.isInteger(selectedIndex)) {
        return { error: 'Selecciona una respuesta o indica “No lo sé”.' };
    }

    return {
        value: {
            questionId,
            unknown,
            selectedIndex: unknown ? null : selectedIndex
        }
    };
}

function validateSubtopicActivity(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }
    if (typeof body.active !== 'boolean') {
        return { error: 'active debe ser un valor booleano.' };
    }
    return { value: { active: body.active } };
}

function validateRequestId(value) {
    return cleanRequiredString(value, 100);
}

function validateReinforcementRequirement(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }
    if (!['theory_opened', 'example_reviewed'].includes(body.action)) {
        return { error: 'La acción de progreso no es válida.' };
    }
    return { value: { action: body.action } };
}

function validateFlashcardReview(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }
    const requestId = validateRequestId(body.requestId);
    const confidence = Number(body.confidence);
    if (!requestId) return { error: 'requestId es obligatorio.' };
    if (![1, 3, 5].includes(confidence)) {
        return { error: 'La confianza debe corresponder a una opción válida.' };
    }
    return { value: { requestId, confidence } };
}

function validateGuidedExerciseAnswer(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }
    const requestId = validateRequestId(body.requestId);
    if (!requestId) return { error: 'requestId es obligatorio.' };
    if (!Number.isInteger(body.selectedIndex)) {
        return { error: 'Selecciona una respuesta válida.' };
    }
    return {
        value: {
            requestId,
            selectedIndex: body.selectedIndex
        }
    };
}

function validateQuestionReport(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }
    const attemptId = cleanRequiredString(body.attemptId, 100);
    const questionId = cleanRequiredString(body.questionId, 100);
    const requestId = validateRequestId(body.requestId);
    const selectedOptionId = typeof body.selectedOptionId === 'string'
        ? body.selectedOptionId.trim().toUpperCase()
        : '';
    const comment = body.comment === undefined || body.comment === null
        ? null
        : typeof body.comment === 'string'
            ? body.comment.trim().slice(0, 1000)
            : null;
    if (!attemptId) return { error: 'attemptId es obligatorio.' };
    if (!questionId) return { error: 'questionId es obligatorio.' };
    if (!requestId) return { error: 'requestId es obligatorio.' };
    if (!/^[A-D]$/.test(selectedOptionId)) {
        return { error: 'La alternativa seleccionada no es válida.' };
    }
    if (body.comment !== undefined && body.comment !== null &&
        typeof body.comment !== 'string') {
        return { error: 'El comentario no es válido.' };
    }
    return {
        value: {
            attemptId,
            questionId,
            selectedOptionId,
            requestId,
            comment: comment || null
        }
    };
}

function validateAssessmentAnswer(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo debe ser un objeto JSON.' };
    }
    const attemptId = cleanRequiredString(body.attemptId, 100);
    const questionId = cleanRequiredString(body.questionId, 100);
    const requestId = validateRequestId(body.requestId);
    const selectedOptionId = typeof body.selectedOptionId === 'string'
        ? body.selectedOptionId.trim().toUpperCase()
        : '';
    if (!attemptId) return { error: 'attemptId es obligatorio.' };
    if (!questionId) return { error: 'questionId es obligatorio.' };
    if (!requestId) return { error: 'requestId es obligatorio.' };
    if (!/^[A-D]$/.test(selectedOptionId)) {
        return { error: 'Selecciona una alternativa válida.' };
    }
    return {
        value: { attemptId, questionId, selectedOptionId, requestId }
    };
}

app.get('/api/diagnostic/capabilities', (req, res) => {
    const topic = typeof req.query.topic === 'string'
        ? req.query.topic.trim()
        : '';
    if (topic.length > 300) {
        return res.status(400).json({ ok: false, error: 'El tema excede 300 caracteres.' });
    }
    return res.json({
        ok: true,
        capabilities: {
            aiGenerationAvailable: isGeminiConfigured(),
            localCatalogAvailable: hasLocalCatalogForTopic(topic)
        }
    });
});

app.post('/api/diagnostic/analyze', async (req, res) => {
    const validation = validateDiagnosticAnalysis(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }

    try {
        const analysis = await analyzeDiagnosticSource(validation.value);
        return res.json({ ok: true, analysis });
    } catch {
        return res.status(500).json({
            ok: false,
            error: 'No se pudo analizar la fuente de diagnóstico.'
        });
    }
});

app.post('/api/sessions', (req, res) => {
    const validation = validateCreateSession(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }

    try {
        const session = sessionRepository.create(validation.value);
        return res.status(201).json({ ok: true, session });
    } catch {
        console.error('Fallo controlado al crear una sesión.');
        return res.status(500).json({
            ok: false,
            error: 'No se pudo crear la sesión.'
        });
    }
});

app.get('/api/sessions/latest/:studentId', (req, res) => {
    const studentId = cleanRequiredString(req.params.studentId, 100);
    if (!studentId) {
        return res.status(400).json({ ok: false, error: 'studentId no válido.' });
    }
    const session = sessionRepository.getLatestByStudent(studentId);
    return res.json({ ok: true, session });
});

app.get('/api/sessions/:sessionId', (req, res) => {
    const session = sessionRepository.getById(req.params.sessionId);
    if (!session) {
        return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
    }
    return res.json({ ok: true, session });
});

app.get('/api/sessions/:sessionId/reinforcement/initial', (req, res) => {
    const result = reinforcementService.getInitial(req.params.sessionId);
    if (!result.session) {
        return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
    }
    return res.json({
        ok: true,
        reinforcement: result.reinforcement
    });
});

app.post('/api/sessions/:sessionId/reinforcement/initial', async (req, res) => {
    try {
        const result = await reinforcementService.createInitial(
            req.params.sessionId
        );
        if (!result) {
            return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
        }
        return res.status(result.created ? 201 : 200).json({
            ok: true,
            created: result.created,
            reinforcement: result.reinforcement
        });
    } catch (error) {
        if (error instanceof ReinforcementGenerationUnavailableError ||
            error instanceof ReinforcementNotReadyError) {
            return res.status(error.status).json({
                ok: false,
                code: error.code,
                error: error.message,
                ...(error.generationReason
                    ? { generationReason: error.generationReason }
                    : {})
            });
        }
        console.error('Fallo controlado al generar Refuerzo inicial.', {
            reason: error.message
        });
        return res.status(500).json({
            ok: false,
            error: 'No se pudo generar el Refuerzo inicial.'
        });
    }
});

app.get('/api/sessions/:sessionId/reinforcement/activities', (req, res) => {
    const result = reinforcementService.getActivities(req.params.sessionId);
    if (!result.session) {
        return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
    }
    return res.json({
        ok: true,
        activities: result.activities,
        session: result.session
    });
});

app.post('/api/sessions/:sessionId/reinforcement/activities', async (req, res) => {
    try {
        const result = await reinforcementService.createActivities(
            req.params.sessionId
        );
        if (!result) {
            return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
        }
        return res.status(result.created ? 201 : 200).json({
            ok: true,
            created: result.created,
            activities: result.activities,
            session: result.session
        });
    } catch (error) {
        if (error instanceof ReinforcementActivityUnavailableError ||
            error instanceof ReinforcementNotReadyError) {
            return res.status(error.status).json({
                ok: false,
                code: error.code,
                error: error.message,
                ...(error.generationReason
                    ? { generationReason: error.generationReason }
                    : {})
            });
        }
        console.error('Fallo controlado al generar actividades de Refuerza.', {
            reason: error.message
        });
        return res.status(500).json({
            ok: false,
            error: 'No se pudieron generar las actividades de Refuerza.'
        });
    }
});

app.post('/api/sessions/:sessionId/reinforcement/requirements', (req, res) => {
    const validation = validateReinforcementRequirement(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }
    try {
        const result = reinforcementService.markRequirement(
            req.params.sessionId,
            validation.value.action
        );
        if (!result) {
            return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
        }
        return res.json({ ok: true, ...result });
    } catch (error) {
        return res.status(409).json({ ok: false, error: error.message });
    }
});

app.post(
    '/api/sessions/:sessionId/reinforcement/flashcards/:flashcardId/reviews',
    (req, res) => {
        const validation = validateFlashcardReview(req.body);
        if (validation.error) {
            return res.status(400).json({ ok: false, error: validation.error });
        }
        try {
            const result = reinforcementService.reviewFlashcard(
                req.params.sessionId,
                {
                    flashcardId: req.params.flashcardId,
                    ...validation.value
                }
            );
            if (!result) {
                return res.status(404).json({
                    ok: false,
                    error: 'Sesión no encontrada.'
                });
            }
            return res.status(result.created ? 201 : 200).json({
                ok: true,
                ...result
            });
        } catch (error) {
            return res.status(409).json({ ok: false, error: error.message });
        }
    }
);

app.post(
    '/api/sessions/:sessionId/reinforcement/exercises/:exerciseId/attempts',
    (req, res) => {
        const validation = validateGuidedExerciseAnswer(req.body);
        if (validation.error) {
            return res.status(400).json({ ok: false, error: validation.error });
        }
        try {
            const result = reinforcementService.answerExercise(
                req.params.sessionId,
                {
                    exerciseId: req.params.exerciseId,
                    ...validation.value
                }
            );
            if (!result) {
                return res.status(404).json({
                    ok: false,
                    error: 'Sesión no encontrada.'
                });
            }
            return res.status(result.created ? 201 : 200).json({
                ok: true,
                ...result
            });
        } catch (error) {
            return res.status(409).json({ ok: false, error: error.message });
        }
    }
);

app.get('/api/sessions/:sessionId/assessment', (req, res) => {
    const result = assessmentService.get(req.params.sessionId);
    if (!result) {
        return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
    }
    return res.json({ ok: true, ...result });
});

app.post('/api/sessions/:sessionId/assessment/start', async (req, res) => {
    try {
        const result = await assessmentService.start(req.params.sessionId);
        if (!result) {
            return res.status(404).json({
                ok: false,
                error: 'Sesión no encontrada.'
            });
        }
        return res.status(result.created ? 201 : 200).json({
            ok: true,
            ...result
        });
    } catch (error) {
        if (error instanceof AssessmentGenerationUnavailableError ||
            error instanceof AssessmentNotReadyError) {
            return res.status(error.status).json({
                ok: false,
                code: error.code,
                error: error.message,
                ...(error.generationReason
                    ? { generationReason: error.generationReason }
                    : {})
            });
        }
        console.error('Fallo controlado al iniciar Demuestra.', {
            reason: error.message
        });
        return res.status(500).json({
            ok: false,
            error: 'No se pudo iniciar Demuestra.'
        });
    }
});

app.post('/api/sessions/:sessionId/assessment/answers', async (req, res) => {
    const validation = validateAssessmentAnswer(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }
    try {
        const result = await assessmentService.answer(
            req.params.sessionId,
            validation.value
        );
        if (!result) {
            return res.status(404).json({
                ok: false,
                error: 'Sesión no encontrada.'
            });
        }
        return res.status(result.created ? 201 : 200).json({
            ok: true,
            ...result
        });
    } catch (error) {
        return res.status(409).json({
            ok: false,
            error: error.message
        });
    }
});

app.post('/api/sessions/:sessionId/assessment/reports', (req, res) => {
    const validation = validateQuestionReport(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }
    try {
        const result = assessmentService.reportQuestion(
            req.params.sessionId,
            validation.value
        );
        if (!result) {
            return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
        }
        return res.status(result.created ? 201 : 200).json({
            ok: true,
            ...result
        });
    } catch (error) {
        return res.status(409).json({ ok: false, error: error.message });
    }
});

app.get('/api/sessions/:sessionId/reinforcement/delta', (req, res) => {
    const attemptId = typeof req.query.attemptId === 'string'
        ? cleanRequiredString(req.query.attemptId, 100)
        : null;
    const result = reinforcementService.getDelta(
        req.params.sessionId,
        attemptId
    );
    if (!result.session) {
        return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
    }
    return res.json({ ok: true, ...result });
});

app.post('/api/sessions/:sessionId/reinforcement/delta/:attemptId', async (req, res) => {
    try {
        const context = assessmentRepository.getReviewContext(
            req.params.attemptId,
            req.params.sessionId
        );
        const result = await reinforcementService.createDelta(
            req.params.sessionId,
            req.params.attemptId,
            context
        );
        if (!result) {
            return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
        }
        return res.status(result.created ? 201 : 200).json({ ok: true, ...result });
    } catch (error) {
        if (error instanceof ReinforcementDeltaUnavailableError ||
            error instanceof ReinforcementNotReadyError) {
            return res.status(error.status).json({
                ok: false,
                code: error.code,
                error: error.message,
                ...(error.generationReason
                    ? { generationReason: error.generationReason }
                    : {})
            });
        }
        return res.status(409).json({ ok: false, error: error.message });
    }
});

app.post('/api/sessions/:sessionId/reinforcement/delta/:attemptId/requirements', (req, res) => {
    const validation = validateReinforcementRequirement(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }
    try {
        const result = reinforcementService.markDeltaRequirement(
            req.params.sessionId,
            req.params.attemptId,
            validation.value.action
        );
        if (!result) {
            return res.status(404).json({ ok: false, error: 'Tutoría no encontrada.' });
        }
        return res.json({ ok: true, ...result });
    } catch (error) {
        return res.status(409).json({ ok: false, error: error.message });
    }
});

app.post('/api/sessions/:sessionId/reinforcement/delta/:attemptId/flashcards/:flashcardId/reviews', (req, res) => {
    const validation = validateFlashcardReview(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }
    try {
        const result = reinforcementService.reviewDeltaFlashcard(
            req.params.sessionId,
            req.params.attemptId,
            {
                flashcardId: req.params.flashcardId,
                ...validation.value
            }
        );
        if (!result) {
            return res.status(404).json({ ok: false, error: 'Tutoría no encontrada.' });
        }
        return res.status(result.created ? 201 : 200).json({ ok: true, ...result });
    } catch (error) {
        return res.status(409).json({ ok: false, error: error.message });
    }
});

app.post('/api/sessions/:sessionId/reinforcement/delta/:attemptId/exercises/:exerciseId/attempts', (req, res) => {
    const validation = validateGuidedExerciseAnswer(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }
    try {
        const result = reinforcementService.answerDeltaExercise(
            req.params.sessionId,
            req.params.attemptId,
            {
                exerciseId: req.params.exerciseId,
                ...validation.value
            }
        );
        if (!result) {
            return res.status(404).json({ ok: false, error: 'Tutoría no encontrada.' });
        }
        return res.status(result.created ? 201 : 200).json({ ok: true, ...result });
    } catch (error) {
        return res.status(409).json({ ok: false, error: error.message });
    }
});

for (const action of ['pause', 'resume', 'retry']) {
    app.post(`/api/sessions/:sessionId/support/${action}`, async (req, res) => {
        try {
            const result = await assessmentService.transitionSupport(
                req.params.sessionId,
                action
            );
            if (!result) {
                return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
            }
            return res.json({ ok: true, ...result });
        } catch (error) {
            return res.status(409).json({ ok: false, error: error.message });
        }
    });
}

app.patch('/api/sessions/:sessionId/subtopics/:subtopicId', (req, res) => {
    const validation = validateSubtopicActivity(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }

    try {
        const session = sessionRepository.setSubtopicActive(
            req.params.sessionId,
            req.params.subtopicId,
            validation.value.active
        );
        if (session === null) {
            return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
        }
        if (session === false) {
            return res.status(404).json({
                ok: false,
                error: 'Debilidad no encontrada en la sesión.'
            });
        }
        return res.json({ ok: true, session });
    } catch {
        console.error('Fallo controlado al actualizar una debilidad.');
        return res.status(400).json({
            ok: false,
            error: 'No se pudo actualizar la debilidad.'
        });
    }
});

app.patch('/api/sessions/:sessionId', (req, res) => {
    const validation = validateSessionUpdate(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }

    try {
        const session = sessionRepository.update(
            req.params.sessionId,
            validation.value
        );
        if (!session) {
            return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
        }
        return res.json({ ok: true, session });
    } catch {
        console.error('Fallo controlado al actualizar una sesión.');
        return res.status(400).json({
            ok: false,
            error: 'No se pudo actualizar la sesión.'
        });
    }
});

app.post('/api/sessions/:sessionId/diagnostic/start', async (req, res) => {
    const validation = validateDiagnosticStart(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }

    const existing = sessionRepository.getById(req.params.sessionId);
    if (!existing) {
        return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
    }
    if (existing.status !== 'diagnostic_pending') {
        return res.status(409).json({
            ok: false,
            error: 'El diagnóstico de esta sesión ya fue iniciado.'
        });
    }

    const existingDiagnosticProgress = existing.stages
        ?.find(stage => stage.id === 'diagnostic')?.progress || {};
    sessionRepository.update(req.params.sessionId, {
        stage: {
            id: 'diagnostic',
            status: 'available',
            progress: {
                ...existingDiagnosticProgress,
                confirmedSubtopics: validation.value.subtopics
            }
        }
    });

    try {
        const generated = await generateDiagnosticQuestions({
            topic: existing.topic,
            subtopics: validation.value.subtopics,
            sourceContext: validation.value.sourceContext
        });
        if (generated.questions.length !== DIAGNOSTIC_QUESTION_COUNT) {
            throw new Error('La generación no produjo cuatro preguntas.');
        }

        let session = sessionRepository.startDiagnostic(
            req.params.sessionId,
            {
                subtopics: validation.value.subtopics,
                questions: generated.questions,
                generationMode: generated.generationMode,
                generationReason: generated.generationReason
            }
        );
        const progressAfterStart = { ...existingDiagnosticProgress };
        delete progressAfterStart.analysisDraft;
        session = sessionRepository.update(req.params.sessionId, {
            stage: {
                id: 'diagnostic',
                status: 'in_progress',
                progress: {
                    ...progressAfterStart,
                    confirmedSubtopics: validation.value.subtopics,
                    totalQuestions: generated.questions.length,
                    answeredCount: 0,
                    generationMode: generated.generationMode,
                    ...(generated.generationReason
                        ? { generationReason: generated.generationReason }
                        : {})
                }
            }
        });
        return res.status(201).json({ ok: true, session });
    } catch (error) {
        if (error instanceof DiagnosticGenerationUnavailableError) {
            sessionRepository.update(req.params.sessionId, {
                stage: {
                    id: 'diagnostic',
                    status: 'available',
                    progress: {
                        ...existingDiagnosticProgress,
                        confirmedSubtopics: validation.value.subtopics,
                        generationMode: null,
                        generationReason: error.generationReason
                    }
                }
            });
            return res.status(error.status).json({
                ok: false,
                code: error.code,
                error: error.message,
                generationReason: error.generationReason
            });
        }

        console.error('Fallo controlado al iniciar Diagnostica.', {
            reason: error.message
        });
        return res.status(400).json({
            ok: false,
            error: 'No se pudo iniciar el diagnóstico.'
        });
    }
});

app.post('/api/sessions/:sessionId/diagnostic/answers', (req, res) => {
    const validation = validateDiagnosticAnswer(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }

    try {
        const beforeAnswer = sessionRepository.getById(req.params.sessionId);
        const preservedProgress = beforeAnswer?.stages
            ?.find(stage => stage.id === 'diagnostic')?.progress || {};
        let session = sessionRepository.answerDiagnostic(
            req.params.sessionId,
            validation.value.questionId,
            validation.value
        );
        if (!session) {
            return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
        }
        const diagnosticStage = session.stages
            ?.find(stage => stage.id === 'diagnostic');
        if (diagnosticStage?.status === 'completed' &&
            Object.keys(preservedProgress).length) {
            session = sessionRepository.update(req.params.sessionId, {
                stage: {
                    id: 'diagnostic',
                    status: 'completed',
                    progress: {
                        ...preservedProgress,
                        ...diagnosticStage.progress
                    }
                }
            });
        }
        return res.json({ ok: true, session });
    } catch (error) {
        return res.status(409).json({ ok: false, error: error.message });
    }
});

app.delete('/api/sessions/:sessionId/progress', (req, res) => {
    const session = sessionRepository.resetProgress(req.params.sessionId);
    if (!session) {
        return res.status(404).json({ ok: false, error: 'Sesión no encontrada.' });
    }
    return res.json({ ok: true, session });
});

function ensureStudent(studentId) {
    db.prepare(`
        INSERT OR IGNORE INTO students (id, name)
        VALUES (?, ?)
    `).run(studentId, 'Estudiante demo');

    db.prepare(`
        INSERT OR IGNORE INTO learner_model (student_id)
        VALUES (?)
    `).run(studentId);
}

app.get('/api/progress/:studentId', (req, res) => {
    const { studentId } = req.params;
    ensureStudent(studentId);

    const model = db.prepare(`
        SELECT * FROM learner_model WHERE student_id = ?
    `).get(studentId);

    const progressRows = db.prepare(`
        SELECT node_id, completed, quiz_score, diagnostic_level
        FROM learning_progress
        WHERE student_id = ?
    `).all(studentId);

    const completed = {};
    const quizScores = {};

    for (const row of progressRows) {
        completed[row.node_id] = Boolean(row.completed);
        quizScores[row.node_id] = row.quiz_score || 0;
    }

    res.json({
        learningGoal: model.learning_goal || '',
        priorKnowledge: model.prior_knowledge || '',
        diagnosticNote: model.diagnostic_note || '',
        diagnosticLevel: progressRows[0]?.diagnostic_level || 'pendiente',
        sharedCount: model.shared_count || 0,
        completed,
        quizScores,
        quizHistory: [],
        strengths: [],
        weaknesses: []
    });
});

app.post('/api/progress/:studentId', (req, res) => {
    const { studentId } = req.params;
    const progress = req.body;
    ensureStudent(studentId);

    db.prepare(`
        UPDATE learner_model
        SET learning_goal = ?,
            prior_knowledge = ?,
            diagnostic_note = ?,
            shared_count = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE student_id = ?
    `).run(
        progress.learningGoal || '',
        progress.priorKnowledge || '',
        progress.diagnosticNote || '',
        Number(progress.sharedCount || 0),
        studentId
    );

    const upsertProgress = db.prepare(`
        INSERT INTO learning_progress
        (student_id, node_id, completed, quiz_score, diagnostic_level, updated_at)
        VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(student_id, node_id)
        DO UPDATE SET
            completed = excluded.completed,
            quiz_score = excluded.quiz_score,
            diagnostic_level = excluded.diagnostic_level,
            updated_at = CURRENT_TIMESTAMP
    `);

    const nodeIds = new Set([
        ...Object.keys(progress.completed || {}),
        ...Object.keys(progress.quizScores || {})
    ]);

    for (const nodeId of nodeIds) {
        upsertProgress.run(
            studentId,
            nodeId,
            progress.completed?.[nodeId] ? 1 : 0,
            Number(progress.quizScores?.[nodeId] || 0),
            progress.diagnosticLevel || 'pendiente'
        );
    }

    res.json({ ok: true });
});

app.get('/api/voice-profiles', (req, res) => {
    const profiles = db.prepare(`
        SELECT code, name, willingness, style, manner, mood, rate, pitch, prompt_rules
        FROM voice_profiles
        ORDER BY code
    `).all();

    res.json(profiles);
});

const TUTOR_LIMITS = Object.freeze({
    message: 1200,
    visibleContent: 4000,
    historyItems: 12,
    historyText: 2000,
    historyTotal: 12000
});

function validateTutorRequest(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo de la solicitud debe ser un objeto JSON.' };
    }
    const forbiddenFields = [
        'systemPrompt',
        'temperature',
        'maxOutputTokens',
        'provider',
        'model'
    ];
    if (forbiddenFields.some(field => Object.hasOwn(body, field))) {
        return {
            error: 'El Tutor no acepta prompts ni parámetros técnicos desde el frontend.'
        };
    }

    const message = cleanRequiredString(body.message, TUTOR_LIMITS.message);
    if (!message) return { error: 'El mensaje es obligatorio.' };
    if (!TUTOR_NODE_IDS.includes(body.activeNodeId)) {
        return { error: 'El nodo activo no es válido.' };
    }
    const visibleContent = body.visibleContent === undefined
        ? ''
        : typeof body.visibleContent === 'string'
            ? body.visibleContent.trim()
            : null;
    if (visibleContent === null ||
        visibleContent.length > TUTOR_LIMITS.visibleContent) {
        return { error: 'El contenido visible no es válido.' };
    }

    const rawHistory = body.history ?? [];
    if (!Array.isArray(rawHistory) ||
        rawHistory.length > TUTOR_LIMITS.historyItems) {
        return { error: 'El historial del Tutor no es válido.' };
    }
    let historyTotal = 0;
    const history = [];
    for (const item of rawHistory) {
        const role = item?.role;
        const content = typeof item?.text === 'string'
            ? item.text.trim()
            : '';
        if (!['user', 'model'].includes(role) || !content ||
            content.length > TUTOR_LIMITS.historyText) {
            return { error: 'Un mensaje del historial no es válido.' };
        }
        historyTotal += content.length;
        history.push({ role, text: content });
    }
    if (historyTotal > TUTOR_LIMITS.historyTotal) {
        return { error: 'El historial del Tutor excede el límite permitido.' };
    }

    return {
        value: {
            message,
            activeNodeId: body.activeNodeId,
            visibleContent,
            history
        }
    };
}

app.post('/api/sessions/:sessionId/tutor', async (req, res) => {
    const validation = validateTutorRequest(req.body);
    if (validation.error) {
        return res.status(400).json({ ok: false, error: validation.error });
    }

    try {
        const result = await tutorService.reply(
            req.params.sessionId,
            validation.value
        );
        if (!result) {
            return res.status(404).json({
                ok: false,
                error: 'Sesión no encontrada.'
            });
        }
        return res.json({ ok: true, ...result });
    } catch (error) {
        console.error('Fallo controlado en Tutor IA.', {
            reason: error.message
        });
        return res.status(500).json({
            ok: false,
            error: 'No se pudo obtener una respuesta del Tutor IA.'
        });
    }
});

const AI_LIMITS = {
    message: 6000,
    systemPrompt: 10000,
    historyItems: 20,
    historyText: 4000,
    historyTotal: 24000,
    maxOutputTokens: 1024
};

function validateAiRequest(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'El cuerpo de la solicitud debe ser un objeto JSON.' };
    }

    const message = typeof body.message === 'string'
        ? body.message.trim()
        : '';
    const systemPrompt = typeof body.systemPrompt === 'string'
        ? body.systemPrompt.trim()
        : '';

    if (!message) {
        return { error: 'El mensaje es obligatorio.' };
    }
    if (message.length > AI_LIMITS.message) {
        return { error: `El mensaje excede ${AI_LIMITS.message} caracteres.` };
    }
    if (systemPrompt.length > AI_LIMITS.systemPrompt) {
        return { error: `El contexto excede ${AI_LIMITS.systemPrompt} caracteres.` };
    }

    const rawHistory = body.history ?? [];
    if (!Array.isArray(rawHistory) || rawHistory.length > AI_LIMITS.historyItems) {
        return { error: 'El historial de conversación no es válido.' };
    }

    let historyTotal = 0;
    const history = [];
    for (const item of rawHistory) {
        const role = item?.role;
        const text = typeof item?.text === 'string' ? item.text.trim() : '';

        if (!['user', 'model'].includes(role) || !text) {
            return { error: 'El historial de conversación no es válido.' };
        }
        if (text.length > AI_LIMITS.historyText) {
            return { error: 'Un mensaje del historial excede el límite permitido.' };
        }

        historyTotal += text.length;
        history.push({ role, text });
    }

    if (historyTotal > AI_LIMITS.historyTotal) {
        return { error: 'El historial excede el límite total permitido.' };
    }

    const temperature = body.temperature === undefined
        ? 0.5
        : Number(body.temperature);
    if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
        return { error: 'La temperatura debe estar entre 0 y 2.' };
    }

    const maxOutputTokens = body.maxOutputTokens === undefined
        ? 512
        : Number(body.maxOutputTokens);
    if (!Number.isInteger(maxOutputTokens) ||
        maxOutputTokens < 1 ||
        maxOutputTokens > AI_LIMITS.maxOutputTokens) {
        return { error: `maxOutputTokens debe estar entre 1 y ${AI_LIMITS.maxOutputTokens}.` };
    }

    return {
        value: {
            message,
            systemPrompt,
            history,
            temperature,
            maxOutputTokens
        }
    };
}

app.get('/api/ai/status', (req, res) => {
    res.json({
        ok: true,
        configured: isGeminiConfigured()
    });
});

app.post('/api/ai/generate', async (req, res) => {
    const validation = validateAiRequest(req.body);

    if (validation.error) {
        return res.status(400).json({
            ok: false,
            error: validation.error
        });
    }

    try {
        const result = await generateWithGemini(validation.value);

        return res.json({
            ok: true,
            mode: result.mode,
            text: result.text
        });
    } catch {
        console.error('Fallo interno controlado en /api/ai/generate.');
        return res.status(500).json({
            ok: false,
            error: 'No se pudo procesar la solicitud de generación.'
        });
    }
});

function cleanTextForTts(text) {
    return String(text || '')
        .replace(/[*_#>`]/g, '')
        .replace(/\[(.*?)\]\((.*?)\)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1800);
}

function getVoiceSettings(profileCode) {
    const settingsByProfile = {
        tutor: {
            stability: 0.62,
            similarity_boost: 0.82,
            style: 0.18,
            speed: 0.94,
            use_speaker_boost: true
        },
        coach: {
            stability: 0.52,
            similarity_boost: 0.80,
            style: 0.35,
            speed: 0.98,
            use_speaker_boost: true
        },
        formal: {
            stability: 0.75,
            similarity_boost: 0.85,
            style: 0.10,
            speed: 0.90,
            use_speaker_boost: true
        },
        simple: {
            stability: 0.70,
            similarity_boost: 0.82,
            style: 0.12,
            speed: 0.88,
            use_speaker_boost: true
        }
    };

    return settingsByProfile[profileCode] || settingsByProfile.tutor;
}

app.post('/api/tts', async (req, res) => {
    try {
        const {
            text,
            voiceProfileCode = 'tutor',
            provider = 'elevenlabs'
        } = req.body;

        const cleanedText = cleanTextForTts(text);

        if (!cleanedText) {
            return res.status(400).json({
                ok: false,
                error: 'Texto vacío para TTS.'
            });
        }

        if (provider !== 'elevenlabs') {
            return res.status(400).json({
                ok: false,
                provider,
                providerCode: 'unsupported_provider',
                error: `Proveedor TTS no soportado todavía por el backend: ${provider}`
            });
        }

        const apiKey = process.env.ELEVENLABS_API_KEY;
        const voiceId = process.env.ELEVENLABS_VOICE_ID;
        const modelId = process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2';

        if (!apiKey || !voiceId) {
            return res.status(500).json({
                ok: false,
                provider: 'elevenlabs',
                providerCode: 'missing_env',
                error: 'Falta ELEVENLABS_API_KEY o ELEVENLABS_VOICE_ID en backend/.env.'
            });
        }

        const hashInput = JSON.stringify({
            provider: 'provider',
            modelId,
            voiceId,
            voiceProfileCode,
            text: cleanedText
        });

        const textHash = crypto
            .createHash('sha256')
            .update(hashInput)
            .digest('hex');

        const cached = db.prepare(`
            SELECT audio_path
            FROM tts_cache
            WHERE text_hash = ?
        `).get(textHash);

        if (cached) {
            return res.json({
                ok: true,
                cached: true,
                audioUrl: `/${cached.audio_path}`
            });
        }

        const response = await fetch(
            `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
            {
                method: 'POST',
                headers: {
                    'xi-api-key': apiKey,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    text: cleanedText,
                    model_id: modelId,
                    language_code: 'es',
                    voice_settings: getVoiceSettings(voiceProfileCode)
                })
            }
        );

        if (!response.ok) {
            const errorText = await response.text();

            let providerPayload = null;

            try {
                providerPayload = JSON.parse(errorText);
            } catch {
                providerPayload = null;
            }

            const providerCode =
                providerPayload?.detail?.code ||
                providerPayload?.code ||
                'provider_error';

            const providerMessage =
                providerPayload?.detail?.message ||
                providerPayload?.message ||
                errorText;

            console.error('Error del proveedor ElevenLabs:', {
                status: response.status,
                providerCode,
                providerMessage
            });

            return res.status(response.status).json({
                ok: false,
                provider: 'elevenlabs',
                providerStatus: response.status,
                providerCode,
                error: providerMessage
            });
        }

        const audioBuffer = Buffer.from(await response.arrayBuffer());
        const fileName = `${textHash}.mp3`;
        const audioPath = path.join(audioCacheDir, fileName);

        fs.writeFileSync(audioPath, audioBuffer);

        const publicPath = `audio-cache/${fileName}`;

        db.prepare(`
            INSERT OR IGNORE INTO tts_cache
            (text_hash, voice_profile_code, audio_path)
            VALUES (?, ?, ?)
        `).run(textHash, voiceProfileCode, publicPath);

        res.json({
            ok: true,
            cached: false,
            audioUrl: `/${publicPath}`
        });
    } catch (error) {
        console.error('Error en /api/tts:', error);

        res.status(500).json({
            ok: false,
            provider: 'elevenlabs',
            providerCode: 'backend_error',
            error: error.message
        });
    }
});

app.use((error, req, res, next) => {
    if (error?.type === 'entity.too.large') {
        return res.status(413).json({
            ok: false,
            error: 'La solicitud excede el tamaño permitido.'
        });
    }

    if (error instanceof SyntaxError && 'body' in error) {
        return res.status(400).json({
            ok: false,
            error: 'El cuerpo JSON no es válido.'
        });
    }

    return next(error);
});

export function startServer(port = PORT) {
    return app.listen(port, () => {
        console.log(`Backend Aprende Fácil activo en http://localhost:${port}`);
    });
}

export { app };

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
    startServer();
}
