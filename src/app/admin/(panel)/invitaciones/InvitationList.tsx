"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { invitationMessage, STATUS_LABEL, whatsappUrl } from "@/lib/format";
import type { Invitation, InvitationType, RsvpStatus } from "@/lib/types";
import { deleteInvitationAction } from "../../actions";

/** Ignora tildes y mayúsculas al buscar. */
const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function InvitationList({ invitations, baseUrl }: { invitations: Invitation[]; baseUrl: string }) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState<InvitationType | "">("");
  const [status, setStatus] = useState<RsvpStatus | "">("");
  const [copied, setCopied] = useState("");
  const [deleting, startDeleting] = useTransition();

  const query = normalize(search.trim());
  const visible = invitations.filter(
    (invitation) =>
      (!type || invitation.type === type) &&
      (!status || invitation.guests.some((g) => g.status === status)) &&
      (!query || [invitation.name, ...invitation.guests.map((g) => g.name)].some((n) => normalize(n).includes(query))),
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
    if (!window.confirm(`¿Eliminar la invitación «${invitation.name}» y sus respuestas?`)) return;
    startDeleting(() => deleteInvitationAction(invitation.id));
  }

  return (
    <>
      <div className="toolbar">
        <input
          type="search"
          placeholder="Buscar por invitación o persona"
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
        <Link href="/admin/invitaciones/nueva" className="button primary">Nueva invitación</Link>
        <Link href="/admin/importar" className="button">Importar invitados</Link>
        <a href="/admin/export" className="button" download>Exportar CSV</a>
      </div>

      {visible.length === 0 ? (
        <p className="list notice" style={{ paddingTop: 22 }}>
          {invitations.length ? "Ninguna invitación coincide con la búsqueda." : "Aún no hay invitaciones."}
        </p>
      ) : (
        <ul className="list">
          {visible.map((invitation) => (
            <li key={invitation.id}>
              <div>
                <p className="type">
                  {invitation.type === "group" ? `Grupal · ${invitation.guests.length} personas` : "Individual"}
                </p>
                <h2>{invitation.name}</h2>
              </div>
              <ul className="people">
                {invitation.guests.map((guest) => (
                  <li key={guest.id}>
                    <span>{guest.name}</span>
                    <span className="status" data-status={guest.status}>{STATUS_LABEL[guest.status]}</span>
                  </li>
                ))}
              </ul>
              <div className="row-actions">
                <button className="link-button" onClick={() => copy(invitation)}>
                  {copied === invitation.id ? "Enlace copiado" : "Copiar enlace"}
                </button>
                <a
                  className="link-button"
                  href={whatsappUrl(
                    invitationMessage(invitation.name, `${baseUrl}/i/${invitation.token}`, invitation.type === "group"),
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  WhatsApp
                </a>
                <Link className="link-button" href={`/admin/invitaciones/${invitation.id}`}>Editar</Link>
                <button className="link-button" disabled={deleting} onClick={() => remove(invitation)}>
                  Eliminar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
