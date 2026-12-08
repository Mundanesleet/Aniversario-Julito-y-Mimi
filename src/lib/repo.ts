import { randomBytes, randomUUID } from "node:crypto";
import { DEFAULT_SETTINGS } from "./defaults.ts";
import type { Invitation, InvitationInput, RsvpStatus, Settings } from "./types.ts";

export type Statement = { text: string; params?: unknown[] };

export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Ejecuta todas las sentencias de forma atómica. */
  transaction(statements: Statement[]): Promise<void>;
}

type Row = {
  id: string;
  token: string;
  name: string;
  type: Invitation["type"];
  guest_id: string;
  guest_name: string;
  status: RsvpStatus;
  responded_at: Date | string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SELECT = `
  SELECT i.id, i.token, i.name, i.type,
         g.id AS guest_id, g.name AS guest_name, g.status, g.responded_at
    FROM invitations i
    JOIN guests g ON g.invitation_id = i.id`;
const ORDER = ` ORDER BY i.created_at DESC, i.id, g.position`;

function group(rows: Row[]): Invitation[] {
  const map = new Map<string, Invitation>();
  for (const row of rows) {
    let invitation = map.get(row.id);
    if (!invitation) {
      invitation = { id: row.id, token: row.token, name: row.name, type: row.type, guests: [] };
      map.set(row.id, invitation);
    }
    invitation.guests.push({
      id: row.guest_id,
      name: row.guest_name,
      status: row.status,
      respondedAt: row.responded_at ? new Date(row.responded_at).toISOString() : null,
    });
  }
  return [...map.values()];
}

export async function listInvitations(db: Db): Promise<Invitation[]> {
  return group(await db.query<Row>(SELECT + ORDER));
}

export async function findInvitationByToken(db: Db, token: string): Promise<Invitation | null> {
  return group(await db.query<Row>(`${SELECT} WHERE i.token = $1${ORDER}`, [token]))[0] ?? null;
}

export async function findInvitationById(db: Db, id: string): Promise<Invitation | null> {
  if (!UUID.test(id)) return null;
  return group(await db.query<Row>(`${SELECT} WHERE i.id = $1${ORDER}`, [id]))[0] ?? null;
}

const insertGuest = (invitationId: string, name: string, position: number): Statement => ({
  text: `INSERT INTO guests (id, invitation_id, name, position) VALUES ($1, $2, $3, $4)`,
  params: [randomUUID(), invitationId, name, position],
});

export async function createInvitation(db: Db, input: InvitationInput): Promise<string> {
  const id = randomUUID();
  const token = randomBytes(9).toString("base64url");
  await db.transaction([
    {
      text: `INSERT INTO invitations (id, token, name, type) VALUES ($1, $2, $3, $4)`,
      params: [id, token, input.name, input.type],
    },
    ...input.guests.map((guest, position) => insertGuest(id, guest.name, position)),
  ]);
  return id;
}

/** Conserva el enlace y las respuestas de las personas que siguen en la invitación. */
export async function updateInvitation(db: Db, id: string, input: InvitationInput): Promise<boolean> {
  const current = await findInvitationById(db, id);
  if (!current) return false;
  const known = new Set(current.guests.map((g) => g.id));
  const kept = input.guests.flatMap((g) => (g.id && known.has(g.id) ? [g.id] : []));

  await db.transaction([
    { text: `UPDATE invitations SET name = $2, type = $3 WHERE id = $1`, params: [id, input.name, input.type] },
    {
      text: `DELETE FROM guests WHERE invitation_id = $1 AND id::text <> ALL (string_to_array($2, ','))`,
      params: [id, kept.join(",")],
    },
    ...input.guests.map((guest, position) =>
      guest.id && known.has(guest.id)
        ? {
            text: `UPDATE guests SET name = $2, position = $3 WHERE id = $1`,
            params: [guest.id, guest.name, position],
          }
        : insertGuest(id, guest.name, position),
    ),
  ]);
  return true;
}

export async function deleteInvitation(db: Db, id: string): Promise<void> {
  if (!UUID.test(id)) return;
  await db.query(`DELETE FROM invitations WHERE id = $1`, [id]);
}

/** Solo actualiza si la persona pertenece a la invitación de ese enlace. */
export async function respond(
  db: Db,
  token: string,
  guestId: string,
  status: Exclude<RsvpStatus, "pending">,
): Promise<boolean> {
  if (!UUID.test(guestId) || (status !== "confirmed" && status !== "declined")) return false;
  const rows = await db.query(
    `UPDATE guests g SET status = $3, responded_at = now()
       FROM invitations i
      WHERE g.invitation_id = i.id AND i.token = $1 AND g.id = $2
  RETURNING g.id`,
    [token, guestId, status],
  );
  return rows.length === 1;
}

export async function getSettings(db: Db): Promise<Settings> {
  const [row] = await db.query<{ data: Partial<Settings> }>(`SELECT data FROM settings WHERE id = 1`);
  return { ...DEFAULT_SETTINGS, ...row?.data };
}

export async function saveSettings(db: Db, settings: Settings): Promise<void> {
  await db.query(
    `INSERT INTO settings (id, data) VALUES (1, $1::jsonb)
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
    [JSON.stringify(settings)],
  );
}
