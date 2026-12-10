import type { Invitation, RsvpStatus } from "./types.ts";

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export const STATUS_LABEL: Record<RsvpStatus, string> = {
  pending: "Pendiente",
  confirmed: "Confirmado",
  declined: "No asistirá",
};

/** "2027-01-03" → { day: 3, month: "enero", year: 2027 } (sin conversiones de zona horaria). */
export function dateParts(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return { day, month: MONTHS[month - 1], year };
}

/** "2027-01-03" → "3 de enero de 2027" */
export function formatDate(iso: string): string {
  const { day, month, year } = dateParts(iso);
  return `${day} de ${month} de ${year}`;
}

/** "17:00" → "5:00 p. m." */
export function formatTime(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  const suffix = hour >= 12 ? "p. m." : "a. m.";
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

export function countResponses(invitations: Invitation[]) {
  const guests = invitations.flatMap((invitation) => invitation.guests);
  const by = (status: RsvpStatus) => guests.filter((g) => g.status === status).length;
  return {
    invitations: invitations.length,
    people: guests.length,
    confirmed: by("confirmed"),
    declined: by("declined"),
    pending: by("pending"),
  };
}

/** Mensaje de WhatsApp: saludo con nombre, motivo de la celebración y enlace personal. */
export function invitationMessage(greetName: string, link: string, isGroup: boolean): string {
  return (
    `Hola, ${greetName}. Con mucha alegría ${isGroup ? "queremos invitarlos" : "queremos invitarte"} ` +
    `a celebrar los 60 años de matrimonio de Julio y Nohemí Rojas, sus Bodas de Diamante.\n\n` +
    (isGroup
      ? `En este enlace está la invitación y cada persona puede confirmar su asistencia por separado:\n`
      : `Aquí está la invitación y la confirmación de asistencia:\n`) +
    link
  );
}

/** Con teléfono abre el chat de esa persona; sin teléfono, WhatsApp deja elegir el chat. */
export function whatsappUrl(message: string, phone?: string | null): string {
  const to = phone ? phone.replace(/\D/g, "") : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(message)}`;
}

/** "+573001234567" → "+57 300 123 4567" */
export function formatPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length === 12 && d.startsWith("57") ? `+57 ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}` : phone;
}

function csvCell(value: string): string {
  // Evita que Excel interprete un nombre como fórmula.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Una fila por persona. Incluye BOM para que Excel respete las tildes. */
export function toCsv(invitations: Invitation[], baseUrl: string): string {
  const header = ["Invitación", "Tipo", "Persona", "Respuesta", "Fecha de respuesta", "Enlace"];
  const rows = invitations.flatMap((invitation) =>
    invitation.guests.map((guest) => [
      invitation.name,
      invitation.type === "group" ? "Grupal" : "Individual",
      guest.name,
      STATUS_LABEL[guest.status],
      guest.respondedAt
        ? new Date(guest.respondedAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })
        : "",
      `${baseUrl}/i/${invitation.token}`,
    ]),
  );
  return "﻿" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** "2026-12-09T20:20:00Z" → "9 dic, 3:20 p. m." (hora de Colombia). Úsese en el servidor para evitar diferencias. */
export function formatDateTime(value: string): string {
  return new Date(value).toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const DELIVERY_LABEL = { opened: "Abierto en WhatsApp", sent: "Marcado como enviado", pending: "Marcado como pendiente" };
