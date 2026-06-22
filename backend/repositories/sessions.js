import { randomUUID } from 'crypto';

const STAGE_ORDER_SQL = `
    CASE stage_id
        WHEN 'diagnostic' THEN 1
        WHEN 'reinforcement' THEN 2
        WHEN 'assessment' THEN 3
    END
`;

function parseJson(value, fallback) {
    try {
        return JSON.parse(value);
    } catch {
        return fallback;
    }
}

function mapSession(row) {
    if (!row) return null;

    return {
        id: row.id,
        studentId: row.student_id,
        topic: row.topic,
        status: row.status,
        consecutiveAssessmentFailures: row.consecutive_assessment_failures,
        source: row.source_type
            ? {
                type: row.source_type,
                name: row.source_name,
                size: row.source_size,
                hash: row.source_hash
            }
            : null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        completedAt: row.completed_at
    };
}

function sanitizeReinforcementProgress(progress) {
    const {
        reviewRequestIds,
        exerciseRequestIds,
        ...publicProgress
    } = progress;
    const exercises = Array.isArray(progress.practice?.exercises)
        ? progress.practice.exercises.map(exercise => {
            const {
                correctIndex,
                successFeedback,
                errorExplanation,
                attempts = [],
                ...publicExercise
            } = exercise;
            const latestAttempt = attempts.at(-1) || null;

            return {
                ...publicExercise,
                attemptCount: attempts.length,
                completed: Boolean(exercise.completed),
                canRetry: attempts.length === 1 &&
                    !latestAttempt?.isCorrect &&
                    !exercise.completed,
                latestResult: latestAttempt
                    ? {
                        isCorrect: Boolean(latestAttempt.isCorrect),
                        selectedIndex: latestAttempt.selectedIndex,
                        answeredAt: latestAttempt.answeredAt
                    }
                    : null,
                ...(latestAttempt
                    ? {
                        feedback: latestAttempt.isCorrect
                            ? successFeedback
                            : errorExplanation
                    }
                    : {})
            };
        })
        : [];

    return {
        ...publicProgress,
        ...(progress.practice
            ? {
                practice: {
                    ...progress.practice,
                    exercises
                }
            }
            : {})
    };
}

function mapStage(row) {
    const progress = parseJson(row.progress_json, {});
    return {
        id: row.stage_id,
        status: row.status,
        progress: row.stage_id === 'reinforcement'
            ? sanitizeReinforcementProgress(progress)
            : progress,
        startedAt: row.started_at,
        completedAt: row.completed_at,
        updatedAt: row.updated_at
    };
}

