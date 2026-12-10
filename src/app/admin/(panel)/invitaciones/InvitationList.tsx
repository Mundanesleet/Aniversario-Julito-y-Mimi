"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { formatPhone, invitationMessage, STATUS_LABEL, whatsappUrl } from "@/lib/format";
import type { Invitation, InvitationType, RsvpStatus } from "@/lib/types";
import { deleteInvitationAction, setDeliveryAction } from "../../actions";

/** Ignora tildes y mayúsculas al buscar. */
const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function InvitationList({ invitations, baseUrl }: { invitations: Invitation[]; baseUrl: string }) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState<InvitationType | "">("");
  const [status, setStatus] = useState<RsvpStatus | "">("");
  const [copied, setCopied] = useState("");
  const [deleting, startDeleting] = useTransition();

  const query = normalize(search.trim());
  const digits = search.replace(/\D/g, "");
  const visible = invitations.filter(
    (invitation) =>
      (!type || invitation.type === type) &&
      (!status || invitation.guests.some((g) => g.status === status)) &&
      (!query ||
        [invitation.name, ...invitation.guests.map((g) => g.name)].some((n) => normalize(n).includes(query)) ||
        (digits.length >= 3 && invitation.guests.some((g) => g.phone?.includes(digits)))),
  );

  async function copy(invitation: Invitation) {
    const link = `${baseUrl}/i/${invitation.token}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(invitation.id);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      window.prompt("Copia el enlace:", link);
    }
  }

  function remove(invitation: Invitation) {
    const answered = invitation.guests.filter((g) => g.status !== "pending").length;
    const question =
      `Se eliminará la invitación «${invitation.name}» y todo lo relacionado con ella:\n\n` +
      `• ${plural(invitation.guests.length, "persona", "personas")}: ${invitation.guests.map((g) => g.name).join(", ")}\n` +
      `• ${plural(answered, "respuesta de asistencia", "respuestas de asistencia")}\n` +
      `• Su estado e historial de envío\n\n` +
      `El enlace dejará de funcionar. Las demás invitaciones no cambian. Esto no se puede deshacer.\n\n¿Eliminar?`;
    if (!window.confirm(question)) return;
    startDeleting(() => deleteInvitationAction(invitation.id));
  }

  /** WhatsApp de la primera persona con teléfono; si nadie tiene, WhatsApp deja elegir el chat. */
  function share(invitation: Invitation) {
    const link = `${baseUrl}/i/${invitation.token}`;
    const group = invitation.type === "group";
    const to = invitation.guests.find((g) => g.phone);
    return {
      to,
      url: whatsappUrl(invitationMessage(to?.name ?? invitation.name, link, group), to?.phone),
    };
  }

  return (
    <>
      <div className="toolbar">
        <input
          type="search"
          placeholder="Buscar por nombre, teléfono o grupo"
          aria-label="Buscar"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select aria-label="Filtrar por tipo" value={type} onChange={(e) => setType(e.target.value as InvitationType | "")}>
          <option value="">Todos los tipos</option>
          <option value="individual">Individuales</option>
          <option value="group">Grupales</option>
        </select>
        <select aria-label="Filtrar por respuesta" value={status} onChange={(e) => setStatus(e.target.value as RsvpStatus | "")}>
          <option value="">Todas las respuestas</option>
          <option value="confirmed">Con confirmados</option>
          <option value="declined">Con rechazos</option>
          <option value="pending">Con pendientes</option>
        </select>
      </div>

      <div className="actions">
        <Link href="/admin/invitaciones/nueva" className="button primary">Agregar invitado</Link>
        <Link href="/admin/importar" className="button">Importar invitados</Link>
        <a href="/admin/export" className="button" download>Exportar CSV</a>
      </div>

      {visible.length === 0 ? (
        <p className="list notice" style={{ paddingTop: 22 }}>
          {invitations.length ? "Ninguna invitación coincide con la búsqueda." : "Aún no hay invitaciones."}
        </p>
      ) : (
        <ul className="list">
          {visible.map((invitation) => {
            const { to, url } = share(invitation);
            const detail = `/admin/invitaciones/${invitation.id}`;
            return (
              <li key={invitation.id}>
                <div>
                  <p className="type">
                    {invitation.type === "group" ? `Grupal · ${invitation.guests.length} personas` : "Individual"}
                  </p>
                  <h2>
                    <Link href={detail} className="plain-link">{invitation.name}</Link>
                  </h2>
                </div>
                <ul className="people">
                  {invitation.guests.map((guest) => (
                    <li key={guest.id}>
                      <span>
                        {guest.name}
                        {guest.phone && <small className="person-phone">{formatPhone(guest.phone)}</small>}
                      </span>
                      <span className="status" data-status={guest.status}>
                        {STATUS_LABEL[guest.status]}
                        {guest.sentAt && " · enviada"}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="row-actions">
                  <Link className="link-button" href={detail}>Ver detalles</Link>
                  <Link className="link-button" href={`${detail}/editar`}>Editar</Link>
                  <Link className="link-button" href={`${detail}/editar?agregar=1`}>Agregar persona</Link>
                  <button className="link-button" onClick={() => copy(invitation)}>
                    {copied === invitation.id ? "Enlace copiado" : "Copiar enlace"}
                  </button>
                  <a
                    className="link-button"
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    // Solo registra que se abrió; enviado se confirma en «Ver detalles» o en «Envío».
                    onClick={() => to && setDeliveryAction(to.id, "opened")}
                  >
                    WhatsApp
                  </a>
                  <button className="link-button" disabled={deleting} onClick={() => remove(invitation)}>
                    Eliminar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
