export const SITE = {
  name: "Calder",
  email: "hello@calder.studio" /* TODO: ganti dengan email asli */,
  socials: [
    { label: "Instagram", href: "https://instagram.com/" /* TODO */ },
    { label: "TikTok", href: "https://tiktok.com/" /* TODO */ },
  ],
  legal: ["Legal notice", "Privacy", "Cookies", "Credits"],
};

export const HERO = {
  kicker: "Deep-sea web studio",
  line: "We make websites you sink into.",
};

/* Original copy for Calder. Edit freely — the dive timeline only cares about the structure (3 chapters × 3 lines). */
export const CHAPTERS = [
  {
    title: "surface",
    subtitle: "where every dive begins",
    phrases: ["One small crew, start to finish.", "We sketch it, then we ship it.", "Few clients. Full attention."],
    teasers: ["who we are", "how we work", "why it matters"],
    long: [
      "Calder is a small studio that builds immersive websites — real-time 3D, motion and sound, shaped into one continuous scene instead of a stack of sections.",
      "The people who draw the first frame are the people who write the last line of code. No relay race, no lost intent between design and build.",
      "We keep our calendar short on purpose, so every project gets the same crew from kick-off to launch and nobody learns your brand second-hand.",
    ],
  },
  {
    title: "pressure",
    subtitle: "detail that holds at depth",
    phrases: ["Built in WebGL, tuned by hand.", "Nothing moves without a reason.", "Smooth on a phone, sharp on a 5K."],
    teasers: ["what we build", "our rule", "performance"],
    long: [
      "Scenes, creatures, light and particles — rendered live in the browser and directed like a short film, around the one thing your brand should make people feel.",
      "Motion is a tool, not decoration. Every effect has to earn its frame time, or it is cut before launch.",
      "We profile on mid-range phones as seriously as on studio screens, and ship with SEO, accessibility and fast first paint already in place.",
    ],
  },
  {
    title: "descent",
    subtitle: "the part people remember",
    phrases: ["First impressions, made physical.", "A visit that follows them home.", "Start with a message."],
    teasers: ["what changes", "why it works", "how to begin"],
    long: [
      "A great product deserves a first visit that feels like holding it. We design the moment someone arrives as carefully as the product itself.",
      "Pages are skimmed and forgotten. Places are remembered and retold — and being retold is how a brand gets chosen.",
      "Tell us what you are making and what you want people to feel. We answer every message ourselves, usually within two working days.",
    ],
  },
];

export const HELLO = ["Hello", "你好", "नमस्ते", "Hola", "مرحبا", "Olá", "নমস্কার", "Привет", "こんにちは", "Bonjour"];

export const MAX_DEPTH = 4800;

export function zoneFor(m: number) {
  return m < 200 ? "sunlight zone" : m < 1000 ? "twilight zone" : m < 3999.5 ? "midnight zone" : "the abyss";
}

export type Filter = "web" | "site" | "shop";

export const FILTERS: { id: Filter; label: string; color: string }[] = [
  { id: "web", label: "Immersive web", color: "#7fd6c0" },
  { id: "site", label: "Website", color: "#9fd0ff" },
  { id: "shop", label: "E-commerce", color: "#f0a6b3" },
];

/* Sample projects (concept work) — replace with real case studies. Photos: Unsplash License, see /credits. */
export const PROJECTS: {
  slug: string;
  name: string;
  tagline: string;
  type: string;
  tags: Filter[];
  year: number;
  bg: string;
  featured: boolean;
}[] = [
  { slug: "abyssal-atlas", name: "Abyssal Atlas", tagline: "An interactive map of the deep ocean", type: "Immersive web", tags: ["web"], year: 2026, bg: "#0e2233", featured: true },
  { slug: "medusa", name: "Medusa", tagline: "Bioluminescent skincare, lit from within", type: "E-commerce / Immersive web", tags: ["shop", "web"], year: 2026, bg: "#123a5c", featured: true },
  { slug: "black-tide", name: "Black Tide", tagline: "A night-diving school on the Atlantic coast", type: "Website", tags: ["site"], year: 2026, bg: "#151a24", featured: true },
  { slug: "halcyon", name: "Halcyon", tagline: "Freediving gear for the quiet below", type: "E-commerce", tags: ["shop", "site"], year: 2026, bg: "#0b2a33", featured: true },
  { slug: "riftline", name: "Riftline", tagline: "A label for slow, heavy music", type: "Website", tags: ["site"], year: 2026, bg: "#1b2030", featured: false },
  { slug: "undertow", name: "Undertow", tagline: "A documentary series about the deep", type: "Immersive web", tags: ["web"], year: 2026, bg: "#0f3b3a", featured: false },
];
