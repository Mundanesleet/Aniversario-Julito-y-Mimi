"use client";

import { useState, useTransition } from "react";
import type { Settings } from "@/lib/types";
import { saveSettingsAction } from "../../actions";

export function SettingsForm({ initial }: { initial: Settings }) {
  const [values, setValues] = useState(initial);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [saving, startSaving] = useTransition();

  const bind = (key: keyof Settings) => ({
    name: key,
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setValues({ ...values, [key]: e.target.value });
      setMessage(null);
    },
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    startSaving(async () => {
      const { error } = await saveSettingsAction(values);
      setMessage({ error: Boolean(error), text: error ?? "Cambios guardados." });
    });
  }

  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>Fecha</span>
        <input type="date" required {...bind("eventDate")} />
      </label>
      <label className="field">
        <span>Hora</span>
        <input type="time" required {...bind("eventTime")} />
      </label>
      <label className="field">
        <span>Ubicación</span>
        <input placeholder="Pendiente (se muestra «Por confirmar»)" maxLength={200} {...bind("location")} />
      </label>
      <label className="field">
        <span>Mensaje de invitación</span>
        <textarea rows={5} maxLength={800} {...bind("message")} />
      </label>
      <label className="field">
        <span>Firma</span>
        <input {...bind("signature")} />
      </label>
      <label className="field">
        <span>Nombre de la celebración</span>
        <input {...bind("celebrationTitle")} />
      </label>
      <label className="field">
        <span>Pareja</span>
        <input {...bind("coupleNames")} />
      </label>
      <label className="field">
        <span>Frase principal (una línea por renglón)</span>
        <textarea rows={5} maxLength={300} {...bind("phrase")} />
      </label>

      <p className={message?.error ? "error" : "notice"} role="status">{message?.text}</p>
      <div className="actions">
        <button className="button primary" disabled={saving}>{saving ? "Guardando…" : "Guardar cambios"}</button>
      </div>
    </form>
  );
}
