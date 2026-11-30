import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { AboutReveal, AboutCta } from "./AboutClient";

export const metadata: Metadata = {
  title: "About — Calder",
  description: "Calder is a small studio building immersive websites that feel like a dive.",
};

const col = (c: string, cm?: string) => ({ "--c": c, ...(cm ? { "--cm": cm } : {}) }) as React.CSSProperties;

/* Photos: Unsplash License (see /credits). Replace with your own studio photography when you have it. */
export default function AboutPage() {
  return (
    <div className="page page-about">
      <AboutReveal />
      <section className="ab-hero" aria-labelledby="about-title">
        <Image src="/about/hero.jpg" alt="A dark sea under a heavy violet sky" fill priority sizes="100vw" className="ab-hero-img" />
        <div className="ab-shade" />
        <div className="ab-hbody">
          <div className="ab-g ab-hrow">
            <p className="ab-t ab-lab" style={col("1/3")}>
              Studio
            </p>
            <p className="ab-tl" style={col("6/11")} data-reveal>
              We build websites you don&apos;t read so much as sink into: depth, darkness, light and sound, made by hand.
            </p>
            <p className="ab-t ab-exp" style={col("11/13")}>
              <a href="#ab-statement">Dive ↓</a>
            </p>
          </div>
          <h1 className="ab-hh" id="about-title">
            <span className="sr-only">About Calder</span>
            <span aria-hidden="true">About</span>
            <span aria-hidden="true">Us</span>
          </h1>
        </div>
      </section>

      <section className="ab-g ab-st" id="ab-statement">
        <p className="ab-th" style={col("1/11")} data-reveal>
          Calder is a small studio for brands that would rather be remembered than merely visited.
        </p>
      </section>

      <section className="ab-g ab-sec" aria-labelledby="ab-origins">
        <p className="ab-t ab-num" style={col("1/3", "1/2")}>
          01
        </p>
        <h2 className="ab-t" style={col("3/5", "2/-1")} id="ab-origins">
          Where we come from
        </h2>
        <p className="ab-t" style={col("7/10")} data-reveal>
          Calder started with a simple frustration: the web had become flat. Every site looked like the last one, and nobody remembered any of them an hour later. We wanted to make places again — scenes with depth you could fall into.
        </p>
        <p className="ab-t" style={col("10/13")} data-reveal>
          Today we design and develop immersive websites end to end: art direction, real-time 3D, motion, sound and the code that holds it all together. We take on a handful of projects a year so each one gets the whole crew.
        </p>
        <p className="ab-ts ab-cap" style={col("5/7")}>
          <b>Calder</b> — deep-sea web studio
        </p>
        <div className="ab-fr" style={{ ...col("7/13"), aspectRatio: "3/2" }} data-reveal>
          <Image src="/about/origins.jpg" alt="A dark desk with a keyboard, notebook and devices" fill sizes="(max-width: 640px) 100vw, 50vw" />
        </div>
      </section>

      <section className="ab-g ab-sec" aria-labelledby="ab-mission">
        <div className="ab-hl" />
        <p className="ab-t ab-num" style={col("1/3", "1/2")}>
          02
        </p>
        <h2 className="ab-t" style={col("3/7", "2/-1")} id="ab-mission">
          What we&apos;re after
        </h2>
        <p className="ab-th" style={col("7/13")} data-reveal>
          Websites with gravity
        </p>
        <div className="ab-fr" style={{ ...col("7/13"), aspectRatio: "3/2" }} data-reveal>
          <Image src="/about/mission.jpg" alt="A keyboard, a mug and a hand on a mouse, in black and white" fill sizes="(max-width: 640px) 100vw, 50vw" />
        </div>
        <p className="ab-tl" style={col("7/13")} data-reveal>
          We want the first second on your site to feel like slipping under the surface: the noise drops away and something pulls you deeper. Every choice — type, light, sound, the speed of a scroll — serves that pull.
        </p>
        <p className="ab-tl" style={col("7/13")} data-reveal>
          We obsess over frame rate as much as colour, because a scene that stutters breaks the spell. It isn&apos;t done when it looks good in a screenshot; it&apos;s done when it feels right in your hand.
        </p>
      </section>

      <section className="ab-team" aria-labelledby="ab-team">
        <h2 className="ab-team-t" id="ab-team" data-reveal>
          The crew behind Calder
        </h2>
        <div className="ab-fm" data-reveal>
          <Image src="/about/team.jpg" alt="People at work in a bright, open café-style space" fill sizes="100vw" />
        </div>
        <div className="ab-g ab-tm">
          <ul className="ab-t ab-names" style={col("4/8")} aria-label="The team">
            <li>Calder Studio</li>
          </ul>
          <div className="ab-cols" style={col("8/11")}>
            <p className="ab-t" data-reveal>
              Designers, 3D artists, sound designers and developers working as one small crew. Decisions are made at one table, so the idea you signed off is the idea that ships.
            </p>
            <p className="ab-t" data-reveal>
              We are curious about how things feel: how light scatters in deep water, why one scroll feels heavy and another weightless, what makes someone stay a moment longer. Every project starts with that kind of research.
            </p>
            <p className="ab-t" data-reveal>
              And every project starts with the same question: what should someone feel in the first second? The rest follows.
            </p>
          </div>
        </div>
      </section>

      <section className="ab-g ab-cls">
        <h2 className="ab-th" style={col("1/7")} data-reveal>
          Bring us something worth diving for.
        </h2>
        <div className="ab-fr ab-tall" style={{ ...col("8/13"), aspectRatio: "573/836" }} data-reveal>
          <Image src="/about/entrance.jpg" alt="A long, symmetrical corridor leading into the distance" fill sizes="(max-width: 640px) 100vw, 42vw" />
        </div>
        <div className="ab-clb" style={col("1/8")}>
          <p className="ab-t" data-reveal>
            Tell us what you&apos;re making and how it should feel. We&apos;ll design the descent — the story, the light, the sound — until it&apos;s a place people don&apos;t want to leave.
          </p>
          <p className="ab-t">
            <Link className="ab-lk" href="/work">
              Concept work →
            </Link>
          </p>
        </div>
      </section>

      <AboutCta />
    </div>
  );
}
