BEGIN;

-- A model's reading of a failed check. It never changes the recorded result.
CREATE TABLE finding_explanations (
  finding_id uuid PRIMARY KEY REFERENCES findings(id) ON DELETE RESTRICT,
  provider text NOT NULL,
  model text NOT NULL,
  external boolean NOT NULL,
  language text NOT NULL CHECK (language IN ('vi','en')),
  explanation text NOT NULL,
  impact text NOT NULL,
  steps jsonb NOT NULL CHECK (jsonb_typeof(steps) = 'array'),
  requested_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
