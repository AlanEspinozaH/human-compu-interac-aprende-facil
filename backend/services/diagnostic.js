import { generateWithGemini } from './gemini.js';

const QUESTION_COUNT = 4;
const MIN_SUBTOPICS = 2;
const MAX_SUBTOPICS = 4;
const MAX_PDF_PAGES = 80;
const MAX_PDF_TEXT_LENGTH = 36000;
const MAX_FRAGMENT_LENGTH = 700;
const MAX_SOURCE_FRAGMENTS = 6;

const INDEX_LABEL_PATTERN =
    /^(?:índice|indice|contenido|contenidos|sommario|table of contents)$/i;
const PAGE_NUMBER_PATTERN =
    /^(?:(?:p[aá]gina|page|pag\.?)\s*)?\d+(?:\s*(?:\/|de|of)\s*\d+)?$/i;
const INSTITUTION_PATTERN =
    /\b(?:universidad|university|università|facultad|faculty|dipartimento|department|instituto|institute|nacional\s+oia)\b/i;
const DATE_PATTERN =
    /\b(?:19|20)\d{2}\b|(?:january|february|march|april|may|june|july|august|september|october|november|december|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/i;

const LOCAL_CATALOG = [
    {
        id: 'derivatives',
        matches: topic => topic.includes('derivad'),
        subtopics: [
            'Interpretación de la derivada',
            'Definición mediante límites',
            'Reglas básicas de derivación',
            'Aplicaciones de la derivada'
        ],
        questions: [
            {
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
                text: 'Si f(x) = x², ¿cuál es f′(x)?',
                options: ['x', '2x', 'x²', '2'],
                correctIndex: 1
            },
            {
                text: '¿En cuál situación es útil interpretar una derivada como tasa de cambio?',
                options: [
                    'Calcular cómo varía la velocidad con el tiempo',
                    'Ordenar palabras alfabéticamente',
                    'Contar los lados de un triángulo',
                    'Convertir texto a mayúsculas'
                ],
                correctIndex: 0
            }
        ]
    },
    {
        id: 'photosynthesis',
        matches: topic => topic.includes('fotosint'),
        subtopics: [
            'Reactivos y productos de la fotosíntesis',
            'Fase luminosa',
            'Ciclo de Calvin',
            'Factores que afectan la fotosíntesis'
        ],
        questions: [
            {
                text: '¿Qué transformación energética ocurre principalmente durante la fotosíntesis?',
                options: [
                    'Energía luminosa en energía química',
                    'Energía química en energía nuclear',
                    'Energía térmica en energía sonora',
                    'Energía mecánica en energía eléctrica'
                ],
                correctIndex: 0
            },
            {
                text: '¿Qué productos de la fase luminosa se utilizan en el ciclo de Calvin?',
                options: [
                    'Oxígeno y glucosa',
                    'ATP y NADPH',
                    'Agua y dióxido de carbono',
                    'ADN y proteínas'
                ],
                correctIndex: 1
            },
            {
                text: '¿Cuál es la función principal del ciclo de Calvin?',
                options: [
                    'Liberar nitrógeno atmosférico',
                    'Fijar dióxido de carbono para formar compuestos orgánicos',
                    'Descomponer glucosa para producir oxígeno',
                    'Absorber agua mediante las raíces'
                ],
                correctIndex: 1
            },
            {
                text: '¿Cuál de estos factores puede limitar la velocidad de la fotosíntesis?',
                options: [
                    'La intensidad de la luz',
                    'El color del suelo únicamente',
                    'La forma de la maceta únicamente',
                    'La orientación del tallo únicamente'
                ],
                correctIndex: 0
            }
        ]
    }
];

export class DiagnosticGenerationUnavailableError extends Error {
    constructor(generationReason = 'local_catalog_unavailable') {
        super(
            'No hay generación con IA disponible y el tema no pertenece al catálogo local. ' +
            'Guarda el borrador, vuelve atrás o elige un tema de demostración.'
        );
        this.name = 'DiagnosticGenerationUnavailableError';
        this.status = 422;
        this.code = 'diagnostic_questions_unavailable';
        this.generationReason = generationReason;
    }
}

function cleanText(value, maxLength) {
    if (typeof value !== 'string') return '';
    return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function normalizeForMatch(value, maxLength = 300) {
    return cleanText(value, maxLength)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

function slugify(value) {
    return normalizeForMatch(value)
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

        const normalizedName = normalizeForMatch(name);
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

function normalizePageText(value) {
    return String(value || '')
        .replace(/\u00ad/g, '')
        .replace(/\r\n?/g, '\n')
        .replace(/([\p{L}])-\s*\n\s*([\p{Ll}])/gu, '$1$2')
        .split('\n')
        .map(line => line.replace(/[ \t]+/g, ' ').trim())
        .filter((line, index, lines) => line || (index > 0 && lines[index - 1]))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function pagesFromLegacyText(pdfText) {
    const normalized = String(pdfText || '').replace(/\r\n?/g, '\n');
    const matches = [...normalized.matchAll(
        /(?:^|\n{2,})P[aá]gina\s+(\d+):\s*/gi
    )];
    if (!matches.length) {
        return normalized.trim()
            ? [{ pageNumber: 1, text: normalized }]
            : [];
    }
    return matches.map((match, index) => ({
        pageNumber: Number(match[1]),
        text: normalized.slice(
            match.index + match[0].length,
            matches[index + 1]?.index ?? normalized.length
        )
    }));
}

function normalizePdfPages({ pdfPages, pdfText }) {
    const inputPages = Array.isArray(pdfPages)
        ? pdfPages
        : pagesFromLegacyText(pdfText);
    const pages = [];
    let remaining = MAX_PDF_TEXT_LENGTH;

    for (let index = 0; index < inputPages.length; index += 1) {
        if (pages.length === MAX_PDF_PAGES || remaining <= 0) break;
        const input = inputPages[index];
        const pageNumber = Number.isInteger(Number(input?.pageNumber))
            ? Number(input.pageNumber)
            : index + 1;
        const normalized = normalizePageText(
            typeof input === 'string' ? input : input?.text
        );
        const pageText = normalized.slice(0, remaining);
        if (!pageText) continue;
        pages.push({ pageNumber, text: pageText });
        remaining -= pageText.length;
    }
    return pages;
}

function normalizePdfContext(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }

    const documentTitle = cleanText(value.documentTitle, 160);
    const headings = Array.isArray(value.headings)
        ? value.headings.slice(0, 16).map(item => {
            const page = Number(item?.page);
            const title = cleanText(item?.title, 120);
            if (!Number.isInteger(page) || page < 1 || !title) return null;
            return { page, title };
        }).filter(Boolean)
        : [];
    const fragments = Array.isArray(value.fragments)
        ? value.fragments.slice(0, MAX_SOURCE_FRAGMENTS).map(item => {
            const page = Number(item?.page);
            const heading = cleanText(item?.heading, 120);
            const excerpt = cleanText(item?.excerpt, MAX_FRAGMENT_LENGTH);
            if (!Number.isInteger(page) || page < 1 || !excerpt) return null;
            return {
                page,
                heading: heading || null,
                excerpt
            };
        }).filter(Boolean)
        : [];
    const pageCount = Number(value.pageCount);

    if (!documentTitle && !headings.length && !fragments.length) return null;
    return {
        documentTitle: documentTitle || null,
        headings,
        fragments,
        pageCount: Number.isInteger(pageCount) && pageCount > 0
            ? Math.min(pageCount, MAX_PDF_PAGES)
            : null
    };
}

function pagesFromPdfContext(context) {
    const pages = new Map();
    const append = (pageNumber, text) => {
        if (!text) return;
        const current = pages.get(pageNumber) || [];
        current.push(text);
        pages.set(pageNumber, current);
    };

    if (context.documentTitle) append(1, context.documentTitle);
    for (const heading of context.headings) {
        append(heading.page, heading.title);
    }
    for (const fragment of context.fragments) {
        append(fragment.page, fragment.excerpt);
    }

    return [...pages.entries()]
        .sort(([left], [right]) => left - right)
        .map(([pageNumber, values]) => ({
            pageNumber,
            text: values.join('\n')
        }));
}

function stripPageCounter(line) {
    return line
        .replace(/\s+\d+\s*\/\s*\d+\s*$/i, '')
        .replace(/\s+(?:p[aá]gina|page)\s+\d+\s*$/i, '')
        .trim();
}

function lineSignature(line) {
    return normalizeForMatch(stripPageCounter(line))
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function getPageLines(page) {
    return page.text.split('\n')
        .map(line => cleanText(line, 240))
        .filter(Boolean);
}

function findRepeatedMargins(pages) {
    const counts = new Map();
    for (const page of pages) {
        const lines = getPageLines(page);
        const signatures = new Set(
            [...lines.slice(0, 3), ...lines.slice(-3)]
                .map(lineSignature)
                .filter(signature => signature.length >= 4)
        );
        for (const signature of signatures) {
            counts.set(signature, (counts.get(signature) || 0) + 1);
        }
    }
    const minimum = Math.max(2, Math.ceil(pages.length * 0.2));
    return new Set(
        [...counts.entries()]
            .filter(([, count]) => count >= minimum)
            .map(([signature]) => signature)
    );
}

function cleanPdfPages(pages) {
    const repeated = findRepeatedMargins(pages);
    return pages.map(page => ({
        pageNumber: page.pageNumber,
        text: getPageLines(page)
            .filter(line => !PAGE_NUMBER_PATTERN.test(line))
            .filter(line => !repeated.has(lineSignature(line)))
            .join('\n')
            .trim()
    }));
}

function isLikelyMetadata(line) {
    const cleaned = cleanText(line, 180);
    return !cleaned ||
        PAGE_NUMBER_PATTERN.test(cleaned) ||
        INSTITUTION_PATTERN.test(cleaned) ||
        DATE_PATTERN.test(cleaned) ||
        /@|https?:\/\/|www\./i.test(cleaned) ||
        /^(?:autor|autora|author|por|by)\b/i.test(cleaned);
}

function extractDocumentTitle(pages) {
    if (!pages[0]) return '';
    const candidates = getPageLines(pages[0])
        .slice(0, 12)
        .map((line, index) => ({
            line: stripPageCounter(line)
                .replace(/^(?:t[ií]tulo|title)\s*[:\-]\s*/i, '')
                .trim(),
            index
        }))
        .filter(({ line }) =>
            line.length >= 4 && line.length <= 140 &&
            !isLikelyMetadata(line) && !INDEX_LABEL_PATTERN.test(line)
        )
        .map(candidate => ({
            ...candidate,
            score: 80 - candidate.index * 7 +
                (candidate.line.split(/\s+/).length >= 2 ? 10 : 0) -
                (/[.!?]$/.test(candidate.line) ? 12 : 0) -
                (candidate.line.split(/\s+/).length > 14 ? 25 : 0)
        }))
        .sort((left, right) => right.score - left.score);
    return cleanText(candidates[0]?.line, 160);
}

function isHeadingLike(line) {
    const cleaned = cleanText(line, 160)
        .replace(/^[•·▪◦*-]\s*/, '')
        .replace(/^\d+(?:\.\d+)*[.)]?\s+/, '');
    if (cleaned.length < 3 || cleaned.length > 120) return false;
    const letterCount = (cleaned.match(/\p{L}/gu) || []).length;
    if (letterCount < Math.max(3, cleaned.length * 0.45)) return false;
    if (cleaned.split(/\s+/).length > 13 || /[,;:]$/.test(cleaned)) return false;
    if (/^[\p{L}][^(]{0,30}\([^)]*,[^)]*\)$/u.test(cleaned)) return false;
    if (isLikelyMetadata(cleaned) || INDEX_LABEL_PATTERN.test(cleaned)) return false;
    return /^[\p{Lu}¿¡]/u.test(cleaned);
}

function uniqueStrings(values, limit) {
    const seen = new Set();
    const result = [];
    for (const value of values) {
        const cleaned = cleanText(value, 140);
        const signature = normalizeForMatch(cleaned);
        if (!cleaned || seen.has(signature)) continue;
        seen.add(signature);
        result.push(cleaned);
        if (result.length === limit) break;
    }
    return result;
}

function extractIndexEntries(pages) {
    const entries = [];
    for (const page of pages) {
        const lines = getPageLines(page);
        const markerIndex = lines.findIndex(line => INDEX_LABEL_PATTERN.test(line));
        if (markerIndex < 0) continue;
        for (const line of lines.slice(markerIndex + 1, markerIndex + 36)) {
            const candidate = stripPageCounter(line)
                .replace(/^[•·▪◦*-]\s*/, '')
                .replace(/^\d+(?:\.\d+)*[.)]?\s+/, '')
                .trim();
            if (isHeadingLike(candidate)) entries.push(candidate);
        }
    }
    return uniqueStrings(entries, 16);
}

function extractNumberedHeadings(pages) {
    const headings = [];
    const seen = new Set();
    for (const page of pages) {
        for (const line of getPageLines(page)) {
            const match = line.match(/^(\d+(?:\.\d+){0,3})[.)]?\s+(.{3,120})$/u);
            if (!match || !isHeadingLike(match[2])) continue;
            const title = cleanText(match[2], 120);
            const signature = normalizeForMatch(title);
            if (seen.has(signature)) continue;
            seen.add(signature);
            headings.push({ number: match[1], title, page: page.pageNumber });
            if (headings.length === 16) return headings;
        }
    }
    return headings;
}

function estimateLanguage(pages) {
    const sample = normalizeForMatch(
        pages.slice(0, 8).map(page => page.text).join(' '),
        12000
    );
    const scores = {
        es: (sample.match(/\b(?:el|la|los|las|que|para|con|algoritmo|grafo)\b/g) || []).length,
        it: (sample.match(/\b(?:il|lo|gli|che|per|con|algoritmo|grafo|nodi)\b/g) || []).length,
        en: (sample.match(/\b(?:the|and|that|for|with|algorithm|graph|nodes)\b/g) || []).length
    };
    return Object.entries(scores)
        .sort((left, right) => right[1] - left[1])[0]?.[0] || 'unknown';
}

function buildCorpus({ documentTitle, indexEntries, headings, pages }) {
    return normalizeForMatch([
        documentTitle,
        ...indexEntries,
        ...headings.map(item => item.title),
        ...pages.map(page => page.text)
    ].join('\n'), MAX_PDF_TEXT_LENGTH);
}

function deriveTopic({ userTopic, documentTitle, corpus }) {
    if (cleanText(userTopic, 300)) return cleanText(userTopic, 300);
    const hasDijkstra = /\bdijkstra\b/.test(corpus);
    const hasPrim = /\bprim\b/.test(corpus);
    const hasTree = /(?:arbol|albero|minimum)\s+(?:generador|ricoprente|spanning)\s+(?:minimo|minimum)/.test(corpus);
    const hasGraph = /\b(?:grafo|grafos|graph|graphs)\b/.test(corpus);
    const hasWeights = /\b(?:peso|pesi|pesos|weighted|ponderad)/.test(corpus);
    if (hasDijkstra && (hasPrim || hasTree)) {
        return 'Caminos mínimos y árboles generadores mínimos en grafos';
    }
    if (hasDijkstra) {
        return hasGraph || hasWeights
            ? 'Algoritmo de Dijkstra para caminos mínimos en grafos ponderados'
            : 'Algoritmo de Dijkstra para caminos mínimos';
    }
    return cleanText(documentTitle, 300) || 'Tema del documento';
}

function deriveSubtopics({ topic, indexEntries, headings, corpus }) {
    const hasDijkstra = /\bdijkstra\b/.test(corpus);
    const hasPrim = /\bprim\b/.test(corpus);
    const hasTree = /(?:arbol|albero|minimum)\s+(?:generador|ricoprente|spanning)\s+(?:minimo|minimum)/.test(corpus);
    const hasRepresentation = /rappresenta|representa|matrice|matriz|lista(?:s)? (?:di|de) adyacencia/.test(corpus);
    const hasBfs = /\bbfs\b|visita in ampiezza|busqueda en anchura/.test(corpus);
    const hasRelaxation = /rilass|relaj|aggiorn|actualiz|menor distancia|distanza minima|frontiera/.test(corpus);
    const hasCorrectness = /correcci|correctitud|correttezza|por que funciona|perche funziona|dimostr/.test(corpus);
    const hasReconstruction = /ricostru|reconstru|puntator|predecess|padre/.test(corpus);
    const hasImplementation = /implementa|matrice|matriz|liste|listas?|heap|cola de prioridad/.test(corpus);
    const hasComplexity = /complessit|complejidad|\bo\s*\(\s*[amn]\b/.test(corpus);

    if (hasDijkstra && (hasPrim || hasTree)) {
        return uniqueSubtopics([
            hasRepresentation ? 'Representación de grafos' : 'Problema del camino mínimo',
            'Algoritmo de Dijkstra',
            hasCorrectness || hasComplexity
                ? 'Correctitud y complejidad de Dijkstra'
                : 'Funcionamiento del algoritmo de Dijkstra',
            'Árbol generador mínimo y algoritmo de Prim'
        ]);
    }
    if (hasDijkstra) {
        return uniqueSubtopics([
            hasBfs
                ? 'Problema del camino mínimo y limitaciones de BFS'
                : 'Problema del camino mínimo en grafos ponderados',
            hasRelaxation
                ? 'Relajación y selección del nodo de menor distancia'
                : 'Funcionamiento del algoritmo de Dijkstra',
            hasCorrectness || hasReconstruction
                ? 'Corrección y reconstrucción de caminos'
                : null,
            hasImplementation || hasComplexity
                ? 'Implementaciones y complejidad'
                : null
        ].filter(Boolean));
    }
    const candidates = [...indexEntries, ...headings.map(item => item.title)]
        .map(value => /^introduzione$/i.test(value)
            ? 'Introducción y conceptos fundamentales'
            : value);
    return uniqueSubtopics(candidates.length ? candidates : [topic]);
}

function keywordsForSubtopic(name) {
    const normalized = normalizeForMatch(name);
    if (/representacion/.test(normalized)) return ['representa', 'matriz', 'adyacencia'];
    if (/arbol generador|prim/.test(normalized)) return ['árbol generador', 'prim'];
    if (/correctitud|correccion|complejidad/.test(normalized)) return ['funciona', 'corrección', 'complejidad', 'complessità'];
    if (/relajacion|menor distancia/.test(normalized)) return ['actualiza', 'aggiornamento', 'menor distancia', 'distanza minima'];
    if (/reconstruccion/.test(normalized)) return ['reconstru', 'ricostru', 'predecesor'];
    if (/implementaciones/.test(normalized)) return ['implementa', 'matriz', 'lista'];
    if (/bfs|camino minimo/.test(normalized)) return ['camino mínimo', 'cammino minimo', 'bfs'];
    if (/dijkstra/.test(normalized)) return ['dijkstra'];
    return normalized.split(/\s+/).filter(word => word.length >= 5).slice(0, 3);
}

function excerptAround(text, keywords) {
    const normalizedText = normalizeForMatch(text, text.length);
    const index = keywords
        .map(keyword => normalizedText.indexOf(normalizeForMatch(keyword)))
        .find(position => position >= 0);
    const start = Math.max(0, (index ?? 0) - 140);
    return cleanText(text.slice(start, start + MAX_FRAGMENT_LENGTH), MAX_FRAGMENT_LENGTH);
}

function buildSourceContext({ pages, subtopics, indexEntries, headings }) {
    const context = [];
    const usedPages = new Set();
    for (const subtopic of subtopics) {
        const keywords = keywordsForSubtopic(subtopic.name);
        const page = pages.find(candidate => {
            const normalized = normalizeForMatch(candidate.text, candidate.text.length);
            return keywords.some(keyword => normalized.includes(normalizeForMatch(keyword)));
        });
        if (!page) continue;
        context.push({
            page: page.pageNumber,
            subtopic: subtopic.name,
            excerpt: excerptAround(page.text, keywords)
        });
        usedPages.add(page.pageNumber);
    }
    const representatives = [
        pages[0],
        ...pages.filter(page => getPageLines(page).some(line => INDEX_LABEL_PATTERN.test(line))),
        ...headings.map(heading => pages.find(page => page.pageNumber === heading.page))
    ].filter(Boolean);
    for (const page of representatives) {
        if (context.length === MAX_SOURCE_FRAGMENTS) break;
        if (usedPages.has(page.pageNumber)) continue;
        context.push({
            page: page.pageNumber,
            subtopic: null,
            excerpt: excerptAround(page.text, [
                ...indexEntries.slice(0, 2),
                ...headings.slice(0, 2).map(item => item.title)
            ])
        });
        usedPages.add(page.pageNumber);
    }
    return context.filter(item => item.excerpt).slice(0, MAX_SOURCE_FRAGMENTS);
}

function buildDerivedSourceContext(pdfContext, subtopics) {
    const unused = [...pdfContext.fragments];
    const selected = [];

    for (const subtopic of subtopics) {
        const keywords = keywordsForSubtopic(subtopic.name)
            .map(normalizeForMatch)
            .filter(Boolean);
        const matchIndex = unused.findIndex(fragment => {
            const searchable = normalizeForMatch(
                `${fragment.heading || ''} ${fragment.excerpt}`,
                MAX_FRAGMENT_LENGTH + 120
            );
            return keywords.some(keyword => searchable.includes(keyword));
        });
        if (matchIndex < 0) continue;
        const [fragment] = unused.splice(matchIndex, 1);
        selected.push({
            page: fragment.page,
            subtopic: subtopic.name,
            excerpt: fragment.excerpt
        });
    }

    for (const fragment of unused) {
        if (selected.length === MAX_SOURCE_FRAGMENTS) break;
        selected.push({
            page: fragment.page,
            subtopic: fragment.heading,
            excerpt: fragment.excerpt
        });
    }
    return selected;
}

function findLocalCatalog(topic) {
    const normalizedTopic = normalizeForMatch(topic);
    return LOCAL_CATALOG.find(entry => entry.matches(normalizedTopic)) || null;
}

export function hasLocalCatalogForTopic(topic) {
    return Boolean(findLocalCatalog(topic));
}

function createLocalAnalysis(input, generationReason) {
    const pdfContext = normalizePdfContext(input.pdfContext);
    const pages = pdfContext
        ? pagesFromPdfContext(pdfContext)
        : normalizePdfPages(input);
    const documentTitle = pdfContext?.documentTitle ||
        extractDocumentTitle(pages);
    const indexEntries = pdfContext
        ? []
        : extractIndexEntries(pages);
    const headings = pdfContext
        ? pdfContext.headings.map(item => ({
            number: null,
            title: item.title,
            page: item.page
        }))
        : extractNumberedHeadings(cleanPdfPages(pages));
    const corpus = buildCorpus({ documentTitle, indexEntries, headings, pages });
    const topic = deriveTopic({
        userTopic: input.topic,
        documentTitle,
        corpus
    });
    const catalog = findLocalCatalog(topic);
    const subtopics = pages.length
        ? deriveSubtopics({ topic, indexEntries, headings, corpus })
        : uniqueSubtopics(catalog?.subtopics || []);
    const analysisWarnings = [];

    if (!pages.length && !catalog) {
        analysisWarnings.push(
            'La IA no está disponible para proponer subtemas de este tema. Ingresa manualmente entre dos y cuatro subtemas o elige un tema de demostración.'
        );
    } else if (pages.length && subtopics.length < MIN_SUBTOPICS) {
        analysisWarnings.push(
            'La extracción local no encontró entre dos y cuatro subtemas útiles. Revisa el material, ingrésalos manualmente o reintenta cuando la IA esté disponible.'
        );
    } else if (pages.length && !indexEntries.length && !headings.length) {
        analysisWarnings.push(
            'No se encontró un índice ni encabezados numerados claros; las sugerencias se basan en el título y conceptos recurrentes.'
        );
    }
    if (generationReason && generationReason !== 'not_configured') {
        analysisWarnings.push(
            pages.length
                ? 'La IA no pudo refinar el análisis. Se conservaron las sugerencias obtenidas del documento.'
                : 'La IA no pudo sugerir subtemas. Se conservó el tema escrito para edición manual.'
        );
    }

    return {
        documentTitle: documentTitle || null,
        topic,
        subtopics,
        analysisMode: pages.length ? 'local_headings' : 'manual',
        generationMode: catalog && subtopics.length >= MIN_SUBTOPICS
            ? 'local_curated'
            : null,
        analysisWarnings,
        sourceContext: pdfContext
            ? buildDerivedSourceContext(pdfContext, subtopics)
            : buildSourceContext({
                pages,
                subtopics,
                indexEntries,
                headings
            }),
        documentStructure: {
            indexEntries,
            headings,
            estimatedLanguage: estimateLanguage(pages),
            pageCount: pdfContext?.pageCount || pages.length
        }
    };
}

function normalizeAnalysis(payload, fallback) {
    const topic = cleanText(payload?.topic, 300);
    const subtopics = uniqueSubtopics(payload?.subtopics);
    if (topic.length < 3 || topic.length > 180 ||
        INSTITUTION_PATTERN.test(topic) || DATE_PATTERN.test(topic) ||
        subtopics.length < MIN_SUBTOPICS) {
        return null;
    }
    const documentTitle = cleanText(payload?.documentTitle, 160);
    return {
        ...fallback,
        documentTitle: documentTitle || fallback.documentTitle,
        topic,
        subtopics,
        analysisMode: 'gemini',
        generationMode: 'gemini',
        analysisWarnings: []
    };
}

function formatSourceContext(sourceContext) {
    return sourceContext
        .slice(0, MAX_SOURCE_FRAGMENTS)
        .map(item =>
            `[Página ${item.page}${item.subtopic ? ` · ${item.subtopic}` : ''}] ${item.excerpt}`
        )
        .join('\n\n');
}

export async function analyzeDiagnosticSource(
    input,
    generator = generateWithGemini
) {
    const localAnalysis = createLocalAnalysis(input, null);
    const structure = localAnalysis.documentStructure;
    const request = [
        'Analiza la estructura de un documento educativo y devuelve exclusivamente JSON válido.',
        `Título candidato: ${localAnalysis.documentTitle || '(no identificado)'}`,
        `Tema escrito por el estudiante: ${cleanText(input.topic, 300) || '(no indicado)'}`,
        `Idioma estimado: ${structure.estimatedLanguage}`,
        `Índice detectado: ${JSON.stringify(structure.indexEntries)}`,
        `Encabezados candidatos: ${JSON.stringify(structure.headings)}`,
        localAnalysis.sourceContext.length
            ? `Fragmentos representativos y limitados:\n${formatSourceContext(localAnalysis.sourceContext)}`
            : '',
        'Devuelve un tema educativo normalizado y entre dos y cuatro subtemas específicos.',
        'Formato: {"documentTitle":"título textual","topic":"tema educativo","subtopics":[{"name":"subtema"}]}.'
    ].filter(Boolean).join('\n\n');

    const result = await generator({
        message: request,
        systemPrompt: [
            'Eres un analista curricular.',
            'Distingue el título bibliográfico del tema educativo normalizado.',
            'No incluyas autores, fechas ni instituciones en el tema.',
            'No incluyas markdown ni explicaciones fuera del JSON.',
            'No inventes detalles ajenos a los encabezados y fragmentos proporcionados.'
        ].join(' '),
        history: [],
        temperature: 0.15,
        maxOutputTokens: 640
    });

    if (result.mode !== 'gemini') {
        return createLocalAnalysis(input, result.reason);
    }
    return normalizeAnalysis(parseJsonObject(result.text), localAnalysis)
        || createLocalAnalysis(input, 'invalid_ai_response');
}

function normalizeSourceContext(values) {
    if (!Array.isArray(values)) return [];
    return values.slice(0, MAX_SOURCE_FRAGMENTS)
        .map(value => {
            const page = Number(value?.page);
            const excerpt = cleanText(value?.excerpt, MAX_FRAGMENT_LENGTH);
            const subtopic = cleanText(value?.subtopic, 120);
            if (!Number.isInteger(page) || page < 1 || !excerpt) return null;
            return { page, excerpt, subtopic: subtopic || null };
        })
        .filter(Boolean);
}

function matchingEvidence(sourceContext, subtopic) {
    const normalizedName = normalizeForMatch(subtopic.name);
    return sourceContext.find(item => {
        const normalizedSubtopic = normalizeForMatch(item.subtopic || '');
        if (!normalizedSubtopic) return false;
        return normalizedSubtopic.includes(normalizedName) ||
            normalizedName.includes(normalizedSubtopic);
    });
}

function createCuratedQuestions(topic, subtopics, sourceContext) {
    const catalog = findLocalCatalog(topic);
    if (!catalog) return null;
    return catalog.questions.map((question, index) => {
        const subtopic = subtopics[index % subtopics.length];
        const evidence = matchingEvidence(sourceContext, subtopic);
        return {
            subtopicConceptId: subtopic.conceptId,
            subtopicName: subtopic.name,
            ...question,
            sourcePage: evidence?.page || null,
            evidence: evidence?.excerpt || null
        };
    });
}

function normalizeQuestions(payload, subtopics, sourceContext) {
    const allowedConceptIds = new Set(subtopics.map(item => item.conceptId));
    const questions = Array.isArray(payload?.questions) ? payload.questions : [];
    if (questions.length !== QUESTION_COUNT) return null;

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

        if (!text || options.length !== 4 || options.some(option => !option) ||
            !Number.isInteger(correctIndex) || correctIndex < 0 ||
            correctIndex >= options.length ||
            !allowedConceptIds.has(subtopic.conceptId)) {
            return null;
        }

        const requestedPage = Number(question?.sourcePage);
        const fallbackEvidence = matchingEvidence(sourceContext, subtopic);
        return {
            subtopicConceptId: subtopic.conceptId,
            subtopicName: subtopic.name,
            text,
            options,
            correctIndex,
            sourcePage: Number.isInteger(requestedPage) && requestedPage > 0
                ? requestedPage
                : fallbackEvidence?.page || null,
            evidence: cleanText(question?.evidence, 360) ||
                fallbackEvidence?.excerpt || null
        };
    });

    return normalized.some(question => !question) ? null : normalized;
}

