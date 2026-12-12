import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "StageBuddy Studio · WBT Artist Swipe Deck & Live Judge Mirror",
  description:
    "Role-gated WBT & Artist Manager Swipe Deck (/studio) and read-only Tier 1 Live Judge Mirror (/demo) in Plum Editorial design.",
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="ro">
      <body>{children}</body>
    </html>
  );
}
