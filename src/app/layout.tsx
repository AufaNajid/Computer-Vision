import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SafeVision Operations",
  description: "Human review and monitoring for observable camera events.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
