"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { getStudioCopy } from "../lib/i18n.ts";
import { themeTokensToCssVars, type ThemeMode } from "../lib/tokens.ts";
import type { Locale, WorkerMode } from "../lib/types.ts";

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

  return (
    <div
      className="studio-shell"
      style={cssVars as CSSProperties}
      data-theme-mode={themeMode}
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
                onClick={() => onLocaleChange("ro")}
              >
                RO
              </button>
              <button
                type="button"
                className={`pill-segment-btn ${locale === "en" ? "active" : ""}`}
                onClick={() => onLocaleChange("en")}
              >
                EN
              </button>
            </div>

            <div className="pill-control" role="group" aria-label="Theme">
              <button
                type="button"
                className={`pill-segment-btn ${themeMode === "light_plum" ? "active" : ""}`}
                onClick={() => onThemeModeChange("light_plum")}
              >
                {copy.themeLight}
              </button>
              <button
                type="button"
                className={`pill-segment-btn ${themeMode === "night_oled" ? "active" : ""}`}
                onClick={() => onThemeModeChange("night_oled")}
              >
                {copy.themeNight}
              </button>
              <button
                type="button"
                className={`pill-segment-btn ${themeMode === "sunlight_hbm" ? "active" : ""}`}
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
