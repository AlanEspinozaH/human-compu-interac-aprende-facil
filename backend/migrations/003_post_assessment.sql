ALTER TABLE learning_sessions RENAME TO learning_sessions_v2;

CREATE TABLE learning_sessions (
    id TEXT PRIMARY KEY,
    student_id TEXT NOT NULL,
    topic TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'diagnostic_pending'
        CHECK(status IN (
            'diagnostic_pending',
            'diagnostic_in_progress',
            'reinforcement_available',
            'reinforcement_in_progress',
            'assessment_available',
            'assessment_in_progress',
            'reinforcement_required',
            'support_recommended',
            'paused',
            'completed'
        )),
    consecutive_assessment_failures INTEGER NOT NULL DEFAULT 0
        CHECK(consecutive_assessment_failures >= 0),
    source_type TEXT CHECK(source_type IN ('text', 'pdf') OR source_type IS NULL),
    source_name TEXT,
    source_size INTEGER CHECK(source_size IS NULL OR source_size >= 0),
    source_hash TEXT,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME,
    FOREIGN KEY(student_id) REFERENCES students(id)
);

INSERT INTO learning_sessions (
    id,
    student_id,
    topic,
    status,
    consecutive_assessment_failures,
    source_type,
    source_name,
    source_size,
    source_hash,
    created_at,
    updated_at,
    completed_at
)
SELECT
    id,
    student_id,
    topic,
    status,
    0,
    source_type,
    source_name,
    source_size,
    source_hash,
    created_at,
    updated_at,
    completed_at
FROM learning_sessions_v2;

DROP TABLE learning_sessions_v2;

CREATE INDEX idx_learning_sessions_student
    ON learning_sessions(student_id, created_at DESC);

ALTER TABLE assessment_attempts
    ADD COLUMN failure_streak INTEGER NOT NULL DEFAULT 0
        CHECK(failure_streak >= 0);

ALTER TABLE reinforcement_cycles
    ADD COLUMN activities_json TEXT NOT NULL DEFAULT '{}';

ALTER TABLE reinforcement_cycles
    ADD COLUMN progress_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE question_reports (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    attempt_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    selected_option_id TEXT NOT NULL,
    comment TEXT,
    request_id TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(session_id, request_id),
    UNIQUE(attempt_id, question_id),
    FOREIGN KEY(session_id)
        REFERENCES learning_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY(attempt_id)
        REFERENCES assessment_attempts(id) ON DELETE CASCADE,
    FOREIGN KEY(question_id)
        REFERENCES assessment_questions(id) ON DELETE CASCADE
);

CREATE INDEX idx_question_reports_attempt
    ON question_reports(attempt_id, created_at);

CREATE INDEX idx_question_reports_question
    ON question_reports(question_id, created_at);
