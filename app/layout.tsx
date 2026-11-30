import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight, Geist_Mono } from "next/font/google";
import { SiteProvider } from "@/components/SiteProvider";
import { Header } from "@/components/Header";
import { Loader } from "@/components/Loader";
import { ContactDialog } from "@/components/ContactDialog";
import { SmoothScroll } from "@/components/SmoothScroll";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const display = Inter_Tight({ variable: "--font-display", subsets: ["latin"], weight: ["500", "600", "700"], display: "swap" });
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin"], weight: ["300", "400", "500"] });

export const metadata: Metadata = {
  title: "Calder — Immersive web studio",
  description:
    "Calder builds immersive websites with real-time 3D, motion and sound — scroll-driven dives people remember.",
};

export const viewport: Viewport = {
  themeColor: "#03050a",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${display.variable} ${mono.variable}`}>
      <body>
        <SiteProvider>
          <a className="skip-link" href="#contact">
            Skip to contact
          </a>
          <SmoothScroll />
          <Loader />
          <Header />
          <main className="site-main">{children}</main>
          <ContactDialog />
        </SiteProvider>
      </body>
    </html>
  );
}
