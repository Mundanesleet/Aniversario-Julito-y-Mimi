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
  // Importación y envío (solo se agregan columnas; no se toca lo existente)
  `ALTER TABLE guests ADD COLUMN IF NOT EXISTS phone text`,
  `ALTER TABLE guests ADD COLUMN IF NOT EXISTS opened_at timestamptz`,
  `ALTER TABLE guests ADD COLUMN IF NOT EXISTS sent_at timestamptz`,
  `ALTER TABLE guests ADD COLUMN IF NOT EXISTS import_key text`,
  // Impide importar dos veces a la misma persona, incluso con reintentos simultáneos
  `CREATE UNIQUE INDEX IF NOT EXISTS guests_import_key_idx ON guests (import_key) WHERE import_key IS NOT NULL`,
  // Historial de envíos: guarda con qué nombre, número y enlace se envió cada vez,
  // para que corregir datos después no reescriba lo que ya se mandó.
  `CREATE TABLE IF NOT EXISTS delivery_log (
     id uuid PRIMARY KEY,
     guest_id uuid NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
     event text NOT NULL CHECK (event IN ('opened', 'sent', 'pending')),
     name text NOT NULL,
     phone text,
     token text NOT NULL,
     at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS delivery_log_guest_idx ON delivery_log (guest_id, at)`,
  `CREATE TABLE IF NOT EXISTS settings (
     id integer PRIMARY KEY CHECK (id = 1),
     data jsonb NOT NULL
   )`,
];
