-- Conversational mock interviews (routes/conversation.py): the interview's
-- style, and every message of its two-way conversation.
ALTER TABLE interviews
  ADD COLUMN interview_style VARCHAR(20) NOT NULL DEFAULT 'standard';

CREATE TABLE IF NOT EXISTS interview_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  interview_id INT NOT NULL,
  question_order INT NULL DEFAULT NULL,
  role ENUM('interviewer', 'candidate') NOT NULL,
  kind VARCHAR(32) NOT NULL,
  content TEXT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_interview_messages_interview (interview_id, id),
  CONSTRAINT interview_messages_interview_fk
    FOREIGN KEY (interview_id) REFERENCES interviews (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
