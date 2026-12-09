"use client";

import { useState, useTransition } from "react";
import { respondAction } from "@/app/actions";
import type { Guest, RsvpStatus } from "@/lib/types";

const FEEDBACK: Record<RsvpStatus, string> = {
  pending: "",
  confirmed: "Asistencia confirmada. ¡Te esperamos!",
  declined: "Respuesta registrada. Gracias por avisarnos.",
};

type PublicGuest = Pick<Guest, "id" | "name" | "status">;

function GuestAnswer({ token, guest }: { token: string; guest: PublicGuest }) {
  const [status, setStatus] = useState(guest.status);
  const [failed, setFailed] = useState(false);
  const [sending, startSending] = useTransition();

  function answer(next: "confirmed" | "declined") {
    setFailed(false);
    startSending(async () => {
      const saved = await respondAction(token, guest.id, next).catch(() => false);
      if (saved) setStatus(next);
      else setFailed(true);
    });
  }

  return (
    <li>
      <p className="rsvp-name">{guest.name}</p>
      <div className="rsvp-buttons" role="group" aria-label={`Respuesta de ${guest.name}`}>
        <button
          type="button"
          className="button"
          aria-pressed={status === "confirmed"}
          disabled={sending}
          onClick={() => answer("confirmed")}
        >
          Sí, asistiré
        </button>
        <button
          type="button"
          className="button"
          aria-pressed={status === "declined"}
          disabled={sending}
          onClick={() => answer("declined")}
        >
          No podré asistir
        </button>
      </div>
      <p className="rsvp-feedback" aria-live="polite">
        {sending ? "Guardando…" : failed ? "No pudimos guardar tu respuesta. Inténtalo de nuevo." : FEEDBACK[status]}
      </p>
    </li>
  );
}

export function Rsvp({ token, guests }: { token: string; guests: PublicGuest[] }) {
  return (
    <ul>
      {guests.map((guest) => (
        <GuestAnswer key={guest.id} token={token} guest={guest} />
      ))}
    </ul>
  );
}
