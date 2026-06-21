import { generateWithGemini } from './gemini.js';

const FIELD_LIMITS = Object.freeze({
    objective: 280,
    explanation: 1400,
    workedExample: 1800,
    commonError: 800,
    recommendationReason: 800
});

const FIELD_MINIMUMS = Object.freeze({
    objective: 12,
    explanation: 40,
    workedExample: 40,
    commonError: 20,
    recommendationReason: 20
});

const LOCAL_REINFORCEMENT_CATALOG = [
    {
        id: 'derivatives',
        matches: topic => topic.includes('derivad'),
        createContent: createDerivativeContent
    },
    {
        id: 'photosynthesis',
        matches: topic => topic.includes('fotosint'),
        createContent: createPhotosynthesisContent
    }
];

export class ReinforcementGenerationUnavailableError extends Error {
    constructor(generationReason = 'local_catalog_unavailable') {
        super(
            'La IA no está disponible y este tema no pertenece al catálogo local de demostración. Reintenta cuando Gemini esté disponible.'
        );
        this.name = 'ReinforcementGenerationUnavailableError';
        this.status = 422;
        this.code = 'reinforcement_generation_unavailable';
        this.generationReason = generationReason;
    }
}

export class ReinforcementActivityUnavailableError extends Error {
    constructor(generationReason = 'local_catalog_unavailable') {
        super(
            'No se pudieron generar las flashcards y la práctica. Reintenta cuando Gemini esté disponible.'
        );
        this.name = 'ReinforcementActivityUnavailableError';
        this.status = 422;
        this.code = 'reinforcement_activity_unavailable';
        this.generationReason = generationReason;
    }
}

export class ReinforcementDeltaUnavailableError extends Error {
    constructor(generationReason = 'local_catalog_unavailable') {
        super(
            'No se pudo crear la Tutoría de errores. El intento y sus resultados permanecen guardados; puedes reintentar cuando la IA esté disponible.'
        );
        this.name = 'ReinforcementDeltaUnavailableError';
        this.status = 422;
        this.code = 'reinforcement_delta_unavailable';
        this.generationReason = generationReason;
    }
}

export class ReinforcementNotReadyError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ReinforcementNotReadyError';
        this.status = 409;
        this.code = 'reinforcement_not_ready';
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

function normalizeField(content, field) {
    const value = cleanText(content?.[field], FIELD_LIMITS[field]);
    return value.length >= FIELD_MINIMUMS[field] ? value : null;
}

export function normalizeReinforcementPayload(payload, weaknesses) {
    const values = Array.isArray(payload?.contents) ? payload.contents : [];
    if (values.length !== weaknesses.length) return null;

    const allowed = new Map(weaknesses.map(item => [item.id, item]));
    const seen = new Set();
    const normalized = [];

    for (const value of values) {
        const subtopicId = cleanText(value?.subtopicId, 100);
        if (!allowed.has(subtopicId) || seen.has(subtopicId)) return null;

        const content = {
            subtopicId,
            objective: normalizeField(value, 'objective'),
            explanation: normalizeField(value, 'explanation'),
            workedExample: normalizeField(value, 'workedExample'),
            commonError: normalizeField(value, 'commonError'),
            recommendationReason: normalizeField(
                value,
                'recommendationReason'
            )
        };
        if (Object.values(content).some(item => !item)) return null;
        seen.add(subtopicId);
        normalized.push(content);
    }

    return weaknesses.map((weakness, position) => {
        const content = normalized.find(
            item => item.subtopicId === weakness.id
        );
        return { ...content, position };
    });
}

function getLocalCatalog(topic) {
    const normalizedTopic = normalizeForMatch(topic);
    return LOCAL_REINFORCEMENT_CATALOG.find(
        entry => entry.matches(normalizedTopic)
    ) || null;
}

function buildRecommendationReason(weakness) {
    const score = Math.round(Number(weakness.masteryScore || 0) * 100);
    return `Este subtema fue recomendado porque el diagnóstico lo identificó como una debilidad activa, con una estimación inicial de dominio de ${score} %.`;
}

