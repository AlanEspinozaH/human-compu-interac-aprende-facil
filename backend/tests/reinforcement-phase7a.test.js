import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { createDatabase, db as moduleDatabase } from '../db.js';
import { createSessionRepository } from '../repositories/sessions.js';
import {
    createReinforcementRepository
} from '../repositories/reinforcement.js';
import {
    createReinforcementService,
    ReinforcementGenerationUnavailableError
} from '../services/reinforcement.js';

const backendDirectory = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    '..'
);

function createVersionOneDatabase(databasePath) {
    const database = new Database(databasePath);
    database.pragma('foreign_keys = ON');
    database.exec(
        fs.readFileSync(path.join(backendDirectory, 'schema.sql'), 'utf8')
    );
    database.exec(
        fs.readFileSync(
            path.join(
                backendDirectory,
                'migrations',
                '001_structured_sessions.sql'
            ),
            'utf8'
        )
    );
    database.prepare(`
        INSERT INTO students (id, name)
        VALUES ('migration-student', 'Dato previo')
    `).run();
    database.pragma('user_version = 1');
    database.close();
}

function createReadySession(database, {
    studentId,
    topic,
    weaknesses = ['Interpretación de la derivada', 'Reglas básicas de derivación']
}) {
    const sessions = createSessionRepository(database);
    const session = sessions.create({ studentId, topic, source: { type: 'text' } });
    const insertWeakness = database.prepare(`
        INSERT INTO subtopic_mastery (
            id,
            session_id,
            concept_id,
            name,
            mastery_score,
            classification,
            active,
            source_stage
        )
        VALUES (?, ?, ?, ?, ?, 'weakness', 1, 'diagnostic')
    `);

    const storedWeaknesses = weaknesses.map((name, index) => {
        const id = `${studentId}-weakness-${index + 1}`;
        insertWeakness.run(
            id,
            session.id,
            `concept-${index + 1}`,
            name,
            index === 0 ? 0.25 : 0.5
        );
        return id;
    });

    sessions.update(session.id, {
        status: 'reinforcement_available',
        stage: {
            id: 'reinforcement',
            status: 'available',
            progress: { unlockedBy: 'diagnostic' }
        }
    });

    return {
        sessionId: session.id,
        weaknessIds: storedWeaknesses,
        sessions
    };
}

