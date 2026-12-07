UPDATE coding_assessments SET status='expired' WHERE status='terminated';
-- statement-breakpoint
ALTER TABLE coding_assessments
  MODIFY COLUMN status ENUM('in_progress','submitted','expired') NOT NULL DEFAULT 'in_progress';
