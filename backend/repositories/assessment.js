import { randomUUID } from 'crypto';

const ASSESSMENT_QUESTION_COUNT = 5;

function parseJson(value, fallback) {
    try {
        return JSON.parse(value);
    } catch {
        return fallback;
    }
}

function mapCurrentQuestion(row) {
    if (!row) return null;
    return {
        id: row.id,
        position: row.position,
        subtopicId: row.subtopic_id,
        subtopicName: row.subtopic_name,
        text: row.question_text,
        options: parseJson(row.options_json, [])
    };
}

export function createAssessmentRepository(database) {
    const getSessionState = database.prepare(`
        SELECT id, status
        FROM learning_sessions
        WHERE id = ?
    `);

    const getAssessmentStage = database.prepare(`
        SELECT status, progress_json
        FROM stage_progress
        WHERE session_id = ? AND stage_id = 'assessment'
    `);

    const getLatestAttempt = database.prepare(`
        SELECT *
        FROM assessment_attempts
        WHERE session_id = ? AND attempt_type = 'assessment'
        ORDER BY attempt_number DESC
        LIMIT 1
    `);

    const getAttemptById = database.prepare(`
        SELECT *
        FROM assessment_attempts
        WHERE id = ? AND session_id = ? AND attempt_type = 'assessment'
    `);

    const getNextAttemptNumber = database.prepare(`
        SELECT COALESCE(MAX(attempt_number), 0) + 1 AS attempt_number
        FROM assessment_attempts
        WHERE session_id = ? AND attempt_type = 'assessment'
    `);

    const getAttemptQuestions = database.prepare(`
        SELECT
            question.id,
            question.subtopic_id,
            subtopic.name AS subtopic_name,
            question.position,
            question.question_text,
            question.options_json,
            answer.id AS answer_id
        FROM assessment_questions question
        JOIN assessment_attempts attempt ON attempt.id = question.attempt_id
        LEFT JOIN subtopic_mastery subtopic
            ON subtopic.id = question.subtopic_id
        LEFT JOIN assessment_answers answer
            ON answer.question_id = question.id
        WHERE attempt.id = ? AND attempt.attempt_type = 'assessment'
        ORDER BY question.position
    `);

    const getQuestionForAnswer = database.prepare(`
        SELECT
            question.id,
            question.options_json,
            question.correct_answer_json
        FROM assessment_questions question
        JOIN assessment_attempts attempt ON attempt.id = question.attempt_id
        WHERE question.id = ?
            AND attempt.id = ?
            AND attempt.session_id = ?
            AND attempt.attempt_type = 'assessment'
    `);

    const getExistingAnswer = database.prepare(`
        SELECT answer.answer_json
        FROM assessment_answers answer
        JOIN assessment_questions question ON question.id = answer.question_id
        JOIN assessment_attempts attempt ON attempt.id = question.attempt_id
        WHERE question.id = ?
            AND attempt.id = ?
            AND attempt.session_id = ?
            AND attempt.attempt_type = 'assessment'
    `);

    const getNextUnansweredQuestion = database.prepare(`
        SELECT question.id
        FROM assessment_questions question
        LEFT JOIN assessment_answers answer
            ON answer.question_id = question.id
        WHERE question.attempt_id = ? AND answer.id IS NULL
        ORDER BY question.position
        LIMIT 1
    `);

    const countAnswers = database.prepare(`
        SELECT
            COUNT(answer.id) AS answered_count,
            COALESCE(SUM(CASE WHEN answer.is_correct = 1 THEN 1 ELSE 0 END), 0)
                AS correct_count
        FROM assessment_questions question
        LEFT JOIN assessment_answers answer
            ON answer.question_id = question.id
        WHERE question.attempt_id = ?
    `);

    const insertAttempt = database.prepare(`
        INSERT INTO assessment_attempts (
            id, session_id, attempt_type, attempt_number
        )
        VALUES (?, ?, 'assessment', ?)
    `);

    const insertQuestion = database.prepare(`
        INSERT INTO assessment_questions (
            id,
            attempt_id,
            subtopic_id,
            position,
            question_type,
            question_text,
            options_json,
            correct_answer_json
        )
        VALUES (?, ?, ?, ?, 'multiple_choice', ?, ?, ?)
    `);

    const insertAnswer = database.prepare(`
        INSERT INTO assessment_answers (
            id, question_id, answer_json, is_correct
        )
        VALUES (?, ?, ?, ?)
    `);

    const updateAttemptResult = database.prepare(`
        UPDATE assessment_attempts
        SET score = ?,
            passed = ?,
            completed_at = COALESCE(completed_at, CURRENT_TIMESTAMP)
        WHERE id = ? AND completed_at IS NULL
    `);

    const updateSessionStatus = database.prepare(`
        UPDATE learning_sessions
        SET status = ?,
            completed_at = CASE
                WHEN ? = 'completed' THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
                ELSE NULL
            END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `);

    const updateAssessmentStage = database.prepare(`
        UPDATE stage_progress
        SET status = ?,
            progress_json = ?,
            started_at = COALESCE(started_at, CURRENT_TIMESTAMP),
            completed_at = CASE
                WHEN ? = 'completed' THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
                ELSE NULL
            END,
            updated_at = CURRENT_TIMESTAMP
        WHERE session_id = ? AND stage_id = 'assessment'
    `);

    function getPublicAttemptById(attemptId, sessionId) {
        const attempt = getAttemptById.get(attemptId, sessionId);
        if (!attempt) return null;
        const questions = getAttemptQuestions.all(attempt.id);
        const answeredCount = questions.filter(row => row.answer_id).length;
        const completed = Boolean(attempt.completed_at);
        const currentQuestion = completed
            ? null
            : mapCurrentQuestion(
                questions.find(row => !row.answer_id) || null
            );
        const publicAttempt = {
            attemptId: attempt.id,
            attemptNumber: attempt.attempt_number,
            totalQuestions: ASSESSMENT_QUESTION_COUNT,
            answeredCount,
            completed,
            currentQuestion
        };
        if (completed) {
            const correctCount = Math.round(Number(attempt.score || 0) / 20);
            publicAttempt.result = {
                correctCount,
                score: Number(attempt.score || 0),
                passed: Boolean(attempt.passed)
            };
        }
        return publicAttempt;
    }

    function getBySession(sessionId) {
        const attempt = getLatestAttempt.get(sessionId);
        if (!attempt) return null;
        return getPublicAttemptById(attempt.id, sessionId);
    }

    const createAttemptTransaction = database.transaction((input) => {
        const session = getSessionState.get(input.sessionId);
        if (!session) return null;
        const existing = getLatestAttempt.get(input.sessionId);
        if (existing) return false;
        if (session.status !== 'assessment_available') {
            throw new Error(
                'Demuestra sólo puede iniciarse después de completar Refuerza.'
            );
        }
        if (input.questions.length !== ASSESSMENT_QUESTION_COUNT) {
            throw new Error('Demuestra requiere exactamente cinco preguntas.');
        }

        const attemptId = randomUUID();
        const attemptNumber = Number(
            getNextAttemptNumber.get(input.sessionId).attempt_number
        );
        insertAttempt.run(attemptId, input.sessionId, attemptNumber);
        input.questions.forEach((question, index) => {
            insertQuestion.run(
                randomUUID(),
                attemptId,
                question.subtopicId,
                index + 1,
                question.text,
                JSON.stringify(question.options.map(option => ({
                    id: option.id,
                    text: option.text
                }))),
                JSON.stringify({
                    correctOptionId: question.options.find(
                        option => option.isCorrect
                    ).id,
                    optionExplanations: question.options.map(option => ({
                        optionId: option.id,
                        isCorrect: option.isCorrect,
                        explanation: option.explanation,
                        misconception: option.misconception
                    }))
                })
            );
        });

        updateSessionStatus.run(
            'assessment_in_progress',
            'assessment_in_progress',
            input.sessionId
        );
        updateAssessmentStage.run(
            'in_progress',
            JSON.stringify({
                attemptId,
                totalQuestions: ASSESSMENT_QUESTION_COUNT,
                answeredCount: 0,
                generationMode: input.generationMode,
                ...(input.generationReason
                    ? { generationReason: input.generationReason }
                    : {})
            }),
            'in_progress',
            input.sessionId
        );
        return attemptId;
    });

    const answerTransaction = database.transaction((input) => {
        const existingAnswer = getExistingAnswer.get(
            input.questionId,
            input.attemptId,
            input.sessionId
        );
        if (existingAnswer) {
            const stored = parseJson(existingAnswer.answer_json, {});
            if (stored.requestId === input.requestId &&
                stored.selectedOptionId === input.selectedOptionId) {
                return false;
            }
            throw new Error('Esta pregunta ya fue respondida.');
        }

        const session = getSessionState.get(input.sessionId);
        if (!session) return null;
        if (session.status !== 'assessment_in_progress') {
            throw new Error('Demuestra no admite más respuestas.');
        }
        const attempt = getAttemptById.get(input.attemptId, input.sessionId);
        if (!attempt || attempt.completed_at) {
            throw new Error('Intento de Demuestra no disponible.');
        }
        const nextQuestion = getNextUnansweredQuestion.get(input.attemptId);
        if (!nextQuestion || nextQuestion.id !== input.questionId) {
            throw new Error('Las preguntas deben responderse en orden.');
        }

        const question = getQuestionForAnswer.get(
            input.questionId,
            input.attemptId,
            input.sessionId
        );
        if (!question) throw new Error('Pregunta no encontrada.');
        const options = parseJson(question.options_json, []);
        const selected = options.find(
            option => option.id === input.selectedOptionId
        );
        if (!selected) throw new Error('La alternativa seleccionada no es válida.');
        const privateAnswer = parseJson(question.correct_answer_json, {});
        const isCorrect = input.selectedOptionId ===
            privateAnswer.correctOptionId;
        insertAnswer.run(
            randomUUID(),
            input.questionId,
            JSON.stringify({
                selectedOptionId: input.selectedOptionId,
                selectedText: selected.text,
                requestId: input.requestId
            }),
            isCorrect ? 1 : 0
        );

        const counts = countAnswers.get(input.attemptId);
        const answeredCount = Number(counts.answered_count);
        const correctCount = Number(counts.correct_count);
        const stage = getAssessmentStage.get(input.sessionId);
        const progress = parseJson(stage?.progress_json, {});
        if (answeredCount < ASSESSMENT_QUESTION_COUNT) {
            updateAssessmentStage.run(
                'in_progress',
                JSON.stringify({ ...progress, answeredCount }),
                'in_progress',
                input.sessionId
            );
            return true;
        }

        const score = correctCount * 20;
        const passed = correctCount >= 4;
        updateAttemptResult.run(score, passed ? 1 : 0, input.attemptId);
        updateAssessmentStage.run(
            'completed',
            JSON.stringify({
                ...progress,
                answeredCount: ASSESSMENT_QUESTION_COUNT,
                result: { correctCount, score, passed }
            }),
            'completed',
            input.sessionId
        );
        const nextStatus = passed ? 'completed' : 'reinforcement_required';
        updateSessionStatus.run(nextStatus, nextStatus, input.sessionId);
        return true;
    });

    return {
        getBySession,

        createAttempt(input) {
            const result = createAttemptTransaction(input);
            if (result === null) return null;
            return {
                created: Boolean(result),
                assessment: getBySession(input.sessionId)
            };
        },

        answer(input) {
            const created = answerTransaction(input);
            if (created === null) return null;
            return {
                created,
                assessment: getPublicAttemptById(
                    input.attemptId,
                    input.sessionId
                )
            };
        }
    };
}

export { ASSESSMENT_QUESTION_COUNT };
