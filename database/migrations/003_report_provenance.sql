BEGIN;

ALTER TABLE scan_runs
  ADD COLUMN source_run_id text,
  ADD COLUMN report_digest text,
  ADD UNIQUE (target_version_id, source_run_id),
  ADD CHECK ((source_run_id IS NULL AND report_digest IS NULL) OR
             (source_run_id IS NOT NULL AND report_digest IS NOT NULL AND started_at IS NOT NULL AND finished_at IS NOT NULL));

ALTER TABLE test_cases
  ADD COLUMN rule_id text,
  DROP CONSTRAINT test_cases_suite_check,
  ADD CHECK (suite IN ('API1_BOLA','API5_BFLA','AUTHN','API4_RATE_LIMITING','SECURITY_HEADERS',
                       'INPUT_VALIDATION','ERROR_HANDLING','TLS','CORS','LOGGING'));

COMMIT;
