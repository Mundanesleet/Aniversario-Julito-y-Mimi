/**
 * Importación de invitados desde CSV. Funciones puras: se usan en el navegador
 * (vista previa en vivo) y se repiten en el servidor antes de guardar.
 */

export type ImportRow = { id: string; line: number; name: string; phone: string; group: string; include: boolean };

/** Lo que ya existe en la base, para detectar duplicados. Textos ya normalizados. */
export type Existing = {
  keys: string[];
  names: string[];
  groups: string[];
  phones: { phone: string; name: string }[];
};

export type RowCheck = { valid: boolean; errors: string[]; warnings: string[]; phone: string | null; suggestion?: string };

export type ImportGroup = {
  type: "individual" | "group";
  name: string;
  members: { rowId: string; name: string; phone: string | null }[];
};

export type ImportResult = { status: "created" | "skipped" | "failed"; message?: string; invitation?: string };

export const MAX_ROWS = 1000;
export const MAX_FILE_BYTES = 1_000_000;

export const TEMPLATE_CSV =
  "﻿" +
  [
    "nombre;telefono;grupo",
    "María Fernanda Muñoz (ejemplo);+57 300 123 4567;",
    "Juan Pérez (ejemplo);+57 301 234 5678;Familia Pérez (ejemplo)",
    "Laura Gómez (ejemplo);+57 302 345 6789;Familia Pérez (ejemplo)",
    "Andrés Pérez (ejemplo);;Familia Pérez (ejemplo)",
  ].join("\r\n") +
  "\r\n";

const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

/** Minúsculas, sin tildes ni espacios repetidos: «José  PÉREZ» → «jose perez». */
export const normalizeText = (value: string) =>
  tidy(value).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const importKey = (name: string, phone: string | null) => `${normalizeText(name)}|${phone ?? ""}`;

type PhoneCheck = { ok: true; value: string } | { ok: false; empty?: boolean; error: string; suggestion?: string };

/** Devuelve el número en formato internacional (+573001234567) o explica el problema. */
export function normalizePhone(raw: string): PhoneCheck {
  const text = raw.trim();
  if (!text) return { ok: false, empty: true, error: "Falta el teléfono." };
  if (/\de[+-]?\d/i.test(text)) {
    return {
      ok: false,
      error: "Excel convirtió el número (por ejemplo 5,73E+11). Guarda la columna de teléfonos como texto y vuelve a exportar.",
    };
  }
  let compact = text.replace(/[\s\-().\/]/g, "");
  if (compact.startsWith("00")) compact = `+${compact.slice(2)}`;
  if (!/^\+?\d+$/.test(compact)) return { ok: false, error: "El teléfono tiene caracteres no válidos." };

  const digits = compact.replace("+", "");
  if (!compact.startsWith("+")) {
    if (digits.length === 10 && digits.startsWith("3")) {
      return { ok: false, error: "Falta el indicativo de país.", suggestion: `+57${digits}` };
    }
    if (digits.length < 11) return { ok: false, error: "Falta el indicativo de país (por ejemplo +57)." };
  }
  if (digits.length < 8 || digits.length > 15) return { ok: false, error: "El número no tiene una longitud válida." };
  if (digits.startsWith("57") && digits.length !== 12) {
    return { ok: false, error: "Un número de Colombia tiene 10 dígitos después del +57." };
  }
  return { ok: true, value: `+${digits}` };
}

/** Lee UTF-8; si el archivo no lo es (CSV antiguo de Excel), usa la codificación de Windows. */
export function decodeCsv(bytes: ArrayBuffer): { text: string; legacy: boolean } {
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), legacy: false };
  } catch {
    return { text: new TextDecoder("windows-1252").decode(bytes), legacy: true };
  }
}

