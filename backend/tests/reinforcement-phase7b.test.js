import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createDatabase, db as moduleDatabase } from '../db.js';
import { createSessionRepository } from '../repositories/sessions.js';
import {
    createReinforcementRepository
} from '../repositories/reinforcement.js';
import {
    createReinforcementService
} from '../services/reinforcement.js';

function createReadySession(database) {
    const sessions = createSessionRepository(database);
    const session = sessions.create({
        studentId: 'phase7b-student',
        topic: 'Derivadas de Cálculo I',
        source: { type: 'text' }
    });
    const insertWeakness = database.prepare(`
        INSERT INTO subtopic_mastery (
            id, session_id, concept_id, name, mastery_score,
            classification, active, source_stage
        )
        VALUES (?, ?, ?, ?, ?, 'weakness', 1, 'diagnostic')
    `);
    const weaknesses = [
        {
            id: 'weakness-interpretation',
            conceptId: 'interpretation',
            name: 'Interpretación de la derivada',
            masteryScore: 0.25
        },
        {
            id: 'weakness-rules',
            conceptId: 'rules',
            name: 'Reglas básicas de derivación',
            masteryScore: 0.5
        }
    ];
    for (const weakness of weaknesses) {
        insertWeakness.run(
            weakness.id,
            session.id,
            weakness.conceptId,
            weakness.name,
            weakness.masteryScore
        );
    }
    sessions.update(session.id, {
        status: 'reinforcement_available',
        stage: {
            id: 'reinforcement',
            status: 'available',
            progress: { unlockedBy: 'diagnostic' }
        }
    });
    return { sessionId: session.id, sessions, weaknesses };
}

function createInitialContent(repository, fixture) {
    return repository.createInitial({
        sessionId: fixture.sessionId,
        generationMode: 'local',
        contents: fixture.weaknesses.map((weakness, position) => ({
            subtopicId: weakness.id,
            position,
            objective: `Comprender y aplicar ${weakness.name} en problemas breves.`,
            explanation: `La explicación de ${weakness.name} conecta el concepto con un procedimiento verificable y evita respuestas basadas sólo en memoria.`,
            workedExample: `Ejemplo resuelto de ${weakness.name}: se identifica la estructura, se aplica la regla correspondiente y se comprueba el resultado.`,
            commonError: `Confundir el procedimiento correcto de ${weakness.name} con una regla que no corresponde.`,
            recommendationReason: `El diagnóstico identificó ${weakness.name} como una debilidad activa que requiere práctica.`
        }))
    });
}

