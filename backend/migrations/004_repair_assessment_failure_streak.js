
/**
 * Repara bases marcadas como versión 3 en las que falta
 * assessment_attempts.failure_streak.
 *
 * Esta migración no abre ni cierra la base. La conexión es administrada
 * por backend/db.js.
 */

function tableExists(database, tableName) {
    return Boolean(
        database
            .prepare(`
                SELECT 1
                FROM sqlite_master
                WHERE type = 'table'
                  AND name = ?
            `)
            .get(tableName)
    );
}

function columnExists(database, tableName, columnName) {
    return database
        .pragma(`table_info('${tableName}')`)
        .some((column) => column.name === columnName);
}

function rebuildHistoricalFailureStreaks(database) {
    const sessions = database
        .prepare(`
            SELECT DISTINCT session_id
            FROM assessment_attempts
            WHERE attempt_type = 'assessment'
              AND completed_at IS NOT NULL
        `)
        .all();

    const selectAttempts = database.prepare(`
        SELECT id, passed
        FROM assessment_attempts
        WHERE session_id = ?
          AND attempt_type = 'assessment'
          AND completed_at IS NOT NULL
        ORDER BY attempt_number ASC
    `);

    const updateAttempt = database.prepare(`
        UPDATE assessment_attempts
        SET failure_streak = ?
        WHERE id = ?
    `);

    const updateSession = database.prepare(`
        UPDATE learning_sessions
        SET consecutive_assessment_failures = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
    `);

    for (const session of sessions) {
        let failureStreak = 0;

        for (const attempt of selectAttempts.all(session.session_id)) {
            if (attempt.passed === 1) {
                failureStreak = 0;
            } else if (attempt.passed === 0) {
                failureStreak += 1;
            } else {
                continue;
            }

            updateAttempt.run(failureStreak, attempt.id);
        }

        updateSession.run(failureStreak, session.session_id);
    }
}

export function up(database) {
    const currentVersion = database.pragma('user_version', {
        simple: true
    });

    if (currentVersion >= 4) {
        return;
    }

    if (!tableExists(database, 'assessment_attempts')) {
        throw new Error(
            'No existe la tabla assessment_attempts; no puede aplicarse la migración 004.'
        );
    }

    const alreadyExists = columnExists(
        database,
        'assessment_attempts',
        'failure_streak'
    );

    if (!alreadyExists) {
        database.exec(`
            ALTER TABLE assessment_attempts
            ADD COLUMN failure_streak INTEGER NOT NULL DEFAULT 0
                CHECK(failure_streak >= 0)
        `);

        rebuildHistoricalFailureStreaks(database);
    }

    const repairSucceeded = columnExists(
        database,
        'assessment_attempts',
        'failure_streak'
    );

    if (!repairSucceeded) {
        throw new Error(
            'La migración 004 no pudo crear assessment_attempts.failure_streak.'
        );
    }
}