function createDerivativeContent(weakness) {
    const name = weakness.name;
    const normalized = normalizeForMatch(name);
    const recommendationReason = buildRecommendationReason(weakness);

    if (normalized.includes('limit') || normalized.includes('definicion')) {
        return {
            subtopicId: weakness.id,
            objective: `Relacionar la definición de derivada de ${name} con el límite del cociente incremental.`,
            explanation: 'La derivada en un punto se obtiene observando cómo cambia el cociente entre la variación de la función y la variación de la variable cuando esa variación se acerca a cero. El límite convierte una razón de cambio promedio en una razón de cambio instantánea.',
            workedExample: 'Para f(x)=x², se calcula [f(x+h)-f(x)]/h = [(x+h)²-x²]/h = 2x+h. Al tomar el límite cuando h tiende a cero, resulta f′(x)=2x.',
            commonError: 'Sustituir h=0 antes de simplificar produce una división entre cero. Primero se desarrolla y simplifica el cociente; después se evalúa el límite.',
            recommendationReason
        };
    }
    if (normalized.includes('interpret') || normalized.includes('geometr')) {
        return {
            subtopicId: weakness.id,
            objective: `Interpretar ${name} como pendiente de la tangente y como tasa de cambio instantánea.`,
            explanation: 'La derivada f′(a) indica cuánto cambia aproximadamente f(x) por cada unidad que cambia x cerca de a. Geométricamente corresponde a la pendiente de la recta tangente a la gráfica en ese punto.',
            workedExample: 'Si la posición es s(t)=t², entonces s′(t)=2t. En t=3, s′(3)=6: cerca de ese instante la posición cambia aproximadamente 6 unidades por cada unidad de tiempo.',
            commonError: 'Confundir la derivada con el valor de la función. f(a) describe una altura; f′(a) describe la inclinación o rapidez de cambio en ese punto.',
            recommendationReason
        };
    }
    if (normalized.includes('aplic') || normalized.includes('optimiz') ||
        normalized.includes('tasa')) {
        return {
            subtopicId: weakness.id,
            objective: `Aplicar ${name} para analizar tasas de cambio, crecimiento y puntos críticos.`,
            explanation: 'Las aplicaciones de la derivada traducen una situación a una función, calculan su razón de cambio y estudian dónde la derivada es positiva, negativa o igual a cero. Los puntos con derivada cero son candidatos a máximos o mínimos.',
            workedExample: 'Para A(x)=x(10-x)=10x-x², A′(x)=10-2x. Al resolver A′(x)=0 se obtiene x=5. Como la parábola abre hacia abajo, ese valor produce el área máxima.',
            commonError: 'Aceptar cualquier solución de f′(x)=0 como respuesta final. También debe comprobarse el dominio y si el punto representa realmente un máximo, mínimo o ninguno.',
            recommendationReason
        };
    }

    return {
        subtopicId: weakness.id,
        objective: `Usar correctamente las reglas de derivación necesarias para resolver ejercicios de ${name}.`,
        explanation: 'Las reglas de derivación permiten calcular derivadas sin repetir siempre la definición con límites. La regla adecuada depende de la estructura de la función: suma, potencia, producto, cociente o composición.',
        workedExample: 'Para f(x)=3x⁴-2x+5, se deriva término por término: f′(x)=12x³-2. La constante 5 tiene derivada cero.',
        commonError: 'Modificar el exponente sin multiplicar por el exponente original. En xⁿ, la derivada es n·xⁿ⁻¹, no solamente xⁿ⁻¹.',
        recommendationReason
    };
}

