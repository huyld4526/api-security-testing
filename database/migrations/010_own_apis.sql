BEGIN;

-- People add their own APIs. Test accounts belong to one version, because another
-- version usually runs on another server with other data.
CREATE TABLE access_profiles (
  target_version_id uuid PRIMARY KEY REFERENCES target_versions(id) ON DELETE RESTRICT,
  auth jsonb NOT NULL,
  admin_operations text[] NOT NULL DEFAULT '{}',
  updated_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- "secret" is encrypted by the application with a key that is not in the database.
CREATE TABLE access_accounts (
  target_version_id uuid NOT NULL REFERENCES access_profiles(target_version_id) ON DELETE CASCADE,
  slot text NOT NULL CHECK (slot IN ('user-a','user-b','admin')),
  username text,
  secret bytea NOT NULL,
  objects jsonb NOT NULL DEFAULT '{}'::jsonb,
  PRIMARY KEY (target_version_id, slot)
);

-- A real API has more operations than the lab.
ALTER TABLE scan_scopes
  DROP CONSTRAINT scan_scopes_max_requests_check,
  DROP CONSTRAINT scan_scopes_routes_check,
  ADD CONSTRAINT scan_scopes_max_requests_check CHECK (max_requests BETWEEN 1 AND 2000),
  ADD CONSTRAINT scan_scopes_routes_check CHECK (jsonb_typeof(routes) = 'array' AND jsonb_array_length(routes) BETWEEN 1 AND 300);

-- A Postman collection is reduced to its operations like an OpenAPI file.
ALTER TABLE input_sources
  DROP CONSTRAINT input_sources_payload_check,
  ADD CONSTRAINT input_sources_payload_check CHECK (
    ((source_type = 'REPORT') = (input_format = 'NORMALIZED_REPORT')) AND
    ((source_type = 'SUITE') = (input_format = 'TEST_SUITE')) AND
    ((source_type = 'FILE' AND file_name IS NOT NULL AND source_url IS NULL AND
       (storage_key IS NOT NULL OR (input_format IN ('OPENAPI_SPEC','POSTMAN_COLLECTION','PROXY_HAR_TRAFFIC') AND content_hash IS NOT NULL))) OR
     (source_type = 'URL' AND source_url IS NOT NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL) OR
     (source_type IN ('REPORT','SUITE') AND source_url IS NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL))
  );

COMMIT;
