import { randomUUID } from 'crypto';

const MIN_FLASHCARD_REVIEWS = 5;
const REQUIRED_EXERCISES = 2;

function parseJson(value, fallback = {}) {
    try {
        return JSON.parse(value);
    } catch {
        return fallback;
    }
}

function sanitizeExercise(exercise) {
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
}

function getFlashcardPriority(card) {
    if (card.latestConfidence === 1) return 0;
    if (card.latestConfidence === 3) return 1;
    if (card.latestConfidence === null) return 2;
    return 3;
}

function mapCycle(row, contents) {
    if (!row) return null;

    return {
        id: row.id,
        sessionId: row.session_id,
        cycleType: row.cycle_type,
        sourceAttemptId: row.source_attempt_id,
        generationMode: row.generation_mode,
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        completedAt: row.completed_at,
        contents
    };
}

function mapContent(row) {
    return {
        id: row.id,
        subtopicId: row.subtopic_id,
        conceptId: row.concept_id,
        subtopicName: row.subtopic_name,
        position: row.position,
        objective: row.objective,
        explanation: row.explanation,
        workedExample: row.worked_example,
        commonError: row.common_error,
        recommendationReason: row.recommendation_reason,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

function buildDeltaRequirements(progress, activities) {
    const reviewedFlashcards = activities.flashcards.filter(
        item => item.reviewed
    ).length;
    const completedExercises = activities.exercises.filter(
        item => item.completed
    ).length;
    const requirements = {
        theoryOpened: Boolean(progress.theoryOpened),
        exampleReviewed: Boolean(progress.exampleReviewed),
        reviewedFlashcards,
        requiredFlashcards: Math.min(5, activities.flashcards.length),
        completedExercises,
        requiredExercises: activities.exercises.length
    };
    requirements.allComplete = requirements.theoryOpened &&
        requirements.exampleReviewed &&
        reviewedFlashcards >= requirements.requiredFlashcards &&
        completedExercises === requirements.requiredExercises;
    return requirements;
}

function mapDeltaCycle(row, contents) {
    if (!row) return null;
    const rawActivities = parseJson(row.activities_json, {
        flashcards: [],
        exercises: []
    });
    const progress = parseJson(row.progress_json, {});
    const activities = {
        flashcards: (rawActivities.flashcards || []).map(card => ({
            id: card.id,
            subtopicId: card.subtopicId,
            subtopicName: card.subtopicName,
            front: card.front,
            back: card.back,
            reviewed: Boolean(card.reviewed)
        })),
        exercises: (rawActivities.exercises || []).map(sanitizeExercise)
    };

    return {
        ...mapCycle(row, contents),
        activities,
        requirements: buildDeltaRequirements(progress, activities)
    };
}

function isUniqueConstraint(error) {
    return String(error?.code || '').startsWith('SQLITE_CONSTRAINT');
}

export function createReinforcementRepository(database) {
    const getInitialCycle = database.prepare(`
        SELECT *
        FROM reinforcement_cycles
        WHERE session_id = ?
            AND cycle_type = 'initial'
        LIMIT 1
    `);

    const getDeltaCycleByAttempt = database.prepare(`
        SELECT *
        FROM reinforcement_cycles
        WHERE session_id = ?
            AND source_attempt_id = ?
            AND cycle_type = 'delta'
        LIMIT 1
    `);

    const getLatestDeltaCycle = database.prepare(`
        SELECT *
        FROM reinforcement_cycles
        WHERE session_id = ? AND cycle_type = 'delta'
        ORDER BY created_at DESC, rowid DESC
        LIMIT 1
    `);

    const getCycleContents = database.prepare(`
        SELECT
            content.*,
            subtopic.concept_id,
            subtopic.name AS subtopic_name
        FROM reinforcement_contents content
        JOIN subtopic_mastery subtopic ON subtopic.id = content.subtopic_id
        WHERE content.cycle_id = ?
        ORDER BY content.position, content.created_at, content.id
    `);

    const getSession = database.prepare(`
        SELECT id
        FROM learning_sessions
        WHERE id = ?
    `);

    const getSessionState = database.prepare(`
        SELECT id, status
        FROM learning_sessions
        WHERE id = ?
    `);

    const getReinforcementStage = database.prepare(`
        SELECT status, progress_json
        FROM stage_progress
        WHERE session_id = ? AND stage_id = 'reinforcement'
    `);

    const getFlashcards = database.prepare(`
        SELECT
            flashcard.id,
            flashcard.subtopic_id,
            subtopic.name AS subtopic_name,
            flashcard.front,
            flashcard.back,
            flashcard.active,
            flashcard.created_at,
            flashcard.updated_at,
            COUNT(review.id) AS review_count,
            MAX(review.reviewed_at) AS last_reviewed_at,
            (
                SELECT latest.confidence
                FROM flashcard_reviews latest
                WHERE latest.flashcard_id = flashcard.id
                ORDER BY latest.review_number DESC
                LIMIT 1
            ) AS latest_confidence
        FROM flashcards flashcard
        LEFT JOIN subtopic_mastery subtopic
            ON subtopic.id = flashcard.subtopic_id
        LEFT JOIN flashcard_reviews review
            ON review.flashcard_id = flashcard.id
        WHERE flashcard.session_id = ? AND flashcard.active = 1
        GROUP BY flashcard.id
        ORDER BY flashcard.created_at, flashcard.id
    `);

    const countReviewedFlashcards = database.prepare(`
        SELECT COUNT(DISTINCT flashcard.id) AS count
        FROM flashcards flashcard
        JOIN flashcard_reviews review ON review.flashcard_id = flashcard.id
        WHERE flashcard.session_id = ? AND flashcard.active = 1
    `);

    const getFlashcardForReview = database.prepare(`
        SELECT id
        FROM flashcards
        WHERE id = ? AND session_id = ? AND active = 1
    `);

    const getNextReviewNumber = database.prepare(`
        SELECT COALESCE(MAX(review_number), 0) + 1 AS review_number
        FROM flashcard_reviews
        WHERE flashcard_id = ?
    `);

    const getActiveWeakness = database.prepare(`
        SELECT id
        FROM subtopic_mastery
        WHERE id = ?
            AND session_id = ?
            AND classification = 'weakness'
            AND active = 1
    `);

    const insertCycle = database.prepare(`
        INSERT INTO reinforcement_cycles (
            id,
            session_id,
            cycle_type,
            source_attempt_id,
            generation_mode,
            status
        )
        VALUES (?, ?, 'initial', NULL, ?, 'generated')
    `);

    const insertDeltaCycle = database.prepare(`
        INSERT INTO reinforcement_cycles (
            id,
            session_id,
            cycle_type,
            source_attempt_id,
            generation_mode,
            status,
            activities_json,
            progress_json
        )
        VALUES (?, ?, 'delta', ?, ?, 'generated', ?, ?)
    `);

    const updateDeltaCycle = database.prepare(`
        UPDATE reinforcement_cycles
        SET status = ?, activities_json = ?, progress_json = ?,
            completed_at = CASE WHEN ? = 'completed'
                THEN COALESCE(completed_at, CURRENT_TIMESTAMP) ELSE NULL END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND cycle_type = 'delta'
    `);

    const insertContent = database.prepare(`
        INSERT INTO reinforcement_contents (
            id,
            cycle_id,
            subtopic_id,
            position,
            objective,
            explanation,
            worked_example,
            common_error,
            recommendation_reason
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertFlashcard = database.prepare(`
        INSERT INTO flashcards (
            id, session_id, subtopic_id, front, back, active
        )
        VALUES (?, ?, ?, ?, ?, 1)
    `);

    const insertFlashcardReview = database.prepare(`
        INSERT INTO flashcard_reviews (
            id, flashcard_id, confidence, was_correct, review_number
        )
        VALUES (?, ?, ?, NULL, ?)
    `);

    const updateReinforcementProgress = database.prepare(`
        UPDATE stage_progress
        SET status = ?,
            progress_json = ?,
            started_at = COALESCE(started_at, CURRENT_TIMESTAMP),
            completed_at = CASE
                WHEN ? = 'completed' THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
                ELSE NULL
            END,
            updated_at = CURRENT_TIMESTAMP
        WHERE session_id = ? AND stage_id = 'reinforcement'
    `);

    const updateAssessmentAvailable = database.prepare(`
        UPDATE stage_progress
        SET status = 'available',
            progress_json = '{"unlockedBy":"reinforcement"}',
            updated_at = CURRENT_TIMESTAMP
        WHERE session_id = ? AND stage_id = 'assessment'
            AND status = 'locked'
    `);

    const updateSessionInProgress = database.prepare(`
        UPDATE learning_sessions
        SET status = 'reinforcement_in_progress',
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'reinforcement_available'
    `);

    const updateSessionAssessmentAvailable = database.prepare(`
        UPDATE learning_sessions
        SET status = 'assessment_available',
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
            AND status IN ('reinforcement_available', 'reinforcement_in_progress')
    `);

    const updateCycleInProgress = database.prepare(`
        UPDATE reinforcement_cycles
        SET status = 'in_progress', updated_at = CURRENT_TIMESTAMP
        WHERE session_id = ? AND cycle_type = 'initial'
            AND status = 'generated'
    `);

    const updateReinforcementStageForDelta = database.prepare(`
        UPDATE stage_progress
        SET status = ?, completed_at = CASE
                WHEN ? = 'completed' THEN COALESCE(completed_at, CURRENT_TIMESTAMP)
                ELSE NULL
            END,
            updated_at = CURRENT_TIMESTAMP
        WHERE session_id = ? AND stage_id = 'reinforcement'
    `);

    const unlockAssessmentAfterDelta = database.prepare(`
        UPDATE stage_progress
        SET status = 'available',
            progress_json = ?,
            completed_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE session_id = ? AND stage_id = 'assessment'
    `);

    const updateSessionAfterDelta = database.prepare(`
        UPDATE learning_sessions
        SET status = 'assessment_available', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'reinforcement_required'
    `);

    const completeInitialCycle = database.prepare(`
        UPDATE reinforcement_cycles
        SET status = 'completed',
            completed_at = COALESCE(completed_at, CURRENT_TIMESTAMP),
            updated_at = CURRENT_TIMESTAMP
        WHERE session_id = ? AND cycle_type = 'initial'
    `);

    function getInitialBySession(sessionId) {
        const cycle = getInitialCycle.get(sessionId);
        if (!cycle) return null;
        const contents = getCycleContents.all(cycle.id).map(mapContent);
        return mapCycle(cycle, contents);
    }

    function getDeltaByAttempt(sessionId, attemptId) {
        const cycle = getDeltaCycleByAttempt.get(sessionId, attemptId);
        if (!cycle) return null;
        return mapDeltaCycle(
            cycle,
            getCycleContents.all(cycle.id).map(mapContent)
        );
    }

    function getLatestDeltaBySession(sessionId) {
        const cycle = getLatestDeltaCycle.get(sessionId);
        return cycle ? getDeltaByAttempt(sessionId, cycle.source_attempt_id) : null;
    }

    function getRawProgress(sessionId) {
        const stage = getReinforcementStage.get(sessionId);
        return stage ? parseJson(stage.progress_json, {}) : null;
    }

    function buildRequirements(progress, reviewedFlashcards) {
        const completedExercises = Array.isArray(progress.practice?.exercises)
            ? progress.practice.exercises.filter(item => item.completed).length
            : 0;
        const requirements = {
            theoryOpened: Boolean(progress.theoryOpened),
            exampleReviewed: Boolean(progress.exampleReviewed),
            reviewedFlashcards,
            requiredFlashcards: MIN_FLASHCARD_REVIEWS,
            completedExercises,
            requiredExercises: REQUIRED_EXERCISES
        };
        requirements.allComplete = requirements.theoryOpened &&
            requirements.exampleReviewed &&
            reviewedFlashcards >= MIN_FLASHCARD_REVIEWS &&
            completedExercises === REQUIRED_EXERCISES;
        return requirements;
    }

    function saveProgressAndMaybeUnlock(sessionId, progress) {
        const reviewedFlashcards = Number(
            countReviewedFlashcards.get(sessionId).count
        );
        const requirements = buildRequirements(progress, reviewedFlashcards);
        const status = requirements.allComplete ? 'completed' : 'in_progress';
        updateReinforcementProgress.run(
            status,
            JSON.stringify(progress),
            status,
            sessionId
        );

        if (requirements.allComplete) {
            completeInitialCycle.run(sessionId);
            updateAssessmentAvailable.run(sessionId);
            updateSessionAssessmentAvailable.run(sessionId);
        } else {
            updateCycleInProgress.run(sessionId);
            updateSessionInProgress.run(sessionId);
        }
        return requirements;
    }

    function getActivitiesBySession(sessionId) {
        const session = getSessionState.get(sessionId);
        if (!session) return null;
        const progress = getRawProgress(sessionId) || {};
        const cards = getFlashcards.all(sessionId).map(row => ({
            id: row.id,
            subtopicId: row.subtopic_id,
            subtopicName: row.subtopic_name,
            front: row.front,
            back: row.back,
            reviewCount: Number(row.review_count),
            latestConfidence: row.latest_confidence,
            lastReviewedAt: row.last_reviewed_at,
            priority: getFlashcardPriority({
                latestConfidence: row.latest_confidence
            })
        })).sort((left, right) =>
            left.priority - right.priority ||
            left.reviewCount - right.reviewCount ||
            String(left.lastReviewedAt || '').localeCompare(
                String(right.lastReviewedAt || '')
            ) ||
            left.id.localeCompare(right.id)
        );
        const reviewedFlashcards = Number(
            countReviewedFlashcards.get(sessionId).count
        );
        const exercises = Array.isArray(progress.practice?.exercises)
            ? progress.practice.exercises.map(sanitizeExercise)
            : [];
        const requirements = buildRequirements(progress, reviewedFlashcards);

        return {
            generated: Boolean(progress.activitiesGenerated),
            generationMode: progress.activitiesGenerationMode || null,
            generatedAt: progress.activitiesGeneratedAt || null,
            flashcards: cards,
            exercises,
            requirements,
            nextFlashcardId: cards[0]?.id || null,
            completed: requirements.allComplete
        };
    }

    const createActivitiesTransaction = database.transaction((input) => {
        const progress = getRawProgress(input.sessionId);
        if (progress === null || !getInitialCycle.get(input.sessionId)) {
            return null;
        }
        if (progress.activitiesGenerated) return false;

        for (const flashcard of input.flashcards) {
            if (!getActiveWeakness.get(flashcard.subtopicId, input.sessionId)) {
                throw new Error('La flashcard debe pertenecer a una debilidad activa.');
            }
            insertFlashcard.run(
                randomUUID(),
                input.sessionId,
                flashcard.subtopicId,
                flashcard.front,
                flashcard.back
            );
        }

        const exercises = input.exercises.map(exercise => {
            if (!getActiveWeakness.get(exercise.subtopicId, input.sessionId)) {
                throw new Error('El ejercicio debe pertenecer a una debilidad activa.');
            }
            return {
                ...exercise,
                id: randomUUID(),
                attempts: [],
                completed: false
            };
        });
        const nextProgress = {
            ...progress,
            activitiesGenerated: true,
            activitiesGenerationMode: input.generationMode,
            activitiesGeneratedAt: new Date().toISOString(),
            reviewRequestIds: [],
            exerciseRequestIds: [],
            practice: { exercises }
        };
        saveProgressAndMaybeUnlock(input.sessionId, nextProgress);
        return true;
    });

    const markRequirementTransaction = database.transaction((sessionId, action) => {
        const progress = getRawProgress(sessionId);
        if (progress === null) return null;
        const field = action === 'theory_opened'
            ? 'theoryOpened'
            : 'exampleReviewed';
        if (!progress[field]) {
            progress[field] = true;
            saveProgressAndMaybeUnlock(sessionId, progress);
        }
        return true;
    });

    const reviewFlashcardTransaction = database.transaction((input) => {
        const progress = getRawProgress(input.sessionId);
        if (progress === null) return null;
        if ((progress.reviewRequestIds || []).includes(input.requestId)) {
            return false;
        }
        if (!getFlashcardForReview.get(input.flashcardId, input.sessionId)) {
            throw new Error('Flashcard no encontrada en la sesión.');
        }
        const reviewNumber = Number(
            getNextReviewNumber.get(input.flashcardId).review_number
        );
        insertFlashcardReview.run(
            randomUUID(),
            input.flashcardId,
            input.confidence,
            reviewNumber
        );
        progress.reviewRequestIds = [
            ...(progress.reviewRequestIds || []),
            input.requestId
        ].slice(-50);
        saveProgressAndMaybeUnlock(input.sessionId, progress);
        return true;
    });

    const answerExerciseTransaction = database.transaction((input) => {
        const progress = getRawProgress(input.sessionId);
        if (progress === null) return null;
        if ((progress.exerciseRequestIds || []).includes(input.requestId)) {
            return false;
        }
        const exercise = progress.practice?.exercises?.find(
            item => item.id === input.exerciseId
        );
        if (!exercise) throw new Error('Ejercicio guiado no encontrado.');
        if (exercise.completed) throw new Error('El ejercicio ya fue completado.');
        if (!Number.isInteger(input.selectedIndex) ||
            input.selectedIndex < 0 ||
            input.selectedIndex >= exercise.options.length) {
            throw new Error('La respuesta seleccionada no es válida.');
        }

        const attempts = exercise.attempts || [];
        if (attempts.length >= 2) {
            throw new Error('El ejercicio no admite más de dos intentos.');
        }
        const isCorrect = input.selectedIndex === exercise.correctIndex;
        attempts.push({
            requestId: input.requestId,
            selectedIndex: input.selectedIndex,
            isCorrect,
            answeredAt: new Date().toISOString()
        });
        exercise.attempts = attempts;
        exercise.completed = isCorrect || attempts.length === 2;
        progress.exerciseRequestIds = [
            ...(progress.exerciseRequestIds || []),
            input.requestId
        ].slice(-20);
        saveProgressAndMaybeUnlock(input.sessionId, progress);
        return true;
    });

    const createInitialTransaction = database.transaction((input) => {
        const existing = getInitialCycle.get(input.sessionId);
        if (existing) {
            return { created: false, cycleId: existing.id };
        }
        if (!getSession.get(input.sessionId)) {
            return null;
        }

        const cycleId = randomUUID();
        insertCycle.run(cycleId, input.sessionId, input.generationMode);

        input.contents.forEach((content, index) => {
            if (!getActiveWeakness.get(content.subtopicId, input.sessionId)) {
                throw new Error(
                    'El contenido de refuerzo debe pertenecer a una debilidad activa.'
                );
            }
            insertContent.run(
                randomUUID(),
                cycleId,
                content.subtopicId,
                Number.isInteger(content.position)
                    ? content.position
                    : index,
                content.objective,
                content.explanation,
                content.workedExample,
                content.commonError,
                content.recommendationReason
            );
        });

        return { created: true, cycleId };
    });

    function getRawDeltaState(sessionId, attemptId) {
        const cycle = getDeltaCycleByAttempt.get(sessionId, attemptId);
        if (!cycle) return null;
        return {
            cycle,
            activities: parseJson(cycle.activities_json, {
                flashcards: [],
                exercises: []
            }),
            progress: parseJson(cycle.progress_json, {})
        };
    }

    function saveDeltaState(state) {
        const requirements = buildDeltaRequirements(
            state.progress,
            state.activities
        );
        const status = requirements.allComplete ? 'completed' : 'in_progress';
        updateDeltaCycle.run(
            status,
            JSON.stringify(state.activities),
            JSON.stringify(state.progress),
            status,
            state.cycle.id
        );
        updateReinforcementStageForDelta.run(
            status,
            status,
            state.cycle.session_id
        );
        if (requirements.allComplete) {
            unlockAssessmentAfterDelta.run(
                JSON.stringify({
                    unlockedBy: 'reinforcement_delta',
                    sourceAttemptId: state.cycle.source_attempt_id
                }),
                state.cycle.session_id
            );
            updateSessionAfterDelta.run(state.cycle.session_id);
        }
        return requirements;
    }

    const createDeltaTransaction = database.transaction((input) => {
        const existing = getDeltaCycleByAttempt.get(
            input.sessionId,
            input.attemptId
        );
        if (existing) return false;
        const session = getSessionState.get(input.sessionId);
        if (!session) return null;
        if (session.status !== 'reinforcement_required') {
            throw new Error('La Tutoría de errores no está disponible en este estado.');
        }
        if (!input.contents.length || input.flashcards.length < 5 ||
            input.flashcards.length > 8 || input.exercises.length !== 2) {
            throw new Error('La Tutoría de errores no cumple el contrato requerido.');
        }

        const cycleId = randomUUID();
        const subtopicNames = new Map(
            input.contents.map(item => [item.subtopicId, item.subtopicName])
        );
        const activities = {
            flashcards: input.flashcards.map(card => ({
                id: randomUUID(),
                subtopicId: card.subtopicId,
                subtopicName: subtopicNames.get(card.subtopicId) || '',
                front: card.front,
                back: card.back,
                reviewed: false
            })),
            exercises: input.exercises.map(exercise => ({
                ...exercise,
                id: randomUUID(),
                subtopicName: subtopicNames.get(exercise.subtopicId) || '',
                attempts: [],
                completed: false
            }))
        };
        const progress = {
            theoryOpened: false,
            exampleReviewed: false,
            requestIds: []
        };
        insertDeltaCycle.run(
            cycleId,
            input.sessionId,
            input.attemptId,
            input.generationMode,
            JSON.stringify(activities),
            JSON.stringify(progress)
        );
        input.contents.forEach((content, index) => {
            if (!getActiveWeakness.get(content.subtopicId, input.sessionId)) {
                throw new Error(
                    'La Tutoría de errores sólo puede usar conceptos afectados.'
                );
            }
            insertContent.run(
                randomUUID(),
                cycleId,
                content.subtopicId,
                index,
                content.objective,
                content.explanation,
                content.workedExample,
                content.commonError,
                content.recommendationReason
            );
        });
        updateReinforcementStageForDelta.run(
            'available',
            'available',
            input.sessionId
        );
        return true;
    });

    const markDeltaRequirementTransaction = database.transaction((input) => {
        const state = getRawDeltaState(input.sessionId, input.attemptId);
        if (!state) return null;
        const field = input.action === 'theory_opened'
            ? 'theoryOpened'
            : 'exampleReviewed';
        state.progress[field] = true;
        saveDeltaState(state);
        return true;
    });

    const reviewDeltaFlashcardTransaction = database.transaction((input) => {
        const state = getRawDeltaState(input.sessionId, input.attemptId);
        if (!state) return null;
        if ((state.progress.requestIds || []).includes(input.requestId)) {
            return false;
        }
        const card = state.activities.flashcards.find(
            item => item.id === input.flashcardId
        );
        if (!card) throw new Error('Flashcard delta no encontrada.');
        card.reviewed = true;
        state.progress.requestIds = [
            ...(state.progress.requestIds || []),
            input.requestId
        ].slice(-60);
        saveDeltaState(state);
        return true;
    });

    const answerDeltaExerciseTransaction = database.transaction((input) => {
        const state = getRawDeltaState(input.sessionId, input.attemptId);
        if (!state) return null;
        if ((state.progress.requestIds || []).includes(input.requestId)) {
            return false;
        }
        const exercise = state.activities.exercises.find(
            item => item.id === input.exerciseId
        );
        if (!exercise) throw new Error('Ejercicio delta no encontrado.');
        if (exercise.completed) throw new Error('El ejercicio delta ya fue completado.');
        if (!Number.isInteger(input.selectedIndex) || input.selectedIndex < 0 ||
            input.selectedIndex >= exercise.options.length) {
            throw new Error('La respuesta seleccionada no es válida.');
        }
        const attempts = exercise.attempts || [];
        if (attempts.length >= 2) {
            throw new Error('El ejercicio delta no admite más intentos.');
        }
        const isCorrect = input.selectedIndex === exercise.correctIndex;
        attempts.push({
            requestId: input.requestId,
            selectedIndex: input.selectedIndex,
            isCorrect,
            answeredAt: new Date().toISOString()
        });
        exercise.attempts = attempts;
        exercise.completed = isCorrect || attempts.length === 2;
        state.progress.requestIds = [
            ...(state.progress.requestIds || []),
            input.requestId
        ].slice(-60);
        saveDeltaState(state);
        return true;
    });

    return {
        getInitialBySession,
        getDeltaByAttempt,
        getLatestDeltaBySession,

        getActivitiesBySession,

        createActivities(input) {
            const created = createActivitiesTransaction(input);
            if (created === null) return null;
            return {
                created,
                activities: getActivitiesBySession(input.sessionId)
            };
        },

        markRequirement(sessionId, action) {
            const updated = markRequirementTransaction(sessionId, action);
            if (updated === null) return null;
            return getActivitiesBySession(sessionId);
        },

        reviewFlashcard(input) {
            const created = reviewFlashcardTransaction(input);
            if (created === null) return null;
            return {
                created,
                activities: getActivitiesBySession(input.sessionId)
            };
        },

        answerExercise(input) {
            const created = answerExerciseTransaction(input);
            if (created === null) return null;
            return {
                created,
                activities: getActivitiesBySession(input.sessionId)
            };
        },

        createInitial(input) {
            try {
                const result = createInitialTransaction(input);
                if (!result) return null;
                return {
                    created: result.created,
                    reinforcement: getInitialBySession(input.sessionId)
                };
            } catch (error) {
                if (!isUniqueConstraint(error)) throw error;
                const reinforcement = getInitialBySession(input.sessionId);
                if (!reinforcement) throw error;
                return { created: false, reinforcement };
            }
        },

        createDelta(input) {
            try {
                const created = createDeltaTransaction(input);
                if (created === null) return null;
                return {
                    created,
                    delta: getDeltaByAttempt(input.sessionId, input.attemptId)
                };
            } catch (error) {
                if (!isUniqueConstraint(error)) throw error;
                const delta = getDeltaByAttempt(input.sessionId, input.attemptId);
                if (!delta) throw error;
                return { created: false, delta };
            }
        },

        markDeltaRequirement(input) {
            const updated = markDeltaRequirementTransaction(input);
            if (updated === null) return null;
            return getDeltaByAttempt(input.sessionId, input.attemptId);
        },

        reviewDeltaFlashcard(input) {
            const created = reviewDeltaFlashcardTransaction(input);
            if (created === null) return null;
            return {
                created,
                delta: getDeltaByAttempt(input.sessionId, input.attemptId)
            };
        },

        answerDeltaExercise(input) {
            const created = answerDeltaExerciseTransaction(input);
            if (created === null) return null;
            return {
                created,
                delta: getDeltaByAttempt(input.sessionId, input.attemptId)
            };
        }
    };
}
