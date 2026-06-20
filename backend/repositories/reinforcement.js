import { randomUUID } from 'crypto';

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

    function getInitialBySession(sessionId) {
        const cycle = getInitialCycle.get(sessionId);
        if (!cycle) return null;
        const contents = getCycleContents.all(cycle.id).map(mapContent);
        return mapCycle(cycle, contents);
    }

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

    return {
        getInitialBySession,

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
        }
    };
}
