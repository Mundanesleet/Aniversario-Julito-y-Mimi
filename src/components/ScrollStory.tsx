"use client";

import { useEffect, useRef, type CSSProperties } from "react";

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

/** Debe coincidir con las media queries de globals.css. */
const PINNED = "(prefers-reduced-motion: no-preference) and (min-height: 561px)";

/** Llama a `update` como máximo una vez por fotograma. No intercepta el scroll. */
function onScrollFrame(update: () => void) {
  let frame = 0;
  const schedule = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      update();
    });
  };
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  update();
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
  };
}

/**
 * Publica en cada [data-scroll] tres variables CSS según su posición:
 * --leave (sale por arriba), --open (entra por abajo) y --depth (profundidad).
 */
export function ScrollEffects() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const elements = [...document.querySelectorAll<HTMLElement>("[data-scroll]")];
    return onScrollFrame(() => {
      const view = window.innerHeight;
      for (const element of elements) {
        const { top, bottom, height } = element.getBoundingClientRect();
        element.style.setProperty("--leave", clamp((view * 0.7 - bottom) / (view * 0.55)).toFixed(3));
        element.style.setProperty("--open", clamp((view - top) / (view * 0.55)).toFixed(3));
        element.style.setProperty("--depth", clamp((top + height / 2 - view / 2) / view, -1, 1).toFixed(3));
      }
    });
  }, []);
  return null;
}

/** Cuenta del 1 al 60 mientras se avanza y después revela la frase línea por línea. */
export function SixtyChapter({ lines, startYear, endYear }: { lines: string[]; startYear: number; endYear: number }) {
  const section = useRef<HTMLElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = section.current;
    const number = counter.current;
    const ticks = track.current?.children;
    if (!element || !number || !ticks) return;
    const pinned = window.matchMedia(PINNED);
    const phrases = [...element.querySelectorAll<HTMLElement>("[data-line]")];

    const show = (years: number) => {
      number.textContent = String(years);
      for (let i = 0; i < ticks.length; i++) ticks[i].toggleAttribute("data-on", i < years);
    };

    return onScrollFrame(() => {
      if (!pinned.matches) return show(60);
      const view = window.innerHeight;
      const { top, height } = element.getBoundingClientRect();
      // Empieza a contar cuando el capítulo llega a media pantalla.
      const progress = clamp((view * 0.5 - top) / (height - view * 0.5));
      show(Math.max(1, Math.round(60 * clamp(progress / 0.44))));
      element.style.setProperty("--out", clamp((progress - 0.5) / 0.11).toFixed(3));
      phrases.forEach((line, index) => {
        const start = 0.59 + index * (0.27 / phrases.length);
        line.style.setProperty("--in", clamp((progress - start) / 0.1).toFixed(3));
      });
    });
  }, []);

  return (
    <section ref={section} className="sixty-chapter" aria-label="Sesenta años">
      <div className="sixty-stage">
        <div className="sixty-layers">
          <div className="counter" aria-hidden="true">
            <span ref={counter}>60</span>
            <small>años</small>
          </div>
          <blockquote className="phrase">
            {lines.map((line, index) => (
              <span className="phrase-mask" key={index}>
                <span data-line style={{ "--i": index } as CSSProperties}>{line}</span>
              </span>
            ))}
          </blockquote>
        </div>
        <div className="timeline" aria-hidden="true">
          <div className="ticks" ref={track}>
            {Array.from({ length: 60 }, (_, i) => (
              <i key={i} data-on="" />
            ))}
          </div>
          <p>
            <span>{startYear}</span>
            <span>{endYear}</span>
          </p>
        </div>
      </div>
    </section>
  );
}
