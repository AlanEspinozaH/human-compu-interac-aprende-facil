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

function mapCompletedReview(rows) {
    return rows.map(row => {
        const answer = parseJson(row.answer_json, {});
        const privateAnswer = parseJson(row.correct_answer_json, {});
        const selectedFeedback = privateAnswer.optionExplanations?.find(
            item => item.optionId === answer.selectedOptionId
        ) || {};
        const outcome = row.is_correct === 1 ? 'correct' : 'needs_review';

        return {
            questionId: row.id,
            position: row.position,
            subtopicId: row.subtopic_id,
            conceptId: row.concept_id,
            subtopicName: row.subtopic_name,
            questionText: row.question_text,
            selectedOptionId: answer.selectedOptionId,
            selectedOptionText: answer.selectedText,
            outcome,
            feedback: selectedFeedback.explanation ||
                'La respuesta fue registrada y corregida en el backend.',
            ...(outcome === 'needs_review'
                ? {
                    confusion: selectedFeedback.misconception ||
                        selectedFeedback.explanation ||
                        'La alternativa seleccionada refleja una confusión que conviene revisar.'
                }
                : {}),
            reported: Boolean(row.report_id)
        };
    });
}

function buildResult(attempt, review) {
    const correctCount = review.filter(
        item => item.outcome === 'correct'
    ).length;
    const bySubtopic = new Map();
    for (const item of review) {
        const values = bySubtopic.get(item.subtopicId) || [];
        values.push(item);
        bySubtopic.set(item.subtopicId, values);
    }
    const strengths = [...bySubtopic.values()]
        .filter(items => items.every(item => item.outcome === 'correct'))
        .map(items => ({
            subtopicId: items[0].subtopicId,
            conceptId: items[0].conceptId,
            name: items[0].subtopicName
        }));
    const affected = new Map();

    for (const item of review.filter(
        candidate => candidate.outcome === 'needs_review'
    )) {
        if (!affected.has(item.subtopicId)) {
            affected.set(item.subtopicId, {
                subtopicId: item.subtopicId,
                conceptId: item.conceptId,
                name: item.subtopicName,
                confusions: []
            });
        }
        affected.get(item.subtopicId).confusions.push({
            questionId: item.questionId,
            selectedOptionId: item.selectedOptionId,
            selectedOptionText: item.selectedOptionText,
            description: item.confusion
        });
    }

    return {
        correctCount,
        score: Number(attempt.score || 0),
        passed: Boolean(attempt.passed),
        failureCount: Number(attempt.failure_count || 0),
        supportRecommended: Number(attempt.failure_count || 0) >= 3 &&
            !attempt.passed,
        strengths,
        affectedConcepts: [...affected.values()],
        questionReview: review
    };
}

function isUniqueConstraint(error) {
    return String(error?.code || '').startsWith('SQLITE_CONSTRAINT');
}

