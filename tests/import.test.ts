import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  analyzeRows, buildGroups, decodeCsv, normalizePhone, parseCsv, readRows, TEMPLATE_CSV,
  type Existing, type ImportRow,
} from "../src/lib/import.ts";
import {
  createImportedInvitation, createInvitation, findInvitationByToken, getImportContext, listInvitations,
  respond, setDelivery, setGuestPhone, type Db,
} from "../src/lib/repo.ts";
import { SCHEMA } from "../src/lib/schema.ts";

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

const none: Existing = { keys: [], names: [], groups: [], phones: [] };
const rowsOf = (csv: string) => {
  const read = readRows(csv);
  if ("error" in read) throw new Error(read.error);
  return read.rows;
};
const byName = (rows: ImportRow[], checks: ReturnType<typeof analyzeRows>, name: string) =>
  checks.get(rows.find((r) => r.name === name)!.id)!;

test("teléfonos: formato internacional y errores claros", () => {
  assert.deepEqual(normalizePhone("+57 300 123 4567"), { ok: true, value: "+573001234567" });
  assert.deepEqual(normalizePhone("(+57) 300-123-4567"), { ok: true, value: "+573001234567" });
  assert.deepEqual(normalizePhone("0057 300 123 4567"), { ok: true, value: "+573001234567" });
  assert.deepEqual(normalizePhone("573001234567"), { ok: true, value: "+573001234567" });
  assert.deepEqual(normalizePhone("+1 305 555 0100"), { ok: true, value: "+13055550100" });
  const local = normalizePhone("300 123 4567");
  assert.equal(local.ok, false);
  assert.equal(!local.ok && local.suggestion, "+573001234567");
  assert.equal(normalizePhone("5,73E+11").ok, false);
  assert.equal(normalizePhone("+57 300 123").ok, false);
  assert.equal(normalizePhone("abc").ok, false);
  assert.equal(normalizePhone("1234567").ok, false);
});

