import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getSettings } from "@/lib/repo";
import { SettingsForm } from "./SettingsForm";

export default async function SettingsPage() {
  await requireAdmin();
  return (
    <>
      <h1>Configuración</h1>
      <SettingsForm initial={await getSettings(await getDb())} />
    </>
  );
}
