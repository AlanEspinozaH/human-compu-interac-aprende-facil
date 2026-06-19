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

function mapStage(row) {
    return {
        id: row.stage_id,
        status: row.status,
        progress: parseJson(row.progress_json, {}),
        startedAt: row.started_at,
        completedAt: row.completed_at,
        updatedAt: row.updated_at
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
            MAX(r.reviewed_at) AS last_reviewed_at
        FROM flashcards f
        LEFT JOIN flashcard_reviews r ON r.flashcard_id = f.id
        WHERE f.session_id = ?
        GROUP BY f.id
        ORDER BY f.created_at, f.id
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
            completed_at = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `);

    const resetTransaction = database.transaction((sessionId) => {
        if (!getSessionRow.get(sessionId)) return false;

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

    return {
        create(input) {
            const sessionId = createSessionTransaction(input);
            return this.getById(sessionId);
        },

        getById(sessionId) {
            const session = mapSession(getSessionRow.get(sessionId));
            if (!session) return null;

            return {
                ...session,
                stages: getStages.all(sessionId).map(mapStage),
                subtopics: getSubtopics.all(sessionId).map(row => ({
                    id: row.id,
                    conceptId: row.concept_id,
                    name: row.name,
                    masteryScore: row.mastery_score,
                    classification: row.classification,
                    active: Boolean(row.active),
                    sourceStage: row.source_stage,
                    createdAt: row.created_at,
                    updatedAt: row.updated_at
                })),
                attempts: getAttempts.all(sessionId).map(row => ({
                    id: row.id,
                    type: row.attempt_type,
                    attemptNumber: row.attempt_number,
                    score: row.score,
                    passed: row.passed === null ? null : Boolean(row.passed),
                    startedAt: row.started_at,
                    completedAt: row.completed_at
                })),
                flashcards: getFlashcards.all(sessionId).map(row => ({
                    id: row.id,
                    subtopicId: row.subtopic_id,
                    front: row.front,
                    back: row.back,
                    active: Boolean(row.active),
                    reviewCount: row.review_count,
                    lastReviewedAt: row.last_reviewed_at,
                    createdAt: row.created_at,
                    updatedAt: row.updated_at
                }))
            };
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
        }
    };
}

