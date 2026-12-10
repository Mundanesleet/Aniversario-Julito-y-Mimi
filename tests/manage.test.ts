import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  changedSinceSent, createInvitation, deleteInvitation, deliveryHistory, findInvitationById, findInvitationByToken,
  moveGuest, nameConflicts, removeGuest, respond, setDelivery, updateInvitation, type Db,
} from "../src/lib/repo.ts";
import { SCHEMA } from "../src/lib/schema.ts";
import { parseInvitation } from "../src/lib/validation.ts";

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

const parse = (input: unknown) => {
  const parsed = parseInvitation(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
};

/** Familia Rodríguez con Carlos (teléfono) y María; Carlos ya recibió la invitación y confirmó. */
async function rodriguez(db: Db) {
  const id = await createInvitation(db, parse({
    type: "group",
    name: "Familia Rodríguez",
    guests: [{ name: "Carlos Rodriguez", phone: "+57 300 111 2233" }, { name: "María Rodríguez", phone: "" }],
  }));
  const invitation = (await findInvitationById(db, id))!;
  const [carlos, maria] = invitation.guests;
  await setDelivery(db, carlos.id, "opened");
  await setDelivery(db, carlos.id, "sent");
  await respond(db, invitation.token, carlos.id, "confirmed");
  return { id, token: invitation.token, carlos, maria };
}

const current = async (db: Db, id: string) => (await findInvitationById(db, id))!;
const guest = async (db: Db, id: string, name: string) => (await current(db, id)).guests.find((g) => g.name === name)!;

test("corregir nombre y teléfono después de enviar: mismo enlace, misma respuesta, mismo estado de envío", async () => {
  const db = await memoryDb();
  const { id, token, carlos, maria } = await rodriguez(db);
  const sentBefore = (await guest(db, id, "Carlos Rodriguez")).sentAt;

  await updateInvitation(db, id, parse({
    type: "group",
    name: "Familia Rodríguez",
    guests: [{ id: carlos.id, name: "Carlos Rodríguez Gómez", phone: "+57 300 999 8877" }, { id: maria.id, name: "María Rodríguez", phone: "" }],
  }));

  const after = await current(db, id);
  assert.equal(after.token, token, "el enlace no cambia");
  const c = after.guests[0];
  assert.equal(c.id, carlos.id);
  assert.equal(c.name, "Carlos Rodríguez Gómez");
  assert.equal(c.phone, "+573009998877");
  assert.equal(c.status, "confirmed", "la respuesta se conserva");
  assert.equal(c.sentAt, sentBefore, "el estado de envío se conserva");

  // La página pública (por enlace) ya muestra el nombre corregido.
  assert.equal((await findInvitationByToken(db, token))!.guests[0].name, "Carlos Rodríguez Gómez");

  // El historial guarda los datos con los que se envió; se avisa que cambiaron.
  const history = await deliveryHistory(db, id);
  const sent = history.find((e) => e.event === "sent")!;
  assert.equal(sent.name, "Carlos Rodriguez");
  assert.equal(sent.phone, "+573001112233");
  assert.equal(changedSinceSent(c, after.token, history), "Se envió antes de cambiar el teléfono y el nombre.");
  assert.equal(changedSinceSent(after.guests[1], after.token, history), null);

  // Un formulario sin la propiedad «phone» no borra el teléfono.
  await updateInvitation(db, id, parse({ type: "group", name: "Familia Rodríguez", guests: [{ id: carlos.id, name: "Carlos Rodríguez Gómez" }, { id: maria.id, name: "María Rodríguez" }] }));
  assert.equal((await current(db, id)).guests[0].phone, "+573009998877");
});

test("agregar integrantes sin crear otra invitación ni tocar respuestas", async () => {
  const db = await memoryDb();
  const { id, token, carlos, maria } = await rodriguez(db);
  await respond(db, token, maria.id, "declined");

  await updateInvitation(db, id, parse({
    type: "group",
    name: "Familia Rodríguez",
    guests: [
      { id: carlos.id, name: carlos.name, phone: "+573001112233" },
      { id: maria.id, name: maria.name, phone: "" },
      { name: "Laura Rodríguez", phone: "" },
      { name: "Andrés Rodríguez", phone: "+57 310 222 3344" },
    ],
  }));

  const after = await current(db, id);
  assert.equal(after.token, token);
  assert.deepEqual(after.guests.map((g) => [g.name, g.status]), [
    ["Carlos Rodriguez", "confirmed"], ["María Rodríguez", "declined"], ["Laura Rodríguez", "pending"], ["Andrés Rodríguez", "pending"],
  ]);
  assert.equal(new Set(after.guests.map((g) => g.id)).size, 4, "cada integrante tiene su propio registro");
  assert.ok(await respond(db, token, after.guests[2].id, "confirmed"), "la persona nueva responde con el mismo enlace");
  assert.equal((await db.query("SELECT 1 FROM invitations")).length, 1, "no se creó otra invitación");
});

test("quitar un integrante no afecta a los demás; la última persona no se puede quitar", async () => {
  const db = await memoryDb();
  const { id, token, carlos, maria } = await rodriguez(db);
  const other = await createInvitation(db, parse({ type: "individual", guests: [{ name: "Ana Ruiz" }] }));

  assert.equal(await removeGuest(db, maria.id), "removed");
  const after = await current(db, id);
  assert.equal(after.token, token);
  assert.deepEqual(after.guests.map((g) => [g.name, g.status, Boolean(g.sentAt)]), [["Carlos Rodriguez", "confirmed", true]]);
  assert.equal(await removeGuest(db, carlos.id), "last");
  assert.equal(await removeGuest(db, "no-es-un-id"), "missing");
  assert.ok(await findInvitationById(db, other), "otras invitaciones intactas");

  // Quitar desde el formulario también conserva a los demás.
  await updateInvitation(db, id, parse({ type: "group", name: "Familia Rodríguez", guests: [{ id: carlos.id, name: carlos.name }, { name: "Nuevo" }] }));
  const nuevo = (await current(db, id)).guests[1];
  await updateInvitation(db, id, parse({ type: "group", name: "Familia Rodríguez", guests: [{ id: carlos.id, name: carlos.name }] }));
  const final = await current(db, id);
  assert.deepEqual(final.guests.map((g) => g.id), [carlos.id]);
  assert.equal(final.guests[0].status, "confirmed");
  assert.equal((await db.query("SELECT 1 FROM guests WHERE id = $1", [nuevo.id])).length, 0);
});

test("cambiar el nombre del grupo y el tipo no cambia enlaces ni respuestas", async () => {
  const db = await memoryDb();
  const { id, token, carlos, maria } = await rodriguez(db);
  await updateInvitation(db, id, parse({
    type: "group", name: "Familia Rodríguez Pérez", guests: [{ id: carlos.id, name: carlos.name }, { id: maria.id, name: maria.name }],
  }));
  const after = await current(db, id);
  assert.equal(after.name, "Familia Rodríguez Pérez");
  assert.equal(after.token, token);
  assert.equal(after.guests[0].status, "confirmed");

  // Una invitación individual pasa a grupal al agregarle alguien, con el mismo enlace.
  const ana = await createInvitation(db, parse({ type: "individual", guests: [{ name: "Ana Ruiz" }] }));
  const anaBefore = await current(db, ana);
  await updateInvitation(db, ana, parse({ type: "group", name: "Familia Ruiz", guests: [{ id: anaBefore.guests[0].id, name: "Ana Ruiz" }, { name: "Pablo Ruiz" }] }));
  const anaAfter = await current(db, ana);
  assert.equal(anaAfter.type, "group");
  assert.equal(anaAfter.token, anaBefore.token);
  assert.equal(anaAfter.guests[0].id, anaBefore.guests[0].id);
});

test("mover a una persona conserva su respuesta y su historial; una invitación vacía se elimina", async () => {
  const db = await memoryDb();
  const { id, carlos, maria } = await rodriguez(db);
  const ana = await createInvitation(db, parse({ type: "individual", guests: [{ name: "Ana Ruiz" }] }));
  const anaGuest = (await current(db, ana)).guests[0];

  // Carlos se separa en una invitación individual nueva.
  const own = await moveGuest(db, carlos.id, null);
  assert.ok(own && own !== id);
  const ownInv = await current(db, own!);
  assert.equal(ownInv.type, "individual");
  assert.equal(ownInv.name, "Carlos Rodriguez");
  assert.equal(ownInv.guests[0].status, "confirmed");
  assert.ok(ownInv.guests[0].sentAt);
  assert.deepEqual((await current(db, id)).guests.map((g) => g.name), ["María Rodríguez"]);
  assert.ok(changedSinceSent(ownInv.guests[0], ownInv.token, await deliveryHistory(db))?.includes("el enlace"));

  // Solo se puede mover a invitaciones grupales.
  assert.equal(await moveGuest(db, anaGuest.id, own!), null);
  // Ana se une a la familia; su invitación individual queda vacía y se elimina.
  assert.equal(await moveGuest(db, anaGuest.id, id), id);
  assert.deepEqual((await current(db, id)).guests.map((g) => g.name), ["María Rodríguez", "Ana Ruiz"]);
  assert.equal(await findInvitationById(db, ana), null);
  assert.equal(maria.status, "pending");
});

test("duplicados: dentro de la invitación y en otras invitaciones", async () => {
  const db = await memoryDb();
  const { id } = await rodriguez(db);
  assert.match((parseInvitation({ type: "group", name: "X", guests: [{ name: "Ana Ruiz" }, { name: "ana  ruiz" }] }) as { error: string }).error, /dos veces/);
  assert.deepEqual(await nameConflicts(db, ["carlos rodriguez"], null), [{ name: "Carlos Rodriguez", invitation: "Familia Rodríguez" }]);
  assert.deepEqual(await nameConflicts(db, ["Carlos Rodriguez"], id), [], "la propia invitación no cuenta como duplicado");
});

test("validación de teléfonos en el formulario", () => {
  assert.equal(parse({ type: "individual", guests: [{ name: "Ana", phone: "+57 300 123 4567" }] }).guests[0].phone, "+573001234567");
  assert.equal(parse({ type: "individual", guests: [{ name: "Ana", phone: "" }] }).guests[0].phone, null);
  assert.equal(parse({ type: "individual", guests: [{ name: "Ana" }] }).guests[0].phone, undefined);
  assert.match((parseInvitation({ type: "individual", guests: [{ name: "Ana", phone: "300 123 4567" }] }) as { error: string }).error, /Ana.*\+573001234567/);
  assert.match((parseInvitation({ type: "group", name: "X", guests: [{ name: "", phone: "+573001234567" }] }) as { error: string }).error, /sin nombre/);
});

test("eliminar una invitación borra solo sus personas e historial", async () => {
  const db = await memoryDb();
  const { id } = await rodriguez(db);
  const ana = await createInvitation(db, parse({ type: "individual", guests: [{ name: "Ana Ruiz", phone: "+573001234567" }] }));
  const anaGuest = (await current(db, ana)).guests[0];
  await setDelivery(db, anaGuest.id, "sent");
  await deleteInvitation(db, id);
  assert.equal(await findInvitationById(db, id), null);
  assert.equal((await db.query("SELECT 1 FROM guests")).length, 1);
  assert.deepEqual((await deliveryHistory(db)).map((e) => e.guestId), [anaGuest.id]);
});
