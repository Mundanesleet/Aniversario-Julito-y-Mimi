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

export function whatsappUrl(invitation: Pick<Invitation, "name" | "type">, link: string): string {
  const invite = invitation.type === "group" ? "queremos invitarlos" : "queremos invitarte";
  const text =
    `Hola, ${invitation.name}. Con mucha alegría ${invite} a celebrar las ` +
    `Bodas de Diamante de Julio y Nohemí Rojas.\n\n` +
    `Aquí está la invitación y la confirmación de asistencia:\n${link}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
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
