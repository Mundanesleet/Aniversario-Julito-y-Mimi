import { isAdmin } from "@/lib/auth";
import { TEMPLATE_CSV } from "@/lib/import";

export async function GET() {
  if (!(await isAdmin())) return new Response("No autorizado", { status: 401 });
  return new Response(TEMPLATE_CSV, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="plantilla-invitados.csv"',
      "Cache-Control": "no-store",
    },
  });
}
