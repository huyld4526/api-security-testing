BEGIN;

CREATE TABLE proposal_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_version_id uuid NOT NULL REFERENCES target_versions(id) ON DELETE RESTRICT,
  provider text NOT NULL,
  model text NOT NULL,
  -- True when the operations were sent to a service outside this machine.
  external boolean NOT NULL,
  status text NOT NULL DEFAULT 'RUNNING' CHECK (status IN ('RUNNING','COMPLETED','FAILED','CANCELLED')),
  operations_total integer NOT NULL CHECK (operations_total > 0),
  operations_done integer NOT NULL DEFAULT 0 CHECK (operations_done BETWEEN 0 AND operations_total),
  error_message text,
  requested_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (id, target_version_id),
  CHECK ((status = 'RUNNING') = (finished_at IS NULL))
);
CREATE INDEX proposal_batches_version_idx ON proposal_batches (target_version_id, created_at DESC);
-- A local model uses most of the machine, so batches do not overlap.
CREATE UNIQUE INDEX proposal_batches_running_idx ON proposal_batches ((true)) WHERE status = 'RUNNING';

-- Suggestions only. Nothing here is executable, and no run reads this table.
CREATE TABLE test_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL,
  target_version_id uuid NOT NULL,
  endpoint_id uuid NOT NULL,
  category text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('CRITICAL','HIGH','MEDIUM','LOW')),
  title text NOT NULL,
  reason text NOT NULL,
  expected text NOT NULL,
  status text NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED','ACCEPTED','REJECTED')),
  decided_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (batch_id, target_version_id) REFERENCES proposal_batches (id, target_version_id) ON DELETE RESTRICT,
  FOREIGN KEY (endpoint_id, target_version_id) REFERENCES endpoints (id, target_version_id) ON DELETE RESTRICT,
  -- A rejected idea is not suggested again.
  UNIQUE (endpoint_id, category),
  CHECK ((status = 'PROPOSED') = (decided_by IS NULL)),
  CHECK ((decided_by IS NULL) = (decided_at IS NULL))
);

COMMIT;