function createPhotosynthesisContent(weakness) {
    const name = weakness.name;
    const normalized = normalizeForMatch(name);
    const recommendationReason = buildRecommendationReason(weakness);

    if (normalized.includes('lumin')) {
        return {
            subtopicId: weakness.id,
            objective: `Explicar los procesos y productos principales de ${name}.`,
            explanation: 'La fase luminosa ocurre en las membranas de los tilacoides. La energía de la luz impulsa el transporte de electrones, la producción de ATP y NADPH, y la ruptura de agua que libera oxígeno.',
            workedExample: 'Cuando la clorofila absorbe luz, sus electrones ganan energía. Esa energía se usa para formar ATP y NADPH, moléculas que luego aportan energía y poder reductor al ciclo de Calvin.',
            commonError: 'Afirmar que la fase luminosa produce glucosa directamente. Sus productos principales son ATP, NADPH y oxígeno; la fijación de carbono ocurre después.',
            recommendationReason
        };
    }
    if (normalized.includes('calvin') || normalized.includes('carbon')) {
        return {
            subtopicId: weakness.id,
            objective: `Relacionar ${name} con la fijación de dióxido de carbono y la formación de compuestos orgánicos.`,
            explanation: 'El ciclo de Calvin ocurre en el estroma del cloroplasto. Utiliza ATP y NADPH de la fase luminosa para incorporar dióxido de carbono en moléculas orgánicas que pueden contribuir a formar azúcares.',
            workedExample: 'El CO₂ se une a una molécula aceptora mediante la enzima Rubisco. Tras varias reacciones que consumen ATP y NADPH se produce G3P, precursor de glucosa y otros compuestos.',
            commonError: 'Decir que el ciclo de Calvin necesita luz de forma directa. No absorbe luz, aunque depende de ATP y NADPH producidos por las reacciones luminosas.',
            recommendationReason
        };
    }
    if (normalized.includes('factor') || normalized.includes('afect')) {
        return {
            subtopicId: weakness.id,
            objective: `Analizar cómo los factores ambientales modifican ${name}.`,
            explanation: 'La velocidad de fotosíntesis puede estar limitada por la intensidad luminosa, la concentración de CO₂, la temperatura y la disponibilidad de agua. El factor más escaso respecto de la necesidad del organismo actúa como limitante.',
            workedExample: 'A baja intensidad luminosa, aumentar la luz eleva la tasa fotosintética. Después de cierto punto la tasa se estabiliza porque otro factor, como el CO₂ o la temperatura, pasa a ser limitante.',
            commonError: 'Suponer que aumentar indefinidamente un solo factor siempre incrementa la fotosíntesis. La respuesta alcanza una meseta y condiciones extremas pueden incluso reducirla.',
            recommendationReason
        };
    }

    return {
        subtopicId: weakness.id,
        objective: `Distinguir los reactivos, productos y transformaciones energéticas de ${name}.`,
        explanation: 'La fotosíntesis utiliza dióxido de carbono y agua, con energía luminosa, para formar compuestos orgánicos y liberar oxígeno. La energía de la luz queda almacenada como energía química.',
        workedExample: 'Una forma resumida de representarla es: 6 CO₂ + 6 H₂O + luz → C₆H₁₂O₆ + 6 O₂. La ecuación resume el balance global, no una sola reacción.',
        commonError: 'Confundir el oxígeno con la fuente del carbono de la glucosa. El carbono procede del CO₂ y el oxígeno liberado se origina principalmente en el agua.',
        recommendationReason
    };
}

function createLocalContents(topic, weaknesses) {
    const catalog = getLocalCatalog(topic);
    if (!catalog) return null;
    return weaknesses.map((weakness, position) => ({
        ...catalog.createContent(weakness),
        position
    }));
}

export async function generateInitialReinforcementContent(
    { topic, weaknesses },
    generator = generateWithGemini
) {
    const request = [
        `Tema: ${cleanText(topic, 300)}`,
        `Debilidades activas: ${JSON.stringify(weaknesses.map(item => ({
            subtopicId: item.id,
            conceptId: item.conceptId,
            name: item.name,
            masteryScore: item.masteryScore
        })))}`,
        'Genera un bloque de refuerzo inicial separado para cada debilidad.',
        'Cada bloque debe ser académico, breve y comprensible.',
        'El ejemplo debe estar completamente resuelto y ser específico del subtema.',
        'El motivo de recomendación debe referirse únicamente a la evidencia diagnóstica proporcionada.',
        'Devuelve exclusivamente JSON válido con este formato:',
        '{"contents":[{"subtopicId":"id exacto","objective":"objetivo","explanation":"explicación breve","workedExample":"ejemplo resuelto","commonError":"error frecuente","recommendationReason":"por qué fue recomendado"}]}'
    ].join('\n\n');

    const result = await generator({
        message: request,
        systemPrompt: [
            'Eres un diseñador de refuerzo educativo.',
            'No incluyas markdown ni texto fuera del JSON.',
            'No inventes puntuaciones ni evidencias que no fueron proporcionadas.',
            'No generes evaluaciones, flashcards, tutoría de errores ni contenido de etapas posteriores.'
        ].join(' '),
        history: [],
        temperature: 0.2,
        maxOutputTokens: 2600,
        responseMimeType: 'application/json'
    });

    if (result.mode === 'gemini') {
        const contents = normalizeReinforcementPayload(
            parseJsonObject(result.text),
            weaknesses
        );
        if (contents) {
            return {
                contents,
                generationMode: 'gemini',
                generationReason: null
            };
        }
    }

    const generationReason = result.mode === 'gemini'
        ? 'invalid_ai_response'
        : result.reason;
    const localContents = createLocalContents(topic, weaknesses);
    if (!localContents) {
        throw new ReinforcementGenerationUnavailableError(generationReason);
    }
    return {
        contents: localContents,
        generationMode: 'local',
        generationReason
    };
}

