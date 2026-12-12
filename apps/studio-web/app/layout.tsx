import type { Metadata } from "next";
import type { ReactNode } from "react";
import { StudioPreferencesProvider } from "../src/components/StudioPreferencesContext.tsx";
import { buildPreferencesBootstrapScript } from "../src/lib/preferences.ts";
import "./globals.css";

const PREFERENCES_BOOTSTRAP_SCRIPT = buildPreferencesBootstrapScript();

export const metadata: Metadata = {
  title: "StageBuddy Studio · WBT Artist Swipe Deck & Live Judge Mirror",
  description:
    "Role-gated WBT & Artist Manager Swipe Deck (/studio) and read-only Tier 1 Live Judge Mirror (/demo) in Plum Editorial design.",
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="ro" suppressHydrationWarning>
      <head>
        {/* Applies the stored theme + locale before first paint (no default-theme flash). */}
        <script dangerouslySetInnerHTML={{ __html: PREFERENCES_BOOTSTRAP_SCRIPT }} />
      </head>
      <body>
        <StudioPreferencesProvider>{children}</StudioPreferencesProvider>
      </body>
    </html>
  );
}
