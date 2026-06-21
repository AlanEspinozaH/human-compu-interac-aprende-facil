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

    async requestJson(path, options = {}) {
        const response = await fetch(`${this.apiBaseUrl}${path}`, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                ...(options.headers || {})
            }
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.ok) {
            const error = new Error(
                payload?.error || 'No se pudo completar la solicitud al backend.'
            );
            error.status = response.status;
            error.code = payload?.code || null;
            error.generationReason = payload?.generationReason || null;
            throw error;
        }
        return payload;
    }

    async getDiagnosticCapabilities(topic = '') {
        const query = new URLSearchParams({ topic }).toString();
        const payload = await this.requestJson(
            `/diagnostic/capabilities?${query}`
        );
        return payload.capabilities;
    }

    async analyzeDiagnostic({ topic, pdfContext }) {
        const requestBody = {
            topic,
            ...(pdfContext ? { pdfContext } : {})
        };
        const payload = await this.requestJson('/diagnostic/analyze', {
            method: 'POST',
            body: JSON.stringify(requestBody)
        });
        return payload.analysis;
    }

    async createSession({ studentId, topic, source }) {
        const payload = await this.requestJson('/sessions', {
            method: 'POST',
            body: JSON.stringify({ studentId, topic, source })
        });
        return payload.session;
    }

    async getSession(sessionId) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}`
        );
        return payload.session;
    }

    async updateSession(sessionId, changes) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}`,
            {
                method: 'PATCH',
                body: JSON.stringify(changes)
            }
        );
        return payload.session;
    }

    async getInitialReinforcement(sessionId) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/initial`
        );
        return payload.reinforcement;
    }

    async generateInitialReinforcement(sessionId) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/initial`,
            { method: 'POST' }
        );
        return {
            created: Boolean(payload.created),
            reinforcement: payload.reinforcement
        };
    }

    async getReinforcementActivities(sessionId) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/activities`
        );
        return {
            activities: payload.activities,
            session: payload.session
        };
    }

    async generateReinforcementActivities(sessionId) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/activities`,
            { method: 'POST' }
        );
        return {
            created: Boolean(payload.created),
            activities: payload.activities,
            session: payload.session
        };
    }

    async markReinforcementRequirement(sessionId, action) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/requirements`,
            {
                method: 'POST',
                body: JSON.stringify({ action })
            }
        );
        return {
            activities: payload.activities,
            session: payload.session
        };
    }

    async reviewFlashcard(sessionId, flashcardId, confidence, requestId) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/flashcards/${encodeURIComponent(flashcardId)}/reviews`,
            {
                method: 'POST',
                body: JSON.stringify({ confidence, requestId })
            }
        );
        return {
            created: Boolean(payload.created),
            activities: payload.activities,
            session: payload.session
        };
    }

    async answerGuidedExercise(
        sessionId,
        exerciseId,
        selectedIndex,
        requestId
    ) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/exercises/${encodeURIComponent(exerciseId)}/attempts`,
            {
                method: 'POST',
                body: JSON.stringify({ selectedIndex, requestId })
            }
        );
        return {
            created: Boolean(payload.created),
            activities: payload.activities,
            session: payload.session
        };
    }

    async getAssessment(sessionId) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/assessment`
        );
        return {
            assessment: payload.assessment,
            session: payload.session
        };
    }

    async startAssessment(sessionId) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/assessment/start`,
            { method: 'POST', body: '{}' }
        );
        return {
            created: Boolean(payload.created),
            assessment: payload.assessment,
            session: payload.session
        };
    }

    async answerAssessment(
        sessionId,
        attemptId,
        questionId,
        selectedOptionId,
        requestId
    ) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/assessment/answers`,
            {
                method: 'POST',
                body: JSON.stringify({
                    attemptId,
                    questionId,
                    selectedOptionId,
                    requestId
                })
            }
        );
        return {
            created: Boolean(payload.created),
            assessment: payload.assessment,
            delta: payload.delta,
            deltaGenerationError: payload.deltaGenerationError,
            session: payload.session
        };
    }

    async reportAssessmentQuestion(sessionId, report) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/assessment/reports`,
            {
                method: 'POST',
                body: JSON.stringify(report)
            }
        );
        return {
            created: Boolean(payload.created),
            report: payload.report,
            assessment: payload.assessment,
            session: payload.session
        };
    }

    async getDeltaReinforcement(sessionId, attemptId = null) {
        const query = attemptId
            ? `?attemptId=${encodeURIComponent(attemptId)}`
            : '';
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/delta${query}`
        );
        return { delta: payload.delta, session: payload.session };
    }

    async generateDeltaReinforcement(sessionId, attemptId) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/delta/${encodeURIComponent(attemptId)}`,
            { method: 'POST', body: '{}' }
        );
        return {
            created: Boolean(payload.created),
            delta: payload.delta,
            session: payload.session
        };
    }

    async markDeltaRequirement(sessionId, attemptId, action) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/delta/${encodeURIComponent(attemptId)}/requirements`,
            {
                method: 'POST',
                body: JSON.stringify({ action })
            }
        );
        return { delta: payload.delta, session: payload.session };
    }

    async reviewDeltaFlashcard(
        sessionId,
        attemptId,
        flashcardId,
        confidence,
        requestId
    ) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/delta/${encodeURIComponent(attemptId)}/flashcards/${encodeURIComponent(flashcardId)}/reviews`,
            {
                method: 'POST',
                body: JSON.stringify({ confidence, requestId })
            }
        );
        return {
            created: Boolean(payload.created),
            delta: payload.delta,
            session: payload.session
        };
    }

    async answerDeltaExercise(
        sessionId,
        attemptId,
        exerciseId,
        selectedIndex,
        requestId
    ) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/reinforcement/delta/${encodeURIComponent(attemptId)}/exercises/${encodeURIComponent(exerciseId)}/attempts`,
            {
                method: 'POST',
                body: JSON.stringify({ selectedIndex, requestId })
            }
        );
        return {
            created: Boolean(payload.created),
            delta: payload.delta,
            session: payload.session
        };
    }

    async transitionSupport(sessionId, action) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/support/${encodeURIComponent(action)}`,
            { method: 'POST', body: '{}' }
        );
        return {
            assessment: payload.assessment,
            delta: payload.delta,
            deltaGenerationError: payload.deltaGenerationError,
            session: payload.session
        };
    }

    async askTutor(sessionId, {
        message,
        activeNodeId,
        visibleContent,
        history
    }) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/tutor`,
            {
                method: 'POST',
                body: JSON.stringify({
                    message,
                    activeNodeId,
                    visibleContent,
                    history
                })
            }
        );
        return {
            text: payload.text,
            mode: payload.mode,
            restricted: Boolean(payload.restricted),
            context: payload.context
        };
    }

    async getLatestSession(studentId) {
        const payload = await this.requestJson(
            `/sessions/latest/${encodeURIComponent(studentId)}`
        );
        return payload.session;
    }

    async startDiagnostic(sessionId, { subtopics, sourceContext }) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/diagnostic/start`,
            {
                method: 'POST',
                body: JSON.stringify({ subtopics, sourceContext })
            }
        );
        return payload.session;
    }

    async answerDiagnostic(sessionId, answer) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/diagnostic/answers`,
            {
                method: 'POST',
                body: JSON.stringify(answer)
            }
        );
        return payload.session;
    }

    async resetSessionProgress(sessionId) {
        const payload = await this.requestJson(
            `/sessions/${encodeURIComponent(sessionId)}/progress`,
            { method: 'DELETE' }
        );
        return payload.session;
    }

    async requestGeneration({
        message,
        systemPrompt = '',
        history = [],
        temperature = this.temperature,
        maxOutputTokens = 512
    }) {
        const payload = await this.requestJson('/ai/generate', {
            method: 'POST',
            body: JSON.stringify({
                message,
                systemPrompt,
                history,
                temperature,
                maxOutputTokens
            })
        });

        if (typeof payload.text !== 'string') {
            throw new Error('El backend no devolvió texto generado.');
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
