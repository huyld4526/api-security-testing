BEGIN;

CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE, display_name text NOT NULL,
 role text NOT NULL CHECK (role IN ('ADMIN','ANALYST','VIEWER')), external_user_id text UNIQUE,
 is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE targets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE,
 application_type text NOT NULL CHECK (application_type IN ('REST_API','WEB_APP','MOBILE_APP')),
 description text, created_by uuid REFERENCES users(id) ON DELETE RESTRICT, is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE target_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), target_id uuid NOT NULL REFERENCES targets(id) ON DELETE RESTRICT,
 version_label text NOT NULL, base_url text NOT NULL, environment text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(target_id, version_label, environment)
);
CREATE TABLE input_sources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), target_version_id uuid NOT NULL REFERENCES target_versions(id) ON DELETE RESTRICT,
 input_format text NOT NULL CHECK (input_format IN ('OPENAPI_SPEC','POSTMAN_COLLECTION','PROXY_HAR_TRAFFIC','WEB_URL_CRAWL')),
 source_type text NOT NULL CHECK (source_type IN ('FILE','URL')),
 file_name text, file_size bigint CHECK (file_size >= 0), storage_key text, source_url text, content_hash text,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((source_type='FILE' AND file_name IS NOT NULL AND storage_key IS NOT NULL AND source_url IS NULL) OR (source_type='URL' AND source_url IS NOT NULL AND file_name IS NULL AND file_size IS NULL AND storage_key IS NULL)),
 UNIQUE(id, target_version_id)
);
CREATE TABLE endpoints (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), target_version_id uuid NOT NULL REFERENCES target_versions(id) ON DELETE RESTRICT,
 method text NOT NULL CHECK (method IN ('GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS','TRACE')),
 path_template text NOT NULL, operation_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 UNIQUE(target_version_id,method,path_template), UNIQUE(id,target_version_id)
);
CREATE TABLE input_source_endpoints (
 input_source_id uuid NOT NULL, endpoint_id uuid NOT NULL, target_version_id uuid NOT NULL,
 PRIMARY KEY(input_source_id,endpoint_id),
 FOREIGN KEY(input_source_id,target_version_id) REFERENCES input_sources(id,target_version_id) ON DELETE RESTRICT,
 FOREIGN KEY(endpoint_id,target_version_id) REFERENCES endpoints(id,target_version_id) ON DELETE RESTRICT
);
CREATE TABLE scan_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), target_version_id uuid NOT NULL REFERENCES target_versions(id) ON DELETE RESTRICT,
 input_source_id uuid NOT NULL, status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','COMPLETED','FAILED','CANCELLED')),
 requested_by uuid REFERENCES users(id) ON DELETE RESTRICT, config_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
 started_at timestamptz, finished_at timestamptz, error_message text, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(input_source_id,target_version_id) REFERENCES input_sources(id,target_version_id) ON DELETE RESTRICT,
 CHECK (finished_at IS NULL OR (started_at IS NOT NULL AND finished_at >= started_at)), UNIQUE(id,target_version_id)
);
CREATE TABLE scan_steps (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scan_run_id uuid NOT NULL REFERENCES scan_runs(id) ON DELETE RESTRICT,
 step_order smallint NOT NULL CHECK (step_order BETWEEN 1 AND 11), step_key text NOT NULL,
 status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','COMPLETED','FAILED','SKIPPED')),
 started_at timestamptz, finished_at timestamptz, error_message text, UNIQUE(scan_run_id,step_order), UNIQUE(scan_run_id,step_key),
 CHECK (finished_at IS NULL OR (started_at IS NOT NULL AND finished_at >= started_at))
);
CREATE TABLE engine_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scan_run_id uuid NOT NULL REFERENCES scan_runs(id) ON DELETE RESTRICT,
 engine text NOT NULL CHECK (engine IN ('NEWMAN','ZAP','SCHEMATHESIS')),
 status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','COMPLETED','FAILED','SKIPPED')),
 engine_version text, started_at timestamptz, finished_at timestamptz, error_message text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 CHECK (finished_at IS NULL OR (started_at IS NOT NULL AND finished_at >= started_at))
);
CREATE TABLE test_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scan_run_id uuid NOT NULL, target_version_id uuid NOT NULL, endpoint_id uuid NOT NULL,
 suite text NOT NULL CHECK (suite IN ('API1_BOLA','API5_BFLA','AUTHN','API4_RATE_LIMITING','SECURITY_HEADERS')),
 title text NOT NULL, expected_result text NOT NULL, status text NOT NULL CHECK (status IN ('PENDING','PASS','FAIL','ERROR','SKIPPED')),
 FOREIGN KEY(scan_run_id,target_version_id) REFERENCES scan_runs(id,target_version_id) ON DELETE RESTRICT,
 FOREIGN KEY(endpoint_id,target_version_id) REFERENCES endpoints(id,target_version_id) ON DELETE RESTRICT,
 UNIQUE(id,scan_run_id,endpoint_id)
);
CREATE TABLE findings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scan_run_id uuid NOT NULL, test_case_id uuid NOT NULL, endpoint_id uuid NOT NULL,
 fingerprint text NOT NULL, category text NOT NULL, severity text NOT NULL CHECK (severity IN ('CRITICAL','HIGH','MEDIUM','LOW')),
 result text NOT NULL CHECK (result IN ('PASS','FAIL','ERROR','SKIPPED')), title text NOT NULL, description text NOT NULL,
 expected_result text NOT NULL, actual_result text NOT NULL, remediation text, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(test_case_id,scan_run_id,endpoint_id) REFERENCES test_cases(id,scan_run_id,endpoint_id) ON DELETE RESTRICT,
 UNIQUE(scan_run_id,fingerprint), UNIQUE(id,scan_run_id)
);
CREATE TABLE finding_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), finding_id uuid NOT NULL REFERENCES findings(id) ON DELETE RESTRICT,
 actor text NOT NULL CHECK (actor IN ('USER_A','USER_B','SYSTEM')), request_sanitized text NOT NULL, response_sanitized text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE retest_comparisons (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), baseline_scan_id uuid NOT NULL REFERENCES scan_runs(id) ON DELETE RESTRICT,
 comparison_scan_id uuid NOT NULL REFERENCES scan_runs(id) ON DELETE RESTRICT,
 created_by uuid REFERENCES users(id) ON DELETE RESTRICT, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (baseline_scan_id <> comparison_scan_id), UNIQUE(baseline_scan_id,comparison_scan_id), UNIQUE(id,baseline_scan_id,comparison_scan_id)
);
CREATE TABLE retest_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), comparison_id uuid NOT NULL, baseline_scan_id uuid NOT NULL, comparison_scan_id uuid NOT NULL,
 baseline_finding_id uuid, comparison_finding_id uuid,
 change_type text NOT NULL CHECK (change_type IN ('FIXED','STILL_VULNERABLE','REGRESSION','STILL_SECURE','NOT_COMPARABLE')),
 FOREIGN KEY(comparison_id,baseline_scan_id,comparison_scan_id) REFERENCES retest_comparisons(id,baseline_scan_id,comparison_scan_id) ON DELETE RESTRICT,
 FOREIGN KEY(baseline_finding_id,baseline_scan_id) REFERENCES findings(id,scan_run_id) ON DELETE RESTRICT,
 FOREIGN KEY(comparison_finding_id,comparison_scan_id) REFERENCES findings(id,scan_run_id) ON DELETE RESTRICT,
 CHECK (baseline_finding_id IS NOT NULL OR comparison_finding_id IS NOT NULL),
 CHECK (change_type='NOT_COMPARABLE' OR (baseline_finding_id IS NOT NULL AND comparison_finding_id IS NOT NULL)),
 UNIQUE(comparison_id,baseline_finding_id), UNIQUE(comparison_id,comparison_finding_id)
);
CREATE FUNCTION validate_retest_target() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (SELECT tv.target_id FROM scan_runs s JOIN target_versions tv ON tv.id=s.target_version_id WHERE s.id=NEW.baseline_scan_id)
    IS DISTINCT FROM (SELECT tv.target_id FROM scan_runs s JOIN target_versions tv ON tv.id=s.target_version_id WHERE s.id=NEW.comparison_scan_id) THEN
   RAISE EXCEPTION 'Re-test runs must belong to the same target';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER retest_same_target BEFORE INSERT OR UPDATE ON retest_comparisons FOR EACH ROW EXECUTE FUNCTION validate_retest_target();
