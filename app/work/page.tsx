import type { Metadata } from "next";
import { WorkGrid } from "./WorkGrid";

export const metadata: Metadata = {
  title: "Work — Calder",
  description: "Concept dives by Calder: immersive websites with real-time 3D, motion and sound.",
};

export default function WorkPage() {
  return <WorkGrid />;
}
