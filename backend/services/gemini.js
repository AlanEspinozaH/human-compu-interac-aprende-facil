const GEMINI_API_ROOT =
    'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = 'gemini-2.5-flash-lite';
const REQUEST_TIMEOUT_MS = 45000;

function createLocalFallback(message) {
    const normalized = message.toLowerCase();

    if (normalized.includes('resumen')) {
        return 'Modo local: identifica la idea central, enumera los conceptos clave y formula una recomendación breve de estudio.';
    }

    if (normalized.includes('flashcard')) {
        return 'Modo local: convierte cada concepto importante en una pregunta breve y una respuesta concreta para repasarlo.';
    }

    return 'Modo local de demostración: revisa la descripción de la etapa seleccionada y formula una pregunta concreta sobre el tema que deseas aprender.';
}

function extractText(payload) {
    return payload?.candidates?.[0]?.content?.parts
        ?.map(part => part?.text || '')
        .join('')
        .trim();
}

export function isGeminiConfigured() {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export async function generateWithGemini({
    message,
    systemPrompt = '',
    history= [],
    temperature= 0.2,
    maxOutputTokens= 2048,
    responseMimeType
}) {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;

    if (!apiKey) {
        return {
            mode: 'local',
            text: createLocalFallback(message),
            reason: 'not_configured'
        };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const response = await fetch(
            `${GEMINI_API_ROOT}/${encodeURIComponent(model)}:generateContent`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': apiKey
                },
                body: JSON.stringify({
                    systemInstruction: systemPrompt
                        ? { parts: [{ text: systemPrompt }] }
                        : undefined,
                    contents: [
                        ...history.map(item => ({
                            role: item.role,
                            parts: [{ text: item.text }]
                        })),
                        {
                            role: 'user',
                            parts: [{ text: message }]
                        }
                    ],
                    generationConfig: {
                        temperature,
                        maxOutputTokens,
                        topP: 0.9,
                        ...(responseMimeType ? { responseMimeType } : {})
                    }
                }),
                signal: controller.signal
            }
        );

        if (!response.ok) {
            const providerErrorBody = await response
                .text()
                .catch(() => '');

            console.warn('Gemini rechazó la solicitud.', {
                status: response.status,
                body: providerErrorBody.slice(0, 500)
            });

            return {
                mode: 'local',
                text: createLocalFallback(message),
                reason: 'provider_error'
            };
        }

        const payload = await response.json();
        const text = extractText(payload);

        if (!text) {
            console.warn('Gemini devolvió una respuesta sin texto.');
            return {
                mode: 'local',
                text: createLocalFallback(message),
                reason: 'empty_response'
            };
        }

        return {
            mode: 'gemini',
            text
        };
    } catch (error) {
        console.warn('Gemini no disponible; se usará fallback local.', {
            reason: error.name === 'AbortError' ? 'timeout' : 'request_failed',
            message: error.message
        });

        return {
            mode: 'local',
            text: createLocalFallback(message),
            reason: error.name === 'AbortError' ? 'timeout' : 'request_failed'
        };
    } finally {
        clearTimeout(timeout);
    }
}