export async function generateDiagnosticQuestions(
    { topic, subtopics, sourceContext },
    generator = generateWithGemini
) {
    const normalizedSubtopics = uniqueSubtopics(subtopics);
    if (normalizedSubtopics.length < MIN_SUBTOPICS) {
        throw new Error('Se requieren entre dos y cuatro subtemas confirmados.');
    }

    const normalizedContext = normalizeSourceContext(sourceContext);
    const request = [
        `Tema: ${cleanText(topic, 300)}`,
        `Subtemas confirmados: ${JSON.stringify(normalizedSubtopics)}`,
        normalizedContext.length
            ? `Evidencia paginada del PDF:\n${formatSourceContext(normalizedContext)}`
            : '',
        'Genera exactamente cuatro preguntas diagnósticas de opción múltiple.',
        'Cada pregunta debe tener cuatro opciones y una sola correcta.',
        'Distribuye las preguntas entre los subtemas confirmados.',
        'Fundamenta cada pregunta en la evidencia cuando exista.',
        'Devuelve exclusivamente JSON válido con este formato:',
        '{"questions":[{"subtopicConceptId":"id","text":"pregunta","options":["a","b","c","d"],"correctIndex":0,"sourcePage":1,"evidence":"fragmento breve"}]}'
    ].filter(Boolean).join('\n\n');

    const result = await generator({
        message: request,
        systemPrompt: [
            'Eres un diseñador de evaluación diagnóstica.',
            'No incluyas markdown, retroalimentación ni explicaciones.',
            'Las preguntas deben evaluar conocimiento académico específico.',
            'No preguntes por estrategias de estudio ni por la aplicación.',
            'No reveles las respuestas correctas fuera del campo correctIndex.'
        ].join(' '),
        history: [],
        temperature: 0.2,
        maxOutputTokens: 1400
    });

    if (result.mode === 'gemini') {
        const questions = normalizeQuestions(
            parseJsonObject(result.text),
            normalizedSubtopics,
            normalizedContext
        );
        const coveredConceptIds = questions
            ? new Set(questions.map(question => question.subtopicConceptId))
            : new Set();
        const coversAllSubtopics = normalizedSubtopics.every(
            subtopic => coveredConceptIds.has(subtopic.conceptId)
        );

        if (questions && coversAllSubtopics) {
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
    const curatedQuestions = createCuratedQuestions(
        topic,
        normalizedSubtopics,
        normalizedContext
    );
    if (!curatedQuestions) {
        throw new DiagnosticGenerationUnavailableError(generationReason);
    }
    return {
        questions: curatedQuestions,
        generationMode: 'local_curated',
        generationReason
    };
}

export function normalizeConfirmedSubtopics(values) {
    return uniqueSubtopics(values);
}

export const DIAGNOSTIC_QUESTION_COUNT = QUESTION_COUNT;
