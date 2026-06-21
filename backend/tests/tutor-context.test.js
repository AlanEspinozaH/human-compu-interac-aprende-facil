import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('Tutor IA contextual y restricciones durante Demuestra', async t => {
    const temporaryDirectory = fs.mkdtempSync(
        path.join(os.tmpdir(), 'aprende-facil-tutor-')
    );
    process.env.APRENDE_FACIL_DB_PATH = path.join(
        temporaryDirectory,
        'tutor.sqlite'
    );
    process.env.GEMINI_API_KEY = '';

    const { db } = await import('../db.js');
    const { createSessionRepository } = await import(
        '../repositories/sessions.js'
    );
    const { createTutorService } = await import('../services/tutor.js');
    const sessions = createSessionRepository(db);
    const session = sessions.create({
        studentId: 'tutor-student',
        topic: 'Derivadas de Cálculo I',
        source: { type: 'text' }
    });
    db.prepare(`
        INSERT INTO subtopic_mastery (
            id, session_id, concept_id, name, mastery_score,
            classification, active, source_stage
        ) VALUES (?, ?, ?, ?, 0.25, 'weakness', 1, 'diagnostic')
    `).run(
        'tutor-interpretation',
        session.id,
        'interpretation',
        'Interpretación de la derivada'
    );

    const { app } = await import('../server.js');
    const server = app.listen(0);
    await once(server, 'listening');
    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        db.close();
        fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    });

    async function request(pathname, body) {
        const response = await fetch(`${baseUrl}${pathname}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        return {
            status: response.status,
            payload: await response.json()
        };
    }

    await t.test('usa contexto persistido sin aceptar parámetros técnicos', async () => {
        const response = await request(`/sessions/${session.id}/tutor`, {
            message: '¿Qué debería revisar primero?',
            activeNodeId: 'reinforcement',
            visibleContent: 'Explicación breve visible.',
            history: []
        });
        assert.equal(response.status, 200);
        assert.equal(response.payload.mode, 'local');
        assert.equal(response.payload.context.topic, 'Derivadas de Cálculo I');
        assert.equal(response.payload.context.activeNodeName, 'Refuerza');
        assert.deepEqual(response.payload.context.weaknesses, [
            'Interpretación de la derivada'
        ]);
        assert.match(response.payload.text, /no está disponible/i);

        const rejected = await request(`/sessions/${session.id}/tutor`, {
            message: 'Hola',
            activeNodeId: 'reinforcement',
            visibleContent: '',
            history: [],
            temperature: 1.5
        });
        assert.equal(rejected.status, 400);
        assert.match(rejected.payload.error, /parámetros técnicos/i);
    });

    await t.test('bloquea soluciones y pistas durante assessment_in_progress', async () => {
        sessions.update(session.id, { status: 'assessment_in_progress' });
        const response = await request(`/sessions/${session.id}/tutor`, {
            message: 'Dime cuál alternativa es correcta y dame una pista.',
            activeNodeId: 'assessment',
            visibleContent: 'A. opción secreta B. otra opción',
            history: []
        });
        assert.equal(response.status, 200);
        assert.equal(response.payload.mode, 'restricted');
        assert.equal(response.payload.restricted, true);
        assert.match(response.payload.text, /no puedo resolver/i);
        assert.equal(response.payload.text.includes('opción secreta'), false);
    });

    await t.test('permite vocabulario sin enviar pregunta ni historial al modelo', async () => {
        let received = null;
        const tutor = createTutorService({
            sessionRepository: sessions,
            generator: async input => {
                received = input;
                return {
                    mode: 'gemini',
                    text: 'Pendiente significa inclinación o razón de cambio.'
                };
            }
        });
        const response = await tutor.reply(session.id, {
            message: '¿Qué significa pendiente?',
            activeNodeId: 'assessment',
            visibleContent: 'CONTENIDO_SECRETO_DE_LA_PREGUNTA',
            history: [
                { role: 'user', text: 'mensaje anterior' },
                { role: 'model', text: 'respuesta anterior' }
            ]
        });
        assert.equal(response.restricted, true);
        assert.match(response.text, /inclinación/i);
        assert.equal(
            received.systemPrompt.includes('CONTENIDO_SECRETO_DE_LA_PREGUNTA'),
            false
        );
        assert.deepEqual(received.history, []);
        assert.match(received.systemPrompt, /no indiques alternativas correctas/i);
    });
});
