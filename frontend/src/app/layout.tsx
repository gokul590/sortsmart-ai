import type { Metadata } from "next";
import "./globals.css";
import "./modules.css";
import "leaflet/dist/leaflet.css";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "SortSmart AI — Smarter Waste. Cleaner Future.",
  description: "An educational deep learning prototype for everyday waste classification and sorting guidance.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" data-theme="dark"><body><AppShell>{children}</AppShell></body></html>;
}
