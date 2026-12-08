import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listInvitations } from "@/lib/repo";
import { baseUrl } from "@/lib/url";
import { InvitationList } from "./InvitationList";

export default async function InvitationsPage() {
  await requireAdmin();
  const invitations = await listInvitations(await getDb());

  return (
    <>
      <h1>Invitaciones</h1>
      <InvitationList invitations={invitations} baseUrl={await baseUrl()} />
    </>
  );
}
