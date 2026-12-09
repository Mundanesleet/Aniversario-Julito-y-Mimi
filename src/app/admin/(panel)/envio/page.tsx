import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { formatPhone, invitationMessage, whatsappUrl } from "@/lib/format";
import { listInvitations } from "@/lib/repo";
import { baseUrl } from "@/lib/url";
import { SendQueue, type Recipient, type Unreachable } from "./SendQueue";

const when = (value: string) =>
  new Date(value).toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export default async function SendPage() {
  await requireAdmin();
  const [invitations, base] = await Promise.all([listInvitations(await getDb()), baseUrl()]);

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
            sentAt: guest.sentAt ? when(guest.sentAt) : null,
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
