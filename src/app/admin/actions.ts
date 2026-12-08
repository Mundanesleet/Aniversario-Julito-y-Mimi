"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, signIn, signOut } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createInvitation, deleteInvitation, saveSettings, updateInvitation } from "@/lib/repo";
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
