"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { normalizePhone } from "@/lib/import";
import { setDeliveryAction, setPhoneAction } from "../../actions";

export type Recipient = {
  guestId: string;
  name: string;
  phone: string;
  phoneLabel: string;
  /** Nombre de la invitación grupal, o null si es individual. */
  invitation: string | null;
  link: string;
  url: string;
  message: string;
  sentAt: string | null;
  opened: boolean;
  /** Aviso si nombre, número o enlace cambiaron después del último envío. */
  changed: string | null;
  invitationId: string;
};

export type Unreachable = { id: string; name: string; isGroup: boolean; guests: { id: string; name: string }[] };

type Filter = "pending" | "sent" | "all";
type Round = { ids: string[]; index: number; phase: "ready" | "confirm"; sent: number; finished: boolean };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function PhoneEditor({ guestId, name, initial, onDone }: {
  guestId: string;
  name: string;
  initial?: string;
  onDone?: () => void;
}) {
  const [value, setValue] = useState(initial ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  return (
    <form
      className="phone-editor"
      onSubmit={(e) => {
        e.preventDefault();
        const check = normalizePhone(value);
        if (!check.ok) {
          setError(check.suggestion ? `${check.error} ¿Quisiste decir ${check.suggestion}?` : check.error);
          return;
        }
        startSaving(async () => {
          const result = await setPhoneAction(guestId, check.value);
          setError(result.error);
          if (!result.error) onDone?.();
        });
      }}
    >
      <input
        type="tel"
        inputMode="tel"
        placeholder="+57 300 123 4567"
        aria-label={`Teléfono de ${name}`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button className="button" disabled={saving}>{saving ? "Guardando…" : "Guardar"}</button>
      {onDone && <button type="button" className="link-button" onClick={onDone}>Cancelar</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

function Status({ recipient }: { recipient: Recipient }) {
  if (recipient.sentAt) return <span className="status" data-status="confirmed">Enviado · {recipient.sentAt}</span>;
  if (recipient.opened) return <span className="status" data-status="opened">Abierto en WhatsApp · sin confirmar</span>;
  return <span className="status">Pendiente</span>;
}

export function SendQueue({ recipients, unreachable, invitationCount }: {
  recipients: Recipient[];
  unreachable: Unreachable[];
  invitationCount: number;
}) {
  const [round, setRound] = useState<Round | null>(null);
  const [filter, setFilter] = useState<Filter>("pending");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");
  const [busy, startBusy] = useTransition();

  const pending = recipients.filter((r) => !r.sentAt);
  const sent = recipients.length - pending.length;
  const byId = new Map(recipients.map((r) => [r.guestId, r]));

  /** Guarda el estado de envío; si falla, lo dice en vez de fingir que funcionó. */
  async function deliver(guestId: string, action: "opened" | "sent" | "pending"): Promise<boolean> {
    setError("");
    try {
      if ((await setDeliveryAction(guestId, action)).ok) return true;
    } catch {}
    setError("No se pudo guardar el estado. Revisa la conexión e inténtalo de nuevo.");
    return false;
  }

  function start() {
    setError("");
    setRound({ ids: pending.map((r) => r.guestId), index: 0, phase: "ready", sent: 0, finished: pending.length === 0 });
  }

  function advance(current: Round, sentNow: boolean): Round {
    const sentCount = current.sent + (sentNow ? 1 : 0);
    // Salta a quien ya figure como enviado (por ejemplo, marcado desde la lista).
    let index = current.index + 1;
    while (index < current.ids.length && byId.get(current.ids[index])?.sentAt !== null) index++;
    return { ...current, index, phase: "ready", sent: sentCount, finished: index >= current.ids.length };
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(link);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      window.prompt("Copia el enlace:", link);
    }
  }

  const query = normalize(search.trim());
  const visible = recipients.filter(
    (r) =>
      (filter === "all" || (filter === "sent") === Boolean(r.sentAt)) &&
      (!query || normalize(`${r.name} ${r.invitation ?? ""} ${r.phone}`).includes(query)),
  );

  const current = round && !round.finished ? byId.get(round.ids[round.index]) : undefined;

  return (
    <>
      <div className="stats stats-4">
        <div className="stat"><strong>{recipients.length}</strong><span>Mensajes</span></div>
        <div className="stat"><strong>{pending.length}</strong><span>Pendientes</span></div>
        <div className="stat"><strong>{sent}</strong><span>Enviados</span></div>
        <div className="stat"><strong>{unreachable.length}</strong><span>Sin teléfono</span></div>
      </div>

      <p className="notice explain">
        Cada mensaje se abre en WhatsApp con el texto y el enlace personal listos; tú lo envías. WhatsApp no le avisa a esta
        página si salió, así que solo se marca como enviado cuando lo confirmas.
      </p>

      {error && <p className="error" role="alert">{error}</p>}

      {/* ---------- Cola de envío ---------- */}
      {!round && (
        <div className="actions">
          <button className="button primary" disabled={pending.length === 0} onClick={start}>
            {pending.length ? `Enviar invitaciones (${pending.length})` : "No hay envíos pendientes"}
          </button>
          {recipients.length === 0 && (
            <Link href="/admin/importar" className="button">Importar invitados</Link>
          )}
        </div>
      )}

      {round && current && (
        <section className="panel-box queue-card" aria-live="polite">
          <p className="row-line">
            {round.index + 1} de {round.ids.length}
          </p>
          <div className="progress"><span style={{ width: `${(round.index / round.ids.length) * 100}%` }} /></div>
          <h2>{current.name}</h2>
          <p className="notice">
            {current.phoneLabel}
            {current.invitation && ` · ${current.invitation}`}
          </p>
          <pre className="message-preview">{current.message}</pre>

          {round.phase === "ready" ? (
            <div className="actions">
              <a
                className="button primary"
                href={current.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  setRound({ ...round, phase: "confirm" });
                  startBusy(async () => {
                    await deliver(current.guestId, "opened");
                  });
                }}
              >
                Abrir WhatsApp
              </a>
              <button className="button" onClick={() => setRound(advance(round, false))}>Saltar</button>
              <button className="link-button" onClick={() => setRound({ ...round, finished: true })}>Terminar</button>
            </div>
          ) : (
            <>
              <p className="confirm-question">¿Enviaste el mensaje a {current.name}?</p>
              <div className="actions">
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() =>
                    startBusy(async () => {
                      if (await deliver(current.guestId, "sent")) setRound(advance(round, true));
                    })
                  }
                >
                  Sí, se envió
                </button>
                <button className="button" disabled={busy} onClick={() => setRound(advance(round, false))}>
                  No, dejar pendiente
                </button>
                <a className="link-button" href={current.url} target="_blank" rel="noopener noreferrer">
                  Abrir de nuevo
                </a>
              </div>
            </>
          )}
        </section>
      )}

      {round && !current && (
        <section className="panel-box queue-card" aria-live="polite">
          <h2>Ronda terminada</h2>
          <p>
            {plural(round.sent, "mensaje marcado", "mensajes marcados")} como enviado{round.sent === 1 ? "" : "s"} en esta
            ronda. {pending.length ? `Siguen pendientes: ${pending.length}.` : "No queda ninguno pendiente."}
          </p>
          <div className="actions">
            {pending.length > 0 && (
              <button className="button primary" onClick={start}>Reintentar pendientes ({pending.length})</button>
            )}
            <button className="button" onClick={() => setRound(null)}>Cerrar</button>
          </div>
        </section>
      )}

      {/* ---------- Lista de destinatarios ---------- */}
      {recipients.length > 0 && (
        <section className="recipients">
          <h2>Destinatarios</h2>
          <div className="toolbar toolbar-2">
            <input
              type="search"
              placeholder="Buscar por nombre, grupo o número"
              aria-label="Buscar"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select aria-label="Filtrar por estado" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
              <option value="pending">Pendientes ({pending.length})</option>
              <option value="sent">Enviados ({sent})</option>
              <option value="all">Todos ({recipients.length})</option>
            </select>
          </div>
          {visible.length === 0 ? (
            <p className="notice empty">No hay destinatarios en esta vista.</p>
          ) : (
            <ul className="list">
              {visible.map((r) => (
                <li key={r.guestId}>
                  <div className="recipient-head">
                    <div>
                      {r.invitation && <p className="type">{r.invitation}</p>}
                      <h3>{r.name}</h3>
                    </div>
                    <Status recipient={r} />
                  </div>
                  {r.changed && (
                    <p className="warning">
                      {r.changed} Para reenviarla con los datos actuales, ábrela en WhatsApp o márcala como pendiente.
                    </p>
                  )}
                  {editing === r.guestId ? (
                    <PhoneEditor guestId={r.guestId} name={r.name} initial={r.phone} onDone={() => setEditing(null)} />
                  ) : (
                    <p className="notice">{r.phoneLabel}</p>
                  )}
                  <p className="link-text">{r.link}</p>
                  <div className="row-actions">
                    <a
                      className="link-button"
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        startBusy(async () => void (await deliver(r.guestId, "opened")));
                      }}
                    >
                      Abrir WhatsApp
                    </a>
                    <button className="link-button" onClick={() => copy(r.link)}>
                      {copied === r.link ? "Enlace copiado" : "Copiar enlace"}
                    </button>
                    {r.sentAt ? (
                      <button className="link-button" disabled={busy} onClick={() => startBusy(async () => void (await deliver(r.guestId, "pending")))}>
                        Marcar como pendiente
                      </button>
                    ) : (
                      <button className="link-button" disabled={busy} onClick={() => startBusy(async () => void (await deliver(r.guestId, "sent")))}>
                        Marcar como enviado
                      </button>
                    )}
                    {editing !== r.guestId && (
                      <button className="link-button" onClick={() => setEditing(r.guestId)}>Cambiar teléfono</button>
                    )}
                    <Link className="link-button" href={`/admin/invitaciones/${r.invitationId}`}>Ver detalles</Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ---------- Sin teléfono ---------- */}
      {unreachable.length > 0 && (
        <section className="recipients">
          <h2>Sin teléfono</h2>
          <p className="notice">
            {plural(unreachable.length, "invitación no tiene", "invitaciones no tienen")} ningún número de WhatsApp. Agrega
            uno (con indicativo de país) para incluirla en el envío.
          </p>
          <ul className="list">
            {unreachable.map((invitation) => (
              <li key={invitation.id}>
                <div>
                  <p className="type">{invitation.isGroup ? "Grupal" : "Individual"}</p>
                  <h3>{invitation.name}</h3>
                </div>
                {invitation.guests.map((guest) => (
                  <div key={guest.id} className="guest-phone">
                    {invitation.isGroup && <span>{guest.name}</span>}
                    <PhoneEditor guestId={guest.id} name={guest.name} />
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="api-note">
        <summary>¿Se pueden enviar todas automáticamente, sin abrir WhatsApp?</summary>
        <p>
          Solo con la API oficial de WhatsApp Business (Meta). Necesita una cuenta de Meta Business verificada, un número
          de teléfono dedicado que no esté en uso en la aplicación de WhatsApp, una plantilla de mensaje aprobada por Meta y
          pagar por cada conversación iniciada. Además, las personas deben aceptar recibir mensajes de ese número.
        </p>
        <p>
          Este panel no simula ese envío: cada mensaje lo envías tú desde tu WhatsApp. Si en el futuro se configura la API,
          la cola puede conectarse a ella.
        </p>
      </details>

      {invitationCount === 0 && (
        <p className="notice empty">
          Aún no hay invitaciones. <Link href="/admin/importar">Importa tus invitados</Link> para empezar.
        </p>
      )}
    </>
  );
}
