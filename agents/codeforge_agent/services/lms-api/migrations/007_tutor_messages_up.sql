-- The AI tutor's conversation with a learner about one problem: what the
-- learner asked (a question, or "next hint") and the tutor's reply. The hint
-- ladder (1 Understand, 2 Approach, 3 Steps, 4 Pinpoint) is rebuilt from the
-- replies' hint_level, and seen_submission_id is the learner's latest run when
-- a hint was given, so the next hint can require a new run first.
-- created_at is DATETIME written as UTC_TIMESTAMP() (like coding_assessments),
-- so the daily cap counts UTC days whatever the session time zone is.
CREATE TABLE tutor_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  problem_id BIGINT UNSIGNED NOT NULL,
  role ENUM('student','tutor') NOT NULL,
  kind ENUM('hint','question') NOT NULL,
  hint_level TINYINT UNSIGNED NULL,
  learner_level VARCHAR(16) NOT NULL,
  seen_submission_id BIGINT UNSIGNED NULL,
  content JSON NOT NULL,
  source VARCHAR(16) NULL,
  created_at DATETIME(6) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_tutor_messages_thread (student_id, problem_id, id),
  KEY idx_tutor_messages_daily (student_id, problem_id, role, created_at),
  CONSTRAINT fk_tutor_messages_student FOREIGN KEY (student_id)
    REFERENCES students (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_tutor_messages_problem FOREIGN KEY (problem_id)
    REFERENCES coding_problems (id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
