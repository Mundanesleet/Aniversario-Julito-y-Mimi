import Image from "next/image";
import brindis from "@/assets/fotos/galeria-brindis.jpg";
import globos from "@/assets/fotos/galeria-globos.jpg";
import mesa from "@/assets/fotos/galeria-mesa.jpg";
import torta from "@/assets/fotos/galeria-torta.jpg";
import hijos from "@/assets/fotos/hijos.jpg";
import portada from "@/assets/fotos/portada.jpg";
import { dateParts, formatDate, formatTime } from "@/lib/format";
import type { Settings } from "@/lib/types";
import { Reveal } from "./Reveal";
import { ScrollEffects, SixtyChapter } from "./ScrollStory";

const MEMORIES = [
  { src: globos, alt: "Julio y Nohemí celebrando su aniversario entre globos" },
  { src: brindis, alt: "Julio y Nohemí brindando en la mesa de su casa" },
  { src: mesa, alt: "Julio y Nohemí compartiendo con su familia al aire libre" },
  { src: torta, alt: "Julio y Nohemí abrazados junto a la torta de aniversario" },
];

export function InvitationPage({ settings, rsvp }: { settings: Settings; rsvp: React.ReactNode }) {
  const [first, ...rest] = settings.coupleNames.split("&");
  const date = dateParts(settings.eventDate);
  // Si la ubicación son coordenadas, se muestra como enlace al mapa.
  const isCoordinates = /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(settings.location);

  return (
    <main className="story">
      <ScrollEffects />

      {/* El comienzo */}
      <header className="cover" data-scroll>
        <div className="cover-photo">
          <Image
            src={portada}
            alt="Julio y Nohemí Rojas abrazados"
            fill
            sizes="(min-width: 900px) 62vw, 100vw"
            quality={88}
            placeholder="blur"
            preload
          />
        </div>
        <p className="cover-eyebrow">{settings.celebrationTitle}</p>
        <div className="cover-text">
          <p className="cover-sixty">
            <span>60</span>
          </p>
          <h1>
            {rest.length ? (
              <>
                <span>
                  {first.trim()} <em>&amp;</em>
                </span>
                <span>{rest.join("&").trim()}</span>
              </>
            ) : (
              <span>{settings.coupleNames}</span>
            )}
          </h1>
          <p className="cover-date">{formatDate(settings.eventDate)}</p>
        </div>
      </header>

      {/* Sesenta años */}
      <SixtyChapter lines={settings.phrase.split("\n")} startYear={date.year - 60} endYear={date.year} />

      {/* Recuerdos */}
      <section className="memories">
        <Reveal className="memories-head">
          <p className="memories-top">
            <span>Un álbum de vida</span>
            <span aria-hidden="true">01 — 04</span>
          </p>
          <h2>Recuerdos</h2>
        </Reveal>
        {MEMORIES.map((photo, index) => (
          <figure className={`memory memory-${index + 1}`} key={photo.alt} data-scroll>
            <span className="memory-num" aria-hidden="true">0{index + 1}</span>
            <div className="memory-photo">
              <Reveal className="wipe">
                <Image
                  src={photo.src}
                  alt={photo.alt}
                  sizes="(min-width: 900px) 66vw, 94vw"
                  quality={88}
                  placeholder="blur"
                />
              </Reveal>
            </div>
            {index === 1 && (
              <span className="memory-side" aria-hidden="true">Recuerdos</span>
            )}
          </figure>
        ))}
        <Reveal>
          <p className="memories-end">
            Una vida
            <br />
            de recuerdos
          </p>
        </Reveal>
      </section>

      {/* Una familia */}
      <section className="family" data-scroll>
        <Reveal className="family-title">
          <h2>
            Una <em>familia</em>
          </h2>
        </Reveal>
        <div className="family-frame" data-scroll>
          <div className="family-photo">
            <Image
              src={hijos}
              alt="Los tres hijos de Julio y Nohemí"
              sizes="(min-width: 1200px) 1180px, 100vw"
              quality={88}
              placeholder="blur"
            />
          </div>
        </div>
      </section>

      {/* Una fecha para recordar */}
      <section className="date" data-scroll>
        <div className="date-inner">
          <Reveal>
            <h2 className="chapter-label">Una fecha para recordar</h2>
          </Reveal>
          <div className="date-poster">
            <span className="visually-hidden">{formatDate(settings.eventDate)}</span>
            <div aria-hidden="true">
              <Reveal className="date-day" delay={100}>{date.day}</Reveal>
              <Reveal className="date-month" delay={230}>de {date.month}</Reveal>
              <Reveal className="date-year" delay={360}>{date.year}</Reveal>
            </div>
          </div>
          <dl>
            <Reveal delay={120}>
              <dt>Hora</dt>
              <dd>{formatTime(settings.eventTime)}</dd>
            </Reveal>
            <Reveal delay={260}>
              <dt>Lugar</dt>
              <dd>
                {isCoordinates ? (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.location.replace(/\s/g, ""))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: "inherit", textDecoration: "underline" }}
                  >
                    Ver en el mapa
                  </a>
                ) : (
                  settings.location || "Por confirmar"
                )}
              </dd>
            </Reveal>
          </dl>
        </div>
      </section>

      {/* Una invitación especial */}
      <section className="letter">
        <Reveal>
          <h2 className="chapter-label">Una invitación especial</h2>
        </Reveal>
        <Reveal delay={120}>
          <p className="letter-message">{settings.message}</p>
        </Reveal>
        <Reveal delay={240}>
          <p className="signature">{settings.signature}</p>
        </Reveal>
      </section>

      {rsvp}
    </main>
  );
}
