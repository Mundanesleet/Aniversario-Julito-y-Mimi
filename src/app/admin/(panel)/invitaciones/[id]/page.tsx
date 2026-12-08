import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { findInvitationById } from "@/lib/repo";
import { InvitationForm } from "../InvitationForm";

export default async function EditInvitationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const invitation = await findInvitationById(await getDb(), (await params).id);
  if (!invitation) notFound();

  return (
    <>
      <h1>Editar invitación</h1>
      <InvitationForm invitation={invitation} />
    </>
  );
}
