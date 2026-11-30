/**
 * The dive timeline: one scroll progress value (0 → 1) drives every layer of the home page.
 * Every stretch of scroll has one message on screen, and the depth climbs through each zone in turn.
 *
 *   hero       0.00 – 0.05     0 m           wordmark
 *   chapters   0.05 – 0.33     0 → 200 m     sunlight zone: surface / pressure / descent
 *   manifesto  0.33 – 0.55     200 → 1,000   twilight zone: four lines, one per screen
 *   showcase   0.55 – 0.73     1,000 → 4,000 midnight zone: the featured projects, one per screen
 *   abyss      0.73 – 0.88     4,000 → 4,500 the wreck, the megalodon
 *   finale     0.88 – 1.00     4,500 → 4,800 "Start your project"
 */
export const SEG = {
  hero: [0, 0.05],
  chapters: [0.05, 0.33],
  manifesto: [0.33, 0.55],
  showcase: [0.55, 0.73],
  abyss: [0.73, 0.88],
  finale: [0.88, 1],
} as const;

export const CHAPTER_SPAN = (SEG.chapters[1] - SEG.chapters[0]) / 3;
export const MANIFESTO_BLOCKS = 4;
export const MANIFESTO_SPAN = (SEG.manifesto[1] - SEG.manifesto[0]) / MANIFESTO_BLOCKS;
/** span of one showcase item, from the number of featured projects */
export const showcaseSpan = (items: number) => (SEG.showcase[1] - SEG.showcase[0]) / Math.max(1, items);

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const local = (p: number, [a, b]: readonly [number, number]) => clamp01((p - a) / (b - a));

/** Depth in metres shown on the gauge: continuous, zone by zone. */
const DEPTH_STOPS: [number, number][] = [
  [SEG.hero[0], 0],
  [SEG.chapters[0], 0],
  [SEG.manifesto[0], 200],
  [SEG.showcase[0], 1000],
  [SEG.abyss[0], 4000],
  [SEG.finale[0], 4500],
  [1, 4800],
];
export function depthAt(p: number) {
  for (let i = 0; i < DEPTH_STOPS.length - 1; i++) {
    const [a, da] = DEPTH_STOPS[i];
    const [b, db] = DEPTH_STOPS[i + 1];
    if (p <= b) return lerp(da, db, local(p, [a, b]));
  }
  return 4800;
}

/** Camera height in world units (the 3D column runs from +8 down to the sea floor at -186). */
export const WORLD = { chaptersEnd: -62, abyssTop: -150, abyssBottom: -168, floor: -178 };
const CAM_STOPS: [number, number][] = [
  [0, 0],
  [SEG.chapters[0], -2],
  [SEG.manifesto[0], WORLD.chaptersEnd],
  [SEG.showcase[0], -100],
  [SEG.abyss[0], WORLD.abyssTop],
  [SEG.finale[0], WORLD.abyssBottom],
  [1, WORLD.floor],
];
export function camYAt(p: number) {
  for (let i = 0; i < CAM_STOPS.length - 1; i++) {
    const [a, ya] = CAM_STOPS[i];
    const [b, yb] = CAM_STOPS[i + 1];
    if (p <= b) return lerp(ya, yb, local(p, [a, b]));
  }
  return WORLD.floor;
}