const ACTIVITY_LIMITS = Object.freeze({
    front: 240,
    back: 700,
    prompt: 500,
    option: 500,
    hint: 500,
    feedback: 700
});

function normalizeFlashcard(value, allowedSubtopics) {
    const subtopicId = cleanText(value?.subtopicId, 100);
    const front = cleanText(value?.front, ACTIVITY_LIMITS.front);
    const back = cleanText(value?.back, ACTIVITY_LIMITS.back);
    if (!allowedSubtopics.has(subtopicId) || front.length < 12 ||
        back.length < 12) return null;
    return { subtopicId, front, back };
}

function normalizeExercise(value, allowedSubtopics) {
    const subtopicId = cleanText(value?.subtopicId, 100);
    const prompt = cleanText(value?.prompt, ACTIVITY_LIMITS.prompt);
    const options = Array.isArray(value?.options)
        ? value.options.map(item => cleanText(item, ACTIVITY_LIMITS.option))
        : [];
    const correctIndex = Number(value?.correctIndex);
    const hint = cleanText(value?.hint, ACTIVITY_LIMITS.hint);
    const successFeedback = cleanText(
        value?.successFeedback,
        ACTIVITY_LIMITS.feedback
    );
    const errorExplanation = cleanText(
        value?.errorExplanation,
        ACTIVITY_LIMITS.feedback
    );
    if (!allowedSubtopics.has(subtopicId) || prompt.length < 20 ||
        options.length !== 4 || options.some(item => item.length < 3) ||
        new Set(options).size !== options.length ||
        !Number.isInteger(correctIndex) || correctIndex < 0 ||
        correctIndex >= options.length || hint.length < 12 ||
        successFeedback.length < 12 || errorExplanation.length < 20) {
        return null;
    }
    return {
        subtopicId,
        prompt,
        options,
        correctIndex,
        hint,
        successFeedback,
        errorExplanation
    };
}

export function normalizeReinforcementActivities(payload, contents) {
    const allowedSubtopics = new Set(contents.map(item => item.subtopicId));
    const flashcardValues = Array.isArray(payload?.flashcards)
        ? payload.flashcards
        : [];
    const exerciseValues = Array.isArray(payload?.exercises)
        ? payload.exercises
        : [];
    if (flashcardValues.length < 5 || flashcardValues.length > 8 ||
        exerciseValues.length !== 2) return null;

    const flashcards = flashcardValues.map(value =>
        normalizeFlashcard(value, allowedSubtopics)
    );
    const exercises = exerciseValues.map(value =>
        normalizeExercise(value, allowedSubtopics)
    );
    if (flashcards.some(item => !item) || exercises.some(item => !item)) {
        return null;
    }
    const representedSubtopics = new Set(
        flashcards.map(item => item.subtopicId)
    );
    if (contents.some(item => !representedSubtopics.has(item.subtopicId))) {
        return null;
    }
    return { flashcards, exercises };
}

function createLocalFlashcards(contents) {
    const builders = [
        item => ({
            subtopicId: item.subtopicId,
            front: `¿Cuál es el objetivo principal de ${item.subtopicName}?`,
            back: item.objective
        }),
        item => ({
            subtopicId: item.subtopicId,
            front: `Explica la idea central de ${item.subtopicName}.`,
            back: item.explanation
        }),
        item => ({
            subtopicId: item.subtopicId,
            front: `¿Qué error frecuente debes evitar en ${item.subtopicName}?`,
            back: item.commonError
        }),
        item => ({
            subtopicId: item.subtopicId,
            front: `¿Qué muestra el ejemplo resuelto de ${item.subtopicName}?`,
            back: item.workedExample
        }),
        item => ({
            subtopicId: item.subtopicId,
            front: `¿Por qué conviene reforzar ${item.subtopicName}?`,
            back: item.recommendationReason
        })
    ];
    const targetCount = Math.min(8, Math.max(6, contents.length * 2));
    const flashcards = [];
    for (let builderIndex = 0;
        flashcards.length < targetCount;
        builderIndex += 1) {
        for (const content of contents) {
            const builder = builders[builderIndex % builders.length];
            flashcards.push(builder(content));
            if (flashcards.length === targetCount) break;
        }
    }
    return flashcards;
}

