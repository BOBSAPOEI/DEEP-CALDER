import type { Metadata } from "next";
import credits from "@/lib/photo-credits.json";

export const metadata: Metadata = {
  title: "Credits — Calder",
  description: "Photography, 3D, type and sound used on this site.",
};

export default function CreditsPage() {
  return (
    <section className="page page-credits" aria-labelledby="credits-title">
      <h1 className="wk-h1" id="credits-title">
        Credits
      </h1>

      <div className="cr-block">
        <h2>Photography</h2>
        <p className="cr-note">
          Photos from <a href="https://unsplash.com">Unsplash</a>, used under the <a href="https://unsplash.com/license">Unsplash License</a>.
        </p>
        <ul>
          {credits.map((c) => (
            <li key={c.file}>
              <span>{c.file}</span>
              <a href={c.source} target="_blank" rel="noreferrer">
                {c.author}
              </a>
            </li>
          ))}
        </ul>
      </div>

      <div className="cr-block">
        <h2>3D</h2>
        <ul>
          <li>
            <span>Megalodon</span>
            <span>Animated great white shark model supplied by the site owner (author credit to be added)</span>
          </li>
          {[
            ["Gothic Statue", "gothic_statue"],
            ["Marble Bust 01", "marble_bust_01"],
            ["Old Gas Mask", "old_gas_mask"],
            ["Vintage Grandfather Clock 01", "vintage_grandfather_clock_01"],
          ].map(([name, id]) => (
            <li key={id}>
              <span>{name}</span>
              <a href={`https://polyhaven.com/a/${id}`} target="_blank" rel="noreferrer">
                Poly Haven — CC0
              </a>
            </li>
          ))}
          <li>
            <span>The oil lantern</span>
            <span>Modelled in code by Calder</span>
          </li>
          <li>
            <span>The cherry blossom in the ice</span>
            <span>Modelled in code by Calder</span>
          </li>
          <li>
            <span>The jellyfish, ammonite, pocket watch, coral and plankton held in the ice</span>
            <span>Modelled in code by Calder</span>
          </li>
          <li>
            <span>The lanternfish school and the CALDER shoal</span>
            <span>Modelled in code by Calder</span>
          </li>
          <li>
            <span>The liner wreck</span>
            <span>Modelled in code by Calder (after the wreck of RMS Titanic)</span>
          </li>
          {[
            ["Wreck hull rust", "rusty_metal_04"],
            ["Wreck superstructure", "rusty_metal_sheet"],
            ["Rusticles", "rust_coarse_01"],
            ["Wreck decks", "metal_plate_02"],
          ].map(([name, id]) => (
            <li key={id}>
              <span>{name}</span>
              <a href={`https://polyhaven.com/a/${id}`} target="_blank" rel="noreferrer">
                Poly Haven texture — CC0
              </a>
            </li>
          ))}
          <li>
            <span>Sea floor sand</span>
            <a href="https://polyhaven.com/a/aerial_beach_01" target="_blank" rel="noreferrer">
              Poly Haven — CC0
            </a>
          </li>
          <li>
            <span>Ice, particles, light shafts</span>
            <span>Generated in code by Calder</span>
          </li>
        </ul>
      </div>

      <div className="cr-block">
        <h2>Type &amp; sound</h2>
        <ul>
          <li>
            <span>Inter</span>
            <a href="https://rsms.me/inter/">Rasmus Andersson — SIL Open Font License</a>
          </li>
          <li>
            <span>Geist Mono</span>
            <a href="https://vercel.com/font">Vercel — SIL Open Font License</a>
          </li>
          <li>
            <span>Soundscape</span>
            <span>Synthesized live in the browser with the Web Audio API</span>
          </li>
        </ul>
      </div>
    </section>
  );
}
