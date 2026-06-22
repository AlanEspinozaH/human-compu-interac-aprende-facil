CREATE TABLE IF NOT EXISTS learning_sessions (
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
            'completed'
        )),
    source_type TEXT CHECK(source_type IN ('text', 'pdf') OR source_type IS NULL),
    source_name TEXT,
    source_size INTEGER CHECK(source_size IS NULL OR source_size >= 0),
    source_hash TEXT,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME,
    FOREIGN KEY(student_id) REFERENCES students(id)
);

CREATE INDEX IF NOT EXISTS idx_learning_sessions_student
    ON learning_sessions(student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS stage_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    stage_id TEXT NOT NULL
        CHECK(stage_id IN ('diagnostic', 'reinforcement', 'assessment')),
    status TEXT NOT NULL DEFAULT 'locked'
        CHECK(status IN ('locked', 'available', 'in_progress', 'completed')),
    progress_json TEXT NOT NULL DEFAULT '{}',
    started_at DATETIME,
    completed_at DATETIME,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(session_id, stage_id),
    FOREIGN KEY(session_id) REFERENCES learning_sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_stage_progress_session
    ON stage_progress(session_id);

CREATE TABLE IF NOT EXISTS subtopic_mastery (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    concept_id TEXT NOT NULL,
    name TEXT NOT NULL,
    mastery_score REAL NOT NULL DEFAULT 0
        CHECK(mastery_score >= 0 AND mastery_score <= 1),
    classification TEXT NOT NULL DEFAULT 'unknown'
        CHECK(classification IN ('unknown', 'strength', 'weakness')),
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
    source_stage TEXT
        CHECK(source_stage IN ('diagnostic', 'reinforcement', 'assessment')
            OR source_stage IS NULL),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(session_id, concept_id),
    FOREIGN KEY(session_id) REFERENCES learning_sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_subtopic_mastery_session_active
    ON subtopic_mastery(session_id, active);

CREATE TABLE IF NOT EXISTS assessment_attempts (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    attempt_type TEXT NOT NULL
        CHECK(attempt_type IN ('diagnostic', 'assessment')),
    attempt_number INTEGER NOT NULL CHECK(attempt_number > 0),
    score REAL CHECK(score IS NULL OR (score >= 0 AND score <= 100)),
    passed INTEGER CHECK(passed IS NULL OR passed IN (0, 1)),
    started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME,
    UNIQUE(session_id, attempt_type, attempt_number),
    FOREIGN KEY(session_id) REFERENCES learning_sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_assessment_attempts_session
    ON assessment_attempts(session_id, attempt_type, attempt_number);

CREATE TABLE IF NOT EXISTS assessment_questions (
    id TEXT PRIMARY KEY,
    attempt_id TEXT NOT NULL,
    subtopic_id TEXT,
    position INTEGER NOT NULL CHECK(position > 0),
    question_type TEXT NOT NULL DEFAULT 'multiple_choice',
    question_text TEXT NOT NULL,
    options_json TEXT NOT NULL DEFAULT '[]',
    correct_answer_json TEXT,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(attempt_id, position),
    FOREIGN KEY(attempt_id) REFERENCES assessment_attempts(id) ON DELETE CASCADE,
    FOREIGN KEY(subtopic_id) REFERENCES subtopic_mastery(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_assessment_questions_attempt
    ON assessment_questions(attempt_id, position);

CREATE TABLE IF NOT EXISTS assessment_answers (
    id TEXT PRIMARY KEY,
    question_id TEXT NOT NULL UNIQUE,
    answer_json TEXT NOT NULL,
    is_correct INTEGER CHECK(is_correct IS NULL OR is_correct IN (0, 1)),
    feedback TEXT,
    answered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(question_id) REFERENCES assessment_questions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS flashcards (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    subtopic_id TEXT,
    front TEXT NOT NULL,
    back TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(session_id) REFERENCES learning_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY(subtopic_id) REFERENCES subtopic_mastery(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_flashcards_session_active
    ON flashcards(session_id, active);

CREATE TABLE IF NOT EXISTS flashcard_reviews (
    id TEXT PRIMARY KEY,
    flashcard_id TEXT NOT NULL,
    confidence INTEGER NOT NULL CHECK(confidence BETWEEN 1 AND 5),
    was_correct INTEGER CHECK(was_correct IS NULL OR was_correct IN (0, 1)),
    review_number INTEGER NOT NULL CHECK(review_number > 0),
    reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(flashcard_id, review_number),
    FOREIGN KEY(flashcard_id) REFERENCES flashcards(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_flashcard
    ON flashcard_reviews(flashcard_id, reviewed_at DESC);
