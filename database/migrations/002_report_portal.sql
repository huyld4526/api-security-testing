BEGIN;

-- A normalized report records outcomes only; no input artifact is retained.
ALTER TABLE input_sources
  DROP CONSTRAINT input_sources_input_format_check,
  DROP CONSTRAINT input_sources_source_type_check,
  DROP CONSTRAINT input_sources_check,
  ADD CONSTRAINT input_sources_format_check CHECK (input_format IN
    ('OPENAPI_SPEC','POSTMAN_COLLECTION','PROXY_HAR_TRAFFIC','WEB_URL_CRAWL','NORMALIZED_REPORT')),
  ADD CONSTRAINT input_sources_kind_check CHECK (source_type IN ('FILE','URL','REPORT')),
  ADD CONSTRAINT input_sources_payload_check CHECK (
    (source_type = 'FILE' AND input_format <> 'NORMALIZED_REPORT' AND file_name IS NOT NULL AND storage_key IS NOT NULL AND source_url IS NULL) OR
    (source_type = 'URL' AND input_format <> 'NORMALIZED_REPORT' AND source_url IS NOT NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL) OR
    (source_type = 'REPORT' AND input_format = 'NORMALIZED_REPORT' AND source_url IS NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL)
  );

CREATE TABLE kiwi_execution_snapshots (
  kiwi_instance text NOT NULL,
  scan_run_id uuid NOT NULL,
  finding_id uuid NOT NULL,
  kiwi_case_id text NOT NULL,
  status text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kiwi_instance, scan_run_id, finding_id),
  FOREIGN KEY (finding_id, scan_run_id) REFERENCES findings (id, scan_run_id) ON DELETE RESTRICT
);

-- The application role may have been created after migration 001.
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'n52_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON kiwi_execution_snapshots TO n52_app;
  END IF;
END $$;

COMMIT;
