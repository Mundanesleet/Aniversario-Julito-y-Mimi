"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { STATUS_LABEL } from "@/lib/format";
import type { InvitationType, RsvpStatus } from "@/lib/types";
import { deleteInvitationAction, moveGuestAction, removeGuestAction, setDeliveryAction } from "../../../actions";

export type Member = {
  id: string;
  name: string;
  status: RsvpStatus;
  respondedAt: string | null;
  phone: string | null;
  phoneLabel: string | null;
  /** Mensaje de WhatsApp con los datos actuales (null si no tiene teléfono). */
  url: string | null;
  sentAt: string | null;
  opened: boolean;
  changed: string | null;
  history: { label: string; at: string; detail: string }[];
};

type Props = {
  invitation: { id: string; name: string; type: InvitationType };
  link: string;
  shareUrl: string;
  members: Member[];
  targets: { id: string; name: string }[];
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Lo que se pierde al quitar a alguien, en palabras simples. */
function loss(member: Member): string {
  const parts = [member.status !== "pending" && `su respuesta («${STATUS_LABEL[member.status]}»)`, member.history.length && "su historial de envío"]
    .filter(Boolean)
    .join(" y ");
  return parts ? `Se borrarán ${parts}.` : "";
}

function SendControl({ member, onError }: { member: Member; onError: (message: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, startBusy] = useTransition();
  if (!member.url) return null;

  const save = (action: "opened" | "sent") =>
    startBusy(async () => {
      try {
        if ((await setDeliveryAction(member.id, action)).ok) return;
      } catch {}
      onError("No se pudo guardar el estado de envío. Inténtalo de nuevo.");
    });

  if (asking) {
    return (
      <span className="inline-confirm">
        ¿Se envió?
        <button className="link-button" disabled={busy} onClick={() => { save("sent"); setAsking(false); }}>Sí, se envió</button>
        <button className="link-button" disabled={busy} onClick={() => setAsking(false)}>No, sigue pendiente</button>
      </span>
    );
  }
  return (
    <a
      className="link-button"
      href={member.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        setAsking(true);
        save("opened");
      }}
    >
      {member.sentAt ? "Reenviar por WhatsApp" : "Enviar por WhatsApp"}
    </a>
  );
}

export function InvitationDetail({ invitation, link, shareUrl, members, targets }: Props) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const [target, setTarget] = useState("new");
  const [error, setError] = useState("");
  const [busy, startBusy] = useTransition();
  const group = invitation.type === "group";
  const answered = members.filter((m) => m.status !== "pending").length;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copia el enlace:", link);
    }
  }

  function removeInvitation() {
    const names = members.map((m) => m.name).join(", ");
    const question =
      `Se eliminará la invitación «${invitation.name}» y todo lo relacionado con ella:\n\n` +
      `• ${plural(members.length, "persona", "personas")}: ${names}\n` +
      `• ${plural(answered, "respuesta de asistencia", "respuestas de asistencia")}\n` +
      `• Su estado e historial de envío\n\n` +
      `El enlace dejará de funcionar. Las demás invitaciones no cambian. Esto no se puede deshacer.\n\n¿Eliminar?`;
    if (!window.confirm(question)) return;
    startBusy(async () => {
      await deleteInvitationAction(invitation.id);
      router.push("/admin/invitaciones");
    });
  }

  function removeMember(member: Member) {
    const question =
      `Se quitará a «${member.name}» de «${invitation.name}». ${loss(member)}\n\n` +
      `Las demás personas conservan sus datos, sus respuestas y el mismo enlace.\n\n¿Quitar a ${member.name}?`;
    if (!window.confirm(question)) return;
    setError("");
    startBusy(async () => {
      const result = await removeGuestAction(member.id);
      if (result.error) setError(result.error);
    });
  }

  function move(member: Member) {
    const destination = target === "new" ? "una invitación individual nueva (con su propio enlace)" : `«${targets.find((t) => t.id === target)?.name}»`;
    const last = members.length === 1 ? `\n\n«${invitation.name}» quedará vacía y se eliminará.` : "";
    const question =
      `Mover a «${member.name}» a ${destination}.\n\nConserva su respuesta, su teléfono y su historial. ` +
      `Su enlace cambia: si ya se le envió, reenvíale la invitación.${last}\n\n¿Continuar?`;
    if (!window.confirm(question)) return;
    setError("");
    startBusy(async () => {
      const result = await moveGuestAction(member.id, target);
      if ("error" in result) return setError(result.error);
      setMoving(null);
      if (members.length === 1) router.push(`/admin/invitaciones/${result.invitationId}`);
    });
  }

  return (
    <>
      <p className="type">{group ? `Grupal · ${plural(members.length, "persona", "personas")}` : "Individual"}</p>
      <h1 className="detail-title">{invitation.name}</h1>

      <div className="panel-box detail-link">
        <span className="field-label">Enlace personal</span>
        <p className="link-text">{link}</p>
        <div className="row-actions">
          <button className="link-button" onClick={copy}>{copied ? "Enlace copiado" : "Copiar enlace"}</button>
          <a className="link-button" href={link} target="_blank" rel="noopener noreferrer">Abrir invitación</a>
          <a className="link-button" href={shareUrl} target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a>
        </div>
      </div>

      <div className="actions">
        <Link href={`/admin/invitaciones/${invitation.id}/editar`} className="button primary">Editar</Link>
        <Link href={`/admin/invitaciones/${invitation.id}/editar?agregar=1`} className="button">Agregar persona</Link>
        <button className="button danger" disabled={busy} onClick={removeInvitation}>Eliminar invitación</button>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <section className="recipients">
        <h2>{group ? "Integrantes" : "Persona"}</h2>
        <ul className="list">
          {members.map((member) => (
            <li key={member.id}>
              <div className="recipient-head">
                <h3>{member.name}</h3>
                <span className="status" data-status={member.status}>
                  {STATUS_LABEL[member.status]}
                  {member.respondedAt && ` · ${member.respondedAt}`}
                </span>
              </div>
              <p className="notice">{member.phoneLabel ?? "Sin teléfono"}</p>
              <p className="delivery-line">
                {member.sentAt
                  ? `Enviado · ${member.sentAt}`
                  : member.opened
                    ? "Abierto en WhatsApp · sin confirmar"
                    : member.phone
                      ? "Envío pendiente"
                      : "Para enviarle la invitación por WhatsApp, agrega su teléfono con «Editar datos»."}
              </p>
              {member.changed && <p className="warning">{member.changed} Puedes reenviarla con los datos actuales.</p>}

              <div className="row-actions">
                <SendControl member={member} onError={setError} />
                {member.sentAt && (
                  <button
                    className="link-button"
                    disabled={busy}
                    onClick={() => startBusy(async () => void (await setDeliveryAction(member.id, "pending")))}
                  >
                    Marcar como pendiente
                  </button>
                )}
                <Link className="link-button" href={`/admin/invitaciones/${invitation.id}/editar`}>Editar datos</Link>
                <button className="link-button" onClick={() => setMoving(moving === member.id ? null : member.id)}>
                  Mover a otra invitación
                </button>
                {members.length > 1 && (
                  <button className="link-button" disabled={busy} onClick={() => removeMember(member)}>
                    Quitar de la invitación
                  </button>
                )}
              </div>

              {moving === member.id && (
                <div className="move-box">
                  <label className="field">
                    <span>Mover a</span>
                    <select value={target} onChange={(e) => setTarget(e.target.value)}>
                      <option value="new">Nueva invitación individual</option>
                      {targets.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </label>
                  <div className="actions">
                    <button className="button" disabled={busy} onClick={() => move(member)}>Mover</button>
                    <button className="link-button" onClick={() => setMoving(null)}>Cancelar</button>
                  </div>
                </div>
              )}

              {member.history.length > 0 && (
                <details className="history">
                  <summary>Historial de envío ({member.history.length})</summary>
                  <ul>
                    {member.history.map((h, i) => (
                      <li key={i}>
                        {h.label} · {h.at}
                        {h.detail && <span className="notice"> · {h.detail}</span>}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
