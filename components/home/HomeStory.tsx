"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { CHAPTERS, HERO, PROJECTS, SITE } from "@/lib/content";
import { CHAPTER_SPAN, MANIFESTO_SPAN, SEG, clamp01, showcaseSpan, smooth } from "@/lib/dive";
import { useSite } from "../SiteProvider";
import { InstagramIcon, TikTokIcon } from "../Icons";
import { Scramble } from "./Scramble";

/** Twilight zone: one short lowercase line per screen. */
const MANIFESTO = [
  "it's quiet down here. that's when people pay attention.",
  "the internet is shallow water. nothing pulls you under, so nothing stays.",
  "we build the deep end — weight, light and sound you sink into.",
  "you came this far. let's build what lives down here.",
];

const SHOWCASE = PROJECTS.filter((p) => p.featured);
/** Midnight zone copy while there is no public work to show — it leads into the wreck below. */
const MIDNIGHT = ["the light gave up a long time ago.", "below you, something enormous is still sinking."];
const MIDNIGHT_ITEMS = SHOWCASE.length || MIDNIGHT.length;
const SHOWCASE_SPAN = showcaseSpan(MIDNIGHT_ITEMS);

/** Opacity of a window [a, b] with soft edges of width f. */
// back-to-back fades: the outgoing message clears just as the next arrives (no stacked text)
const windowed = (p: number, a: number, b: number, f: number) => smooth(a, a + f, p) * (1 - smooth(b - f, b, p));

const setLayer = (el: HTMLElement | null, o: number, extra?: (el: HTMLElement) => void) => {
  if (!el) return;
  el.style.opacity = String(o);
  el.style.visibility = o < 0.01 ? "hidden" : "visible";
  el.style.pointerEvents = o > 0.6 ? "auto" : "none";
  extra?.(el);
};

/**
 * All home-page copy lives in fixed HTML layers (crisp at any resolution) that fade with the dive:
 * hero → chapters (sunlight) → manifesto lines (twilight) → work showcase (midnight) → abyss → finale.
 */
