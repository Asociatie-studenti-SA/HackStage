"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { getStudioCopy } from "../lib/i18n.ts";
import { themeTokensToCssVars, type ThemeMode } from "../lib/tokens.ts";
import type { Locale, WorkerMode } from "../lib/types.ts";
import { useStudioPreferences } from "./StudioPreferencesContext.tsx";

export interface StudioChromeProps {
  readonly activeRoute: "studio" | "demo" | "ops";
  readonly locale: Locale;
  readonly onLocaleChange: (next: Locale) => void;
  readonly themeMode: ThemeMode;
  readonly onThemeModeChange: (next: ThemeMode) => void;
  readonly mode: WorkerMode;
  readonly children: ReactNode;
}

export function StudioChrome({
  activeRoute,
  locale,
  onLocaleChange,
  themeMode,
  onThemeModeChange,
  mode,
  children,
}: StudioChromeProps) {
  const copy = getStudioCopy(locale);
  const cssVars = themeTokensToCssVars(themeMode);
  // Before hydration, inherit the stored theme from <html> (bootstrap script)
  // instead of server-rendering the default theme inline.
  const { hydrated } = useStudioPreferences();

  return (
    <div
      className="studio-shell"
      style={hydrated ? (cssVars as CSSProperties) : undefined}
      data-theme-mode={hydrated ? themeMode : undefined}
      data-locale={locale}
    >
      <header className="studio-topbar">
        <div className="studio-topbar-inner">
          <div className="studio-brand">
            <div className="studio-brand-mark" aria-hidden="true">
              SB
            </div>
            <div>
              <h1 className="studio-brand-title">{copy.brandName}</h1>
              <p className="studio-brand-sub">{copy.brandTagline}</p>
            </div>
          </div>

          <nav className="studio-nav-row" aria-label="StageBuddy Studio Navigation">
            <Link
              href="/studio"
              className={`pill-nav-link ${activeRoute === "studio" ? "active" : ""}`}
            >
              {copy.navStudio}
            </Link>
            <Link
              href="/demo"
              className={`pill-nav-link ${activeRoute === "demo" ? "active" : ""}`}
            >
              {copy.navDemo}
            </Link>
            <Link
              href="/ops"
              className={`pill-nav-link ${activeRoute === "ops" ? "active" : ""}`}
            >
              {copy.navOps}
            </Link>

            <span className="mode-badge" data-testid="runtime-mode-badge">
              <span className="mode-dot" aria-hidden="true" />
              {mode === "live" ? copy.modeLive : copy.modeSandbox}
            </span>

            <div className="pill-control" role="group" aria-label={copy.localeToggleLabel}>
              <button
                type="button"
                className={`pill-segment-btn ${locale === "ro" ? "active" : ""}`}
                aria-pressed={locale === "ro"}
                onClick={() => onLocaleChange("ro")}
              >
                RO
              </button>
              <button
                type="button"
                className={`pill-segment-btn ${locale === "en" ? "active" : ""}`}
                aria-pressed={locale === "en"}
                onClick={() => onLocaleChange("en")}
              >
                EN
              </button>
            </div>

            <div className="pill-control" role="group" aria-label="Theme">
              <button
                type="button"
                className={`pill-segment-btn ${themeMode === "light_plum" ? "active" : ""}`}
                aria-pressed={themeMode === "light_plum"}
                onClick={() => onThemeModeChange("light_plum")}
              >
                {copy.themeLight}
              </button>
              <button
                type="button"
                className={`pill-segment-btn ${themeMode === "night_oled" ? "active" : ""}`}
                aria-pressed={themeMode === "night_oled"}
                onClick={() => onThemeModeChange("night_oled")}
              >
                {copy.themeNight}
              </button>
              <button
                type="button"
                className={`pill-segment-btn ${themeMode === "sunlight_hbm" ? "active" : ""}`}
                aria-pressed={themeMode === "sunlight_hbm"}
                onClick={() => onThemeModeChange("sunlight_hbm")}
              >
                {copy.themeSunlight}
              </button>
            </div>
          </nav>
        </div>
      </header>

      <main className="studio-container">{children}</main>
    </div>
  );
}
