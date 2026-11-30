import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy — Calder" };

export default function Page() {
  return (
    <LegalPage
      title="Privacy"
      updated="30 November 2026"
      sections={[
        { h: "What we collect", p: ["This site has no accounts, analytics or advertising trackers. The contact form does not send data to a server: it opens your own email app with a pre-filled message, and you decide whether to send it."] },
        { h: "Emails you send us", p: ["If you write to us, we use your name, email address and message only to reply and to discuss your project. We do not sell or share them."] },
        { h: "Your rights", p: ["You can ask us at any time to see, correct or delete the emails and details you have sent us."] },
      ]}
    />
  );
}
