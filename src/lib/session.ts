import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const sign = (payload: string, key: string) => createHmac("sha256", key).update(payload).digest("base64url");

const sameText = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export const passwordMatches = (given: string, expected: string) => sameText(given, expected);

export function createSessionToken(key: string, maxAgeSeconds: number, now = Date.now()): string {
  const expires = String(now + maxAgeSeconds * 1000);
  return `${expires}.${sign(expires, key)}`;
}

export function isSessionTokenValid(token: string | undefined, key: string, now = Date.now()): boolean {
  const [expires, signature] = (token ?? "").split(".");
  if (!expires || !signature) return false;
  return sameText(signature, sign(expires, key)) && Number(expires) > now;
}
