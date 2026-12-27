BEGIN;

-- Who saved a request last, so a conflict can say whose version is on the server.
ALTER TABLE client_items
  ADD COLUMN updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN updated_at timestamptz;

COMMIT;
