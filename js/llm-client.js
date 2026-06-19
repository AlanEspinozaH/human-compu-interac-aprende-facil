// ============================================
// LLM Client - Comunicación con la API propia
// ============================================

export class LLMClient {
    constructor(apiBaseUrl = 'http://localhost:3001/api') {
        this.apiBaseUrl = apiBaseUrl.replace(/\/$/, '');
        this.conversationHistory = [];
        this.temperature = 0.5;
        this.lastMode = 'unknown';
    }

    async requestGeneration({
        message,
        systemPrompt = '',
        history = [],
        temperature = this.temperature,
        maxOutputTokens = 512
    }) {
        const response = await fetch(`${this.apiBaseUrl}/ai/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message,
                systemPrompt,
                history,
                temperature,
                maxOutputTokens
            })
        });

        let payload = null;
        try {
            payload = await response.json();
        } catch {
            payload = null;
        }

        if (!response.ok || !payload?.ok || typeof payload.text !== 'string') {
            throw new Error(
                payload?.error || 'No se pudo obtener una respuesta del backend.'
            );
        }

        this.lastMode = payload.mode === 'gemini' ? 'gemini' : 'local';
        return payload.text;
    }

    async chat(message, systemPrompt, temperature = null) {
        const reply = await this.requestGeneration({
            message,
            systemPrompt,
            history: this.conversationHistory,
            temperature: temperature ?? this.temperature,
            maxOutputTokens: 512
        });

        this.conversationHistory.push(
            { role: 'user', text: message },
            { role: 'model', text: reply }
        );

        if (this.conversationHistory.length > 20) {
            this.conversationHistory = this.conversationHistory.slice(-20);
        }

        return reply;
    }

    async chatOneShot(message, systemPrompt, temperature = 0.5) {
        return this.requestGeneration({
            message,
            systemPrompt,
            temperature,
            maxOutputTokens: 256
        });
    }

    clearHistory() {
        this.conversationHistory = [];
    }

    setTemperature(value) {
        this.temperature = Math.max(0, Math.min(2, Number(value)));
    }

    getHistory() {
        return this.conversationHistory.map(item => ({ ...item }));
    }

    getLastMode() {
        return this.lastMode;
    }
}
