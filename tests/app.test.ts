import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { countResponses, formatDate, formatTime, invitationMessage, toCsv, whatsappUrl } from "../src/lib/format.ts";
import {
  createInvitation, deleteInvitation, findInvitationById, findInvitationByToken, getSettings,
  listInvitations, respond, saveSettings, updateInvitation, type Db,
} from "../src/lib/repo.ts";
import { SCHEMA } from "../src/lib/schema.ts";
import { createSessionToken, isSessionTokenValid, passwordMatches } from "../src/lib/session.ts";
import { parseInvitation, parseSettings } from "../src/lib/validation.ts";

async function memoryDb(): Promise<Db> {
  const pg = new PGlite();
  for (const statement of SCHEMA) await pg.query(statement);
  return {
    query: async <T>(text: string, params: unknown[] = []) => (await pg.query<T>(text, params)).rows,
    transaction: async (statements) => {
      await pg.transaction(async (tx) => {
        for (const s of statements) await tx.query(s.text, s.params ?? []);
      });
    },
  };
}

const family = {
  type: "group" as const,
  name: "Familia Pérez",
  guests: [{ name: "Juan Pérez" }, { name: "Laura Gómez" }, { name: "Andrés Pérez" }],
};

test("cuenta personas, no invitaciones, y cada una responde por separado", async () => {
  const db = await memoryDb();
  const id = await createInvitation(db, family);
  await createInvitation(db, { type: "individual", name: "Ana", guests: [{ name: "Ana" }] });
  const invitation = (await findInvitationById(db, id))!;

  assert.equal(await respond(db, invitation.token, invitation.guests[0].id, "confirmed"), true);
  assert.equal(await respond(db, invitation.token, invitation.guests[1].id, "declined"), true);

  assert.deepEqual(countResponses(await listInvitations(db)), {
    invitations: 2, people: 4, confirmed: 1, declined: 1, pending: 2,
  });
});

test("un enlace no puede responder por personas de otra invitación", async () => {
  const db = await memoryDb();
  const a = (await findInvitationById(db, await createInvitation(db, family)))!;
  const b = (await findInvitationById(db, await createInvitation(db, family)))!;
  assert.notEqual(a.token, b.token);
  assert.equal(await respond(db, a.token, b.guests[0].id, "confirmed"), false);
  assert.equal(await respond(db, "no-existe", a.guests[0].id, "confirmed"), false);
  assert.equal(await respond(db, a.token, "basura", "confirmed"), false);
  assert.equal(countResponses(await listInvitations(db)).confirmed, 0);
});

test("editar conserva enlace y respuestas; eliminar borra también las personas", async () => {
  const db = await memoryDb();
  const id = await createInvitation(db, family);
  const before = (await findInvitationById(db, id))!;
  const [juan, laura] = before.guests;
  await respond(db, before.token, juan.id, "confirmed");

  await updateInvitation(db, id, {
    type: "group",
    name: "Familia Pérez Gómez",
    guests: [{ id: juan.id, name: "Juan P." }, { id: laura.id, name: laura.name }, { name: "Sofía" }],
  });

  const after = (await findInvitationByToken(db, before.token))!;
  assert.equal(after.name, "Familia Pérez Gómez");
  assert.deepEqual(after.guests.map((g) => [g.name, g.status]), [
    ["Juan P.", "confirmed"], ["Laura Gómez", "pending"], ["Sofía", "pending"],
  ]);

  await deleteInvitation(db, id);
  assert.equal(await findInvitationByToken(db, before.token), null);
  assert.equal((await db.query("SELECT 1 FROM guests")).length, 0);
});

test("la configuración se guarda y la ubicación se puede actualizar", async () => {
  const db = await memoryDb();
  const settings = await getSettings(db);
  assert.equal(settings.location, "1.832663,-76.016960");
  await saveSettings(db, { ...settings, location: "Salón Los Olivos" });
  await saveSettings(db, { ...settings, location: "Finca La Esperanza" });
  assert.equal((await getSettings(db)).location, "Finca La Esperanza");
});

test("validaciones", () => {
  assert.equal(parseInvitation({ type: "individual", guests: [{ name: "  Ana   Ruiz " }] }).ok, true);
  assert.equal(parseInvitation({ type: "individual", guests: [] }).ok, false);
  // Un grupo puede quedar con una sola persona (por ejemplo, tras retirar a las demás).
  assert.equal(parseInvitation({ type: "group", name: "X", guests: [{ name: "A" }] }).ok, true);
  assert.equal(parseInvitation({ type: "individual", guests: [{ name: "A" }, { name: "B" }] }).ok, false);
  assert.equal(parseInvitation({ type: "group", name: "", guests: [{ name: "A" }, { name: "B" }] }).ok, false);
  assert.equal(parseInvitation(null).ok, false);
  const base = {
    celebrationTitle: "a", coupleNames: "b", phrase: "c", message: "d", signature: "e",
    eventDate: "2027-01-03", eventTime: "17:00", location: "",
  };
  assert.equal(parseSettings(base).ok, true);
  assert.equal(parseSettings({ ...base, eventDate: "2027-02-31" }).ok, false);
  assert.equal(parseSettings({ ...base, eventTime: "25:00" }).ok, false);
});

test("formatos, CSV y WhatsApp", () => {
  assert.equal(formatDate("2027-01-03"), "3 de enero de 2027");
  assert.equal(formatTime("17:00"), "5:00 p. m.");
  const csv = toCsv(
    [{ id: "1", token: "abc", name: 'Los "Rojas"', type: "group",
       guests: [{ id: "g", name: "=1+1", status: "pending", respondedAt: null, phone: null, openedAt: null, sentAt: null }] }],
    "https://ejemplo.test",
  );
  assert.ok(csv.startsWith("﻿"));
  assert.ok(csv.includes('"Los ""Rojas"""'));
  assert.ok(csv.includes(`"'=1+1"`));
  assert.ok(csv.includes("https://ejemplo.test/i/abc"));
  const url = whatsappUrl(invitationMessage("Ana", "https://ejemplo.test/i/abc", false), "+573001234567");
  assert.ok(url.startsWith("https://wa.me/573001234567?text="));
  const text = decodeURIComponent(url);
  assert.ok(text.includes("Hola, Ana."));
  assert.ok(text.includes("60 años de matrimonio de Julio y Nohemí Rojas"));
  assert.ok(text.includes("https://ejemplo.test/i/abc"));
  assert.ok(whatsappUrl("x").startsWith("https://wa.me/?text="));
});

test("la sesión del panel caduca y no se puede falsificar", () => {
  const token = createSessionToken("clave", 60, 1000);
  assert.equal(isSessionTokenValid(token, "clave", 2000), true);
  assert.equal(isSessionTokenValid(token, "otra", 2000), false);
  assert.equal(isSessionTokenValid(token, "clave", 62000), false);
  assert.equal(isSessionTokenValid(`99999999.${token.split(".")[1]}`, "clave", 2000), false);
  assert.equal(isSessionTokenValid(undefined, "clave"), false);
  assert.equal(passwordMatches("a", "a"), true);
  assert.equal(passwordMatches("a", "ab"), false);
});
