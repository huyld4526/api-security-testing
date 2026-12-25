BEGIN;

-- An imported OpenAPI file is reduced to its operations; the file itself is not kept,
-- only its hash. Files stored elsewhere still need a storage key.
ALTER TABLE input_sources
  DROP CONSTRAINT input_sources_payload_check,
  ADD CONSTRAINT input_sources_payload_check CHECK (
    ((source_type = 'REPORT') = (input_format = 'NORMALIZED_REPORT')) AND
    ((source_type = 'SUITE') = (input_format = 'TEST_SUITE')) AND
    ((source_type = 'FILE' AND file_name IS NOT NULL AND source_url IS NULL AND
       (storage_key IS NOT NULL OR (input_format = 'OPENAPI_SPEC' AND content_hash IS NOT NULL))) OR
     (source_type = 'URL' AND source_url IS NOT NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL) OR
     (source_type IN ('REPORT','SUITE') AND source_url IS NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL))
  );

COMMIT;
