import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { countResponses } from "@/lib/format";
import { listInvitations } from "@/lib/repo";

export default async function SummaryPage() {
  await requireAdmin();
  const totals = countResponses(await listInvitations(await getDb()));
  const stats = [
    { label: "Invitaciones", value: totals.invitations },
    { label: "Personas", value: totals.people },
    { label: "Confirmados", value: totals.confirmed },
    { label: "Rechazados", value: totals.declined },
    { label: "Pendientes", value: totals.pending },
  ];

  return (
    <>
      <h1>Resumen</h1>
      <div className="stats">
        {stats.map((stat) => (
          <div className="stat" key={stat.label}>
            <strong>{stat.value}</strong>
            <span>{stat.label}</span>
          </div>
        ))}
      </div>
    </>
  );
}