test('Fase 7A: migración, persistencia e idempotencia', async t => {
    const temporaryDirectory = fs.mkdtempSync(
        path.join(os.tmpdir(), 'aprende-facil-reinforcement-')
    );

    await t.test('migra user_version 1 a 4 y conserva datos', () => {
        const databasePath = path.join(temporaryDirectory, 'migration.sqlite');
        createVersionOneDatabase(databasePath);

        let database = createDatabase(databasePath);
        assert.equal(database.pragma('user_version', { simple: true }), 4);
        assert.equal(
            database.prepare(`
                SELECT name FROM students WHERE id = 'migration-student'
            `).get().name,
            'Dato previo'
        );
        assert.ok(database.prepare(`
            SELECT name
            FROM sqlite_master
            WHERE type = 'table' AND name = 'reinforcement_cycles'
        `).get());
        database.prepare(`
            INSERT INTO students (id, name)
            VALUES ('after-migration', 'Persistente')
        `).run();
        database.close();

        database = createDatabase(databasePath);

        assert.equal(
            database.pragma('user_version', { simple: true }),
            4
        );

        const assessmentAttemptColumns = database.pragma(
            "table_info('assessment_attempts')"
        );

        assert.ok(
            assessmentAttemptColumns.some(
                column => column.name === 'failure_streak'
            ),
            'La migración debe crear assessment_attempts.failure_streak'
        );

        assert.equal(
            database.prepare(`
                SELECT COUNT(*) AS count
                FROM students
                WHERE id IN ('migration-student', 'after-migration')
            `).get().count,
            2
        );

database.close();
    });

    await t.test('crea un único ciclo inicial y reutiliza el persistido', async () => {
        const databasePath = path.join(temporaryDirectory, 'local.sqlite');
        let database = createDatabase(databasePath);
        const fixture = createReadySession(database, {
            studentId: 'local-student',
            topic: 'Derivadas de Cálculo I'
        });
        const reinforcementRepository =
            createReinforcementRepository(database);
        let generatorCalls = 0;
        const service = createReinforcementService({
            sessionRepository: fixture.sessions,
            reinforcementRepository,
            generator: async () => {
                generatorCalls += 1;
                return {
                    mode: 'local',
                    text: '',
                    reason: 'not_configured'
                };
            }
        });

        const first = await service.createInitial(fixture.sessionId);
        const second = await service.createInitial(fixture.sessionId);

        assert.equal(first.created, true);
        assert.equal(second.created, false);
        assert.equal(first.reinforcement.id, second.reinforcement.id);
        assert.equal(first.reinforcement.generationMode, 'local');
        assert.equal(first.reinforcement.contents.length, 2);
        assert.deepEqual(
            first.reinforcement.contents.map(item => item.subtopicId).sort(),
            [...fixture.weaknessIds].sort()
        );
        assert.equal(generatorCalls, 1);
        assert.equal(
            database.prepare(`
                SELECT COUNT(*) AS count
                FROM reinforcement_cycles
                WHERE session_id = ? AND cycle_type = 'initial'
            `).get(fixture.sessionId).count,
            1
        );

        const cycleId = first.reinforcement.id;
        database.close();
        database = createDatabase(databasePath);
        const reloaded = createReinforcementRepository(database)
            .getInitialBySession(fixture.sessionId);
        assert.equal(reloaded.id, cycleId);
        assert.equal(reloaded.contents.length, 2);
        database.close();
    });

    await t.test('coordina solicitudes simultáneas sin duplicar generación', async () => {
        const database = createDatabase(
            path.join(temporaryDirectory, 'concurrent.sqlite')
        );
        const fixture = createReadySession(database, {
            studentId: 'concurrent-student',
            topic: 'Fotosíntesis',
            weaknesses: ['Fase luminosa', 'Ciclo de Calvin']
        });
        let generatorCalls = 0;
        const service = createReinforcementService({
            sessionRepository: fixture.sessions,
            reinforcementRepository:
                createReinforcementRepository(database),
            generator: async () => {
                generatorCalls += 1;
                await new Promise(resolve => setTimeout(resolve, 25));
                return {
                    mode: 'local',
                    text: '',
                    reason: 'not_configured'
                };
            }
        });

        const [first, second] = await Promise.all([
            service.createInitial(fixture.sessionId),
            service.createInitial(fixture.sessionId)
        ]);
        assert.equal(first.reinforcement.id, second.reinforcement.id);
        assert.equal(generatorCalls, 1);
        assert.equal(
            database.prepare(`
                SELECT COUNT(*) AS count
                FROM reinforcement_cycles
                WHERE session_id = ?
            `).get(fixture.sessionId).count,
            1
        );
        database.close();
    });

    await t.test('acepta JSON válido de Gemini para un tema arbitrario', async () => {
        const database = createDatabase(
            path.join(temporaryDirectory, 'gemini.sqlite')
        );
        const fixture = createReadySession(database, {
            studentId: 'gemini-student',
            topic: 'Historia del urbanismo medieval',
            weaknesses: ['Trazado urbano', 'Organización gremial']
        });
        const service = createReinforcementService({
            sessionRepository: fixture.sessions,
            reinforcementRepository:
                createReinforcementRepository(database),
            generator: async request => {
                assert.equal(request.responseMimeType, 'application/json');
                return {
                    mode: 'gemini',
                    text: JSON.stringify({
                        contents: fixture.weaknessIds.map((subtopicId, index) => ({
                            subtopicId,
                            objective: `Objetivo académico específico número ${index + 1}.`,
                            explanation: 'Explicación académica suficientemente detallada para superar la validación del contrato.',
                            workedExample: 'Ejemplo completamente resuelto y suficientemente detallado para superar la validación.',
                            commonError: 'Error conceptual frecuente explicado con claridad.',
                            recommendationReason: 'Fue recomendado por la evidencia diagnóstica registrada para este subtema.'
                        }))
                    })
                };
            }
        });

        const result = await service.createInitial(fixture.sessionId);
        assert.equal(result.created, true);
        assert.equal(result.reinforcement.generationMode, 'gemini');
        assert.equal(result.reinforcement.contents.length, 2);
        database.close();
    });

    await t.test('usa fallback local si Gemini devuelve JSON inválido en un tema del catálogo', async () => {
        const database = createDatabase(
            path.join(temporaryDirectory, 'invalid-gemini.sqlite')
        );
        const fixture = createReadySession(database, {
            studentId: 'invalid-gemini-student',
            topic: 'Derivadas',
            weaknesses: ['Interpretación de la derivada']
        });
        const service = createReinforcementService({
            sessionRepository: fixture.sessions,
            reinforcementRepository:
                createReinforcementRepository(database),
            generator: async () => ({
                mode: 'gemini',
                text: '{contenido incompleto',
                reason: null
            })
        });

        const result = await service.createInitial(fixture.sessionId);
        assert.equal(result.reinforcement.generationMode, 'local');
        assert.equal(result.reinforcement.contents.length, 1);
        database.close();
    });

    await t.test('rechaza tema arbitrario sin Gemini', async () => {
        const database = createDatabase(
            path.join(temporaryDirectory, 'arbitrary.sqlite')
        );
        const fixture = createReadySession(database, {
            studentId: 'arbitrary-student',
            topic: 'Historia del urbanismo medieval',
            weaknesses: ['Trazado urbano', 'Organización gremial']
        });
        const repository = createReinforcementRepository(database);
        const service = createReinforcementService({
            sessionRepository: fixture.sessions,
            reinforcementRepository: repository,
            generator: async () => ({
                mode: 'local',
                text: '',
                reason: 'not_configured'
            })
        });

        await assert.rejects(
            service.createInitial(fixture.sessionId),
            ReinforcementGenerationUnavailableError
        );
        assert.equal(
            repository.getInitialBySession(fixture.sessionId),
            null
        );
        database.close();
    });

    await t.test('fallo de generación y fallo transaccional no dejan datos parciales', async () => {
        const database = createDatabase(
            path.join(temporaryDirectory, 'failure.sqlite')
        );
        const fixture = createReadySession(database, {
            studentId: 'failure-student',
            topic: 'Derivadas'
        });
        const repository = createReinforcementRepository(database);
        const service = createReinforcementService({
            sessionRepository: fixture.sessions,
            reinforcementRepository: repository,
            generator: async () => {
                throw new Error('fallo simulado a mitad de generación');
            }
        });

        await assert.rejects(
            service.createInitial(fixture.sessionId),
            /fallo simulado/
        );
        assert.equal(repository.getInitialBySession(fixture.sessionId), null);

        assert.throws(() => repository.createInitial({
            sessionId: fixture.sessionId,
            generationMode: 'local',
            contents: [
                {
                    subtopicId: fixture.weaknessIds[0],
                    position: 0,
                    objective: 'Objetivo válido para la primera debilidad.',
                    explanation: 'Explicación suficientemente extensa para probar la transacción.',
                    workedExample: 'Ejemplo resuelto suficientemente extenso para probar la transacción.',
                    commonError: 'Error frecuente suficientemente descrito.',
                    recommendationReason: 'Recomendado por la evidencia diagnóstica.'
                },
                {
                    subtopicId: 'subtopic-inexistente',
                    position: 1,
                    objective: 'Objetivo inválido.',
                    explanation: 'Explicación inválida.',
                    workedExample: 'Ejemplo inválido.',
                    commonError: 'Error inválido.',
                    recommendationReason: 'Motivo inválido.'
                }
            ]
        }), /debilidad activa/);
        assert.equal(repository.getInitialBySession(fixture.sessionId), null);
        assert.equal(
            database.prepare(`
                SELECT COUNT(*) AS count
                FROM reinforcement_contents
            `).get().count,
            0
        );
        database.close();
    });

    moduleDatabase.close();
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});
