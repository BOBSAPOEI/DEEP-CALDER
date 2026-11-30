import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Cookies — Calder" };

export default function Page() {
  return (
    <LegalPage
      title="Cookies"
      updated="30 November 2026"
      sections={[
        { h: "Cookies on this site", p: ["This site does not set cookies and does not use tracking or advertising cookies.", "Your browser may cache fonts, images and 3D files locally to load the site faster; this cache contains no personal data."] },
        { h: "Third parties", p: ["Fonts are served from this site itself. Links to Instagram, TikTok or other services only take you there when you click them; those sites have their own cookie policies."] },
      ]}
    />
  );
}
