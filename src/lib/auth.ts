import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSessionToken, isSessionTokenValid, passwordMatches } from "./session.ts";

const COOKIE = "admin_session";
const MAX_AGE = 60 * 60 * 24 * 7;
const MAX_ATTEMPTS = 5;
const LOCK_MS = 15 * 60 * 1000;

const attempts = new Map<string, { count: number; until: number }>();

function config() {
  const password = process.env.ADMIN_PASSWORD;
  const secret = process.env.SESSION_SECRET;
  if (!password || !secret) throw new Error("Faltan ADMIN_PASSWORD o SESSION_SECRET.");
  // Si cambia la contraseña, las sesiones anteriores dejan de valer.
  return { password, key: `${secret}:${password}` };
}

export async function isAdmin(): Promise<boolean> {
  return isSessionTokenValid((await cookies()).get(COOKIE)?.value, config().key);
}

export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/admin/login");
}

/** Devuelve un mensaje de error, o null si inició sesión. */
export async function signIn(given: string): Promise<string | null> {
  const { password, key } = config();
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0] ?? "local";
  const previous = attempts.get(ip);
  const record = previous && previous.until > Date.now() ? previous : { count: 0, until: 0 };
  if (record.count >= MAX_ATTEMPTS) return "Demasiados intentos. Espera 15 minutos.";

  if (!passwordMatches(given, password)) {
    attempts.set(ip, { count: record.count + 1, until: Date.now() + LOCK_MS });
    await new Promise((resolve) => setTimeout(resolve, 700));
    return "Contraseña incorrecta.";
  }

  attempts.delete(ip);
  (await cookies()).set(COOKIE, createSessionToken(key, MAX_AGE), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
  return null;
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