CREATE TABLE kiwi_sync_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scan_run_id uuid NOT NULL REFERENCES scan_runs(id) ON DELETE RESTRICT,
 status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','COMPLETED','FAILED')),
 attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0), started_at timestamptz, finished_at timestamptz, error_message text,
 created_at timestamptz NOT NULL DEFAULT now(), CHECK (finished_at IS NULL OR (started_at IS NOT NULL AND finished_at >= started_at))
);
CREATE TABLE kiwi_mappings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kiwi_instance text NOT NULL, local_type text NOT NULL CHECK (local_type IN ('TARGET','SCAN_RUN','TEST_CASE','TEST_PLAN')),
 local_id uuid NOT NULL, kiwi_type text NOT NULL CHECK (kiwi_type IN ('PRODUCT','TEST_PLAN','TEST_CASE','TEST_RUN')),
 kiwi_id text NOT NULL, kiwi_url text, last_synced_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(kiwi_instance,local_type,local_id,kiwi_type), UNIQUE(kiwi_instance,kiwi_type,kiwi_id)
);
CREATE TABLE audit_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid REFERENCES users(id) ON DELETE RESTRICT,
 action text NOT NULL, resource_type text NOT NULL, resource_id uuid NOT NULL, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX scan_runs_target_created_idx ON scan_runs(target_version_id,created_at DESC);
CREATE INDEX findings_filter_idx ON findings(scan_run_id,category,severity,result);
CREATE INDEX findings_fingerprint_idx ON findings(fingerprint);
CREATE INDEX audit_logs_resource_idx ON audit_logs(resource_type,resource_id,created_at DESC);
COMMIT;
