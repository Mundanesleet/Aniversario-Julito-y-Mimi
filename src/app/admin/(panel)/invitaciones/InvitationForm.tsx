"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { formatPhone, STATUS_LABEL } from "@/lib/format";
import type { Invitation, InvitationType } from "@/lib/types";
import { parseInvitation } from "@/lib/validation";
import { saveInvitationAction } from "../../actions";

type Person = { key: string; id?: string; name: string; phone: string };

const blank = (): Person => ({ key: Math.random().toString(36).slice(2), name: "", phone: "" });

export function InvitationForm({ invitation, addPerson = false }: { invitation?: Invitation; addPerson?: boolean }) {
  const startsAsGroup = invitation?.type === "group" || (addPerson && Boolean(invitation));
  const [type, setType] = useState<InvitationType>(startsAsGroup ? "group" : "individual");
  // Al pasar una invitación individual a grupal se propone su nombre actual; se puede cambiar.
  const [name, setName] = useState(invitation && startsAsGroup ? invitation.name : "");
  const [people, setPeople] = useState<Person[]>(() => {
    const current = invitation?.guests.map((g) => ({
      key: g.id,
      id: g.id,
      name: g.name,
      phone: g.phone ? formatPhone(g.phone) : "",
    })) ?? [blank()];
    return addPerson ? [...current, blank()] : current;
  });
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();

  const group = type === "group";
  const filled = people.filter((p) => p.name.trim() || p.phone.trim());
  // En una invitación individual solo cuenta (y se muestra) una persona.
  const shown = group ? people : [filled[0] ?? people[0]];
  const byId = new Map(invitation?.guests.map((g) => [g.id, g]) ?? []);

  const update = (key: string, patch: Partial<Person>) =>
    setPeople((current) => current.map((p) => (p.key === key ? { ...p, ...patch } : p)));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const input = {
      type,
      name: group ? name : "",
      guests: shown.map(({ id, name, phone }) => ({ id, name, phone })),
    };
    // Las mismas reglas que valida el servidor, para avisar antes de enviar.
    const parsed = parseInvitation(input);
    if (!parsed.ok) return setError(parsed.error);

    const removed = invitation?.guests.filter((g) => !shown.some((p) => p.id === g.id && p.name.trim())) ?? [];
    if (removed.length) {
      const lines = removed.map((g) => {
        const extra = [g.status !== "pending" && STATUS_LABEL[g.status].toLowerCase(), g.sentAt && "invitación enviada"]
          .filter(Boolean)
          .join(", ");
        return `• ${g.name}${extra ? ` (${extra})` : ""}`;
      });
      const question =
        `Vas a quitar de esta invitación a:\n${lines.join("\n")}\n\n` +
        `Se borrarán sus respuestas y su historial de envío. Las demás personas conservan sus datos, ` +
        `sus respuestas y el mismo enlace.\n\n¿Guardar los cambios?`;
      if (!window.confirm(question)) return;
    }

    setError("");
    startSaving(async () => {
      const result = await saveInvitationAction(invitation?.id ?? null, input);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <form className="form form-wide" onSubmit={submit} noValidate>
      <fieldset>
        <legend>Tipo de invitación</legend>
        <div className="choices">
          <label>
            <input
              type="radio"
              name="type"
              checked={!group}
              disabled={filled.length > 1}
              onChange={() => setType("individual")}
            />{" "}
            Individual
          </label>
          <label>
            <input
              type="radio"
              name="type"
              checked={group}
              onChange={() => {
                setType("group");
                if (!name && invitation) setName(invitation.name);
              }}
            />{" "}
            Familiar o grupal
          </label>
        </div>
        {filled.length > 1 && (
          <p className="hint">
            Para que sea individual deja una sola persona (puedes mover a las demás a otra invitación desde «Ver detalles»).
          </p>
        )}
      </fieldset>

      {group && (
        <label className="field">
          <span>Nombre de la invitación o del grupo familiar</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Familia Pérez" maxLength={80} />
        </label>
      )}

      <fieldset>
        <legend>{group ? "Personas" : "Persona"}</legend>
        <p className="hint">
          El teléfono es opcional; con indicativo de país (+57 300 123 4567) se usa para enviar por WhatsApp.
          {invitation && " Corregir nombres o teléfonos no cambia el enlace, las respuestas ni el estado de envío."}
        </p>
        {shown.map((person, index) => {
          const saved = person.id ? byId.get(person.id) : undefined;
          const isNew = addPerson && index === people.length - 1 && !person.id;
          return (
            <div className="person-row" key={person.key}>
              <div className="person-fields">
                <input
                  value={person.name}
                  onChange={(e) => update(person.key, { name: e.target.value })}
                  placeholder="Nombre y apellidos"
                  aria-label={`Persona ${index + 1}`}
                  maxLength={80}
                  autoFocus={isNew}
                />
                <input
                  type="tel"
                  inputMode="tel"
                  value={person.phone}
                  onChange={(e) => update(person.key, { phone: e.target.value })}
                  placeholder="Teléfono (opcional)"
                  aria-label={`Teléfono de la persona ${index + 1}`}
                  maxLength={40}
                />
                {people.length > 1 && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setPeople(people.filter((p) => p.key !== person.key))}
                  >
                    Quitar
                  </button>
                )}
              </div>
              {saved && (
                <p className="person-state">
                  {STATUS_LABEL[saved.status]}
                  {saved.sentAt ? " · Invitación enviada" : ""}
                </p>
              )}
            </div>
          );
        })}
        {group && (
          <div>
            <button type="button" className="link-button" onClick={() => setPeople([...people, blank()])}>
              + Agregar persona
            </button>
          </div>
        )}
        {!group && (
          <div>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setType("group");
                if (!name) setName(invitation?.name ?? "");
                setPeople([...people, blank()]);
              }}
            >
              + Agregar otra persona (la convierte en grupal)
            </button>
          </div>
        )}
      </fieldset>

      <p className="error" role="alert">{error}</p>

      <div className="actions">
        <button className="button primary" disabled={saving}>{saving ? "Guardando…" : "Guardar"}</button>
        <Link href={invitation ? `/admin/invitaciones/${invitation.id}` : "/admin/invitaciones"} className="button">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
