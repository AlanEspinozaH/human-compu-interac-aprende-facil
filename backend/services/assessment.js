import { generateWithGemini } from './gemini.js';
import { ASSESSMENT_QUESTION_COUNT } from '../repositories/assessment.js';

const OPTION_IDS = Object.freeze(['A', 'B', 'C', 'D']);
const TEXT_LIMITS = Object.freeze({
    question: 600,
    option: 300,
    explanation: 800,
    misconception: 500
});

export class AssessmentGenerationUnavailableError extends Error {
    constructor(generationReason = 'local_catalog_unavailable') {
        super(
            'La IA no está disponible y este tema no pertenece al catálogo local de demostración. Reintenta cuando el servicio esté disponible.'
        );
        this.name = 'AssessmentGenerationUnavailableError';
        this.status = 422;
        this.code = 'assessment_generation_unavailable';
        this.generationReason = generationReason;
    }
}

export class AssessmentNotReadyError extends Error {
    constructor(message) {
        super(message);
        this.name = 'AssessmentNotReadyError';
        this.status = 409;
        this.code = 'assessment_not_ready';
    }
}

function cleanText(value, maxLength) {
    if (typeof value !== 'string') return '';
    return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function normalizeForMatch(value) {
    return cleanText(value, 300)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

function parseJsonObject(text) {
    const cleaned = String(text || '')
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
        return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
        return null;
    }
}

function option(text, isCorrect, explanation, misconception = null) {
    return { text, isCorrect, explanation, misconception };
}

function question(keywords, text, options) {
    return { keywords, text, options };
}

const DERIVATIVE_QUESTIONS = [
    question(
        ['interpret', 'geometr', 'tasa'],
        'Si f′(a) es positiva, ¿qué describe correctamente ese resultado cerca de x = a?',
        [
            option('La función tiende a crecer cerca de ese punto.', true, 'Una derivada positiva indica crecimiento local.', null),
            option('La función necesariamente vale cero en ese punto.', false, 'El valor de la función y el signo de su derivada son magnitudes distintas.', 'Confundir f(a) con f′(a).'),
            option('La gráfica tiene siempre un máximo local en ese punto.', false, 'Un máximo no se deduce de una derivada positiva.', 'Asociar cualquier derivada positiva con un máximo.'),
            option('El área bajo la curva es positiva.', false, 'La derivada no mide directamente el área acumulada.', 'Confundir derivación con integración.')
        ]
    ),
    question(
        ['interpret', 'geometr'],
        '¿Cuál es la interpretación geométrica de f′(a)?',
        [
            option('La pendiente de la recta tangente en x = a.', true, 'La derivada en un punto es la pendiente de la tangente.', null),
            option('La altura de la gráfica en x = a.', false, 'La altura corresponde a f(a), no a f′(a).', 'Confundir el valor de la función con su pendiente.'),
            option('La pendiente de cualquier recta secante de la gráfica.', false, 'La tangente surge como límite de pendientes secantes.', 'Omitir el proceso límite que define la tangente.'),
            option('El área encerrada por la función hasta x = a.', false, 'El área acumulada pertenece al concepto de integral.', 'Confundir derivada con integral.')
        ]
    ),
    question(
        ['limit', 'definicion'],
        'Al usar la definición de derivada, ¿qué debe hacerse antes de sustituir h = 0?',
        [
            option('Simplificar el cociente incremental y después evaluar el límite.', true, 'La simplificación elimina la indeterminación antes de tomar el límite.', null),
            option('Sustituir h = 0 directamente en el denominador.', false, 'La sustitución directa produce división entre cero.', 'Evaluar el límite antes de resolver la indeterminación.'),
            option('Eliminar todos los términos que contienen h sin operar.', false, 'Los términos con h sólo se eliminan justificadamente mediante simplificación y límite.', 'Cancelar términos sin una operación algebraica válida.'),
            option('Integrar la función original.', false, 'La definición solicitada usa un límite, no una integral.', 'Sustituir el procedimiento de derivación por integración.')
        ]
    ),
    question(
        ['regla', 'potencia', 'derivacion'],
        '¿Cuál es la derivada de 3x⁴ − 2x + 5?',
        [
            option('12x³ − 2', true, 'Se aplica la regla de la potencia término a término y la constante deriva a cero.', null),
            option('3x³ − 2x', false, 'Falta multiplicar por el exponente y se derivó incorrectamente el término lineal.', 'Reducir exponentes sin multiplicar por el exponente original.'),
            option('12x⁴ − 2', false, 'El exponente debe disminuir en una unidad.', 'Multiplicar por el exponente sin reducirlo.'),
            option('12x³ − 2x + 5', false, 'El término lineal deriva a una constante y la constante deriva a cero.', 'Conservar términos sin derivarlos.')
        ]
    ),
    question(
        ['aplic', 'optimiz', 'critico'],
        'Después de resolver f′(x) = 0 en un problema de optimización, ¿qué paso sigue?',
        [
            option('Comprobar el dominio y clasificar los puntos candidatos.', true, 'Los puntos críticos deben verificarse dentro del contexto y clasificarse.', null),
            option('Declarar automáticamente que todos son máximos.', false, 'Un punto crítico puede ser máximo, mínimo o no ser un extremo.', 'Suponer que toda derivada cero identifica un máximo.'),
            option('Descartar los extremos del dominio.', false, 'Los extremos también pueden contener la solución óptima.', 'Evaluar sólo puntos críticos interiores.'),
            option('Reemplazar la función por su integral.', false, 'La clasificación usa la función y sus derivadas, no exige integrar.', 'Cambiar de operación sin relación con el objetivo.')
        ]
    ),
    question(
        ['regla', 'producto'],
        'Para derivar el producto f(x)g(x), ¿qué expresión es correcta?',
        [
            option('f′(x)g(x) + f(x)g′(x)', true, 'La regla del producto deriva un factor a la vez y suma ambos términos.', null),
            option('f′(x)g′(x)', false, 'Derivar ambos factores simultáneamente omite los términos cruzados necesarios.', 'Creer que la derivada de un producto es el producto de derivadas.'),
            option('f′(x) + g′(x)', false, 'Esa expresión no conserva los factores del producto original.', 'Aplicar la regla de la suma a un producto.'),
            option('f(x)g(x)', false, 'La expresión original no representa su derivada.', 'Dejar el producto sin derivar.')
        ]
    )
];

const PHOTOSYNTHESIS_QUESTIONS = [
    question(
        ['reactiv', 'product', 'general'],
        '¿Qué transformación energética resume mejor la fotosíntesis?',
        [
            option('Energía luminosa en energía química almacenada.', true, 'La luz se transforma en energía química de compuestos orgánicos.', null),
            option('Energía química en energía luminosa.', false, 'La dirección principal de la transformación está invertida.', 'Invertir la transformación energética de la fotosíntesis.'),
            option('Energía térmica en energía nuclear.', false, 'La fotosíntesis no implica reacciones nucleares.', 'Atribuir procesos nucleares al metabolismo celular.'),
            option('Energía mecánica en energía sonora.', false, 'Estas formas de energía no describen el proceso fotosintético.', 'Relacionar formas de energía ajenas al proceso.')
        ]
    ),
    question(
        ['lumin', 'tilacoide'],
        '¿Cuáles son productos principales de la fase luminosa usados después en el ciclo de Calvin?',
        [
            option('ATP y NADPH', true, 'ATP y NADPH aportan energía y poder reductor al ciclo de Calvin.', null),
            option('Glucosa y dióxido de carbono', false, 'La fase luminosa no produce glucosa directamente y el CO₂ es un reactivo posterior.', 'Afirmar que la fase luminosa produce glucosa directamente.'),
            option('ADN y proteínas', false, 'Estas macromoléculas no son productos inmediatos de la fase luminosa.', 'Confundir síntesis macromolecular con reacciones luminosas.'),
            option('Almidón y nitrógeno', false, 'No son los portadores energéticos producidos por esta fase.', 'Sustituir ATP y NADPH por productos de otros procesos.')
        ]
    ),
    question(
        ['calvin', 'carbon'],
        '¿Cuál es la función principal del ciclo de Calvin?',
        [
            option('Fijar CO₂ para formar compuestos orgánicos.', true, 'El ciclo incorpora carbono inorgánico y produce precursores orgánicos.', null),
            option('Romper agua para liberar oxígeno.', false, 'La fotólisis del agua ocurre en las reacciones luminosas.', 'Ubicar la ruptura del agua en el ciclo de Calvin.'),
            option('Absorber directamente fotones mediante la Rubisco.', false, 'La Rubisco fija CO₂; no es el pigmento que absorbe luz.', 'Confundir la función de la Rubisco con la clorofila.'),
            option('Degradar glucosa para obtener ATP.', false, 'La degradación de glucosa corresponde a la respiración celular.', 'Confundir fotosíntesis con respiración celular.')
        ]
    ),
    question(
        ['factor', 'limit'],
        '¿Por qué aumentar indefinidamente la intensidad luminosa no siempre aumenta la fotosíntesis?',
        [
            option('Otro factor puede convertirse en limitante.', true, 'Al saturarse la respuesta a la luz, CO₂, temperatura o agua pueden limitar la tasa.', null),
            option('La luz deja de contener energía después de cierto tiempo.', false, 'La meseta no se debe a que la luz pierda energía.', 'Explicar la saturación como pérdida de energía de la luz.'),
            option('La planta deja de necesitar dióxido de carbono.', false, 'El CO₂ sigue siendo necesario y puede ser precisamente el factor limitante.', 'Suponer que la necesidad de CO₂ desaparece.'),
            option('La fotosíntesis sólo ocurre en oscuridad.', false, 'Las reacciones luminosas requieren luz.', 'Invertir las condiciones necesarias para la fase luminosa.')
        ]
    ),
    question(
        ['lumin', 'oxigen'],
        '¿De qué molécula procede principalmente el oxígeno liberado en la fotosíntesis?',
        [
            option('Del agua', true, 'La fotólisis del agua libera el oxígeno molecular.', null),
            option('Del dióxido de carbono', false, 'El carbono del CO₂ se incorpora a compuestos orgánicos; el O₂ liberado procede del agua.', 'Atribuir al CO₂ el oxígeno molecular liberado.'),
            option('De la glucosa', false, 'La glucosa no es la fuente inmediata del oxígeno liberado.', 'Suponer que se degrada glucosa durante la fotosíntesis.'),
            option('Del ATP', false, 'ATP transfiere energía y no libera oxígeno molecular.', 'Confundir un portador energético con una fuente de oxígeno.')
        ]
    ),
    question(
        ['calvin', 'luz'],
        '¿Por qué el ciclo de Calvin depende de la fase luminosa aunque no absorba luz directamente?',
        [
            option('Porque utiliza ATP y NADPH producidos en la fase luminosa.', true, 'Esos portadores impulsan la fijación y reducción del carbono.', null),
            option('Porque utiliza el oxígeno para romper glucosa.', false, 'Eso describe respiración, no la función del ciclo de Calvin.', 'Confundir fijación de carbono con respiración celular.'),
            option('Porque la Rubisco produce fotones.', false, 'La Rubisco cataliza la fijación de CO₂ y no produce luz.', 'Asignar a una enzima una función de emisión luminosa.'),
            option('Porque ocurre dentro de los tilacoides.', false, 'El ciclo de Calvin ocurre en el estroma.', 'Confundir la ubicación del ciclo con la fase luminosa.')
        ]
    )
];

const LOCAL_CATALOG = [
    { matches: topic => topic.includes('derivad'), questions: DERIVATIVE_QUESTIONS },
    { matches: topic => topic.includes('fotosint'), questions: PHOTOSYNTHESIS_QUESTIONS }
];

function buildCoveragePlan(subtopics) {
    const activeWeaknesses = subtopics.filter(
        item => item.classification === 'weakness' && item.active
    );
    if (activeWeaknesses.length > ASSESSMENT_QUESTION_COUNT) {
        throw new AssessmentNotReadyError(
            'No es posible cubrir más de cinco debilidades activas en un intento de cinco preguntas.'
        );
    }
    const primary = activeWeaknesses.length ? activeWeaknesses : subtopics;
    if (!primary.length) {
        throw new AssessmentNotReadyError(
            'No hay subtemas persistidos para generar Demuestra.'
        );
    }
    const selected = [...activeWeaknesses];
    const selectedIds = new Set(selected.map(item => item.id));
    for (const subtopic of subtopics) {
        if (selected.length === ASSESSMENT_QUESTION_COUNT) break;
        if (selectedIds.has(subtopic.id)) continue;
        selected.push(subtopic);
        selectedIds.add(subtopic.id);
    }
    let index = 0;
    while (selected.length < ASSESSMENT_QUESTION_COUNT) {
        selected.push(primary[index % primary.length]);
        index += 1;
    }
    return selected;
}

function normalizeQuestion(value, target) {
    const subtopicId = cleanText(value?.subtopicId, 100);
    const text = cleanText(value?.text, TEXT_LIMITS.question);
    const rawOptions = Array.isArray(value?.options) ? value.options : [];
    if (subtopicId !== target.id || text.length < 20 ||
        rawOptions.length !== 4) return null;
    const options = rawOptions.map(raw => {
        const id = cleanText(raw?.id, 2).toUpperCase();
        const optionText = cleanText(raw?.text, TEXT_LIMITS.option);
        const explanation = cleanText(
            raw?.explanation,
            TEXT_LIMITS.explanation
        );
        const isCorrect = raw?.isCorrect === true;
        const misconception = isCorrect
            ? null
            : cleanText(raw?.misconception, TEXT_LIMITS.misconception);
        if (!OPTION_IDS.includes(id) || optionText.length < 2 ||
            explanation.length < 12 || (!isCorrect && misconception.length < 12)) {
            return null;
        }
        return { id, text: optionText, isCorrect, explanation, misconception };
    });
    if (options.some(item => !item) ||
        new Set(options.map(item => item.id)).size !== 4 ||
        new Set(options.map(item => item.text)).size !== 4 ||
        options.filter(item => item.isCorrect).length !== 1) return null;
    return { subtopicId, text, options };
}

export function normalizeAssessmentPayload(payload, coveragePlan) {
    const values = Array.isArray(payload?.questions) ? payload.questions : [];
    if (values.length !== ASSESSMENT_QUESTION_COUNT) return null;
    const questions = values.map((value, index) =>
        normalizeQuestion(value, coveragePlan[index])
    );
    if (questions.some(item => !item) ||
        new Set(questions.map(item => item.text)).size !== questions.length) {
        return null;
    }
    const activeWeaknessIds = new Set(coveragePlan
        .filter(item => item.classification === 'weakness' && item.active)
        .map(item => item.id));
    const representedIds = new Set(questions.map(item => item.subtopicId));
    if ([...activeWeaknessIds].some(id => !representedIds.has(id))) return null;
    return questions;
}

function createLocalQuestions(topic, coveragePlan) {
    const normalizedTopic = normalizeForMatch(topic);
    const catalog = LOCAL_CATALOG.find(entry => entry.matches(normalizedTopic));
    if (!catalog) return null;
    const unused = new Set(catalog.questions.map((_, index) => index));
    return coveragePlan.map((target, position) => {
        const normalizedName = normalizeForMatch(target.name);
        const candidates = [...unused];
        const selectedIndex = candidates.find(index =>
            catalog.questions[index].keywords.some(keyword =>
                normalizedName.includes(keyword)
            )
        ) ?? candidates[0];
        unused.delete(selectedIndex);
        const selected = catalog.questions[selectedIndex];
        const rotation = position % OPTION_IDS.length;
        const orderedOptions = selected.options.slice(rotation).concat(
            selected.options.slice(0, rotation)
        );
        return {
            subtopicId: target.id,
            text: selected.text,
            options: orderedOptions.map((item, index) => ({
                id: OPTION_IDS[index],
                ...item
            }))
        };
    });
}

export async function generateAssessmentQuestions(
    { topic, subtopics },
    generator = generateWithGemini
) {
    const coveragePlan = buildCoveragePlan(subtopics);
    const request = [
        `Tema: ${cleanText(topic, 300)}`,
        `Plan obligatorio por posición: ${JSON.stringify(coveragePlan.map((item, index) => ({
            position: index + 1,
            subtopicId: item.id,
            name: item.name,
            classification: item.classification,
            active: item.active
        })))}`,
        'Genera exactamente cinco preguntas de opción múltiple.',
        'Respeta el subtopicId indicado para cada posición.',
        'Cada pregunta debe tener exactamente cuatro alternativas A, B, C y D, con una sola correcta.',
        'Cada distractor debe representar un error conceptual frecuente y explicarlo internamente.',
        'Incluye una explicación interna para cada alternativa.',
        'No incluyas markdown ni texto fuera del JSON.',
        'Devuelve exclusivamente JSON válido con este formato:',
        '{"questions":[{"subtopicId":"id exacto","text":"enunciado","options":[{"id":"A","text":"alternativa","isCorrect":false,"explanation":"explicación interna","misconception":"error conceptual"}]}]}'
    ].join('\n\n');
    const result = await generator({
        message: request,
        systemPrompt: [
            'Eres un diseñador de evaluación académica final.',
            'Las alternativas incorrectas deben ser plausibles y basarse en confusiones conceptuales.',
            'La clave y las explicaciones son datos privados para corrección backend.',
            'No generes Refuerzo Delta, tutoría de errores ni recomendaciones posteriores.'
        ].join(' '),
        history: [],
        temperature: 0.2,
        maxOutputTokens: 4200,
        responseMimeType: 'application/json'
    });

    if (result.mode === 'gemini') {
        const questions = normalizeAssessmentPayload(
            parseJsonObject(result.text),
            coveragePlan
        );
        if (questions) {
            return {
                questions,
                generationMode: 'gemini',
                generationReason: null
            };
        }
    }

    const generationReason = result.mode === 'gemini'
        ? 'invalid_ai_response'
        : result.reason;
    const localQuestions = createLocalQuestions(topic, coveragePlan);
    const normalizedLocal = localQuestions
        ? normalizeAssessmentPayload({ questions: localQuestions }, coveragePlan)
        : null;
    if (!normalizedLocal) {
        throw new AssessmentGenerationUnavailableError(generationReason);
    }
    return {
        questions: normalizedLocal,
        generationMode: 'local_curated',
        generationReason
    };
}

export function createAssessmentService({
    sessionRepository,
    assessmentRepository,
    reinforcementService,
    generator = generateWithGemini
}) {
    const inFlightStarts = new Map();

    async function start(sessionId) {
        const session = sessionRepository.getById(sessionId);
        if (!session) return null;
        const existing = assessmentRepository.getBySession(sessionId);
        if (existing && !existing.completed) {
            return { created: false, assessment: existing, session };
        }
        if (session.status !== 'assessment_available') {
            throw new AssessmentNotReadyError(
                'Completa Refuerza antes de iniciar Demuestra.'
            );
        }
        const pending = inFlightStarts.get(sessionId);
        if (pending) {
            const result = await pending;
            return result ? { ...result, created: false } : null;
        }
        const operation = (async () => {
            const generated = await generateAssessmentQuestions(
                { topic: session.topic, subtopics: session.subtopics },
                generator
            );
            const stored = assessmentRepository.createAttempt({
                sessionId,
                questions: generated.questions,
                generationMode: generated.generationMode,
                generationReason: generated.generationReason
            });
            if (!stored) return null;
            return {
                ...stored,
                session: sessionRepository.getById(sessionId)
            };
        })();
        inFlightStarts.set(sessionId, operation);
        try {
            return await operation;
        } finally {
            inFlightStarts.delete(sessionId);
        }
    }

    function get(sessionId) {
        const session = sessionRepository.getById(sessionId);
        if (!session) return null;
        return {
            assessment: assessmentRepository.getBySession(sessionId),
            session
        };
    }

    async function answer(sessionId, input) {
        const result = assessmentRepository.answer({ sessionId, ...input });
        if (!result) return null;
        let delta = null;
        let deltaGenerationError = null;
        const assessment = result.assessment;
        if (assessment?.completed && !assessment.result.passed &&
            !assessment.result.supportRecommended) {
            const context = assessmentRepository.getReviewContext(
                assessment.attemptId,
                sessionId
            );
            try {
                const deltaResult = await reinforcementService.createDelta(
                    sessionId,
                    assessment.attemptId,
                    context
                );
                delta = deltaResult?.delta || null;
            } catch (error) {
                deltaGenerationError = {
                    code: error.code || 'reinforcement_delta_failed',
                    message: error.message
                };
            }
        }
        return {
            ...result,
            delta,
            deltaGenerationError,
            session: sessionRepository.getById(sessionId)
        };
    }

    function reportQuestion(sessionId, input) {
        const result = assessmentRepository.reportQuestion({
            sessionId,
            ...input
        });
        if (!result) return null;
        return {
            ...result,
            session: sessionRepository.getById(sessionId)
        };
    }

    async function transitionSupport(sessionId, action) {
        const transition = assessmentRepository.transitionSupport(
            sessionId,
            action
        );
        if (!transition) return null;
        let delta = null;
        let deltaGenerationError = null;
        if (action === 'retry' && transition.attemptId) {
            const context = assessmentRepository.getReviewContext(
                transition.attemptId,
                sessionId
            );
            try {
                const result = await reinforcementService.createDelta(
                    sessionId,
                    transition.attemptId,
                    context
                );
                delta = result?.delta || null;
            } catch (error) {
                deltaGenerationError = {
                    code: error.code || 'reinforcement_delta_failed',
                    message: error.message
                };
            }
        }
        return {
            delta,
            deltaGenerationError,
            assessment: assessmentRepository.getBySession(sessionId),
            session: sessionRepository.getById(sessionId)
        };
    }

    return {
        get,
        start,
        answer,
        reportQuestion,
        transitionSupport
    };
}
