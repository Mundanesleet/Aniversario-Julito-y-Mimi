export const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS invitations (
     id uuid PRIMARY KEY,
     token text NOT NULL UNIQUE,
     name text NOT NULL,
     type text NOT NULL CHECK (type IN ('individual', 'group')),
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS guests (
     id uuid PRIMARY KEY,
     invitation_id uuid NOT NULL REFERENCES invitations(id) ON DELETE CASCADE,
     name text NOT NULL,
     position integer NOT NULL,
     status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'declined')),
     responded_at timestamptz
   )`,
  `CREATE INDEX IF NOT EXISTS guests_invitation_idx ON guests (invitation_id)`,
  `CREATE TABLE IF NOT EXISTS settings (
     id integer PRIMARY KEY CHECK (id = 1),
     data jsonb NOT NULL
   )`,
];
