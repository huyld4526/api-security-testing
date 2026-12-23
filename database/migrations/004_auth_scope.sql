BEGIN;

-- An account without a password hash cannot sign in.
ALTER TABLE users ADD COLUMN password_hash text;
CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));

-- Only a hash of the session token is stored.
CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- Failed sign-ins for unknown accounts have no resource to point at.
ALTER TABLE audit_logs ALTER COLUMN resource_id DROP NOT NULL;
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);

CREATE TABLE scan_scopes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_version_id uuid NOT NULL REFERENCES target_versions(id) ON DELETE RESTRICT,
  base_url text NOT NULL,
  purpose text NOT NULL,
  routes jsonb NOT NULL CHECK (jsonb_typeof(routes) = 'array' AND jsonb_array_length(routes) BETWEEN 1 AND 100),
  accounts text[] NOT NULL DEFAULT '{}',
  max_requests integer NOT NULL CHECK (max_requests BETWEEN 1 AND 256),
  valid_from timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','REVOKED')),
  requested_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  decision_note text,
  revoked_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  revoked_at timestamptz,
  UNIQUE (id, target_version_id),
  CHECK (expires_at > valid_from AND expires_at <= valid_from + interval '30 days'),
  CHECK ((status = 'PENDING') = (decided_by IS NULL)),
  CHECK ((decided_by IS NULL) = (decided_at IS NULL)),
  CHECK ((status = 'REVOKED') = (revoked_by IS NOT NULL)),
  CHECK ((revoked_by IS NULL) = (revoked_at IS NULL)),
  -- Nobody approves their own request. Withdrawing it is fine.
  CHECK (status = 'REJECTED' OR decided_by <> requested_by)
);
CREATE INDEX scan_scopes_version_idx ON scan_scopes (target_version_id, requested_at DESC);

-- What was approved is exactly what was requested: only the decision may change.
CREATE FUNCTION guard_scan_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE decision CONSTANT text[] := '{status,decided_by,decided_at,decision_note,revoked_by,revoked_at}';
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'PENDING' THEN
      RAISE EXCEPTION 'A scope starts as a pending request' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF to_jsonb(NEW) - decision <> to_jsonb(OLD) - decision THEN
    RAISE EXCEPTION 'A scope cannot be edited; submit a new request' USING ERRCODE = 'check_violation';
  END IF;
  IF (OLD.status = 'PENDING' AND NEW.status IN ('APPROVED','REJECTED')) OR
     (OLD.status = 'APPROVED' AND NEW.status = 'REVOKED' AND
      (NEW.decided_by, NEW.decided_at) = (OLD.decided_by, OLD.decided_at)) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Scope cannot change from % to %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER scan_scope_guard BEFORE INSERT OR UPDATE ON scan_scopes FOR EACH ROW EXECUTE FUNCTION guard_scan_scope();

-- Imported reports are stored as COMPLETED and have no scope. A run that is
-- queued or starts executing needs a scope that is active at that moment.
ALTER TABLE scan_runs
  ADD COLUMN scope_id uuid,
  ADD FOREIGN KEY (scope_id, target_version_id) REFERENCES scan_scopes (id, target_version_id) ON DELETE RESTRICT;
CREATE FUNCTION require_active_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.scope_id IS DISTINCT FROM OLD.scope_id THEN
      RAISE EXCEPTION 'The scope of a run cannot change' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.status = OLD.status THEN RETURN NEW; END IF;
  END IF;
  IF NEW.status IN ('PENDING','RUNNING') THEN
    -- The share lock makes a concurrent revocation wait for this decision.
    PERFORM 1 FROM scan_scopes s
      JOIN target_versions v ON v.id = s.target_version_id
      JOIN targets t ON t.id = v.target_id
      WHERE s.id = NEW.scope_id AND s.target_version_id = NEW.target_version_id AND s.status = 'APPROVED'
        AND s.valid_from <= clock_timestamp() AND s.expires_at > clock_timestamp()
        AND s.base_url = v.base_url AND t.is_active
      FOR SHARE OF s;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No active approved scope covers this run' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER scan_run_scope BEFORE INSERT OR UPDATE ON scan_runs FOR EACH ROW EXECUTE FUNCTION require_active_scope();

COMMIT;
