-- Preserve all old attempts and immutable receipts. No backfill or recompute.
ALTER TABLE activity_attempts ADD COLUMN feedback_code text
  CHECK (feedback_code IS NULL OR
    (feedback_code = 'target_form_needed' AND outcome = 'incorrect' AND error_category = 'form'
      AND content_schema_version = '1.8' AND evaluator_version = 'deterministic-text-1.1.0'));
