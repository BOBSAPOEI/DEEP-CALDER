import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Legal notice — Calder" };

export default function Page() {
  return (
    <LegalPage
      title="Legal notice"
      updated="30 November 2026"
      sections={[
        { h: "Site owner", p: ["Calder — immersive web studio.", "Registered business name, address and registration number: to be completed by the owner."] },
        { h: "Content", p: ["All text and code on this site are © Calder unless stated otherwise. Third-party photography, 3D models and fonts are listed on the Credits page with their licences."] },
        { h: "Liability", p: ["We take care to keep the information on this site accurate, but we cannot guarantee that it is complete or current. Links to external sites are provided for convenience; we are not responsible for their content."] },
      ]}
    />
  );
}
