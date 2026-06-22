CREATE TABLE IF NOT EXISTS reinforcement_cycles (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    cycle_type TEXT NOT NULL
        CHECK(cycle_type IN ('initial', 'delta')),
    source_attempt_id TEXT,
    generation_mode TEXT NOT NULL
        CHECK(generation_mode IN ('gemini', 'local')),
    status TEXT NOT NULL DEFAULT 'generated'
        CHECK(status IN ('generated', 'in_progress', 'completed')),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME,
    CHECK(
        (cycle_type = 'initial' AND source_attempt_id IS NULL)
        OR
        (cycle_type = 'delta' AND source_attempt_id IS NOT NULL)
    ),
    FOREIGN KEY(session_id)
        REFERENCES learning_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY(source_attempt_id)
        REFERENCES assessment_attempts(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reinforcement_cycles_initial_unique
    ON reinforcement_cycles(session_id)
    WHERE cycle_type = 'initial';

CREATE UNIQUE INDEX IF NOT EXISTS idx_reinforcement_cycles_delta_attempt_unique
    ON reinforcement_cycles(source_attempt_id)
    WHERE cycle_type = 'delta';

CREATE INDEX IF NOT EXISTS idx_reinforcement_cycles_session
    ON reinforcement_cycles(session_id, cycle_type, created_at);

CREATE TABLE IF NOT EXISTS reinforcement_contents (
    id TEXT PRIMARY KEY,
    cycle_id TEXT NOT NULL,
    subtopic_id TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(position >= 0),
    objective TEXT NOT NULL,
    explanation TEXT NOT NULL,
    worked_example TEXT NOT NULL,
    common_error TEXT NOT NULL,
    recommendation_reason TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(cycle_id, subtopic_id),
    FOREIGN KEY(cycle_id)
        REFERENCES reinforcement_cycles(id) ON DELETE CASCADE,
    FOREIGN KEY(subtopic_id)
        REFERENCES subtopic_mastery(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_reinforcement_contents_cycle_position
    ON reinforcement_contents(cycle_id, position);
