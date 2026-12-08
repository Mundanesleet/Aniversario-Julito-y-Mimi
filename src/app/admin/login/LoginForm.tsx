"use client";

import { useActionState } from "react";
import { loginAction } from "../actions";

export function LoginForm() {
  const [error, action, pending] = useActionState(loginAction, null);

  return (
    <form action={action} className="form">
      <h1>Panel privado</h1>
      <label className="field">
        <span>Contraseña</span>
        <input type="password" name="password" autoComplete="current-password" required autoFocus />
      </label>
      <button className="button primary" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </button>
      <p className="error" role="alert">{error}</p>
    </form>
  );
}
