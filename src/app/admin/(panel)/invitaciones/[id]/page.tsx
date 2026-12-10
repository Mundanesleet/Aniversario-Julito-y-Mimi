import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { DELIVERY_LABEL, formatDateTime, formatPhone, invitationMessage, whatsappUrl } from "@/lib/format";
import { changedSinceSent, deliveryHistory, findInvitationById, listInvitations } from "@/lib/repo";
import { baseUrl } from "@/lib/url";
import { InvitationDetail, type Member } from "./InvitationDetail";

export default async function InvitationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const db = await getDb();
  const invitation = await findInvitationById(db, id);
  if (!invitation) notFound();

  const [history, all, base] = await Promise.all([deliveryHistory(db, invitation.id), listInvitations(db), baseUrl()]);
  const link = `${base}/i/${invitation.token}`;
  const isGroup = invitation.type === "group";

  const members: Member[] = invitation.guests.map((guest) => ({
    id: guest.id,
    name: guest.name,
    status: guest.status,
    respondedAt: guest.respondedAt ? formatDateTime(guest.respondedAt) : null,
    phone: guest.phone,
    phoneLabel: guest.phone ? formatPhone(guest.phone) : null,
    url: guest.phone ? whatsappUrl(invitationMessage(guest.name, link, isGroup), guest.phone) : null,
    sentAt: guest.sentAt ? formatDateTime(guest.sentAt) : null,
    opened: Boolean(guest.openedAt),
    changed: changedSinceSent(guest, invitation.token, history),
    history: history
      .filter((e) => e.guestId === guest.id)
      .map((e) => ({
        label: DELIVERY_LABEL[e.event],
        at: formatDateTime(e.at),
        detail: [
          e.phone ? formatPhone(e.phone) : null,
          e.name !== guest.name ? `como «${e.name}»` : null,
          e.token !== invitation.token ? "con otro enlace" : null,
        ].filter(Boolean).join(" · "),
      })),
  }));

  return (
    <>
      <p className="back">
        <Link href="/admin/invitaciones">← Invitaciones</Link>
      </p>
      <InvitationDetail
        invitation={{ id: invitation.id, name: invitation.name, type: invitation.type }}
        link={link}
        shareUrl={whatsappUrl(invitationMessage(invitation.name, link, isGroup))}
        members={members}
        targets={all.filter((i) => i.type === "group" && i.id !== invitation.id).map((i) => ({ id: i.id, name: i.name }))}
      />
    </>
  );
}
