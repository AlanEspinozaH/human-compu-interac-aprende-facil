import { generateWithGemini } from './gemini.js';

const QUESTION_COUNT = 4;
const MIN_SUBTOPICS = 1;
const MAX_SUBTOPICS = 4;

function cleanText(value, maxLength) {
    if (typeof value !== 'string') return '';
    return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function slugify(value) {
    return cleanText(value, 120)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80) || 'subtema';
}

function uniqueSubtopics(values) {
    const seen = new Set();
    const seenNames = new Set();
    const result = [];

    for (const value of values || []) {
        const name = cleanText(
            typeof value === 'string' ? value : value?.name,
            120
        );
        if (!name) continue;

        const normalizedName = name.toLocaleLowerCase('es');
        if (seenNames.has(normalizedName)) continue;
        seenNames.add(normalizedName);

        const baseConceptId = slugify(
            typeof value === 'object' ? value?.conceptId || name : name
        );
        let conceptId = baseConceptId;
        let suffix = 2;
        while (seen.has(conceptId)) {
            conceptId = `${baseConceptId}-${suffix}`;
            suffix += 1;
        }

        seen.add(conceptId);
        result.push({ conceptId, name });
        if (result.length === MAX_SUBTOPICS) break;
    }

    return result;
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

function inferTopicFromPdf(pdfText) {
    const normalized = String(pdfText || '')
        .replace(/Página\s+\d+:\s*/gi, '')
        .replace(/\s+/g, ' ')
        .trim();

    const explicitTopic = normalized.match(
        /(?:tema|t[ií]tulo|unidad)\s*[:\-]\s*([^.!?\n]{3,120})/i
    );
    if (explicitTopic?.[1]) return cleanText(explicitTopic[1], 120);

    const firstSentence = normalized
        .split(/[.!?]\s+/)
        .map(item => cleanText(item, 120))
        .find(item => item.length >= 4);

    return firstSentence || 'Contenido del PDF';
}

function localSubtopics(topic) {
    const normalized = topic.toLowerCase();

    if (normalized.includes('derivad')) {
        return [
            'Interpretación de la derivada',
            'Definición mediante límites',
            'Reglas básicas de derivación',
            'Aplicaciones de la derivada'
        ];
    }

    if (normalized.includes('fotosínt') || normalized.includes('fotosint')) {
        return [
            'Reactivos y productos de la fotosíntesis',
            'Fase luminosa',
            'Ciclo de Calvin',
            'Factores que afectan la fotosíntesis'
        ];
    }

    return [
        `Conceptos fundamentales de ${topic}`,
        `Métodos y procedimientos de ${topic}`,
        `Aplicaciones de ${topic}`,
        `Errores frecuentes en ${topic}`
    ];
}

function createLocalAnalysis({ topic, pdfText }) {
    const inferredTopic = cleanText(topic, 300) || inferTopicFromPdf(pdfText);
    return {
        topic: inferredTopic,
        subtopics: uniqueSubtopics(localSubtopics(inferredTopic)),
        mode: 'local'
    };
}

function normalizeAnalysis(payload, fallback) {
    const topic = cleanText(payload?.topic, 300) || fallback.topic;
    const subtopics = uniqueSubtopics(payload?.subtopics);

    if (subtopics.length < MIN_SUBTOPICS) return fallback;
    return { topic, subtopics, mode: 'gemini' };
}

export async function analyzeDiagnosticSource({ topic, pdfText }) {
    const fallback = createLocalAnalysis({ topic, pdfText });
    const material = cleanText(pdfText, 5000);
    const request = [
        'Analiza una fuente educativa y devuelve exclusivamente JSON válido.',
        `Tema escrito por el estudiante: ${cleanText(topic, 300) || '(no indicado)'}`,
        material ? `Texto extraído del PDF: ${material}` : '',
        'Formato: {"topic":"tema concreto","subtopics":[{"name":"subtema"}]}.',
        'Devuelve entre 2 y 4 subtemas distintos, evaluables y breves.'
    ].filter(Boolean).join('\n\n');

    const result = await generateWithGemini({
        message: request,
        systemPrompt: [
            'Eres un analista curricular.',
            'No incluyas markdown ni explicaciones fuera del JSON.',
            'No inventes detalles ajenos a la fuente.'
        ].join(' '),
        history: [],
        temperature: 0.2,
        maxOutputTokens: 512
    });

    if (result.mode !== 'gemini') return fallback;
    return normalizeAnalysis(parseJsonObject(result.text), fallback);
}

function derivativeQuestions(subtopics) {
    const names = subtopics.map(item => item.name);
    return [
        {
            subtopicConceptId: subtopics[0].conceptId,
            text: '¿Qué representa geométricamente la derivada de una función en un punto?',
            options: [
                'La pendiente de la recta tangente',
                'El área total bajo la curva',
                'La distancia al origen',
                'El valor promedio de la función'
            ],
            correctIndex: 0
        },
        {
            subtopicConceptId: subtopics[1 % subtopics.length].conceptId,
            text: '¿Qué concepto matemático se usa en la definición formal de derivada?',
            options: [
                'Una suma finita',
                'Un límite',
                'Una matriz',
                'Una integral doble'
            ],
            correctIndex: 1
        },
        {
            subtopicConceptId: subtopics[2 % subtopics.length].conceptId,
            text: 'Si f(x) = x², ¿cuál es f′(x)?',
            options: ['x', '2x', 'x²', '2'],
            correctIndex: 1
        },
        {
            subtopicConceptId: subtopics[3 % subtopics.length].conceptId,
            text: '¿En cuál situación es útil interpretar una derivada como tasa de cambio?',
            options: [
                'Calcular cómo varía la velocidad con el tiempo',
                'Ordenar palabras alfabéticamente',
                'Contar los lados de un triángulo',
                'Convertir texto a mayúsculas'
            ],
            correctIndex: 0
        }
    ].map((question, index) => ({
        ...question,
        subtopicName: names[index % names.length]
    }));
}

function genericLocalQuestions(topic, subtopics) {
    const stems = [
        subtopic => ({
            text: `¿Cuál opción describe mejor el propósito de estudiar “${subtopic.name}” dentro de “${topic}”?`,
            options: [
                `Comprender y aplicar ${subtopic.name}`,
                'Evitar relacionar conceptos',
                'Memorizar términos sin comprenderlos',
                'Sustituir el tema por uno no relacionado'
            ],
            correctIndex: 0
        }),
        subtopic => ({
            text: `Para comprobar comprensión de “${subtopic.name}”, ¿qué acción es más adecuada?`,
            options: [
                'Repetir el título sin explicarlo',
                'Explicar el concepto y aplicarlo en un ejemplo',
                'Omitir los pasos del procedimiento',
                'Cambiar de tema antes de practicar'
            ],
            correctIndex: 1
        }),
        subtopic => ({
            text: `¿Qué estrategia ayuda más a aprender “${subtopic.name}”?`,
            options: [
                'Relacionar la teoría con ejemplos y práctica',
                'Ignorar los errores',
                'Estudiar sólo definiciones aisladas',
                'Evitar formular preguntas'
            ],
            correctIndex: 0
        }),
        subtopic => ({
            text: `¿Qué indica una dificultad persistente en “${subtopic.name}”?`,
            options: [
                'Que el subtema debe eliminarse',
                'Que conviene reforzar conceptos y practicar con retroalimentación',
                'Que todas las respuestas son correctas',
                'Que no hace falta revisar el procedimiento'
            ],
            correctIndex: 1
        })
    ];

    return stems.map((build, index) => {
        const subtopic = subtopics[index % subtopics.length];
        return {
            subtopicConceptId: subtopic.conceptId,
            subtopicName: subtopic.name,
            ...build(subtopic)
        };
    });
}

function createLocalQuestions(topic, subtopics) {
    if (topic.toLowerCase().includes('derivad')) {
        return derivativeQuestions(subtopics);
    }
    return genericLocalQuestions(topic, subtopics);
}

function normalizeQuestions(payload, subtopics, fallback) {
    const allowedConceptIds = new Set(subtopics.map(item => item.conceptId));
    const questions = Array.isArray(payload?.questions) ? payload.questions : [];

    if (questions.length !== QUESTION_COUNT) return fallback;

    const normalized = questions.map((question, index) => {
        const text = cleanText(question?.text, 500);
        const options = Array.isArray(question?.options)
            ? question.options.map(option => cleanText(option, 240))
            : [];
        const correctIndex = Number(question?.correctIndex);
        const requestedConceptId = slugify(question?.subtopicConceptId || '');
        const subtopic = subtopics.find(
            item => item.conceptId === requestedConceptId
        ) || subtopics[index % subtopics.length];

        if (!text ||
            options.length !== 4 ||
            options.some(option => !option) ||
            !Number.isInteger(correctIndex) ||
            correctIndex < 0 ||
            correctIndex >= options.length ||
            !allowedConceptIds.has(subtopic.conceptId)) {
            return null;
        }

        return {
            subtopicConceptId: subtopic.conceptId,
            subtopicName: subtopic.name,
            text,
            options,
            correctIndex
        };
    });

    return normalized.some(question => !question) ? fallback : normalized;
}

export async function generateDiagnosticQuestions({
    topic,
    subtopics,
    sourceText
}) {
    const normalizedSubtopics = uniqueSubtopics(subtopics);
    if (normalizedSubtopics.length < MIN_SUBTOPICS) {
        throw new Error('Se requiere al menos un subtema confirmado.');
    }

    const fallback = createLocalQuestions(topic, normalizedSubtopics);
    const material = cleanText(sourceText, 5000);
    const request = [
        `Tema: ${cleanText(topic, 300)}`,
        `Subtemas confirmados: ${JSON.stringify(normalizedSubtopics)}`,
        material ? `Fuente de apoyo: ${material}` : '',
        'Genera exactamente cuatro preguntas diagnósticas de opción múltiple.',
        'Cada pregunta debe tener cuatro opciones y una sola correcta.',
        'Distribuye las preguntas entre los subtemas confirmados.',
        'Devuelve exclusivamente JSON válido con este formato:',
        '{"questions":[{"subtopicConceptId":"id","text":"pregunta","options":["a","b","c","d"],"correctIndex":0}]}'
    ].filter(Boolean).join('\n\n');

    const result = await generateWithGemini({
        message: request,
        systemPrompt: [
            'Eres un diseñador de evaluación diagnóstica.',
            'No incluyas markdown, retroalimentación ni explicaciones.',
            'Las preguntas deben evaluar comprensión, no datos triviales.'
        ].join(' '),
        history: [],
        temperature: 0.25,
        maxOutputTokens: 1024
    });

    if (result.mode !== 'gemini') {
        return { questions: fallback, mode: 'local' };
    }

    return {
        questions: normalizeQuestions(
            parseJsonObject(result.text),
            normalizedSubtopics,
            fallback
        ),
        mode: 'gemini'
    };
}

export function normalizeConfirmedSubtopics(values) {
    return uniqueSubtopics(values);
}

export const DIAGNOSTIC_QUESTION_COUNT = QUESTION_COUNT;
