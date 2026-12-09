import { InvitationPage } from "@/components/InvitationPage";
import { Rsvp } from "@/components/Rsvp";
import { getDb } from "@/lib/db";
import { findInvitationByToken, getSettings } from "@/lib/repo";

export default async function PersonalInvitation({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const [settings, invitation] = await Promise.all([getSettings(db), findInvitationByToken(db, token)]);

  return (
    <InvitationPage
      settings={settings}
      rsvp={
        <section className="section rsvp">
          <h2>¿Nos acompañas?</h2>
          {invitation ? (
            <>
              <p className="rsvp-note">
                {invitation.type === "group"
                  ? `${invitation.name}: cada persona puede responder por separado.`
                  : "Nos encantará saber si podrás estar con nosotros."}
              </p>
              {/* Solo lo necesario: los teléfonos nunca llegan a la página pública. */}
              <Rsvp
                token={invitation.token}
                guests={invitation.guests.map(({ id, name, status }) => ({ id, name, status }))}
              />
            </>
          ) : (
            <p className="rsvp-note">
              Este enlace de invitación ya no está disponible. Pide uno nuevo a quien te invitó.
            </p>
          )}
        </section>
      }
    />
  );
}
