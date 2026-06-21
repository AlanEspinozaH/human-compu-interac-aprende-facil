import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const FORBIDDEN_PUBLIC_KEYS = new Set([
    'correctOptionId',
    'correctIndex',
    'isCorrect',
    'explanation',
    'optionExplanations',
    'misconception',
    'correct_answer_json'
]);

function assertNoPrivateKeys(value) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
        value.forEach(assertNoPrivateKeys);
        return;
    }
    for (const [key, nested] of Object.entries(value)) {
        assert.equal(
            FORBIDDEN_PUBLIC_KEYS.has(key),
            false,
            `La respuesta HTTP expuso el campo privado ${key}.`
        );
        assertNoPrivateKeys(nested);
    }
}

function assertNoPrivateValues(payload, privateValues) {
    const serialized = JSON.stringify(payload);
    for (const value of privateValues) {
        assert.equal(
            serialized.includes(value),
            false,
            `La respuesta HTTP expuso contenido privado: ${value}`
        );
    }
}

function createReadySession(database, sessions, studentId) {
    const session = sessions.create({
        studentId,
        topic: 'Derivadas de Cálculo I',
        source: { type: 'text' }
    });
    const insertSubtopic = database.prepare(`
        INSERT INTO subtopic_mastery (
            id, session_id, concept_id, name, mastery_score,
            classification, active, source_stage
        )
        VALUES (?, ?, ?, ?, ?, ?, 1, 'diagnostic')
    `);
    const subtopics = [
        {
            id: `${studentId}-interpretation`,
            conceptId: 'interpretation',
            name: 'Interpretación de la derivada',
            masteryScore: 0.25,
            classification: 'weakness'
        },
        {
            id: `${studentId}-rules`,
            conceptId: 'rules',
            name: 'Reglas básicas de derivación',
            masteryScore: 0.5,
            classification: 'weakness'
        },
        {
            id: `${studentId}-limits`,
            conceptId: 'limits',
            name: 'Definición mediante límites',
            masteryScore: 0.8,
            classification: 'strength'
        },
        {
            id: `${studentId}-applications`,
            conceptId: 'applications',
            name: 'Aplicaciones de la derivada',
            masteryScore: 0.75,
            classification: 'strength'
        }
    ];
    for (const subtopic of subtopics) {
        insertSubtopic.run(
            subtopic.id,
            session.id,
            subtopic.conceptId,
            subtopic.name,
            subtopic.masteryScore,
            subtopic.classification
        );
    }
    sessions.update(session.id, {
        status: 'assessment_available',
        stage: {
            id: 'reinforcement',
            status: 'completed',
            progress: { completedForAssessment: true }
        }
    });
    sessions.update(session.id, {
        stage: {
            id: 'assessment',
            status: 'available',
            progress: { unlockedBy: 'reinforcement' }
        }
    });
    return { sessionId: session.id, subtopics };
}

