import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { InvitationForm } from "../InvitationForm";

export default async function NewInvitationPage() {
  await requireAdmin();
  return (
    <>
      <p className="back">
        <Link href="/admin/invitaciones">← Invitaciones</Link>
      </p>
      <h1>Agregar invitado</h1>
      <InvitationForm />
    </>
  );
}
