-- Applied by database/migrate.mjs after every migration run. Safe to repeat.
-- A new role has no password and cannot sign in until the operator sets one.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'n52_app') THEN
    CREATE ROLE n52_app LOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO n52_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO n52_app;
-- The application can add to the audit trail and the approval history, not rewrite them.
REVOKE UPDATE, DELETE ON audit_logs FROM n52_app;
REVOKE DELETE ON scan_scopes FROM n52_app;
REVOKE ALL ON schema_migrations FROM n52_app;
