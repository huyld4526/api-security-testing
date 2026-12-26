BEGIN;

-- Traffic recorded from the mobile app is reduced to methods, paths and status codes.
ALTER TABLE input_sources
  DROP CONSTRAINT input_sources_payload_check,
  ADD CONSTRAINT input_sources_payload_check CHECK (
    ((source_type = 'REPORT') = (input_format = 'NORMALIZED_REPORT')) AND
    ((source_type = 'SUITE') = (input_format = 'TEST_SUITE')) AND
    ((source_type = 'FILE' AND file_name IS NOT NULL AND source_url IS NULL AND
       (storage_key IS NOT NULL OR (input_format IN ('OPENAPI_SPEC','PROXY_HAR_TRAFFIC') AND content_hash IS NOT NULL))) OR
     (source_type = 'URL' AND source_url IS NOT NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL) OR
     (source_type IN ('REPORT','SUITE') AND source_url IS NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL))
  );

CREATE TABLE traffic_operations (
  input_source_id uuid NOT NULL REFERENCES input_sources(id) ON DELETE RESTRICT,
  method text NOT NULL,
  path text NOT NULL,
  calls integer NOT NULL CHECK (calls > 0),
  statuses integer[] NOT NULL,
  PRIMARY KEY (input_source_id, method, path)
);

COMMIT;
