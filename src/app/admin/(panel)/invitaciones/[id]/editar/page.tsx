import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { findInvitationById } from "@/lib/repo";
import { InvitationForm } from "../../InvitationForm";

export default async function EditInvitationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ agregar?: string }>;
}) {
  await requireAdmin();
  const invitation = await findInvitationById(await getDb(), (await params).id);
  if (!invitation) notFound();
  const addPerson = (await searchParams).agregar === "1";

  return (
    <>
      <p className="back">
        <Link href={`/admin/invitaciones/${invitation.id}`}>← {invitation.name}</Link>
      </p>
      <h1>{addPerson ? "Agregar persona" : "Editar invitación"}</h1>
      <InvitationForm invitation={invitation} addPerson={addPerson} />
    </>
  );
}