function createLocalExercise(content, position) {
    if (position === 0) {
        return {
            subtopicId: content.subtopicId,
            prompt: `¿Qué acción coincide mejor con el objetivo del refuerzo de ${content.subtopicName}?`,
            options: [
                content.objective,
                `Tomar como regla correcta este error: ${content.commonError}`,
                'Omitir la explicación y memorizar sólo palabras aisladas.',
                'Continuar al siguiente tema sin revisar el procedimiento.'
            ],
            correctIndex: 0,
            hint: 'Busca la opción que coincide con el objetivo declarado para este subtema.',
            successFeedback: 'La elección coincide con el objetivo del refuerzo y orienta la práctica al concepto débil.',
            errorExplanation: `La confusión que debes evitar es: ${content.commonError}`
        };
    }
    return {
        subtopicId: content.subtopicId,
        prompt: `Al practicar ${content.subtopicName}, ¿qué criterio ayuda a evitar la confusión estudiada?`,
        options: [
            `Usar el ejemplo resuelto como guía y comprobar el procedimiento antes de responder.`,
            `Repetir sin comprobar este error: ${content.commonError}`,
            'Elegir una respuesta por su longitud, sin relacionarla con el concepto.',
            'Ignorar la pista y dar por terminado el ejercicio.'
        ],
        correctIndex: 0,
        hint: 'Relaciona el ejemplo resuelto con el error frecuente indicado en la explicación.',
        successFeedback: 'Comprobar el procedimiento con el ejemplo permite detectar la confusión antes de consolidarla.',
        errorExplanation: `El error no se corrige repitiéndolo ni ignorando el procedimiento. Revisa: ${content.commonError}`
    };
}

function createLocalActivities(topic, contents) {
    if (!getLocalCatalog(topic)) return null;
    const exercises = [0, 1].map((position) =>
        createLocalExercise(contents[position % contents.length], position)
    );
    return {
        flashcards: createLocalFlashcards(contents),
        exercises
    };
}

export async function generateReinforcementActivities(
    { topic, contents },
    generator = generateWithGemini
) {
    const request = [
        `Tema: ${cleanText(topic, 300)}`,
        `Contenido de Refuerza: ${JSON.stringify(contents.map(item => ({
            subtopicId: item.subtopicId,
            subtopicName: item.subtopicName,
            objective: item.objective,
            explanation: item.explanation,
            workedExample: item.workedExample,
            commonError: item.commonError
        })))}`,
        'Genera entre cinco y ocho flashcards. Cada una debe pertenecer a un subtema exacto.',
        'Genera exactamente dos ejercicios guiados de opción múltiple con cuatro opciones.',
        'Cada ejercicio debe incluir pista, retroalimentación de acierto y explicación específica del error.',
        'No generes una evaluación final ni Tutoría de errores.',
        'Devuelve exclusivamente JSON válido con este formato:',
        '{"flashcards":[{"subtopicId":"id exacto","front":"frente","back":"reverso"}],"exercises":[{"subtopicId":"id exacto","prompt":"consigna","options":["a","b","c","d"],"correctIndex":0,"hint":"pista","successFeedback":"retroalimentación","errorExplanation":"explicación del error"}]}'
    ].join('\n\n');
    const result = await generator({
        message: request,
        systemPrompt: [
            'Eres un diseñador de práctica guiada educativa.',
            'No incluyas markdown ni texto fuera del JSON.',
            'No reveles la respuesta correcta dentro de la consigna o la pista.',
            'No generes una evaluación final ni Refuerzo Delta.'
        ].join(' '),
        history: [],
        temperature: 0.2,
        maxOutputTokens: 3200,
        responseMimeType: 'application/json'
    });

    if (result.mode === 'gemini') {
        const activities = normalizeReinforcementActivities(
            parseJsonObject(result.text),
            contents
        );
        if (activities) {
            return {
                ...activities,
                generationMode: 'gemini',
                generationReason: null
            };
        }
    }

    const generationReason = result.mode === 'gemini'
        ? 'invalid_ai_response'
        : result.reason;
    const localPayload = createLocalActivities(topic, contents);
    const localActivities = localPayload
        ? normalizeReinforcementActivities(localPayload, contents)
        : null;
    if (!localActivities) {
        throw new ReinforcementActivityUnavailableError(generationReason);
    }
    return {
        ...localActivities,
        generationMode: 'local',
        generationReason
    };
}

