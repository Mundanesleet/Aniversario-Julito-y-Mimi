import { requireAdmin } from "@/lib/auth";
import { InvitationForm } from "../InvitationForm";

export default async function NewInvitationPage() {
  await requireAdmin();
  return (
    <>
      <h1>Nueva invitación</h1>
      <InvitationForm />
    </>
  );
}
