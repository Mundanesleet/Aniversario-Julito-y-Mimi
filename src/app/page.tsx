import { connection } from "next/server";
import { InvitationPage } from "@/components/InvitationPage";
import { getDb } from "@/lib/db";
import { getSettings } from "@/lib/repo";

export default async function Home() {
  await connection();
  const settings = await getSettings(await getDb());

  return (
    <InvitationPage
      settings={settings}
      rsvp={
        <section className="section rsvp">
          <h2>¿Nos acompañas?</h2>
          <p className="rsvp-note">Para confirmar tu asistencia, abre el enlace personal que recibiste.</p>
        </section>
      }
    />
  );
}