function normalizeDeltaPayload(payload, affectedConcepts) {
    const weaknesses = affectedConcepts.map(item => ({
        id: item.subtopicId,
        name: item.name,
        masteryScore: 0
    }));
    const contents = normalizeReinforcementPayload(payload, weaknesses);
    if (!contents) return null;
    const namedContents = contents.map(item => ({
        ...item,
        subtopicName: affectedConcepts.find(
            concept => concept.subtopicId === item.subtopicId
        )?.name || ''
    }));
    const activities = normalizeReinforcementActivities(
        payload,
        namedContents
    );
    return activities ? { contents: namedContents, ...activities } : null;
}

function createLocalDeltaPayload(topic, affectedConcepts, initialContents) {
    if (!getLocalCatalog(topic)) return null;
    const initialBySubtopic = new Map(
        initialContents.map(item => [item.subtopicId, item])
    );
    const contents = affectedConcepts.map((concept, position) => {
        const initial = initialBySubtopic.get(concept.subtopicId);
        const confusion = concept.confusions
            .map(item => item.description)
            .filter(Boolean)
            .join(' ');
        const selectedExample = concept.confusions[0];
        return {
            subtopicId: concept.subtopicId,
            subtopicName: concept.name,
            position,
            objective: `Corregir la confusión detectada en ${concept.name} y aplicar el criterio correcto en un caso nuevo.`,
            explanation: initial?.explanation ||
                `Revisa la relación entre los datos del problema y el concepto ${concept.name}. Identifica primero qué se está preguntando y luego aplica la definición o regla correspondiente.`,
            workedExample: `Ejemplo alternativo: parte de una situación distinta a la evaluación y explica cada decisión antes de calcular. Para ${concept.name}, contrasta la opción elegida “${selectedExample?.selectedOptionText || 'respuesta seleccionada'}” con el criterio conceptual: ${initial?.objective || confusion}`,
            commonError: confusion || initial?.commonError ||
                'Elegir una alternativa plausible sin comprobarla con la definición del concepto.',
            recommendationReason: `Esta Tutoría de errores se generó por las respuestas del intento de Demuestra y trabaja únicamente ${concept.name}.`
        };
    });
    const activities = createLocalActivities(topic, contents);
    return activities ? { contents, ...activities } : null;
}

export async function generateDeltaReinforcement(
    { topic, attemptNumber, affectedConcepts, initialContents },
    generator = generateWithGemini
) {
    const request = [
        `Tema: ${cleanText(topic, 300)}`,
        `Intento de Demuestra: ${attemptNumber}`,
        `Conceptos y confusiones seleccionadas: ${JSON.stringify(affectedConcepts)}`,
        'Genera una Tutoría de errores sólo para esos conceptos.',
        'Incluye una explicación focalizada, un ejemplo nuevo y diferente, entre cinco y ocho flashcards y exactamente dos ejercicios guiados.',
        'No repitas ni reemplaces el refuerzo inicial.',
        'No incluyas una tabla completa de claves correctas de la evaluación.',
        'Devuelve exclusivamente JSON válido con este formato:',
        '{"contents":[{"subtopicId":"id exacto","objective":"objetivo","explanation":"explicación","workedExample":"ejemplo nuevo","commonError":"confusión seleccionada","recommendationReason":"vínculo con el intento"}],"flashcards":[{"subtopicId":"id exacto","front":"frente","back":"reverso"}],"exercises":[{"subtopicId":"id exacto","prompt":"consigna","options":["a","b","c","d"],"correctIndex":0,"hint":"pista","successFeedback":"retroalimentación","errorExplanation":"explicación"}]}'
    ].join('\n\n');
    const result = await generator({
        message: request,
        systemPrompt: [
            'Eres un tutor de errores académico.',
            'Usa únicamente las confusiones del intento proporcionado.',
            'No incluyas markdown ni texto fuera del JSON.',
            'El ejemplo debe ser diferente al de la evaluación y al refuerzo inicial.'
        ].join(' '),
        history: [],
        temperature: 0.2,
        maxOutputTokens: 4200,
        responseMimeType: 'application/json'
    });

    if (result.mode === 'gemini') {
        const normalized = normalizeDeltaPayload(
            parseJsonObject(result.text),
            affectedConcepts
        );
        if (normalized) {
            return {
                ...normalized,
                generationMode: 'gemini',
                generationReason: null
            };
        }
    }

    const generationReason = result.mode === 'gemini'
        ? 'invalid_ai_response'
        : result.reason;
    const localPayload = createLocalDeltaPayload(
        topic,
        affectedConcepts,
        initialContents
    );
    const normalizedLocal = localPayload
        ? normalizeDeltaPayload(localPayload, affectedConcepts)
        : null;
    if (!normalizedLocal) {
        throw new ReinforcementDeltaUnavailableError(generationReason);
    }
    return {
        ...normalizedLocal,
        generationMode: 'local',
        generationReason
    };
}

