"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, signIn, signOut } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { analyzeRows, buildGroups, type ImportResult, type ImportRow } from "@/lib/import";
import {
  createImportedInvitation, createInvitation, deleteInvitation, getImportContext, saveSettings,
  setDelivery, setGuestPhone, updateInvitation,
} from "@/lib/repo";
import { parseInvitation, parseSettings } from "@/lib/validation";

export async function loginAction(_previous: string | null, form: FormData): Promise<string | null> {
  const error = await signIn(String(form.get("password") ?? ""));
  if (error) return error;
  redirect("/admin");
}

export async function logoutAction(): Promise<void> {
  await signOut();
  redirect("/admin/login");
}

export async function saveInvitationAction(id: string | null, input: unknown): Promise<{ error: string }> {
  await requireAdmin();
  const parsed = parseInvitation(input);
  if (!parsed.ok) return { error: parsed.error };

  const db = await getDb();
  if (id) {
    if (!(await updateInvitation(db, id, parsed.value))) return { error: "Esta invitación ya no existe." };
  } else {
    await createInvitation(db, parsed.value);
  }
  revalidatePath("/admin", "layout");
  redirect("/admin/invitaciones");
}

export async function deleteInvitationAction(id: string): Promise<void> {
  await requireAdmin();
  await deleteInvitation(await getDb(), String(id));
  revalidatePath("/admin", "layout");
}

export async function saveSettingsAction(input: unknown): Promise<{ error: string | null }> {
  await requireAdmin();
  const parsed = parseSettings(input);
  if (!parsed.ok) return { error: parsed.error };
  await saveSettings(await getDb(), parsed.value);
  revalidatePath("/", "layout");
  return { error: null };
}

const MAX_BATCH = 200;
const ALREADY = "Ya fue importado antes.";

/** Convierte lo que llega del navegador en filas seguras; no confía en nada. */
function readImportRows(input: unknown): ImportRow[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_BATCH) return null;
  const rows: ImportRow[] = [];
  const ids = new Set<string>();
  for (const item of input) {
    if (!item || typeof item !== "object") return null;
    const { id, line, name, phone, group } = item as Record<string, unknown>;
    if (typeof id !== "string" || !/^r\d{1,5}$/.test(id) || ids.has(id)) return null;
    if (typeof name !== "string" || typeof phone !== "string" || typeof group !== "string") return null;
    if (name.length > 200 || phone.length > 40 || group.length > 200) return null;
    ids.add(id);
    const clean = (v: string) => v.trim().replace(/\s+/g, " ");
    rows.push({ id, line: Number(line) || 0, name: clean(name), phone: phone.trim(), group: clean(group), include: true });
  }
  return rows;
}

/**
 * Crea las invitaciones de un lote. Vuelve a validar todo con los datos actuales de la base,
 * así que repetir el mismo lote (por un reintento o un doble clic) no duplica nada.
 */
export async function importInvitationsAction(
  input: unknown,
): Promise<{ error: string } | { results: Record<string, ImportResult> }> {
  await requireAdmin();
  const rows = readImportRows(input);
  if (!rows) return { error: `Los datos enviados no son válidos (máximo ${MAX_BATCH} personas por lote).` };

  const db = await getDb();
  const checks = analyzeRows(rows, await getImportContext(db));
  const results: Record<string, ImportResult> = {};

  for (const row of rows) {
    const check = checks.get(row.id)!;
    if (check.valid) continue;
    results[row.id] = check.errors.includes(ALREADY)
      ? { status: "skipped", message: "Ya existía: no se volvió a crear." }
      : { status: "failed", message: check.errors.join(" ") };
  }

  for (const group of buildGroups(rows, checks)) {
    let result: ImportResult;
    try {
      await createImportedInvitation(db, group);
      result = { status: "created", invitation: group.name };
    } catch (error) {
      result = (error as { code?: string }).code === "23505"
        ? { status: "skipped", message: "Ya existía: no se volvió a crear." }
        : { status: "failed", message: "No se pudo guardar. Inténtalo de nuevo." };
      if (result.status === "failed") console.error("Importación:", error);
    }
    for (const member of group.members) results[member.rowId] = result;
  }

  revalidatePath("/admin", "layout");
  return { results };
}

/** Estado de envío por WhatsApp. "opened" solo registra que se abrió el chat; no cuenta como enviado. */
export async function setDeliveryAction(guestId: string, action: "opened" | "sent" | "pending"): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (!["opened", "sent", "pending"].includes(action)) return { ok: false };
  const ok = await setDelivery(await getDb(), String(guestId), action);
  revalidatePath("/admin", "layout");
  return { ok };
}

export async function setPhoneAction(guestId: string, phone: string): Promise<{ error: string | null }> {
  await requireAdmin();
  const error = await setGuestPhone(await getDb(), String(guestId), String(phone ?? "").slice(0, 40));
  if (!error) revalidatePath("/admin", "layout");
  return { error };
}