test('Fase 8A: Demuestra corrige en backend sin revelar claves por HTTP', async t => {
    const temporaryDirectory = fs.mkdtempSync(
        path.join(os.tmpdir(), 'aprende-facil-assessment-8a-')
    );
    const databasePath = path.join(temporaryDirectory, 'assessment.sqlite');
    process.env.APRENDE_FACIL_DB_PATH = databasePath;
    process.env.GEMINI_API_KEY = '';

    const { db } = await import('../db.js');
    const { createSessionRepository } = await import(
        '../repositories/sessions.js'
    );
    const sessions = createSessionRepository(db);
    const passingFixture = createReadySession(db, sessions, 'assessment-pass');
    const failingFixture = createReadySession(db, sessions, 'assessment-fail');
    const { app } = await import('../server.js');
    const server = app.listen(0);
    await once(server, 'listening');
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}/api`;

    async function request(pathname, options = {}) {
        const response = await fetch(`${baseUrl}${pathname}`, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                ...(options.headers || {})
            }
        });
        const payload = await response.json();
        return { status: response.status, payload };
    }

    function getStoredQuestions(sessionId) {
        return db.prepare(`
            SELECT
                question.id,
                question.subtopic_id,
                question.options_json,
                question.correct_answer_json
            FROM assessment_questions question
            JOIN assessment_attempts attempt ON attempt.id = question.attempt_id
            WHERE attempt.session_id = ? AND attempt.attempt_type = 'assessment'
            ORDER BY question.position
        `).all(sessionId).map(row => ({
            ...row,
            options: JSON.parse(row.options_json),
            privateAnswer: JSON.parse(row.correct_answer_json)
        }));
    }

    function getPrivateValues(questions) {
        return questions.flatMap(question =>
            question.privateAnswer.optionExplanations.flatMap(item =>
                [item.explanation, item.misconception].filter(Boolean)
            )
        );
    }

    async function answerCurrent(sessionId, assessment, selectedOptionId, id) {
        return request(`/sessions/${sessionId}/assessment/answers`, {
            method: 'POST',
            body: JSON.stringify({
                attemptId: assessment.attemptId,
                questionId: assessment.currentQuestion.id,
                selectedOptionId,
                requestId: id
            })
        });
    }

    await t.test('genera cinco preguntas, cubre debilidades y conserva secretos', async () => {
        const started = await request(
            `/sessions/${passingFixture.sessionId}/assessment/start`,
            { method: 'POST', body: '{}' }
        );
        assert.equal(started.status, 201);
        assert.equal(started.payload.created, true);
        assert.equal(started.payload.assessment.totalQuestions, 5);
        assert.equal(started.payload.assessment.answeredCount, 0);
        assert.equal(started.payload.assessment.currentQuestion.position, 1);
        assert.equal(started.payload.assessment.currentQuestion.options.length, 4);

        const questions = getStoredQuestions(passingFixture.sessionId);
        assert.equal(questions.length, 5);
        assert.ok(questions.every(item => item.options.length === 4));
        const represented = new Set(questions.map(item => item.subtopic_id));
        const weaknesses = passingFixture.subtopics.filter(
            item => item.classification === 'weakness'
        );
        assert.ok(weaknesses.every(item => represented.has(item.id)));
        assert.ok(passingFixture.subtopics.every(item => represented.has(item.id)));
        assert.ok(questions.every(question =>
            question.privateAnswer.optionExplanations.length === 4
        ));
        assert.ok(new Set(questions.map(
            question => question.privateAnswer.correctOptionId
        )).size > 1);
        assert.ok(questions.every(question =>
            question.privateAnswer.optionExplanations
                .filter(item => !item.isCorrect)
                .every(item => item.misconception)
        ));

        const privateValues = getPrivateValues(questions);
        assertNoPrivateKeys(started.payload);
        assertNoPrivateValues(started.payload, privateValues);

        const repeatedStart = await request(
            `/sessions/${passingFixture.sessionId}/assessment/start`,
            { method: 'POST', body: '{}' }
        );
        assert.equal(repeatedStart.status, 200);
        assert.equal(repeatedStart.payload.created, false);
        assert.equal(
            repeatedStart.payload.assessment.attemptId,
            started.payload.assessment.attemptId
        );
        assert.equal(getStoredQuestions(passingFixture.sessionId).length, 5);
    });

    await t.test('cada respuesta HTTP previa no revela la clave', async () => {
        const questions = getStoredQuestions(passingFixture.sessionId);
        const privateValues = getPrivateValues(questions);
        let assessment = (await request(
            `/sessions/${passingFixture.sessionId}/assessment`
        )).payload.assessment;

        for (let index = 0; index < 4; index += 1) {
            const stored = questions.find(
                item => item.id === assessment.currentQuestion.id
            );
            const response = await answerCurrent(
                passingFixture.sessionId,
                assessment,
                stored.privateAnswer.correctOptionId,
                `passing-answer-${index + 1}`
            );
            assert.equal(response.status, 201);
            assert.equal(response.payload.assessment.completed, false);
            assert.equal(response.payload.assessment.answeredCount, index + 1);
            assert.equal(
                response.payload.assessment.currentQuestion.position,
                index + 2
            );
            assertNoPrivateKeys(response.payload);
            assertNoPrivateValues(response.payload, privateValues);

            const sessionResponse = await request(
                `/sessions/${passingFixture.sessionId}`
            );
            assertNoPrivateKeys(sessionResponse.payload);
            assertNoPrivateValues(sessionResponse.payload, privateValues);

            if (index === 0) {
                const duplicate = await answerCurrent(
                    passingFixture.sessionId,
                    assessment,
                    stored.privateAnswer.correctOptionId,
                    'passing-answer-1'
                );
                assert.equal(duplicate.status, 200);
                assert.equal(duplicate.payload.created, false);
                assert.equal(
                    db.prepare(`
                        SELECT COUNT(*) AS count
                        FROM assessment_answers answer
                        JOIN assessment_questions question
                            ON question.id = answer.question_id
                        JOIN assessment_attempts attempt
                            ON attempt.id = question.attempt_id
                        WHERE attempt.session_id = ?
                    `).get(passingFixture.sessionId).count,
                    1
                );
            }
            assessment = response.payload.assessment;
        }

        const lastStored = questions.find(
            item => item.id === assessment.currentQuestion.id
        );
        const wrongOption = lastStored.options.find(
            option => option.id !== lastStored.privateAnswer.correctOptionId
        );
        const completed = await answerCurrent(
            passingFixture.sessionId,
            assessment,
            wrongOption.id,
            'passing-answer-5'
        );
        assert.equal(completed.status, 201);
        assert.equal(completed.payload.assessment.result.correctCount, 4);
        assert.equal(completed.payload.assessment.result.score, 80);
        assert.equal(completed.payload.assessment.result.passed, true);
        assert.equal(
            completed.payload.assessment.result.questionReview.length,
            5
        );
        assert.ok(
            completed.payload.assessment.result.strengths.length >= 1
        );
        assert.equal(completed.payload.session.status, 'completed');
        assertNoPrivateKeys(completed.payload);
        assert.equal(
            Object.hasOwn(
                completed.payload.assessment.result,
                'correctOptionId'
            ),
            false
        );
        assert.equal(
            db.prepare(`
                SELECT COUNT(*) AS count
                FROM assessment_answers answer
                JOIN assessment_questions question ON question.id = answer.question_id
                JOIN assessment_attempts attempt ON attempt.id = question.attempt_id
                WHERE attempt.session_id = ?
            `).get(passingFixture.sessionId).count,
            5
        );
    });

    await t.test('un intento desaprobado se conserva y crea Refuerzo Delta', async () => {
        let response = await request(
            `/sessions/${failingFixture.sessionId}/assessment/start`,
            { method: 'POST', body: '{}' }
        );
        let assessment = response.payload.assessment;
        const questions = getStoredQuestions(failingFixture.sessionId);
        for (let index = 0; index < 5; index += 1) {
            const stored = questions.find(
                item => item.id === assessment.currentQuestion.id
            );
            const wrong = stored.options.find(
                option => option.id !== stored.privateAnswer.correctOptionId
            );
            response = await answerCurrent(
                failingFixture.sessionId,
                assessment,
                wrong.id,
                `failing-answer-${index + 1}`
            );
            assessment = response.payload.assessment;
        }
        assert.equal(assessment.result.correctCount, 0);
        assert.equal(assessment.result.score, 0);
        assert.equal(assessment.result.passed, false);
        assert.equal(assessment.result.failureCount, 1);
        assert.equal(assessment.result.affectedConcepts.length > 0, true);
        assert.equal(assessment.result.questionReview.length, 5);
        assert.equal(response.payload.session.status, 'reinforcement_required');
        assert.equal(
            db.prepare(`
                SELECT COUNT(*) AS count
                FROM assessment_attempts
                WHERE session_id = ? AND attempt_type = 'assessment'
            `).get(failingFixture.sessionId).count,
            1
        );
        assert.equal(
            db.prepare(`
                SELECT COUNT(*) AS count
                FROM reinforcement_cycles
                WHERE session_id = ? AND cycle_type = 'delta'
            `).get(failingFixture.sessionId).count,
            1
        );
    });

    await new Promise(resolve => server.close(resolve));
    db.close();
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});