test("CSV: punto y coma, coma, comillas, BOM y archivos de Excel antiguos", () => {
  assert.deepEqual(parseCsv("a;b\r\n1;2\r\n"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(parseCsv('a,b\n"Pérez, Ana","dijo ""hola"""\n'), [["a", "b"], ["Pérez, Ana", 'dijo "hola"']]);
  assert.deepEqual(parseCsv("sep=,\na,b\n1,2"), [["a", "b"], ["1", "2"]]);

  const utf8 = new TextEncoder().encode("﻿Nombre;Teléfono;Grupo\nJosé Núñez;+57 300 123 4567;\n");
  const decoded = decodeCsv(utf8.buffer as ArrayBuffer);
  assert.equal(decoded.legacy, false);
  assert.equal(rowsOf(decoded.text)[0].name, "José Núñez");

  // "Peña" en windows-1252: la ñ es el byte 0xF1, inválido en UTF-8.
  const legacy = decodeCsv(new Uint8Array([...Buffer.from("nombre;telefono\nPe"), 0xf1, ...Buffer.from("a;+573001234567\n")]).buffer);
  assert.equal(legacy.legacy, true);
  assert.equal(rowsOf(legacy.text)[0].name, "Peña");

  const template = rowsOf(TEMPLATE_CSV);
  assert.equal(template.length, 4);
  assert.equal(template[0].line, 2);

  assert.ok("error" in readRows("correo,edad\nana@x.co,1"));
  assert.ok("error" in readRows("nombre,edad\nAna,1"), "sin columna de teléfono");
  assert.equal(rowsOf("Persona,Celular\nAna,+573001234567").length, 1, "acepta sinónimos");
  assert.ok("error" in readRows("nombre;telefono\n"));
  assert.equal(rowsOf("nombre;telefono\n\n;\nAna;+573001234567\n").length, 1);
});

test("análisis: incompletos, duplicados, existentes y grupos", () => {
  const rows = rowsOf(
    [
      "nombre;telefono;grupo",
      "Ana Muñoz;+57 300 000 0001;",
      ";+57 300 000 0002;",
      "Carlos Ruiz;3000000003;",
      "Sin Número;;",
      "ana muñoz;+57 300 000 0004;",
      "Laura Gómez;+57 300 000 0005;",
      "Pedro Gutiérrez;+57 300 000 0006;Familia Gutiérrez",
      "Lucía Gutiérrez;;Familia Gutiérrez",
      "Solo Uno;+57 300 000 0007;Grupo de Uno",
      "Tío Sin Tel;;Los Sin Teléfono",
      "Tía Sin Tel;;Los Sin Teléfono",
      "Nuevo en Pérez;+57 300 000 0008;Familia Pérez",
    ].join("\n"),
  );
  const existing: Existing = {
    keys: [], names: ["laura gomez"], groups: ["familia perez"], phones: [{ phone: "+573000000001", name: "Otra persona" }],
  };
  const checks = analyzeRows(rows, existing);

  assert.equal(byName(rows, checks, "Ana Muñoz").valid, true);
  assert.match(byName(rows, checks, "Ana Muñoz").warnings.join(), /ya está registrado/);
  assert.match(checks.get(rows[1].id)!.errors.join(), /Falta el nombre/);
  assert.equal(byName(rows, checks, "Carlos Ruiz").suggestion, "+573000000003");
  assert.match(byName(rows, checks, "Sin Número").errors.join(), /obligatorio/);
  assert.match(byName(rows, checks, "ana muñoz").errors.join(), /Repetido.*fila 2/);
  assert.match(byName(rows, checks, "Laura Gómez").errors.join(), /Ya existe una persona/);
  assert.equal(byName(rows, checks, "Lucía Gutiérrez").valid, true, "en un grupo basta un teléfono");
  assert.match(byName(rows, checks, "Solo Uno").warnings.join(), /individual/);
  assert.match(byName(rows, checks, "Tío Sin Tel").errors.join(), /Nadie/);
  assert.match(byName(rows, checks, "Nuevo en Pérez").errors.join(), /Ya existe la invitación/);

  // Excluir la primera aparición libera la repetida.
  rows[0].include = false;
  assert.equal(byName(rows, analyzeRows(rows, existing), "ana muñoz").valid, true);
  rows[0].include = true;

  const groups = buildGroups(rows, checks);
  assert.deepEqual(
    groups.map((g) => [g.type, g.name, g.members.length]),
    [["individual", "Ana Muñoz", 1], ["group", "Familia Gutiérrez", 2], ["individual", "Solo Uno", 1]],
  );
});

test("crear invitaciones: enlaces únicos, grupos y sin duplicar al reimportar", async () => {
  const db = await memoryDb();
  const manual = await createInvitation(db, { type: "individual", name: "Invitado Manual", guests: [{ name: "Invitado Manual" }] });

  const csv = "nombre;telefono;grupo\nJosé Núñez;+57 300 111 2233;\nPedro Gutiérrez;+57 300 444 5566;Familia Gutiérrez\nLucía Gutiérrez;;Familia Gutiérrez\n";
  const importAll = async () => {
    const rows = rowsOf(csv);
    const checks = analyzeRows(rows, await getImportContext(db));
    const created: string[] = [];
    for (const group of buildGroups(rows, checks)) created.push(await createImportedInvitation(db, group));
    return { created, checks: [...checks.values()] };
  };

  const first = await importAll();
  assert.equal(first.created.length, 2);
  assert.notEqual(first.created[0], first.created[1]);
  const family = (await findInvitationByToken(db, first.created[1]))!;
  assert.equal(family.type, "group");
  assert.deepEqual(family.guests.map((g) => [g.name, g.phone]), [["Pedro Gutiérrez", "+573004445566"], ["Lucía Gutiérrez", null]]);

  // Mismo archivo otra vez: todo se detecta como ya importado y no se crea nada.
  const second = await importAll();
  assert.equal(second.created.length, 0);
  assert.ok(second.checks.every((c) => c.errors.includes("Ya fue importado antes.")));

  // Aunque se saltara la validación (doble clic simultáneo), la base rechaza el duplicado completo.
  await assert.rejects(
    createImportedInvitation(db, { type: "individual", name: "José Núñez", members: [{ rowId: "r0", name: "José Núñez", phone: "+573001112233" }] }),
    (error: { code?: string }) => error.code === "23505",
  );
  const all = await listInvitations(db);
  assert.equal(all.length, 3);
  assert.ok(all.some((i) => i.id === manual), "la invitación anterior sigue intacta");
});

test("estado de envío: abrir WhatsApp no cuenta como enviado y nunca toca la respuesta", async () => {
  const db = await memoryDb();
  const token = await createImportedInvitation(db, {
    type: "group",
    name: "Familia Prueba",
    members: [{ rowId: "r0", name: "Ana", phone: "+573001112233" }, { rowId: "r1", name: "Beto", phone: null }],
  });
  const [ana, beto] = (await findInvitationByToken(db, token))!.guests;
  await respond(db, token, ana.id, "confirmed");

  assert.equal(await setDelivery(db, ana.id, "opened"), true);
  let guest = (await findInvitationByToken(db, token))!.guests[0];
  assert.ok(guest.openedAt);
  assert.equal(guest.sentAt, null);

  assert.equal(await setDelivery(db, ana.id, "sent"), true);
  guest = (await findInvitationByToken(db, token))!.guests[0];
  assert.ok(guest.sentAt);
  assert.equal(guest.status, "confirmed");

  assert.equal(await setDelivery(db, ana.id, "pending"), true);
  guest = (await findInvitationByToken(db, token))!.guests[0];
  assert.equal(guest.sentAt, null);
  assert.equal(guest.status, "confirmed");

  assert.equal(await setDelivery(db, beto.id, "sent"), false, "sin teléfono no se puede marcar como enviado");
  assert.equal(await setDelivery(db, "no-es-un-id", "sent"), false);

  assert.match((await setGuestPhone(db, beto.id, "300 999 8877"))!, /\+573009998877/);
  assert.equal(await setGuestPhone(db, beto.id, "+57 300 999 8877"), null);
  assert.equal((await findInvitationByToken(db, token))!.guests[1].phone, "+573009998877");
});