test('Fase 7B: flashcards adaptativos y práctica guiada persistente', async t => {
    const temporaryDirectory = fs.mkdtempSync(
        path.join(os.tmpdir(), 'aprende-facil-reinforcement-7b-')
    );
    const databasePath = path.join(temporaryDirectory, 'activities.sqlite');
    let database = createDatabase(databasePath);
    const fixture = createReadySession(database);
    let repository = createReinforcementRepository(database);
    createInitialContent(repository, fixture);
    const service = createReinforcementService({
        sessionRepository: fixture.sessions,
        reinforcementRepository: repository,
        generator: async () => ({
            mode: 'local',
            text: '',
            reason: 'not_configured'
        })
    });

    await t.test('genera una vez entre cinco y ocho tarjetas y dos ejercicios', async () => {
        const first = await service.createActivities(fixture.sessionId);
        const second = await service.createActivities(fixture.sessionId);

        assert.equal(first.created, true);
        assert.equal(second.created, false);
        assert.ok(first.activities.flashcards.length >= 5);
        assert.ok(first.activities.flashcards.length <= 8);
        assert.equal(first.activities.exercises.length, 2);
        assert.ok(first.activities.flashcards.every(card => card.subtopicId));
        assert.ok(first.activities.exercises.every(exercise =>
            !Object.hasOwn(exercise, 'correctIndex')
        ));
        assert.equal(
            database.prepare('SELECT COUNT(*) AS count FROM flashcards').get().count,
            first.activities.flashcards.length
        );
    });

    await t.test('prioriza tarjetas dudadas o desconocidas y evita duplicados', () => {
        const activities = service.getActivities(fixture.sessionId).activities;
        const [firstCard, ...remainingCards] = activities.flashcards;
        const firstReview = service.reviewFlashcard(fixture.sessionId, {
            flashcardId: firstCard.id,
            confidence: 1,
            requestId: 'review-unknown'
        });
        const duplicate = service.reviewFlashcard(fixture.sessionId, {
            flashcardId: firstCard.id,
            confidence: 1,
            requestId: 'review-unknown'
        });

        assert.equal(firstReview.created, true);
        assert.equal(duplicate.created, false);
        assert.equal(firstReview.activities.flashcards[0].id, firstCard.id);
        assert.equal(firstReview.activities.flashcards[0].latestConfidence, 1);
        assert.equal(firstReview.activities.flashcards[0].reviewCount, 1);
        assert.ok(firstReview.activities.flashcards[0].lastReviewedAt);

        remainingCards.slice(0, 4).forEach((card, index) => {
            service.reviewFlashcard(fixture.sessionId, {
                flashcardId: card.id,
                confidence: index === 0 ? 3 : 5,
                requestId: `review-${index}`
            });
        });
        const updated = service.getActivities(fixture.sessionId).activities;
        assert.equal(updated.requirements.reviewedFlashcards, 5);
        assert.equal(
            database.prepare(`
                SELECT COUNT(*) AS count FROM flashcard_reviews
            `).get().count,
            5
        );
    });

    await t.test('ofrece pista, segundo intento, feedback y desbloquea sólo al completar', () => {
        const assessmentAttemptsBefore = database.prepare(`
            SELECT COUNT(*) AS count
            FROM assessment_attempts
            WHERE session_id = ? AND attempt_type = 'assessment'
        `).get(fixture.sessionId).count;
        let result = service.markRequirement(
            fixture.sessionId,
            'theory_opened'
        );
        result = service.markRequirement(
            fixture.sessionId,
            'example_reviewed'
        );
        const [firstExercise, secondExercise] = result.activities.exercises;

        result = service.answerExercise(fixture.sessionId, {
            exerciseId: firstExercise.id,
            selectedIndex: 1,
            requestId: 'exercise-1-wrong'
        });
        let exercise = result.activities.exercises.find(
            item => item.id === firstExercise.id
        );
        assert.equal(exercise.attemptCount, 1);
        assert.equal(exercise.canRetry, true);
        assert.equal(exercise.completed, false);
        assert.ok(exercise.hint);
        assert.ok(exercise.feedback);
        assert.equal(exercise.latestResult.isCorrect, false);
        assert.equal(result.session.status, 'reinforcement_in_progress');

        result = service.answerExercise(fixture.sessionId, {
            exerciseId: firstExercise.id,
            selectedIndex: 2,
            requestId: 'exercise-1-second'
        });
        exercise = result.activities.exercises.find(
            item => item.id === firstExercise.id
        );
        assert.equal(exercise.attemptCount, 2);
        assert.equal(exercise.completed, true);
        assert.equal(exercise.canRetry, false);
        assert.equal(exercise.latestResult.isCorrect, false);
        assert.ok(exercise.feedback);
        assert.equal(result.session.status, 'reinforcement_in_progress');

        result = service.answerExercise(fixture.sessionId, {
            exerciseId: secondExercise.id,
            selectedIndex: 0,
            requestId: 'exercise-2-correct'
        });
        assert.equal(result.activities.requirements.allComplete, true);
        assert.equal(result.session.status, 'assessment_available');
        assert.equal(
            result.session.stages.find(stage => stage.id === 'reinforcement').status,
            'completed'
        );
        assert.equal(
            result.session.stages.find(stage => stage.id === 'assessment').status,
            'available'
        );
        assert.equal(
            database.prepare(`
                SELECT COUNT(*) AS count
                FROM assessment_attempts
                WHERE session_id = ? AND attempt_type = 'assessment'
            `).get(fixture.sessionId).count,
            assessmentAttemptsBefore
        );
    });

    await t.test('reanuda sin exponer claves ni regenerar contenido', () => {
        database.close();
        database = createDatabase(databasePath);
        repository = createReinforcementRepository(database);
        const sessions = createSessionRepository(database);
        const restored = repository.getActivitiesBySession(fixture.sessionId);
        const session = sessions.getById(fixture.sessionId);
        const reinforcementProgress = session.stages.find(
            stage => stage.id === 'reinforcement'
        ).progress;

        assert.equal(restored.flashcards.length, 6);
        assert.equal(restored.exercises.length, 2);
        assert.equal(restored.requirements.allComplete, true);
        assert.equal(restored.flashcards[0].latestConfidence, 1);
        assert.equal(restored.flashcards[0].reviewCount, 1);
        assert.ok(restored.flashcards[0].lastReviewedAt);
        assert.ok(reinforcementProgress.practice.exercises.every(exercise =>
            !Object.hasOwn(exercise, 'correctIndex') &&
            !Object.hasOwn(exercise, 'attempts')
        ));
        assert.equal(Object.hasOwn(reinforcementProgress, 'reviewRequestIds'), false);
        assert.equal(Object.hasOwn(reinforcementProgress, 'exerciseRequestIds'), false);
    });

    database.close();
    moduleDatabase.close();
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});
