import { randomBytes, randomUUID } from "node:crypto";
import { DEFAULT_SETTINGS } from "./defaults.ts";
import { importKey, normalizePhone, normalizeText, type Existing, type ImportGroup } from "./import.ts";
import type { DeliveryEvent, Invitation, InvitationInput, RsvpStatus, Settings } from "./types.ts";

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
  phone: string | null;
  opened_at: Date | string | null;
  sent_at: Date | string | null;
};

const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);
const newToken = () => randomBytes(9).toString("base64url");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SELECT = `
  SELECT i.id, i.token, i.name, i.type,
         g.id AS guest_id, g.name AS guest_name, g.status, g.responded_at,
         g.phone, g.opened_at, g.sent_at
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
      respondedAt: iso(row.responded_at),
      phone: row.phone,
      openedAt: iso(row.opened_at),
      sentAt: iso(row.sent_at),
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

const insertGuest = (invitationId: string, name: string, position: number, phone: string | null = null): Statement => ({
  text: `INSERT INTO guests (id, invitation_id, name, position, phone) VALUES ($1, $2, $3, $4, $5)`,
  params: [randomUUID(), invitationId, name, position, phone],
});

export async function createInvitation(db: Db, input: InvitationInput): Promise<string> {
  const id = randomUUID();
  const token = newToken();
  await db.transaction([
    {
      text: `INSERT INTO invitations (id, token, name, type) VALUES ($1, $2, $3, $4)`,
      params: [id, token, input.name, input.type],
    },
    ...input.guests.map((guest, position) => insertGuest(id, guest.name, position, guest.phone ?? null)),
  ]);
  return id;
}

/**
 * Conserva el enlace, las respuestas y el estado de envío de las personas que siguen en la invitación.
 * Solo cambian nombre, orden y (si se envía) teléfono; quien no aparece en la lista se retira.
 */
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
        ? guest.phone === undefined
          ? {
              text: `UPDATE guests SET name = $2, position = $3 WHERE id = $1 AND invitation_id = $4`,
              params: [guest.id, guest.name, position, id],
            }
          : {
              text: `UPDATE guests SET name = $2, position = $3, phone = $5 WHERE id = $1 AND invitation_id = $4`,
              params: [guest.id, guest.name, position, id, guest.phone],
            }
        : insertGuest(id, guest.name, position, guest.phone ?? null),
    ),
  ]);
  return true;
}

/** Personas de otras invitaciones con el mismo nombre (sin distinguir tildes ni mayúsculas). */
export async function nameConflicts(
  db: Db,
  names: string[],
  excludeInvitationId: string | null,
): Promise<{ name: string; invitation: string }[]> {
  const wanted = new Set(names.map(normalizeText));
  const rows = await db.query<{ name: string; invitation: string; invitation_id: string }>(
    `SELECT g.name, i.name AS invitation, i.id AS invitation_id FROM guests g JOIN invitations i ON i.id = g.invitation_id`,
  );
  return rows
    .filter((r) => r.invitation_id !== excludeInvitationId && wanted.has(normalizeText(r.name)))
    .map(({ name, invitation }) => ({ name, invitation }));
}

/** Retira a una persona de su invitación. Las demás no cambian. No deja una invitación vacía. */
export async function removeGuest(db: Db, guestId: string): Promise<"removed" | "last" | "missing"> {
  if (!UUID.test(guestId)) return "missing";
  const [row] = await db.query<{ total: number | string }>(
    `SELECT count(*) AS total FROM guests WHERE invitation_id = (SELECT invitation_id FROM guests WHERE id = $1)`,
    [guestId],
  );
  if (!row || Number(row.total) === 0) return "missing";
  if (Number(row.total) === 1) return "last";
  const deleted = await db.query(
    `DELETE FROM guests g
      WHERE g.id = $1
        AND (SELECT count(*) FROM guests o WHERE o.invitation_id = g.invitation_id) > 1
  RETURNING g.id`,
    [guestId],
  );
  return deleted.length ? "removed" : "last";
}

/**
 * Mueve a una persona a otra invitación grupal, o a una invitación individual nueva (target = null),
 * con su respuesta, teléfono y estado de envío. Si su invitación anterior queda vacía, se elimina.
 * Devuelve el id de la invitación de destino, o null si no se pudo.
 */
export async function moveGuest(db: Db, guestId: string, target: string | null): Promise<string | null> {
  if (!UUID.test(guestId) || (target !== null && !UUID.test(target))) return null;
  const [guest] = await db.query<{ name: string; invitation_id: string }>(
    `SELECT name, invitation_id FROM guests WHERE id = $1`,
    [guestId],
  );
  if (!guest || guest.invitation_id === target) return null;

  const statements: Statement[] = [];
  let destination = target;
  if (destination === null) {
    destination = randomUUID();
    statements.push({
      text: `INSERT INTO invitations (id, token, name, type) VALUES ($1, $2, $3, 'individual')`,
      params: [destination, newToken(), guest.name],
    });
  } else {
    const [found] = await db.query(`SELECT 1 FROM invitations WHERE id = $1 AND type = 'group'`, [destination]);
    if (!found) return null;
  }
  statements.push(
    {
      text: `UPDATE guests SET invitation_id = $2,
                    position = (SELECT coalesce(max(position), -1) + 1 FROM guests WHERE invitation_id = $2)
              WHERE id = $1 AND invitation_id = $3`,
      params: [guestId, destination, guest.invitation_id],
    },
    {
      text: `DELETE FROM invitations i WHERE i.id = $1 AND NOT EXISTS (SELECT 1 FROM guests g WHERE g.invitation_id = i.id)`,
      params: [guest.invitation_id],
    },
  );
  await db.transaction(statements);
  return destination;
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

/* ---------- Importación y envío ---------- */

export async function getImportContext(db: Db): Promise<Existing> {
  const [guests, groups] = await Promise.all([
    db.query<{ name: string; phone: string | null; import_key: string | null }>(`SELECT name, phone, import_key FROM guests`),
    db.query<{ name: string }>(`SELECT name FROM invitations WHERE type = 'group'`),
  ]);
  return {
    keys: guests.flatMap((g) => (g.import_key ? [g.import_key] : [])),
    names: guests.map((g) => normalizeText(g.name)),
    groups: groups.map((g) => normalizeText(g.name)),
    phones: guests.flatMap((g) => (g.phone ? [{ phone: g.phone, name: g.name }] : [])),
  };
}

/**
 * Crea una invitación importada en una sola transacción: o se guarda completa o no se guarda nada.
 * Si alguien ya estaba importado, la base lo rechaza (código 23505) y no se duplica.
 */
export async function createImportedInvitation(db: Db, group: ImportGroup): Promise<string> {
  const id = randomUUID();
  const token = newToken();
  await db.transaction([
    {
      text: `INSERT INTO invitations (id, token, name, type) VALUES ($1, $2, $3, $4)`,
      params: [id, token, group.name, group.type],
    },
    ...group.members.map((member, position) => ({
      text: `INSERT INTO guests (id, invitation_id, name, position, phone, import_key) VALUES ($1, $2, $3, $4, $5, $6)`,
      params: [randomUUID(), id, member.name, position, member.phone, importKey(member.name, member.phone)],
    })),
  ]);
  return token;
}

const DELIVERY = {
  opened: `UPDATE guests SET opened_at = now() WHERE id = $1 AND phone IS NOT NULL`,
  sent: `UPDATE guests SET sent_at = now() WHERE id = $1 AND phone IS NOT NULL`,
  pending: `UPDATE guests SET sent_at = NULL, opened_at = NULL WHERE id = $1`,
};

/**
 * Solo cambia el estado de envío: nunca toca la respuesta de asistencia.
 * Cada cambio queda en el historial con el nombre, el número y el enlace de ese momento.
 */
export async function setDelivery(db: Db, guestId: string, action: keyof typeof DELIVERY): Promise<boolean> {
  if (!UUID.test(guestId) || !Object.hasOwn(DELIVERY, action)) return false;
  const rows = await db.query(
    `WITH changed AS (${DELIVERY[action]} RETURNING id, name, phone, invitation_id)
     INSERT INTO delivery_log (id, guest_id, event, name, phone, token)
     SELECT $2, c.id, $3, c.name, c.phone, i.token FROM changed c JOIN invitations i ON i.id = c.invitation_id
     RETURNING guest_id`,
    [guestId, randomUUID(), action],
  );
  return rows.length === 1;
}

export async function deliveryHistory(db: Db, invitationId?: string): Promise<DeliveryEvent[]> {
  if (invitationId !== undefined && !UUID.test(invitationId)) return [];
  const rows = await db.query<{
    guest_id: string; event: DeliveryEvent["event"]; name: string; phone: string | null; token: string; at: Date | string;
  }>(
    `SELECT l.guest_id, l.event, l.name, l.phone, l.token, l.at
       FROM delivery_log l JOIN guests g ON g.id = l.guest_id
      ${invitationId ? "WHERE g.invitation_id = $1" : ""}
      ORDER BY l.at DESC`,
    invitationId ? [invitationId] : [],
  );
  return rows.map((r) => ({ guestId: r.guest_id, event: r.event, name: r.name, phone: r.phone, token: r.token, at: iso(r.at)! }));
}

/**
 * Si los datos actuales difieren de los del último envío, explica qué cambió
 * (para ofrecer reenviar con los datos nuevos). null si no hay nada que avisar.
 */
export function changedSinceSent(
  guest: { id: string; name: string; phone: string | null; sentAt: string | null },
  token: string,
  history: DeliveryEvent[],
): string | null {
  if (!guest.sentAt) return null;
  const last = history.find((e) => e.guestId === guest.id && e.event === "sent");
  if (!last) return null;
  const changes = [
    last.phone !== guest.phone && "el teléfono",
    last.token !== token && "el enlace",
    last.name !== guest.name && "el nombre",
  ].filter((c): c is string => Boolean(c));
  if (!changes.length) return null;
  const list = changes.length === 1 ? changes[0] : `${changes.slice(0, -1).join(", ")} y ${changes.at(-1)}`;
  return `Se envió antes de cambiar ${list}.`;
}

export async function setGuestPhone(db: Db, guestId: string, raw: string): Promise<string | null> {
  if (!UUID.test(guestId)) return "Invitado no encontrado.";
  const phone = normalizePhone(raw);
  if (!phone.ok) return phone.suggestion ? `${phone.error} ¿Quisiste decir ${phone.suggestion}?` : phone.error;
  const rows = await db.query(`UPDATE guests SET phone = $2 WHERE id = $1 RETURNING id`, [guestId, phone.value]);
  return rows.length ? null : "Invitado no encontrado.";
}
