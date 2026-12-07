-- A Professional assessment ended by proctoring (too many warnings): closed
-- at once as not passed, whatever was scored before. The learner starts a
-- new attempt.
ALTER TABLE coding_assessments
  MODIFY COLUMN status ENUM('in_progress','submitted','expired','terminated') NOT NULL DEFAULT 'in_progress';
