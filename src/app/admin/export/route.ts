import { isAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { toCsv } from "@/lib/format";
import { listInvitations } from "@/lib/repo";
import { baseUrl } from "@/lib/url";

export async function GET() {
  if (!(await isAdmin())) return new Response("No autorizado", { status: 401 });

  const csv = toCsv(await listInvitations(await getDb()), await baseUrl());
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="invitados.csv"',
      "Cache-Control": "no-store",
    },
  });
}