/** CSV con comillas, separado por punto y coma, coma o tabulador (se detecta solo). */
export function parseCsv(text: string): string[][] {
  let body = text.replace(/^﻿/, "");
  let delimiter: string | undefined;
  const hint = body.match(/^sep=(.)\r?\n/i);
  if (hint) {
    delimiter = hint[1];
    body = body.slice(hint[0].length);
  }
  const header = body.split(/\r?\n/, 1)[0] ?? "";
  delimiter ??= [";", ",", "\t"].reduce((best, d) => (header.split(d).length > header.split(best).length ? d : best), ";");

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const char = body[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (body[i + 1] === '"') (field += '"'), i++;
      else quoted = false;
    } else if (char === '"' && field.trim() === "") {
      quoted = true;
      field = "";
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && body[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const HEADERS = {
  name: ["nombre", "nombre completo", "nombres", "name", "invitado", "persona"],
  phone: ["telefono", "telefono whatsapp", "celular", "whatsapp", "movil", "numero", "phone"],
  group: ["grupo", "familia", "group", "invitacion"],
};

export function readRows(text: string): { rows: ImportRow[] } | { error: string } {
  const table = parseCsv(text);
  const header = (table[0] ?? []).map(normalizeText);
  const column = (names: string[]) => header.findIndex((cell) => names.includes(cell));
  const col = { name: column(HEADERS.name), phone: column(HEADERS.phone), group: column(HEADERS.group) };
  if (col.name < 0) {
    return { error: "No encontramos la columna «nombre». La primera fila debe tener los títulos: nombre, telefono, grupo." };
  }
  if (col.phone < 0) {
    return { error: "No encontramos la columna «telefono». La primera fila debe tener los títulos: nombre, telefono, grupo." };
  }

  const rows = table
    .slice(1)
    .map((cells, index) => ({
      id: `r${index}`,
      line: index + 2,
      name: tidy(cells[col.name] ?? ""),
      phone: (cells[col.phone] ?? "").trim(),
      group: col.group < 0 ? "" : tidy(cells[col.group] ?? ""),
      include: true,
    }))
    .filter((row) => row.name || row.phone || row.group);

  if (!rows.length) return { error: "El archivo no tiene invitados debajo de los títulos." };
  if (rows.length > MAX_ROWS) return { error: `El archivo tiene ${rows.length} personas; el máximo es ${MAX_ROWS}.` };
  return { rows };
}

export function analyzeRows(rows: ImportRow[], existing: Existing): Map<string, RowCheck> {
  const keys = new Set(existing.keys);
  const names = new Set(existing.names);
  const groups = new Set(existing.groups);
  const phoneOwner = new Map(existing.phones.map((p) => [p.phone, p.name]));
  const checks = new Map<string, RowCheck>();

  for (const row of rows) {
    const check: RowCheck = { valid: false, errors: [], warnings: [], phone: null };
    if (!row.name) check.errors.push("Falta el nombre.");
    else if (row.name.length > 80) check.errors.push("El nombre es demasiado largo (máximo 80 caracteres).");
    if (row.group.length > 80) check.errors.push("El nombre del grupo es demasiado largo (máximo 80 caracteres).");

    const phone = normalizePhone(row.phone);
    if (phone.ok) check.phone = phone.value;
    else if (!(phone.empty && row.group)) {
      check.errors.push(phone.empty ? "Falta el teléfono (es obligatorio si la persona no tiene grupo)." : phone.error);
      if (!phone.ok && phone.suggestion) check.suggestion = phone.suggestion;
    }

    if (row.name) {
      if (keys.has(importKey(row.name, check.phone))) check.errors.push("Ya fue importado antes.");
      else if (names.has(normalizeText(row.name))) check.errors.push("Ya existe una persona con este nombre en las invitaciones.");
    }
    if (row.group && groups.has(normalizeText(row.group))) {
      check.errors.push(`Ya existe la invitación «${row.group}». Para sumar a esta persona, edítala desde Invitaciones.`);
    }
    if (check.phone && phoneOwner.has(check.phone)) {
      check.warnings.push(`Este teléfono ya está registrado para ${phoneOwner.get(check.phone)}.`);
    }
    checks.set(row.id, check);
  }

  const usable = () => rows.filter((row) => row.include && !checks.get(row.id)!.errors.length);

  // La misma persona dos veces en el archivo
  const firstLine = new Map<string, number>();
  for (const row of usable()) {
    const name = normalizeText(row.name);
    const first = firstLine.get(name);
    if (first === undefined) firstLine.set(name, row.line);
    else checks.get(row.id)!.errors.push(`Repetido: la misma persona está en la fila ${first}.`);
  }

  // Cada grupo necesita al menos un teléfono
  const byGroup = new Map<string, ImportRow[]>();
  for (const row of usable()) {
    if (!row.group) continue;
    const key = normalizeText(row.group);
    byGroup.set(key, [...(byGroup.get(key) ?? []), row]);
  }
  for (const members of byGroup.values()) {
    if (!members.some((m) => checks.get(m.id)!.phone)) {
      for (const m of members) checks.get(m.id)!.errors.push(`Nadie de «${m.group}» tiene teléfono: agrega al menos uno.`);
    } else if (members.length === 1) {
      checks.get(members[0].id)!.warnings.push("Es la única persona de su grupo: se creará como invitación individual.");
    }
  }

  // Un mismo teléfono en invitaciones distintas del archivo
  const units = new Map<string, Set<string>>();
  for (const row of usable()) {
    const phone = checks.get(row.id)!.phone;
    if (!phone) continue;
    const unit = row.group ? `g:${normalizeText(row.group)}` : `p:${row.id}`;
    units.set(phone, (units.get(phone) ?? new Set()).add(unit));
  }
  for (const row of usable()) {
    const check = checks.get(row.id)!;
    if (check.phone && units.get(check.phone)!.size > 1) {
      check.warnings.push("Este teléfono se repite en otra invitación del archivo.");
    }
  }

  for (const check of checks.values()) check.valid = check.errors.length === 0;
  return checks;
}

/** Agrupa las filas válidas e incluidas en las invitaciones que se van a crear. */
export function buildGroups(rows: ImportRow[], checks: Map<string, RowCheck>): ImportGroup[] {
  const result: ImportGroup[] = [];
  const byGroup = new Map<string, ImportGroup>();
  for (const row of rows) {
    const check = checks.get(row.id);
    if (!row.include || !check?.valid) continue;
    const member = { rowId: row.id, name: row.name, phone: check.phone };
    if (!row.group) {
      result.push({ type: "individual", name: row.name, members: [member] });
      continue;
    }
    const key = normalizeText(row.group);
    let group = byGroup.get(key);
    if (!group) {
      group = { type: "group", name: row.group, members: [] };
      byGroup.set(key, group);
      result.push(group);
    }
    group.members.push(member);
  }
  for (const group of result) {
    if (group.type === "group" && group.members.length === 1) {
      group.type = "individual";
      group.name = group.members[0].name;
    }
  }
  return result;
}