function mapSubtopic(row) {
    return {
        id: row.id,
        conceptId: row.concept_id,
        name: row.name,
        masteryScore: row.mastery_score,
        classification: row.classification,
        active: Boolean(row.active),
        sourceStage: row.source_stage,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

function mapDiagnosticProfile(subtopics) {
    return {
        strengths: subtopics
            .filter(item => item.classification === 'strength')
            .map(item => item.name),
        weaknesses: subtopics
            .filter(item => item.classification === 'weakness')
            .map(item => item.name),
        masteryBySubtopic: subtopics.map(item => ({
            conceptId: item.conceptId,
            name: item.name,
            masteryScore: item.masteryScore,
            classification: item.classification
        }))
    };
}

export function createSessionRepository(database) {
    const insertStudent = database.prepare(`
        INSERT OR IGNORE INTO students (id, name)
        VALUES (?, ?)
    `);

    const insertSession = database.prepare(`
        INSERT INTO learning_sessions (
            id,
            student_id,
            topic,
            status,
            source_type,
            source_name,
            source_size,
            source_hash
        )
        VALUES (?, ?, ?, 'diagnostic_pending', ?, ?, ?, ?)
    `);

    const insertStage = database.prepare(`
        INSERT INTO stage_progress (session_id, stage_id, status)
        VALUES (?, ?, ?)
    `);

    const createSessionTransaction = database.transaction((input) => {
        const sessionId = randomUUID();
        insertStudent.run(input.studentId, input.studentName || 'Estudiante');
        insertSession.run(
            sessionId,
            input.studentId,
            input.topic,
            input.source?.type || null,
            input.source?.name || null,
            input.source?.size ?? null,
            input.source?.hash || null
        );
        insertStage.run(sessionId, 'diagnostic', 'available');
        insertStage.run(sessionId, 'reinforcement', 'locked');
        insertStage.run(sessionId, 'assessment', 'locked');
        return sessionId;
    });

    const getSessionRow = database.prepare(`
        SELECT *
        FROM learning_sessions
        WHERE id = ?
    `);

    const getLatestSessionRow = database.prepare(`
        SELECT *
        FROM learning_sessions
        WHERE student_id = ?
        ORDER BY created_at DESC, rowid DESC
        LIMIT 1
    `);

    const getStages = database.prepare(`
        SELECT *
        FROM stage_progress
        WHERE session_id = ?
        ORDER BY ${STAGE_ORDER_SQL}
    `);

    const getSubtopics = database.prepare(`
        SELECT
            id,
            concept_id,
            name,
            mastery_score,
            classification,
            active,
            source_stage,
            created_at,
            updated_at
        FROM subtopic_mastery
        WHERE session_id = ?
        ORDER BY created_at, concept_id
    `);

    const getAttempts = database.prepare(`
        SELECT
            id,
            attempt_type,
            attempt_number,
            score,
            passed,
            failure_streak,
            started_at,
            completed_at
        FROM assessment_attempts
        WHERE session_id = ?
        ORDER BY started_at, attempt_number
    `);

    const getFlashcards = database.prepare(`
        SELECT
            f.id,
            f.subtopic_id,
            f.front,
            f.back,
            f.active,
            f.created_at,
            f.updated_at,
            COUNT(r.id) AS review_count,
            MAX(r.reviewed_at) AS last_reviewed_at,
            (
                SELECT latest.confidence
                FROM flashcard_reviews latest
                WHERE latest.flashcard_id = f.id
                ORDER BY latest.review_number DESC
                LIMIT 1
            ) AS latest_confidence
        FROM flashcards f
        LEFT JOIN flashcard_reviews r ON r.flashcard_id = f.id
        WHERE f.session_id = ?
        GROUP BY f.id
        ORDER BY f.created_at, f.id
    `);

    const getDiagnosticAttempt = database.prepare(`
        SELECT id, score, started_at, completed_at
        FROM assessment_attempts
        WHERE session_id = ? AND attempt_type = 'diagnostic'
        ORDER BY attempt_number DESC
        LIMIT 1
    `);

    const getDiagnosticQuestions = database.prepare(`
        SELECT
            q.id,
            q.subtopic_id,
            s.concept_id,
            s.name AS subtopic_name,
            q.position,
            q.question_text,
            q.options_json,
            a.answer_json,
            a.is_correct,
            a.answered_at
        FROM assessment_questions q
        JOIN assessment_attempts attempt ON attempt.id = q.attempt_id
        LEFT JOIN subtopic_mastery s ON s.id = q.subtopic_id
        LEFT JOIN assessment_answers a ON a.question_id = q.id
        WHERE attempt.session_id = ?
            AND attempt.attempt_type = 'diagnostic'
        ORDER BY q.position
    `);

    const updateSession = database.prepare(`
        UPDATE learning_sessions
        SET topic = COALESCE(?, topic),
            status = COALESCE(?, status),
            source_type = CASE WHEN ? THEN ? ELSE source_type END,
            source_name = CASE WHEN ? THEN ? ELSE source_name END,
            source_size = CASE WHEN ? THEN ? ELSE source_size END,
            source_hash = CASE WHEN ? THEN ? ELSE source_hash END,
            completed_at = CASE
                WHEN ? = 'completed' THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
                WHEN ? IS NOT NULL AND ? != 'completed' THEN NULL
                ELSE completed_at
            END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `);

    const updateStage = database.prepare(`
        UPDATE stage_progress
        SET status = ?,
            progress_json = CASE WHEN ? THEN ? ELSE progress_json END,
            started_at = CASE
                WHEN ? = 'in_progress' THEN COALESCE(started_at, CURRENT_TIMESTAMP)
                ELSE started_at
            END,
            completed_at = CASE
                WHEN ? = 'completed' THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
                WHEN ? != 'completed' THEN NULL
                ELSE completed_at
            END,
            updated_at = CURRENT_TIMESTAMP
        WHERE session_id = ? AND stage_id = ?
    `);

    const updateTransaction = database.transaction((sessionId, changes) => {
        const current = getSessionRow.get(sessionId);
        if (!current) return false;

        const hasSource = Object.hasOwn(changes, 'source');
        const source = changes.source || {};
        updateSession.run(
            changes.topic ?? null,
            changes.status ?? null,
            hasSource ? 1 : 0,
            source.type ?? null,
            hasSource ? 1 : 0,
            source.name ?? null,
            hasSource ? 1 : 0,
            source.size ?? null,
            hasSource ? 1 : 0,
            source.hash ?? null,
            changes.status ?? null,
            changes.status ?? null,
            changes.status ?? null,
            sessionId
        );

        if (changes.stage) {
            const stageResult = updateStage.run(
                changes.stage.status,
                Object.hasOwn(changes.stage, 'progress') ? 1 : 0,
                JSON.stringify(changes.stage.progress || {}),
                changes.stage.status,
                changes.stage.status,
                changes.stage.status,
                sessionId,
                changes.stage.id
            );
            if (stageResult.changes !== 1) {
                throw new Error('Etapa no encontrada.');
            }
        }

        return true;
    });

    const insertSubtopic = database.prepare(`
        INSERT INTO subtopic_mastery (
            id, session_id, concept_id, name, mastery_score,
            classification, active, source_stage
        )
        VALUES (?, ?, ?, ?, 0, 'unknown', 1, 'diagnostic')
    `);

    const insertAttempt = database.prepare(`
        INSERT INTO assessment_attempts (
            id, session_id, attempt_type, attempt_number
        )
        VALUES (?, ?, 'diagnostic', 1)
    `);

    const insertQuestion = database.prepare(`
        INSERT INTO assessment_questions (
            id, attempt_id, subtopic_id, position, question_type,
            question_text, options_json, correct_answer_json
        )
        VALUES (?, ?, ?, ?, 'multiple_choice', ?, ?, ?)
    `);

    const setSessionStatus = database.prepare(`
        UPDATE learning_sessions
        SET status = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `);

    const setStageProgress = database.prepare(`
        UPDATE stage_progress
        SET status = ?,
            progress_json = ?,
            started_at = CASE
                WHEN ? = 'in_progress' THEN COALESCE(started_at, CURRENT_TIMESTAMP)
                ELSE started_at
            END,
            completed_at = CASE
                WHEN ? = 'completed' THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
                ELSE completed_at
            END,
            updated_at = CURRENT_TIMESTAMP
        WHERE session_id = ? AND stage_id = ?
    `);

    const startDiagnosticTransaction = database.transaction((
        sessionId,
        subtopics,
        questions,
        generationMode,
        generationReason
    ) => {
        const current = getSessionRow.get(sessionId);
        if (!current) return false;
        if (current.status !== 'diagnostic_pending') {
            throw new Error('La sesión ya inició el diagnóstico.');
        }

        const subtopicIds = new Map();
        for (const subtopic of subtopics) {
            const subtopicId = randomUUID();
            subtopicIds.set(subtopic.conceptId, subtopicId);
            insertSubtopic.run(
                subtopicId,
                sessionId,
                subtopic.conceptId,
                subtopic.name
            );
        }

        const attemptId = randomUUID();
        insertAttempt.run(attemptId, sessionId);

        questions.forEach((question, index) => {
            insertQuestion.run(
                randomUUID(),
                attemptId,
                subtopicIds.get(question.subtopicConceptId),
                index + 1,
                question.text,
                JSON.stringify(question.options),
                JSON.stringify({ index: question.correctIndex })
            );
        });

        setSessionStatus.run('diagnostic_in_progress', sessionId);
        setStageProgress.run(
            'in_progress',
            JSON.stringify({
                confirmedSubtopics: subtopics,
                totalQuestions: questions.length,
                answeredCount: 0,
                generationMode,
                ...(generationReason ? { generationReason } : {})
            }),
            'in_progress',
            'in_progress',
            sessionId,
            'diagnostic'
        );
        return true;
    });

    const getQuestionForAnswer = database.prepare(`
        SELECT
            q.id,
            q.options_json,
            q.correct_answer_json,
            attempt.id AS attempt_id
        FROM assessment_questions q
        JOIN assessment_attempts attempt ON attempt.id = q.attempt_id
        WHERE q.id = ?
            AND attempt.session_id = ?
            AND attempt.attempt_type = 'diagnostic'
    `);

    const getNextUnansweredQuestion = database.prepare(`
        SELECT q.id
        FROM assessment_questions q
        JOIN assessment_attempts attempt ON attempt.id = q.attempt_id
        LEFT JOIN assessment_answers answer ON answer.question_id = q.id
        WHERE attempt.session_id = ?
            AND attempt.attempt_type = 'diagnostic'
            AND answer.id IS NULL
        ORDER BY q.position
        LIMIT 1
    `);

    const insertAnswer = database.prepare(`
        INSERT INTO assessment_answers (
            id, question_id, answer_json, is_correct
        )
        VALUES (?, ?, ?, ?)
    `);

    const countDiagnosticAnswers = database.prepare(`
        SELECT COUNT(*) AS count
        FROM assessment_answers answer
        JOIN assessment_questions question ON question.id = answer.question_id
        JOIN assessment_attempts attempt ON attempt.id = question.attempt_id
        WHERE attempt.session_id = ?
            AND attempt.attempt_type = 'diagnostic'
    `);

    const getDiagnosticResults = database.prepare(`
        SELECT
            subtopic.id,
            subtopic.concept_id,
            subtopic.name,
            COUNT(question.id) AS question_count,
            COALESCE(SUM(CASE WHEN answer.is_correct = 1 THEN 1 ELSE 0 END), 0)
                AS correct_count
        FROM subtopic_mastery subtopic
        LEFT JOIN assessment_questions question
            ON question.subtopic_id = subtopic.id
        LEFT JOIN assessment_attempts attempt
            ON attempt.id = question.attempt_id
            AND attempt.session_id = subtopic.session_id
            AND attempt.attempt_type = 'diagnostic'
        LEFT JOIN assessment_answers answer ON answer.question_id = question.id
        WHERE subtopic.session_id = ?
            AND subtopic.source_stage = 'diagnostic'
        GROUP BY subtopic.id
        ORDER BY subtopic.created_at, subtopic.concept_id
    `);

    const updateSubtopicResult = database.prepare(`
        UPDATE subtopic_mastery
        SET mastery_score = ?,
            classification = ?,
            active = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `);

    const setSubtopicActivity = database.prepare(`
        UPDATE subtopic_mastery
        SET active = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
            AND session_id = ?
            AND classification = 'weakness'
    `);

    const completeAttempt = database.prepare(`
        UPDATE assessment_attempts
        SET score = ?, completed_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `);

    const answerDiagnosticTransaction = database.transaction((
        sessionId,
        questionId,
        answer
    ) => {
        const current = getSessionRow.get(sessionId);
        if (!current) return false;
        if (current.status !== 'diagnostic_in_progress') {
            throw new Error('El diagnóstico no admite más respuestas.');
        }

        const nextQuestion = getNextUnansweredQuestion.get(sessionId);
        if (!nextQuestion || nextQuestion.id !== questionId) {
            throw new Error('Las preguntas deben responderse en orden.');
        }

        const question = getQuestionForAnswer.get(questionId, sessionId);
        if (!question) throw new Error('Pregunta no encontrada.');

        const options = parseJson(question.options_json, []);
        const correctAnswer = parseJson(question.correct_answer_json, {});
        const selectedIndex = answer.unknown ? null : answer.selectedIndex;
        if (!answer.unknown &&
            (!Number.isInteger(selectedIndex) ||
                selectedIndex < 0 ||
                selectedIndex >= options.length)) {
            throw new Error('La respuesta seleccionada no es válida.');
        }

        const isCorrect = !answer.unknown &&
            selectedIndex === correctAnswer.index;
        insertAnswer.run(
            randomUUID(),
            questionId,
            JSON.stringify({
                selectedIndex,
                selectedAnswer: selectedIndex === null
                    ? null
                    : options[selectedIndex],
                unknown: Boolean(answer.unknown)
            }),
            isCorrect ? 1 : 0
        );

        const answeredCount = Number(
            countDiagnosticAnswers.get(sessionId).count
        );
        const diagnosticStage = getStages.all(sessionId)
            .find(stage => stage.stage_id === 'diagnostic');
        const progress = parseJson(diagnosticStage?.progress_json, {});
        if (answeredCount < 4) {
            setStageProgress.run(
                'in_progress',
                JSON.stringify({ ...progress, answeredCount }),
                'in_progress',
                'in_progress',
                sessionId,
                'diagnostic'
            );
            return true;
        }

        const results = getDiagnosticResults.all(sessionId);
        const profile = {
            strengths: [],
            weaknesses: [],
            masteryBySubtopic: []
        };
        let totalCorrect = 0;
        let totalQuestions = 0;

        for (const result of results) {
            const questionCount = Number(result.question_count || 0);
            const correctCount = Number(result.correct_count || 0);
            const masteryScore = questionCount
                ? correctCount / questionCount
                : 0;
            const classification = masteryScore >= 0.75
                ? 'strength'
                : 'weakness';
            updateSubtopicResult.run(
                masteryScore,
                classification,
                classification === 'weakness' ? 1 : 0,
                result.id
            );

            profile[
                classification === 'strength' ? 'strengths' : 'weaknesses'
            ].push(result.name);
            profile.masteryBySubtopic.push({
                conceptId: result.concept_id,
                name: result.name,
                masteryScore,
                classification
            });
            totalCorrect += correctCount;
            totalQuestions += questionCount;
        }

        const score = totalQuestions
            ? Math.round((totalCorrect / totalQuestions) * 100)
            : 0;
        completeAttempt.run(score, question.attempt_id);
        setStageProgress.run(
            'completed',
            JSON.stringify({
                totalQuestions: 4,
                answeredCount: 4,
                score,
                ...profile,
                generationMode: progress.generationMode,
                ...(progress.generationReason
                    ? { generationReason: progress.generationReason }
                    : {})
            }),
            'completed',
            'completed',
            sessionId,
            'diagnostic'
        );
        setStageProgress.run(
            'available',
            JSON.stringify({ unlockedBy: 'diagnostic' }),
            'available',
            'available',
            sessionId,
            'reinforcement'
        );
        setSessionStatus.run('reinforcement_available', sessionId);
        return true;
    });

    const deleteReinforcementCycles = database.prepare(`
        DELETE FROM reinforcement_cycles WHERE session_id = ?
    `);
    const deleteAttempts = database.prepare(`
        DELETE FROM assessment_attempts WHERE session_id = ?
    `);
    const deleteFlashcards = database.prepare(`
        DELETE FROM flashcards WHERE session_id = ?
    `);
    const deleteSubtopics = database.prepare(`
        DELETE FROM subtopic_mastery WHERE session_id = ?
    `);
    const deleteStages = database.prepare(`
        DELETE FROM stage_progress WHERE session_id = ?
    `);
    const resetSession = database.prepare(`
        UPDATE learning_sessions
        SET status = 'diagnostic_pending',
            consecutive_assessment_failures = 0,
            completed_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `);

    const resetTransaction = database.transaction((sessionId) => {
        if (!getSessionRow.get(sessionId)) return false;

        deleteReinforcementCycles.run(sessionId);
        deleteAttempts.run(sessionId);
        deleteFlashcards.run(sessionId);
        deleteSubtopics.run(sessionId);
        deleteStages.run(sessionId);
        insertStage.run(sessionId, 'diagnostic', 'available');
        insertStage.run(sessionId, 'reinforcement', 'locked');
        insertStage.run(sessionId, 'assessment', 'locked');
        resetSession.run(sessionId);
        return true;
    });

    function getByRow(row) {
        const session = mapSession(row);
        if (!session) return null;

        const subtopics = getSubtopics.all(session.id).map(mapSubtopic);
        const stages = getStages.all(session.id).map(mapStage);
        const diagnosticStage = stages.find(stage => stage.id === 'diagnostic');
        const diagnosticAttempt = getDiagnosticAttempt.get(session.id);
        const diagnosticCompleted = diagnosticStage?.status === 'completed' ||
            Boolean(diagnosticAttempt?.completed_at);
        const diagnosticQuestions = diagnosticAttempt
            ? getDiagnosticQuestions.all(session.id).map(question => ({
                id: question.id,
                subtopicId: question.subtopic_id,
                subtopicConceptId: question.concept_id,
                subtopicName: question.subtopic_name,
                position: question.position,
                text: question.question_text,
                options: parseJson(question.options_json, []),
                answer: question.answer_json
                    ? (() => {
                        const storedAnswer = parseJson(question.answer_json, {});
                        return {
                            ...storedAnswer,
                            ...(diagnosticCompleted
                                ? { isCorrect: Boolean(question.is_correct) }
                                : {}),
                            answeredAt: question.answered_at
                        };
                    })()
                    : null
            }))
            : [];

        return {
            ...session,
            stages,
            subtopics,
            attempts: getAttempts.all(session.id).map(item => ({
                id: item.id,
                type: item.attempt_type,
                attemptNumber: item.attempt_number,
                score: item.score,
                passed: item.passed === null ? null : Boolean(item.passed),
                failureCount: Number(item.failure_streak || 0),
                startedAt: item.started_at,
                completedAt: item.completed_at
            })),
            flashcards: getFlashcards.all(session.id).map(item => ({
                id: item.id,
                subtopicId: item.subtopic_id,
                front: item.front,
                back: item.back,
                active: Boolean(item.active),
                reviewCount: Number(item.review_count),
                latestConfidence: item.latest_confidence,
                lastReviewedAt: item.last_reviewed_at,
                createdAt: item.created_at,
                updatedAt: item.updated_at
            })),
            diagnostic: diagnosticAttempt
                ? {
                    attemptId: diagnosticAttempt.id,
                    score: diagnosticAttempt.score,
                    startedAt: diagnosticAttempt.started_at,
                    completedAt: diagnosticAttempt.completed_at,
                    generationMode:
                        diagnosticStage?.progress?.generationMode || null,
                    generationReason:
                        diagnosticStage?.progress?.generationReason || null,
                    questions: diagnosticQuestions,
                    profile: mapDiagnosticProfile(subtopics)
                }
                : null
        };
    }

    return {
        create(input) {
            const sessionId = createSessionTransaction(input);
            return this.getById(sessionId);
        },

        getById(sessionId) {
            return getByRow(getSessionRow.get(sessionId));
        },

        getLatestByStudent(studentId) {
            return getByRow(getLatestSessionRow.get(studentId));
        },

        update(sessionId, changes) {
            return updateTransaction(sessionId, changes)
                ? this.getById(sessionId)
                : null;
        },

        resetProgress(sessionId) {
            return resetTransaction(sessionId)
                ? this.getById(sessionId)
                : null;
        },

        startDiagnostic(sessionId, input) {
            return startDiagnosticTransaction(
                sessionId,
                input.subtopics,
                input.questions,
                input.generationMode,
                input.generationReason
            )
                ? this.getById(sessionId)
                : null;
        },

        answerDiagnostic(sessionId, questionId, answer) {
            return answerDiagnosticTransaction(
                sessionId,
                questionId,
                answer
            )
                ? this.getById(sessionId)
                : null;
        },

        setSubtopicActive(sessionId, subtopicId, active) {
            if (!getSessionRow.get(sessionId)) return null;
            const result = setSubtopicActivity.run(
                active ? 1 : 0,
                subtopicId,
                sessionId
            );
            return result.changes === 1
                ? this.getById(sessionId)
                : false;
        }
    };
}
