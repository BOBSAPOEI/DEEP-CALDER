"use client";

import { useEffect, useState } from "react";
import { onAssetProgress } from "@/lib/loading";
import { useSite } from "./SiteProvider";

/**
 * Preloader: the Calder wordmark in the middle, a progress line and a 000→100 counter driven by the
 * real asset loads (models, textures). It lifts once everything is in — or after 14 s, letting the
 * rest finish in the background on a slow connection.
 */
export function Loader() {
  const { setLoaded } = useSite();
  const [count, setCount] = useState(0);
  const [phase, setPhase] = useState<"run" | "lift" | "off">("run");

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let real = 0;
    let seenTotal = 0;
    let doneAt = 0;
    const off = onAssetProgress((l, t) => {
      seenTotal = Math.max(seenTotal, t);
      real = t > 0 ? l / t : 0;
      if (t > 0 && l >= t && !doneAt) doneAt = performance.now();
      if (l < t) doneAt = 0;
    });
    let shown = 0;
    let raf = 0;
    let lastT = start;
    const tick = (now: number) => {
      const el = now - start;
      const dt = Math.min(0.25, (now - lastT) / 1000);
      lastT = now;
      // the counter eases toward the real progress, never faster than the time-based floor allows
      const floor = Math.min(0.25, el / 4000);
      // pages without 3D (work, about…) have nothing to wait for
      const settled = (doneAt && now - doneAt > 400 && seenTotal > 3) || (el > 1200 && seenTotal === 0);
      const target = settled || el > 14000 ? 1 : Math.max(floor, real * 0.98);
      shown += (target - shown) * (reduced ? 1 : 1 - Math.exp(-dt * 5)); // time-based, frame-rate independent
      if (target === 1 && 1 - shown < 0.004) shown = 1;
      setCount(Math.round(shown * 100));
      if (shown >= 1 && el > 900) {
        setPhase("lift");
        setLoaded(true);
        setTimeout(() => setPhase("off"), 1300);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [setLoaded]);

  if (phase === "off") return null;
  return (
    <div className={`loader ${phase === "lift" ? "is-lifting" : ""}`} role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={count}>
      <div className="loader-center">
        <p className="loader-word">Calder</p>
      </div>
      <div className="loader-progress">
        <div className="loader-line">
          <div className="loader-line-fill" style={{ transform: `scaleX(${count / 100})` }} />
        </div>
        <span className="loader-count">{String(count).padStart(3, "0")}</span>
      </div>
    </div>
  );
}
