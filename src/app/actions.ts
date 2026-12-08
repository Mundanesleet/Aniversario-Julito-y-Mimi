"use server";

import { getDb } from "@/lib/db";
import { respond } from "@/lib/repo";

export async function respondAction(
  token: string,
  guestId: string,
  status: "confirmed" | "declined",
): Promise<boolean> {
  return respond(await getDb(), String(token), String(guestId), status);
}
