import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getImportContext } from "@/lib/repo";
import { ImportFlow } from "./ImportFlow";

export default async function ImportPage() {
  await requireAdmin();
  const existing = await getImportContext(await getDb());

  return (
    <>
      <h1>Importar invitados</h1>
      <ImportFlow existing={existing} />
    </>
  );
}
