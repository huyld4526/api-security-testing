BEGIN;

-- Requests people write by hand. Collections and environments are shared by the team;
-- the values of secret variables belong to the person who entered them.
CREATE TABLE client_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  definition jsonb NOT NULL,
  variables jsonb NOT NULL DEFAULT '[]'::jsonb,
  revision integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE client_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id uuid NOT NULL REFERENCES client_collections(id) ON DELETE CASCADE,
  parent_id uuid,
  kind text NOT NULL CHECK (kind IN ('folder','request')),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  position double precision NOT NULL,
  definition jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  UNIQUE (id, collection_id),
  -- A folder and what it holds are always in one collection.
  FOREIGN KEY (parent_id, collection_id) REFERENCES client_items(id, collection_id) ON DELETE CASCADE
);
CREATE INDEX client_items_tree_idx ON client_items (collection_id, parent_id, position);

CREATE TABLE client_environments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  variables jsonb NOT NULL DEFAULT '[]'::jsonb,
  revision integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Encrypted by the application with a key that is not in the database.
CREATE TABLE client_secrets (
  environment_id uuid NOT NULL REFERENCES client_environments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  secret bytea NOT NULL,
  PRIMARY KEY (environment_id, user_id, name)
);

CREATE TABLE client_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  request jsonb NOT NULL,
  status integer,
  duration integer,
  problem text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX client_history_user_idx ON client_history (user_id, created_at DESC);

COMMIT;
