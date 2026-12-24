BEGIN;

-- OWASP API3:2023 covers mass assignment and excessive exposure, API8:2023 covers debug endpoints.
ALTER TABLE test_cases
  DROP CONSTRAINT test_cases_suite_check,
  ADD CONSTRAINT test_cases_suite_check CHECK (suite IN ('API1_BOLA','API3_BOPLA','API5_BFLA','AUTHN','API4_RATE_LIMITING',
    'API8_MISCONFIGURATION','SECURITY_HEADERS','INPUT_VALIDATION','ERROR_HANDLING','TLS','CORS','LOGGING'));

-- A run started from the Portal takes its checks from a test suite in this repository.
ALTER TABLE input_sources
  DROP CONSTRAINT input_sources_format_check,
  DROP CONSTRAINT input_sources_kind_check,
  DROP CONSTRAINT input_sources_payload_check,
  ADD CONSTRAINT input_sources_format_check CHECK (input_format IN
    ('OPENAPI_SPEC','POSTMAN_COLLECTION','PROXY_HAR_TRAFFIC','WEB_URL_CRAWL','NORMALIZED_REPORT','TEST_SUITE')),
  ADD CONSTRAINT input_sources_kind_check CHECK (source_type IN ('FILE','URL','REPORT','SUITE')),
  ADD CONSTRAINT input_sources_payload_check CHECK (
    ((source_type = 'REPORT') = (input_format = 'NORMALIZED_REPORT')) AND
    ((source_type = 'SUITE') = (input_format = 'TEST_SUITE')) AND
    ((source_type = 'FILE' AND file_name IS NOT NULL AND storage_key IS NOT NULL AND source_url IS NULL) OR
     (source_type = 'URL' AND source_url IS NOT NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL) OR
     (source_type IN ('REPORT','SUITE') AND source_url IS NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL))
  );

ALTER TABLE scan_runs ADD COLUMN suite text;
-- Lab targets keep state between requests, so two runs must not overlap.
CREATE UNIQUE INDEX scan_runs_active_idx ON scan_runs (target_version_id) WHERE status IN ('PENDING','RUNNING');

COMMIT;