export function createReinforcementService({
    sessionRepository,
    reinforcementRepository,
    generator = generateWithGemini
}) {
    const inFlightInitial = new Map();
    const inFlightActivities = new Map();
    const inFlightDelta = new Map();

    function getInitial(sessionId) {
        const session = sessionRepository.getById(sessionId);
        if (!session) return { session: null, reinforcement: null };
        return {
            session,
            reinforcement: reinforcementRepository.getInitialBySession(
                sessionId
            )
        };
    }

    async function createInitial(sessionId) {
        const existing = reinforcementRepository.getInitialBySession(sessionId);
        if (existing) {
            return { created: false, reinforcement: existing };
        }

        const pending = inFlightInitial.get(sessionId);
        if (pending) {
            const result = await pending;
            return result
                ? { created: false, reinforcement: result.reinforcement }
                : null;
        }

        const operation = (async () => {
            const session = sessionRepository.getById(sessionId);
            if (!session) return null;
            if (!['reinforcement_available', 'reinforcement_in_progress']
                .includes(session.status)) {
                throw new ReinforcementNotReadyError(
                    'Completa Diagnostica antes de generar Refuerzo.'
                );
            }

            const weaknesses = session.subtopics.filter(
                item => item.classification === 'weakness' && item.active
            );
            if (!weaknesses.length) {
                throw new ReinforcementNotReadyError(
                    'No hay debilidades activas para generar Refuerzo inicial.'
                );
            }

            const generated = await generateInitialReinforcementContent(
                { topic: session.topic, weaknesses },
                generator
            );
            const stored = reinforcementRepository.createInitial({
                sessionId,
                generationMode: generated.generationMode,
                contents: generated.contents
            });
            if (!stored) return null;

            const stage = session.stages.find(
                item => item.id === 'reinforcement'
            );
            sessionRepository.update(sessionId, {
                status: 'reinforcement_in_progress',
                stage: {
                    id: 'reinforcement',
                    status: 'in_progress',
                    progress: {
                        ...(stage?.progress || {}),
                        initialCycleId: stored.reinforcement.id,
                        generatedContentCount:
                            stored.reinforcement.contents.length,
                        generationMode:
                            stored.reinforcement.generationMode
                    }
                }
            });

            return stored;
        })();

        inFlightInitial.set(sessionId, operation);
        try {
            return await operation;
        } finally {
            inFlightInitial.delete(sessionId);
        }
    }

    function getActivities(sessionId) {
        const session = sessionRepository.getById(sessionId);
        if (!session) return { session: null, activities: null };
        return {
            session,
            activities: reinforcementRepository.getActivitiesBySession(
                sessionId
            )
        };
    }

    async function createActivities(sessionId) {
        const existing = reinforcementRepository.getActivitiesBySession(
            sessionId
        );
        if (existing?.generated) {
            return {
                created: false,
                activities: existing,
                session: sessionRepository.getById(sessionId)
            };
        }
        const pending = inFlightActivities.get(sessionId);
        if (pending) {
            const result = await pending;
            return result ? { ...result, created: false } : null;
        }

        const operation = (async () => {
            const session = sessionRepository.getById(sessionId);
            if (!session) return null;
            if (!['reinforcement_available', 'reinforcement_in_progress']
                .includes(session.status)) {
                throw new ReinforcementNotReadyError(
                    'Refuerza no está disponible para generar actividades.'
                );
            }
            const reinforcement = reinforcementRepository
                .getInitialBySession(sessionId);
            if (!reinforcement) {
                throw new ReinforcementNotReadyError(
                    'Genera primero el contenido inicial de Refuerza.'
                );
            }
            const generated = await generateReinforcementActivities(
                { topic: session.topic, contents: reinforcement.contents },
                generator
            );
            const stored = reinforcementRepository.createActivities({
                sessionId,
                generationMode: generated.generationMode,
                flashcards: generated.flashcards,
                exercises: generated.exercises
            });
            if (!stored) return null;
            return {
                ...stored,
                session: sessionRepository.getById(sessionId)
            };
        })();

        inFlightActivities.set(sessionId, operation);
        try {
            return await operation;
        } finally {
            inFlightActivities.delete(sessionId);
        }
    }

    function markRequirement(sessionId, action) {
        const session = sessionRepository.getById(sessionId);
        if (!session) return null;
        if (!['reinforcement_available', 'reinforcement_in_progress',
            'assessment_available'].includes(session.status) ||
            !reinforcementRepository.getInitialBySession(sessionId)) {
            throw new ReinforcementNotReadyError(
                'Genera primero el contenido inicial de Refuerza.'
            );
        }
        const activities = reinforcementRepository.markRequirement(
            sessionId,
            action
        );
        if (!activities) return null;
        return {
            activities,
            session: sessionRepository.getById(sessionId)
        };
    }

    function reviewFlashcard(sessionId, input) {
        const result = reinforcementRepository.reviewFlashcard({
            sessionId,
            ...input
        });
        if (!result) return null;
        return {
            ...result,
            session: sessionRepository.getById(sessionId)
        };
    }

    function answerExercise(sessionId, input) {
        const result = reinforcementRepository.answerExercise({
            sessionId,
            ...input
        });
        if (!result) return null;
        return {
            ...result,
            session: sessionRepository.getById(sessionId)
        };
    }

    function getDelta(sessionId, attemptId = null) {
        const session = sessionRepository.getById(sessionId);
        if (!session) return { session: null, delta: null };
        return {
            session,
            delta: attemptId
                ? reinforcementRepository.getDeltaByAttempt(sessionId, attemptId)
                : reinforcementRepository.getLatestDeltaBySession(sessionId)
        };
    }

    async function createDelta(sessionId, attemptId, reviewContext) {
        const existing = reinforcementRepository.getDeltaByAttempt(
            sessionId,
            attemptId
        );
        if (existing) {
            return {
                created: false,
                delta: existing,
                session: sessionRepository.getById(sessionId)
            };
        }
        const key = `${sessionId}:${attemptId}`;
        if (inFlightDelta.has(key)) {
            const pending = await inFlightDelta.get(key);
            return pending ? { ...pending, created: false } : null;
        }
        const operation = (async () => {
            const session = sessionRepository.getById(sessionId);
            if (!session) return null;
            if (session.status !== 'reinforcement_required') {
                throw new ReinforcementNotReadyError(
                    'La Tutoría de errores requiere una decisión explícita de repaso.'
                );
            }
            if (!reviewContext?.affectedConcepts?.length) {
                throw new ReinforcementNotReadyError(
                    'El intento no contiene conceptos afectados para reforzar.'
                );
            }
            const initial = reinforcementRepository.getInitialBySession(sessionId);
            const generated = await generateDeltaReinforcement({
                topic: session.topic,
                attemptNumber: reviewContext.attemptNumber,
                affectedConcepts: reviewContext.affectedConcepts,
                initialContents: initial?.contents || []
            }, generator);
            const stored = reinforcementRepository.createDelta({
                sessionId,
                attemptId,
                generationMode: generated.generationMode,
                contents: generated.contents,
                flashcards: generated.flashcards,
                exercises: generated.exercises
            });
            if (!stored) return null;
            return {
                ...stored,
                session: sessionRepository.getById(sessionId)
            };
        })();
        inFlightDelta.set(key, operation);
        try {
            return await operation;
        } finally {
            inFlightDelta.delete(key);
        }
    }

    function markDeltaRequirement(sessionId, attemptId, action) {
        const delta = reinforcementRepository.markDeltaRequirement({
            sessionId,
            attemptId,
            action
        });
        if (!delta) return null;
        return { delta, session: sessionRepository.getById(sessionId) };
    }

    function reviewDeltaFlashcard(sessionId, attemptId, input) {
        const result = reinforcementRepository.reviewDeltaFlashcard({
            sessionId,
            attemptId,
            ...input
        });
        if (!result) return null;
        return { ...result, session: sessionRepository.getById(sessionId) };
    }

    function answerDeltaExercise(sessionId, attemptId, input) {
        const result = reinforcementRepository.answerDeltaExercise({
            sessionId,
            attemptId,
            ...input
        });
        if (!result) return null;
        return { ...result, session: sessionRepository.getById(sessionId) };
    }

    return {
        getInitial,
        createInitial,
        getActivities,
        createActivities,
        markRequirement,
        reviewFlashcard,
        answerExercise,
        getDelta,
        createDelta,
        markDeltaRequirement,
        reviewDeltaFlashcard,
        answerDeltaExercise
    };
}

export const REINFORCEMENT_JSON_SCHEMA = Object.freeze({
    contents: [{
        subtopicId: 'string',
        objective: 'string',
        explanation: 'string',
        workedExample: 'string',
        commonError: 'string',
        recommendationReason: 'string'
    }]
});
