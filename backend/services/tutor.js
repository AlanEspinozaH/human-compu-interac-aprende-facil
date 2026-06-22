import { generateWithGemini } from './gemini.js';

const NODE_LABELS = Object.freeze({
    diagnostic: 'Diagnostica',
    reinforcement: 'Refuerza',
    assessment: 'Demuestra'
});

const ASSESSMENT_REFUSAL =
    'Durante Demuestra sólo puedo aclarar instrucciones o vocabulario general. No puedo resolver la pregunta, indicar una alternativa, descartar opciones ni dar una pista específica.';

function cleanText(value, maxLength) {
    if (typeof value !== 'string') return '';
    return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function normalizeHistory(history) {
    if (!Array.isArray(history)) return [];
    return history.slice(-12).map(item => ({
        role: item.role,
        text: cleanText(item.text, 2000)
    })).filter(item =>
        ['user', 'model'].includes(item.role) && item.text
    );
}

function isVocabularyOrInstructionRequest(message) {
    return /\b(qué significa|que significa|define|definición|definicion|vocabulario|instrucción|instruccion|consigna|cómo se responde|como se responde|cómo marco|como marco|qué pide|que pide)\b/i
        .test(message);
}

export function isForbiddenAssessmentTutorRequest(message) {
    const cleaned = cleanText(message, 1200);
    if (isVocabularyOrInstructionRequest(cleaned)) return false;

    return /\b(resuelve|resolver|calcula|calcular|resultado|respuesta|correcta|correcto|alternativa|opción|opcion|elige|elegir|marca|marcar|descarta|descartar|pista|ayúdame con esta pregunta|ayudame con esta pregunta|cuál es|cual es)\b/i
        .test(cleaned) || /\b[ABCD]\b\s*(es|sería|seria|parece)/i.test(cleaned);
}

function buildPublicContext(session, activeNodeId) {
    const subtopics = (session.subtopics || []).map(item => item.name);
    const weaknesses = (session.subtopics || [])
        .filter(item => item.classification === 'weakness' && item.active)
        .map(item => item.name);

    return {
        topic: session.topic,
        activeNodeId,
        activeNodeName: NODE_LABELS[activeNodeId] || 'Ruta general',
        subtopics,
        weaknesses
    };
}

function buildSystemPrompt(context, visibleContent, assessmentRestricted) {
    const profile = [
        'Eres el Tutor IA transversal de Aprende Fácil.',
        'Responde en español claro, con frases breves y tono académico prudente.',
        'No alteres progreso, respuestas ni estados de la sesión.',
        'No menciones temperatura, tokens, modelos ni parámetros técnicos.',
        'No inventes información que no esté respaldada por el contexto.',
        'No uses tablas. Usa como máximo cuatro párrafos cortos.'
    ];

    if (assessmentRestricted) {
        profile.push(
            'El estudiante está realizando Demuestra.',
            'Sólo puedes aclarar instrucciones generales o vocabulario mencionado por el estudiante.',
            'No resuelvas preguntas, no indiques alternativas correctas, no descartes opciones y no des pistas específicas.',
            'No tienes acceso al enunciado ni a las alternativas de la evaluación.'
        );
    } else {
        profile.push(
            `Tema: ${context.topic}.`,
            `Etapa actual: ${context.activeNodeName}.`,
            `Subtemas: ${context.subtopics.join('; ') || 'sin subtemas confirmados'}.`,
            `Debilidades activas: ${context.weaknesses.join('; ') || 'ninguna registrada'}.`,
            `Contenido visible controlado: ${visibleContent || 'sin contenido adicional visible'}.`
        );
    }

    return profile.join('\n');
}

function createUnavailableReply(context, assessmentRestricted) {
    if (assessmentRestricted) {
        return 'El Tutor IA no está disponible en este momento. Durante Demuestra puedo ayudarte únicamente a interpretar instrucciones generales o palabras de vocabulario, sin resolver la pregunta.';
    }

    return `El Tutor IA no está disponible en este momento. El tema actual es ${context.topic} y estás en ${context.activeNodeName}. Puedes continuar revisando el contenido visible y reintentar más tarde.`;
}

export function createTutorService({
    sessionRepository,
    generator = generateWithGemini
}) {
    async function reply(sessionId, input) {
        const session = sessionRepository.getById(sessionId);
        if (!session) return null;

        const activeNodeId = Object.hasOwn(NODE_LABELS, input.activeNodeId)
            ? input.activeNodeId
            : 'diagnostic';
        const assessmentRestricted =
            session.status === 'assessment_in_progress';
        const context = buildPublicContext(session, activeNodeId);

        if (assessmentRestricted &&
            isForbiddenAssessmentTutorRequest(input.message)) {
            return {
                mode: 'restricted',
                restricted: true,
                text: ASSESSMENT_REFUSAL,
                context
            };
        }

        const visibleContent = assessmentRestricted
            ? ''
            : cleanText(input.visibleContent, 4000);
        const result = await generator({
            message: cleanText(input.message, 1200),
            systemPrompt: buildSystemPrompt(
                context,
                visibleContent,
                assessmentRestricted
            ),
            history: assessmentRestricted
                ? []
                : normalizeHistory(input.history),
            temperature: 0.25,
            maxOutputTokens: 450
        });

        return {
            mode: result.mode,
            restricted: assessmentRestricted,
            text: result.mode === 'gemini'
                ? cleanText(result.text, 2400)
                : createUnavailableReply(context, assessmentRestricted),
            context
        };
    }

    return { reply };
}

export const TUTOR_NODE_IDS = Object.freeze(Object.keys(NODE_LABELS));
