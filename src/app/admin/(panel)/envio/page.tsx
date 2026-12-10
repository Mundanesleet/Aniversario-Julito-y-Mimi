import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { formatDateTime, formatPhone, invitationMessage, whatsappUrl } from "@/lib/format";
import { changedSinceSent, deliveryHistory, listInvitations } from "@/lib/repo";
import { baseUrl } from "@/lib/url";
import { SendQueue, type Recipient, type Unreachable } from "./SendQueue";

export default async function SendPage() {
  await requireAdmin();
  const db = await getDb();
  const [invitations, history, base] = await Promise.all([listInvitations(db), deliveryHistory(db), baseUrl()]);

  // Del más antiguo al más reciente: la cola sigue el orden en que se importaron.
  const ordered = [...invitations].reverse();
  const recipients: Recipient[] = ordered.flatMap((invitation) => {
    const link = `${base}/i/${invitation.token}`;
    const isGroup = invitation.type === "group";
    return invitation.guests.flatMap((guest) =>
      guest.phone
        ? [{
            guestId: guest.id,
            name: guest.name,
            phone: guest.phone,
            phoneLabel: formatPhone(guest.phone),
            invitation: isGroup ? invitation.name : null,
            link,
            url: whatsappUrl(invitationMessage(guest.name, link, isGroup), guest.phone),
            message: invitationMessage(guest.name, link, isGroup),
            sentAt: guest.sentAt ? formatDateTime(guest.sentAt) : null,
            changed: changedSinceSent(guest, invitation.token, history),
            invitationId: invitation.id,
            opened: Boolean(guest.openedAt),
          }]
        : [],
    );
  });
  const unreachable: Unreachable[] = ordered
    .filter((invitation) => !invitation.guests.some((guest) => guest.phone))
    .map((invitation) => ({
      id: invitation.id,
      name: invitation.name,
      isGroup: invitation.type === "group",
      guests: invitation.guests.map((guest) => ({ id: guest.id, name: guest.name })),
    }));

  return (
    <>
      <h1>Envío por WhatsApp</h1>
      <SendQueue recipients={recipients} unreachable={unreachable} invitationCount={invitations.length} />
    </>
  );
}
