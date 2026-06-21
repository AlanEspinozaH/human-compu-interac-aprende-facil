import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

function createReadySession(database, sessions) {
    const session = sessions.create({
        studentId: 'post-assessment-student',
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
        ['interpretation', 'Interpretación de la derivada', 0.25, 'weakness'],
        ['rules', 'Reglas básicas de derivación', 0.5, 'weakness'],
        ['limits', 'Definición mediante límites', 0.8, 'strength'],
        ['applications', 'Aplicaciones de la derivada', 0.75, 'strength']
    ].map(([conceptId, name, score, classification]) => ({
        id: `post-${conceptId}`,
        conceptId,
        name,
        score,
        classification
    }));
    for (const subtopic of subtopics) {
        insertSubtopic.run(
            subtopic.id,
            session.id,
            subtopic.conceptId,
            subtopic.name,
            subtopic.score,
            subtopic.classification
        );
    }

    database.prepare(`
        INSERT INTO reinforcement_cycles (
            id, session_id, cycle_type, source_attempt_id,
            generation_mode, status
        )
        VALUES ('initial-post-cycle', ?, 'initial', NULL, 'local', 'completed')
    `).run(session.id);
    database.prepare(`
        INSERT INTO reinforcement_contents (
            id, cycle_id, subtopic_id, position, objective,
            explanation, worked_example, common_error, recommendation_reason
        )
        VALUES (?, 'initial-post-cycle', ?, 0, ?, ?, ?, ?, ?)
    `).run(
        'initial-post-content',
        subtopics[0].id,
        'Interpretar la derivada antes de aplicar reglas.',
        'La derivada representa una tasa de cambio instantánea y la pendiente de la tangente.',
        'Para s(t)=t², la velocidad instantánea en t=2 se obtiene con s′(2)=4.',
        'Confundir el valor de la función con el valor de su derivada.',
        'Fue una debilidad detectada en Diagnostica.'
    );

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
    return { sessionId: session.id };
}

test('Flujo posterior a Demuestra: resultados, delta, soporte y reportes', async t => {
    const temporaryDirectory = fs.mkdtempSync(
        path.join(os.tmpdir(), 'aprende-facil-post-assessment-')
    );
    process.env.APRENDE_FACIL_DB_PATH = path.join(
        temporaryDirectory,
        'post-assessment.sqlite'
    );
    process.env.GEMINI_API_KEY = '';

    const { db } = await import('../db.js');
    const { createSessionRepository } = await import(
        '../repositories/sessions.js'
    );
    const sessions = createSessionRepository(db);
    const fixture = createReadySession(db, sessions);
    const { app } = await import('../server.js');
    const server = app.listen(0);
    await once(server, 'listening');
    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        db.close();
        fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    });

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

    function getPrivateQuestion(questionId) {
        const row = db.prepare(`
            SELECT options_json, correct_answer_json
            FROM assessment_questions
            WHERE id = ?
        `).get(questionId);
        return {
            options: JSON.parse(row.options_json),
            privateAnswer: JSON.parse(row.correct_answer_json)
        };
    }

    async function failAttempt(requestPrefix) {
        let response = await request(
            `/sessions/${fixture.sessionId}/assessment/start`,
            { method: 'POST', body: '{}' }
        );
        assert.equal(response.status, 201);
        let assessment = response.payload.assessment;
        while (!assessment.completed) {
            const stored = getPrivateQuestion(assessment.currentQuestion.id);
            const wrong = stored.options.find(
                option => option.id !== stored.privateAnswer.correctOptionId
            );
            response = await request(
                `/sessions/${fixture.sessionId}/assessment/answers`,
                {
                    method: 'POST',
                    body: JSON.stringify({
                        attemptId: assessment.attemptId,
                        questionId: assessment.currentQuestion.id,
                        selectedOptionId: wrong.id,
                        requestId: `${requestPrefix}-${assessment.currentQuestion.position}`
                    })
                }
            );
            assert.ok([200, 201].includes(response.status));
            assessment = response.payload.assessment;
        }
        return response;
    }

    async function completeDelta(attemptId, requestPrefix) {
        let response = await request(
            `/sessions/${fixture.sessionId}/reinforcement/delta?attemptId=${attemptId}`
        );
        assert.equal(response.status, 200);
        let delta = response.payload.delta;
        assert.ok(delta);

        for (const action of ['theory_opened', 'example_reviewed']) {
            response = await request(
                `/sessions/${fixture.sessionId}/reinforcement/delta/${attemptId}/requirements`,
                { method: 'POST', body: JSON.stringify({ action }) }
            );
            assert.equal(response.status, 200);
            delta = response.payload.delta;
        }

        for (const [index, card] of delta.activities.flashcards
            .slice(0, 5).entries()) {
            response = await request(
                `/sessions/${fixture.sessionId}/reinforcement/delta/${attemptId}/flashcards/${card.id}/reviews`,
                {
                    method: 'POST',
                    body: JSON.stringify({
                        confidence: 3,
                        requestId: `${requestPrefix}-card-${index}`
                    })
                }
            );
            assert.ok([200, 201].includes(response.status));
            delta = response.payload.delta;
        }

        for (const [index, exercise] of delta.activities.exercises.entries()) {
            const cycle = db.prepare(`
                SELECT activities_json
                FROM reinforcement_cycles
                WHERE source_attempt_id = ?
            `).get(attemptId);
            const privateExercise = JSON.parse(cycle.activities_json)
                .exercises.find(item => item.id === exercise.id);
            response = await request(
                `/sessions/${fixture.sessionId}/reinforcement/delta/${attemptId}/exercises/${exercise.id}/attempts`,
                {
                    method: 'POST',
                    body: JSON.stringify({
                        selectedIndex: privateExercise.correctIndex,
                        requestId: `${requestPrefix}-exercise-${index}`
                    })
                }
            );
            assert.ok([200, 201].includes(response.status));
            delta = response.payload.delta;
        }

        assert.equal(delta.requirements.allComplete, true);
        assert.equal(response.payload.session.status, 'assessment_available');
        return delta;
    }

    const initialBefore = db.prepare(`
        SELECT * FROM reinforcement_contents
        WHERE cycle_id = 'initial-post-cycle'
    `).get();

    const firstFailure = await failAttempt('failure-one');
    const firstAssessment = firstFailure.payload.assessment;
    assert.equal(firstAssessment.result.passed, false);
    assert.equal(firstAssessment.result.failureCount, 1);
    assert.equal(firstAssessment.result.supportRecommended, false);
    assert.equal(firstFailure.payload.session.status, 'reinforcement_required');
    assert.ok(firstFailure.payload.delta);
    assert.equal(firstAssessment.result.questionReview.length, 5);
    assert.ok(firstAssessment.result.affectedConcepts.length > 0);
    assert.equal(
        JSON.stringify(firstAssessment.result).includes('correctOptionId'),
        false
    );

    const initialAfter = db.prepare(`
        SELECT * FROM reinforcement_contents
        WHERE cycle_id = 'initial-post-cycle'
    `).get();
    assert.deepEqual(initialAfter, initialBefore);

    const reportable = firstAssessment.result.questionReview[0];
    const scoreBeforeReport = db.prepare(`
        SELECT score FROM assessment_attempts WHERE id = ?
    `).get(firstAssessment.attemptId).score;
    const report = await request(
        `/sessions/${fixture.sessionId}/assessment/reports`,
        {
            method: 'POST',
            body: JSON.stringify({
                attemptId: firstAssessment.attemptId,
                questionId: reportable.questionId,
                selectedOptionId: reportable.selectedOptionId,
                comment: 'La redacción puede interpretarse de dos formas.',
                requestId: 'report-first-question'
            })
        }
    );
    assert.equal(report.status, 201);
    assert.equal(report.payload.assessment.result.questionReview[0].reported, true);
    assert.equal(
        db.prepare(`SELECT score FROM assessment_attempts WHERE id = ?`)
            .get(firstAssessment.attemptId).score,
        scoreBeforeReport
    );
    assert.equal(
        db.prepare(`SELECT COUNT(*) AS count FROM question_reports`)
            .get().count,
        1
    );

    const duplicateReport = await request(
        `/sessions/${fixture.sessionId}/assessment/reports`,
        {
            method: 'POST',
            body: JSON.stringify({
                attemptId: firstAssessment.attemptId,
                questionId: reportable.questionId,
                selectedOptionId: reportable.selectedOptionId,
                comment: 'La redacción puede interpretarse de dos formas.',
                requestId: 'report-first-question'
            })
        }
    );
    assert.equal(duplicateReport.status, 200);
    assert.equal(
        db.prepare(`SELECT COUNT(*) AS count FROM question_reports`)
            .get().count,
        1
    );

    await completeDelta(firstAssessment.attemptId, 'delta-one');
    const secondFailure = await failAttempt('failure-two');
    assert.equal(secondFailure.payload.assessment.result.failureCount, 2);
    assert.equal(secondFailure.payload.session.status, 'reinforcement_required');
    await completeDelta(
        secondFailure.payload.assessment.attemptId,
        'delta-two'
    );

    const thirdFailure = await failAttempt('failure-three');
    const thirdAssessment = thirdFailure.payload.assessment;
    assert.equal(thirdAssessment.result.failureCount, 3);
    assert.equal(thirdAssessment.result.supportRecommended, true);
    assert.equal(thirdFailure.payload.session.status, 'support_recommended');
    assert.equal(thirdFailure.payload.delta, null);
    assert.equal(
        db.prepare(`
            SELECT COUNT(*) AS count
            FROM reinforcement_cycles
            WHERE session_id = ? AND cycle_type = 'delta'
        `).get(fixture.sessionId).count,
        2
    );

    const paused = await request(
        `/sessions/${fixture.sessionId}/support/pause`,
        { method: 'POST', body: '{}' }
    );
    assert.equal(paused.status, 200);
    assert.equal(paused.payload.session.status, 'paused');

    const resumed = await request(
        `/sessions/${fixture.sessionId}/support/resume`,
        { method: 'POST', body: '{}' }
    );
    assert.equal(resumed.status, 200);
    assert.equal(resumed.payload.session.status, 'support_recommended');

    const retry = await request(
        `/sessions/${fixture.sessionId}/support/retry`,
        { method: 'POST', body: '{}' }
    );
    assert.equal(retry.status, 200);
    assert.equal(retry.payload.session.status, 'reinforcement_required');
    assert.equal(retry.payload.delta.sourceAttemptId, thirdAssessment.attemptId);

    const newTopic = await request('/sessions', {
        method: 'POST',
        body: JSON.stringify({
            studentId: 'post-assessment-student',
            topic: 'Fotosíntesis',
            source: { type: 'text' }
        })
    });
    assert.equal(newTopic.status, 201);
    assert.equal(newTopic.payload.session.status, 'diagnostic_pending');
    assert.notEqual(newTopic.payload.session.id, fixture.sessionId);
    assert.equal(
        db.prepare(`
            SELECT COUNT(*) AS count
            FROM assessment_attempts
            WHERE session_id = ? AND attempt_type = 'assessment'
        `).get(fixture.sessionId).count,
        3
    );
    assert.equal(
        db.prepare(`SELECT status FROM learning_sessions WHERE id = ?`)
            .get(fixture.sessionId).status,
        'reinforcement_required'
    );
});
