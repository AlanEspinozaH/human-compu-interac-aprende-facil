import Database from 'better-sqlite3';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
    up as repairAssessmentFailureStreak
} from './migrations/004_repair_assessment_failure_streak.js';


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({
    path: path.join(__dirname, '.env'),
    quiet: true
});

const defaultDbPath = path.join(__dirname, 'aprende_facil.sqlite');
const schemaPath = path.join(__dirname, 'schema.sql');

const migrations = [
    {
        version: 1,
        path: path.join(
            __dirname,
            'migrations',
            '001_structured_sessions.sql'
        )
    },
    {
        version: 2,
        path: path.join(
            __dirname,
            'migrations',
            '002_reinforcement_cycles.sql'
        )
    },
    {
        version: 3,
        path: path.join(
            __dirname,
            'migrations',
            '003_post_assessment.sql'
        ),
        requiresForeignKeysOff: true
    },
    {
        version: 4,
        up: repairAssessmentFailureStreak
    }

];

function runMigrations(database) {
    let currentVersion = database.pragma('user_version', {
        simple: true
    });

    for (const migration of migrations) {
        if (migration.version <= currentVersion) {
            continue;
        }

        const requiresForeignKeysOff =
            migration.requiresForeignKeysOff === true;

        if (requiresForeignKeysOff) {
            database.pragma('foreign_keys = OFF');
            database.pragma('legacy_alter_table = ON');
        }

        try {
            const applyMigration = database.transaction(() => {
                if (migration.path) {
                    const sql = fs.readFileSync(
                        migration.path,
                        'utf8'
                    );

                    database.exec(sql);
                } else if (typeof migration.up === 'function') {
                    migration.up(database);
                } else {
                    throw new Error(
                        `La migración ${migration.version} no tiene ` +
                        'un archivo SQL ni una función up.'
                    );
                }

                database.pragma(
                    `user_version = ${migration.version}`
                );
            });

            applyMigration.immediate();
        } finally {
            if (requiresForeignKeysOff) {
                database.pragma('legacy_alter_table = OFF');
                database.pragma('foreign_keys = ON');
            }
        }

        const foreignKeyProblems =
            database.pragma('foreign_key_check');

        if (foreignKeyProblems.length > 0) {
            throw new Error(
                `La migración ${migration.version} dejó ` +
                'referencias de claves foráneas inválidas.'
            );
        }

        currentVersion = migration.version;
    }
}

function seedLegacyData(database) {
    database.prepare(`
        INSERT OR IGNORE INTO students (id, name)
        VALUES ('demo-student', 'Estudiante demo')
    `).run();

    database.prepare(`
        INSERT OR IGNORE INTO learner_model (student_id)
        VALUES ('demo-student')
    `).run();

    const insertProfile = database.prepare(`
        INSERT OR IGNORE INTO voice_profiles
        (code, name, willingness, style, manner, mood, rate, pitch, prompt_rules)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertProfile.run(
        'tutor',
        'Tutor claro',
        'cauteloso',
        'cortés',
        'considerado',
        'positivo moderado',
        0.92,
        1.0,
        'Habla como tutor universitario. Usa frases breves. Corrige errores con respeto. No exageres capacidades del MVP.'
    );

    insertProfile.run(
        'coach',
        'Coach motivador',
        'orientador',
        'cercano',
        'motivador',
        'positivo',
        0.96,
        1.05,
        'Refuerza el avance sin exagerar. Propón una acción concreta al final.'
    );

    insertProfile.run(
        'formal',
        'Formal académico',
        'prudente',
        'formal',
        'preciso',
        'neutral',
        0.88,
        0.95,
        'Usa terminología correcta de IHC. Evita bromas, emojis y afirmaciones no implementadas.'
    );

    insertProfile.run(
        'simple',
        'Modo simple',
        'paciente',
        'simple',
        'accesible',
        'calmado',
        0.85,
        1.0,
        'Usa oraciones cortas. Explica un solo concepto por turno. Evita tecnicismos innecesarios.'
    );
}

export function createDatabase(databasePath = defaultDbPath) {
    const resolvedPath = path.resolve(databasePath);
    const database = new Database(resolvedPath);
    database.pragma('foreign_keys = ON');

    const schema = fs.readFileSync(schemaPath, 'utf8');
    database.exec(schema);
    runMigrations(database);
    seedLegacyData(database);

    return database;
}

export const db = createDatabase(
    process.env.APRENDE_FACIL_DB_PATH || defaultDbPath
);