export function createAssessmentRepository(database) {
    const getSessionState = database.prepare(`
        SELECT id, status, consecutive_assessment_failures
        FROM learning_sessions
        WHERE id = ?
    `);

    const getAssessmentStage = database.prepare(`
        SELECT status, progress_json
        FROM stage_progress
        WHERE session_id = ? AND stage_id = 'assessment'
    `);

    const getLatestAttempt = database.prepare(`
        SELECT
            attempt.*,
            attempt.failure_streak AS failure_count
        FROM assessment_attempts attempt
        JOIN learning_sessions session ON session.id = attempt.session_id
        WHERE attempt.session_id = ? AND attempt.attempt_type = 'assessment'
        ORDER BY attempt.attempt_number DESC
        LIMIT 1
    `);

    const getAttemptById = database.prepare(`
        SELECT
            attempt.*,
            attempt.failure_streak AS failure_count
        FROM assessment_attempts attempt
        JOIN learning_sessions session ON session.id = attempt.session_id
        WHERE attempt.id = ?
            AND attempt.session_id = ?
            AND attempt.attempt_type = 'assessment'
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

    const getCompletedQuestions = database.prepare(`
        SELECT
            question.id,
            question.subtopic_id,
            subtopic.concept_id,
            subtopic.name AS subtopic_name,
            question.position,
            question.question_text,
            question.options_json,
            question.correct_answer_json,
            answer.answer_json,
            answer.is_correct,
            report.id AS report_id
        FROM assessment_questions question
        JOIN assessment_attempts attempt ON attempt.id = question.attempt_id
        JOIN assessment_answers answer ON answer.question_id = question.id
        LEFT JOIN subtopic_mastery subtopic
            ON subtopic.id = question.subtopic_id
        LEFT JOIN question_reports report
            ON report.question_id = question.id
                AND report.attempt_id = attempt.id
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

    const getSubtopicResults = database.prepare(`
        SELECT
            subtopic.id,
            COUNT(question.id) AS question_count,
            SUM(CASE WHEN answer.is_correct = 1 THEN 1 ELSE 0 END)
                AS correct_count
        FROM assessment_questions question
        JOIN assessment_answers answer ON answer.question_id = question.id
        JOIN subtopic_mastery subtopic ON subtopic.id = question.subtopic_id
        WHERE question.attempt_id = ?
        GROUP BY subtopic.id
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
            failure_streak = ?,
            completed_at = COALESCE(completed_at, CURRENT_TIMESTAMP)
        WHERE id = ? AND completed_at IS NULL
    `);

    const updateSessionResult = database.prepare(`
        UPDATE learning_sessions
        SET status = ?,
            consecutive_assessment_failures = ?,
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

    const reopenReinforcementStage = database.prepare(`
        UPDATE stage_progress
        SET status = 'available',
            completed_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE session_id = ? AND stage_id = 'reinforcement'
    `);

    const updateSubtopicResult = database.prepare(`
        UPDATE subtopic_mastery
        SET mastery_score = ?,
            classification = ?,
            active = ?,
            source_stage = 'assessment',
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `);

    const getReportByRequest = database.prepare(`
        SELECT id, question_id, created_at
        FROM question_reports
        WHERE session_id = ? AND request_id = ?
    `);

    const getReportableAnswer = database.prepare(`
        SELECT answer.answer_json, attempt.completed_at
        FROM assessment_answers answer
        JOIN assessment_questions question ON question.id = answer.question_id
        JOIN assessment_attempts attempt ON attempt.id = question.attempt_id
        WHERE question.id = ?
            AND attempt.id = ?
            AND attempt.session_id = ?
            AND attempt.attempt_type = 'assessment'
    `);

    const insertReport = database.prepare(`
        INSERT INTO question_reports (
            id,
            session_id,
            attempt_id,
            question_id,
            selected_option_id,
            comment,
            request_id
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const getLatestFailedAttempt = database.prepare(`
        SELECT id
        FROM assessment_attempts
        WHERE session_id = ?
            AND attempt_type = 'assessment'
            AND passed = 0
            AND completed_at IS NOT NULL
        ORDER BY attempt_number DESC
        LIMIT 1
    `);

    const transitionSession = database.prepare(`
        UPDATE learning_sessions
        SET status = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = ?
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
            const review = mapCompletedReview(
                getCompletedQuestions.all(attempt.id)
            );
            publicAttempt.result = buildResult(attempt, review);
        }
        return publicAttempt;
    }

    function getBySession(sessionId) {
        const attempt = getLatestAttempt.get(sessionId);
        if (!attempt) return null;
        return getPublicAttemptById(attempt.id, sessionId);
    }

    function getReviewContext(attemptId, sessionId) {
        const attempt = getAttemptById.get(attemptId, sessionId);
        if (!attempt?.completed_at || attempt.passed) return null;
        const review = mapCompletedReview(getCompletedQuestions.all(attempt.id));
        return {
            attemptId: attempt.id,
            attemptNumber: attempt.attempt_number,
            affectedConcepts: buildResult(attempt, review).affectedConcepts
        };
    }

    const createAttemptTransaction = database.transaction((input) => {
        const session = getSessionState.get(input.sessionId);
        if (!session) return null;
        const existing = getLatestAttempt.get(input.sessionId);
        if (existing && !existing.completed_at) return false;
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

        updateSessionResult.run(
            'assessment_in_progress',
            Number(session.consecutive_assessment_failures || 0),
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
        const failureCount = passed
            ? 0
            : Number(session.consecutive_assessment_failures || 0) + 1;
        const nextStatus = passed
            ? 'completed'
            : failureCount >= 3
                ? 'support_recommended'
                : 'reinforcement_required';

        updateAttemptResult.run(
            score,
            passed ? 1 : 0,
            failureCount,
            input.attemptId
        );
        for (const result of getSubtopicResults.all(input.attemptId)) {
            const questionCount = Number(result.question_count || 0);
            const subtopicCorrect = Number(result.correct_count || 0);
            const masteryScore = questionCount
                ? subtopicCorrect / questionCount
                : 0;
            const classification = masteryScore === 1
                ? 'strength'
                : 'weakness';
            updateSubtopicResult.run(
                masteryScore,
                classification,
                classification === 'weakness' ? 1 : 0,
                result.id
            );
        }
        updateAssessmentStage.run(
            'completed',
            JSON.stringify({
                ...progress,
                answeredCount: ASSESSMENT_QUESTION_COUNT,
                result: { correctCount, score, passed, failureCount }
            }),
            'completed',
            input.sessionId
        );
        if (!passed && failureCount < 3) {
            reopenReinforcementStage.run(input.sessionId);
        }
        updateSessionResult.run(
            nextStatus,
            failureCount,
            nextStatus,
            input.sessionId
        );
        return true;
    });

    const reportTransaction = database.transaction((input) => {
        const existing = getReportByRequest.get(
            input.sessionId,
            input.requestId
        );
        if (existing) return { created: false, report: existing };
        const stored = getReportableAnswer.get(
            input.questionId,
            input.attemptId,
            input.sessionId
        );
        if (!stored?.completed_at) {
            throw new Error('La pregunta sólo puede reportarse al finalizar el intento.');
        }
        const answer = parseJson(stored.answer_json, {});
        if (answer.selectedOptionId !== input.selectedOptionId) {
            throw new Error('La alternativa reportada no coincide con la respuesta guardada.');
        }
        const id = randomUUID();
        insertReport.run(
            id,
            input.sessionId,
            input.attemptId,
            input.questionId,
            input.selectedOptionId,
            input.comment || null,
            input.requestId
        );
        return {
            created: true,
            report: getReportByRequest.get(input.sessionId, input.requestId)
        };
    });

    const supportTransitionTransaction = database.transaction((sessionId, action) => {
        const session = getSessionState.get(sessionId);
        if (!session) return null;
        const transitions = {
            pause: ['support_recommended', 'paused'],
            resume: ['paused', 'support_recommended'],
            retry: ['support_recommended', 'reinforcement_required']
        };
        const transition = transitions[action];
        if (!transition || session.status !== transition[0]) {
            throw new Error('La transición de soporte no es válida.');
        }
        const updated = transitionSession.run(
            transition[1],
            sessionId,
            transition[0]
        );
        if (updated.changes !== 1) {
            throw new Error('No se pudo actualizar el estado de soporte.');
        }
        if (action === 'retry') reopenReinforcementStage.run(sessionId);
        return {
            attemptId: getLatestFailedAttempt.get(sessionId)?.id || null,
            status: transition[1]
        };
    });

    return {
        getBySession,
        getReviewContext,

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
        },

        reportQuestion(input) {
            try {
                const result = reportTransaction(input);
                return {
                    ...result,
                    assessment: getPublicAttemptById(
                        input.attemptId,
                        input.sessionId
                    )
                };
            } catch (error) {
                if (!isUniqueConstraint(error)) throw error;
                const report = getReportByRequest.get(
                    input.sessionId,
                    input.requestId
                );
                if (!report) throw error;
                return {
                    created: false,
                    report,
                    assessment: getPublicAttemptById(
                        input.attemptId,
                        input.sessionId
                    )
                };
            }
        },

        transitionSupport(sessionId, action) {
            return supportTransitionTransaction(sessionId, action);
        }
    };
}

export { ASSESSMENT_QUESTION_COUNT };
