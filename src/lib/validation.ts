import { normalizePhone, normalizeText } from "./import.ts";
import type { InvitationInput, Settings } from "./types.ts";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const clean = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");
const fail = (error: string) => ({ ok: false as const, error });

export function parseInvitation(input: unknown): Result<InvitationInput> {
  const data = (input ?? {}) as Partial<InvitationInput>;
  if (data.type !== "individual" && data.type !== "group") return fail("Elige el tipo de invitación.");

  const raw = (Array.isArray(data.guests) ? data.guests : []).map((g) => ({
    id: typeof g?.id === "string" ? g.id : undefined,
    name: clean(g?.name),
    // Sin la propiedad: el teléfono no se toca. Texto vacío: se quita.
    phone: g && typeof g === "object" && "phone" in g ? (typeof g.phone === "string" ? g.phone.trim() : "") : undefined,
  }));
  if (raw.some((g) => !g.name && g.phone)) return fail("Hay un teléfono sin nombre: escribe el nombre o borra la fila.");

  const guests: InvitationInput["guests"] = [];
  for (const g of raw) {
    if (!g.name) continue;
    if (g.name.length > 80) return fail("Cada nombre puede tener máximo 80 caracteres.");
    let phone: string | null | undefined = g.phone === undefined ? undefined : null;
    if (g.phone) {
      if (g.phone.length > 40) return fail(`El teléfono de ${g.name} no es válido.`);
      const check = normalizePhone(g.phone);
      if (!check.ok) {
        return fail(`Teléfono de ${g.name}: ${check.error}${check.suggestion ? ` ¿Quisiste decir ${check.suggestion}?` : ""}`);
      }
      phone = check.value;
    }
    guests.push({ id: g.id, name: g.name, phone });
  }

  if (guests.length === 0) return fail("Escribe el nombre de al menos una persona.");
  if (data.type === "individual" && guests.length !== 1) {
    return fail("Una invitación individual es para una sola persona. Elige «Familiar o grupal» para invitar a varias.");
  }
  if (guests.length > 40) return fail("Máximo 40 personas por invitación.");
  const seen = new Set<string>();
  for (const g of guests) {
    const key = normalizeText(g.name);
    if (seen.has(key)) return fail(`«${g.name}» está dos veces en esta invitación.`);
    seen.add(key);
  }

  const name = data.type === "individual" ? clean(data.name) || guests[0].name : clean(data.name);
  if (!name) return fail("Ponle un nombre a la invitación (por ejemplo, Familia Pérez).");
  if (name.length > 80) return fail("El nombre de la invitación es demasiado largo.");

  return { ok: true, value: { type: data.type, name, guests } };
}

export function parseSettings(input: unknown): Result<Settings> {
  const data = (input ?? {}) as Record<string, unknown>;
  const multiline = (value: unknown) =>
    typeof value === "string" ? value.split("\n").map(clean).filter(Boolean).join("\n") : "";

  const value: Settings = {
    celebrationTitle: clean(data.celebrationTitle),
    coupleNames: clean(data.coupleNames),
    phrase: multiline(data.phrase),
    message: multiline(data.message),
    signature: clean(data.signature),
    eventDate: clean(data.eventDate),
    eventTime: clean(data.eventTime),
    location: clean(data.location),
  };

  const required = [value.celebrationTitle, value.coupleNames, value.phrase, value.message, value.signature];
  if (required.some((field) => !field)) return fail("Completa todos los campos (solo la ubicación puede quedar vacía).");
  const date = new Date(`${value.eventDate}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.eventDate) || Number.isNaN(date.getTime())
      || date.toISOString().slice(0, 10) !== value.eventDate) return fail("La fecha no es válida.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value.eventTime)) return fail("La hora no es válida.");
  if (value.message.length > 800 || value.phrase.length > 300 || value.location.length > 200) {
    return fail("Alguno de los textos es demasiado largo.");
  }
  return { ok: true, value };
}