export function HomeStory() {
  const { loaded, openContact } = useSite();
  const hero = useRef<HTMLDivElement>(null);
  const chapters = useRef<(HTMLElement | null)[]>([]);
  const lines = useRef<(HTMLLIElement | null)[][]>([[], [], []]);
  const mfLines = useRef<(HTMLParagraphElement | null)[]>([]);
  const shows = useRef<(HTMLElement | null)[]>([]);
  const midLines = useRef<(HTMLParagraphElement | null)[]>([]);
  const abyssLine = useRef<HTMLParagraphElement>(null);
  const finale = useRef<HTMLDivElement>(null);
  const zoneLabel = useRef<HTMLParagraphElement>(null);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let raf = 0;
    let last = -2;
    let lastMf = -2;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tick = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? clamp01(window.scrollY / max) : 0;

      // hero sinks away
      setLayer(hero.current, 1 - smooth(0.004, SEG.hero[1], p), (el) => {
        el.style.transform = `translate3d(0, ${-smooth(0.004, SEG.hero[1], p) * 10}vh, 0)`;
      });

      // chapters — sunlight zone
      let act = -1;
      CHAPTERS.forEach((_, i) => {
        const a = SEG.chapters[0] + i * CHAPTER_SPAN;
        const o = windowed(p, a, a + CHAPTER_SPAN, CHAPTER_SPAN * 0.1);
        setLayer(chapters.current[i], o, (el) => (el.style.filter = o > 0.99 ? "none" : `blur(${(1 - o) * 8}px)`));
        if (o > 0.5) act = i;
        const tl = clamp01((p - a) / CHAPTER_SPAN);
        lines.current[i].forEach((li, j) => {
          if (!li) return;
          const lo = smooth(0.14 + j * 0.16, 0.24 + j * 0.16, tl);
          li.style.opacity = String(lo);
          li.style.transform = `translate3d(0, ${(1 - lo) * 14}px, 0)`;
        });
      });
      if (act !== last) {
        last = act;
        setActive(act);
      }

      // manifesto — twilight zone: each line fades in with its screen; its words rise in with GSAP (expo.out, 0.9 s)
      let mfOn = -1;
      mfLines.current.forEach((el, i) => {
        const a = SEG.manifesto[0] + i * MANIFESTO_SPAN;
        const o = windowed(p, a, a + MANIFESTO_SPAN, MANIFESTO_SPAN * 0.12);
        setLayer(el, o);
        if (o > 0.5) mfOn = i;
      });
      if (mfOn !== lastMf) {
        lastMf = mfOn;
        const el = mfOn >= 0 ? mfLines.current[mfOn] : null;
        if (el) {
          const words = el.querySelectorAll<HTMLElement>(".mf-w > i");
          if (reduced) gsap.set(words, { yPercent: 0, opacity: 1 });
          else gsap.fromTo(words, { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.9, ease: "expo.out", stagger: 0.04, overwrite: true });
        }
      }

      // midnight zone: the projects, one per screen — or, with none public yet, two lines
      midLines.current.forEach((el, i) => {
        const a = SEG.showcase[0] + i * SHOWCASE_SPAN;
        setLayer(el, windowed(p, a, a + SHOWCASE_SPAN, SHOWCASE_SPAN * 0.12));
      });
      shows.current.forEach((el, i) => {
        const a = SEG.showcase[0] + i * SHOWCASE_SPAN;
        const o = windowed(p, a, a + SHOWCASE_SPAN, SHOWCASE_SPAN * 0.12);
        setLayer(el, o, (e) => (e.style.transform = `translate3d(0, calc(-50% + ${(1 - o) * 24}px), 0)`));
      });

      // abyss — one line over the wreck
      setLayer(abyssLine.current, windowed(p, SEG.abyss[0] + 0.01, SEG.abyss[1], 0.025));

      // zone label (small, top-left of the copy area)
      if (zoneLabel.current) {
        const z = p < SEG.manifesto[0] ? "" : p < SEG.showcase[0] ? "twilight zone" : p < SEG.abyss[0] ? (SHOWCASE.length ? "midnight zone — selected work" : "midnight zone") : p < SEG.finale[0] ? "the abyss" : "";
        if (zoneLabel.current.textContent !== z) zoneLabel.current.textContent = z;
        zoneLabel.current.style.opacity = z && p > SEG.manifesto[0] + 0.01 ? "1" : "0";
      }

      // finale
      setLayer(finale.current, smooth(SEG.finale[0] + 0.01, SEG.finale[0] + 0.05, p));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <>
      <div className="dive-track" aria-hidden="true" />

      <section ref={hero} className={`hero ${loaded ? "is-in" : ""}`} aria-labelledby="hero-line">
        <h1 className="hero-mark" id="hero-title">
          Calder
          <Image className="hero-logo" src="/calder-mark.png" alt="" width={732} height={811} priority />
        </h1>
        <div className="hero-tag">
          <p className="hero-kick">{HERO.kicker}</p>
          <p className="hero-line" id="hero-line">
            {HERO.line}
          </p>
        </div>
        <div className="scroll-cue" aria-hidden="true">
          <i />
        </div>
      </section>

      {CHAPTERS.map((c, i) => (
        <section key={c.title} ref={(el) => void (chapters.current[i] = el)} className="chapter" aria-labelledby={`ch-t-${c.title}`}>
          <Scramble key={active === i ? `on-${i}` : `off-${i}`} as="h2" id={`ch-t-${c.title}`} text={c.title} className="chapter-title" />
          <p className="chapter-sub">{c.subtitle}</p>
          <ul className="chapter-lines">
            {c.phrases.map((ph, j) => {
              const id = `${i}-${j}`;
              const on = open === id;
              return (
                <li key={ph} ref={(el) => void (lines.current[i][j] = el)}>
                  <button
                    type="button"
                    className={`cl ${on ? "is-open" : ""}`}
                    aria-expanded={on}
                    aria-label={`${ph} — ${on ? "hide" : "read"} ${c.teasers[j]}`}
                    onClick={() => setOpen(on ? null : id)}
                  >
                    <span className="cl-phrase">{ph}</span>
                    <span className="cl-plus" aria-hidden="true" />
                    <span className="cl-teaser" aria-hidden="true">
                      {c.teasers[j]}
                    </span>
                  </button>
                  <div className="cl-body" hidden={!on}>
                    <p>{c.long[j]}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <p ref={zoneLabel} className="zone-label" aria-hidden="true" />
      <div className="sonar" aria-hidden="true">
        <span className="sonar-ring" />
        <span className="sonar-txt">
          Sonar contact · below · <b id="sonar-range">320</b> m
        </span>
      </div>

      <div className="manifesto" aria-label="Manifesto">
        {MANIFESTO.map((line, i) => (
          <p key={i} className="mf-line" ref={(el) => void (mfLines.current[i] = el)} aria-label={line}>
            {line.split(" ").map((w, k) => (
              <span key={k} aria-hidden="true">
                <span className="mf-w">
                  <i>{w}</i>
                </span>{" "}
              </span>
            ))}
          </p>
        ))}
      </div>

      <div className="showcase" aria-label="Selected work">
        {SHOWCASE.map((p, i) => (
          <article key={p.slug} className="show" ref={(el) => void (shows.current[i] = el)}>
            <div className="show-media">
              <Image src={`/work/${p.slug}.jpg`} alt="" fill sizes="(max-width: 700px) 92vw, 56vw" />
            </div>
            <div className="show-meta">
              <span className="show-idx">
                0{i + 1} / 0{SHOWCASE.length}
              </span>
              <h2 className="show-name">{p.name}</h2>
              <p className="show-tag">{p.tagline}</p>
              <span className="show-type">
                {p.type} · {p.year}
              </span>
            </div>
          </article>
        ))}
      </div>

      {SHOWCASE.length === 0 && (
        <div className="manifesto" aria-label="Midnight zone">
          {MIDNIGHT.map((line, i) => (
            <p key={i} className="mf-line" ref={(el) => void (midLines.current[i] = el)}>
              {line}
            </p>
          ))}
        </div>
      )}

      <p ref={abyssLine} className="abyss-line">
        something is always watching from below.
      </p>

      <div ref={finale} className="finale" aria-label="Start your project">
        <p className="finale-k">4,800 m. Nobody comes this deep by accident.</p>
        <button type="button" className="finale-cta" onClick={openContact}>
          Start your project <span aria-hidden="true">→</span>
        </button>
        <p className="finale-mail">
          <a href={`mailto:${SITE.email}`}>{SITE.email}</a>
        </p>
        <ul className="finale-soc" aria-label="Social">
          {SITE.socials[0].href ? (
            <li>
              <a href={SITE.socials[0].href} target="_blank" rel="noreferrer" aria-label="Instagram">
                <InstagramIcon />
              </a>
            </li>
          ) : null}
          {SITE.socials[1].href ? (
            <li>
              <a href={SITE.socials[1].href} target="_blank" rel="noreferrer" aria-label="TikTok">
                <TikTokIcon />
              </a>
            </li>
          ) : null}
        </ul>
        <footer className="site-footer">
          © 2026 Calder · <a href="/legal">Legal notice</a> · <a href="/privacy">Privacy</a> · <a href="/cookies">Cookies</a> · <a href="/credits">Credits</a>
        </footer>
      </div>
    </>
  );
}
