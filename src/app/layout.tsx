import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SafeVision · Pemantauan",
  description: "Pemantauan kamera dengan bantuan AI untuk menandai pola gerakan yang perlu diperiksa petugas.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}
