"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { Invitation, InvitationType } from "@/lib/types";
import { saveInvitationAction } from "../../actions";

type Person = { key: string; id?: string; name: string };

const blank = (): Person => ({ key: Math.random().toString(36).slice(2), name: "" });

export function InvitationForm({ invitation }: { invitation?: Invitation }) {
  const [type, setType] = useState<InvitationType>(invitation?.type ?? "individual");
  const [name, setName] = useState(invitation?.type === "group" ? invitation.name : "");
  const [people, setPeople] = useState<Person[]>(
    invitation?.guests.map((g) => ({ key: g.id, id: g.id, name: g.name })) ?? [{ key: "first", name: "" }],
  );
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();

  const group = type === "group";
  const shown = group ? people : people.slice(0, 1);

  function changeType(next: InvitationType) {
    setType(next);
    if (next === "group" && people.length < 2) setPeople([...people, blank()]);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const removed = invitation ? invitation.guests.filter((g) => !shown.some((p) => p.id === g.id && p.name.trim())) : [];
    const answered = removed.filter((g) => g.status !== "pending");
    if (answered.length && !window.confirm(`Se perderá la respuesta de: ${answered.map((g) => g.name).join(", ")}. ¿Continuar?`)) {
      return;
    }
    setError("");
    startSaving(async () => {
      const result = await saveInvitationAction(invitation?.id ?? null, {
        type,
        name: group ? name : "",
        guests: shown.map(({ id, name }) => ({ id, name })),
      });
      if (result?.error) setError(result.error);
    });
  }

  return (
    <form className="form" onSubmit={submit}>
      <fieldset>
        <legend>Tipo de invitación</legend>
        <div className="choices">
          <label>
            <input type="radio" name="type" checked={!group} onChange={() => changeType("individual")} /> Individual
          </label>
          <label>
            <input type="radio" name="type" checked={group} onChange={() => changeType("group")} /> Familiar o grupal
          </label>
        </div>
      </fieldset>

      {group && (
        <label className="field">
          <span>Nombre de la invitación</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Familia Pérez" maxLength={80} />
        </label>
      )}

      <fieldset>
        <legend>{group ? "Personas" : "Persona"}</legend>
        {shown.map((person, index) => (
          <div className="person" key={person.key}>
            <input
              value={person.name}
              onChange={(e) => setPeople(people.map((p) => (p.key === person.key ? { ...p, name: e.target.value } : p)))}
              placeholder="Nombre y apellido"
              aria-label={`Persona ${index + 1}`}
              maxLength={80}
            />
            {group && people.length > 2 && (
              <button
                type="button"
                className="link-button"
                onClick={() => setPeople(people.filter((p) => p.key !== person.key))}
              >
                Quitar
              </button>
            )}
          </div>
        ))}
        {group && (
          <div>
            <button type="button" className="link-button" onClick={() => setPeople([...people, blank()])}>
              + Agregar persona
            </button>
          </div>
        )}
      </fieldset>

      <p className="error" role="alert">{error}</p>

      <div className="actions">
        <button className="button primary" disabled={saving}>{saving ? "Guardando…" : "Guardar"}</button>
        <Link href="/admin/invitaciones" className="button">Cancelar</Link>
      </div>
    </form>
  );
}
