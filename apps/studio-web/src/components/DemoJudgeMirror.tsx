"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatCompactCount, getStudioCopy, resolveI18nText } from "../lib/i18n.ts";
import { formatDemoStepAria, formatDemoStepValue, formatReadyRatio } from "../lib/i18n.ts";
import { computeDemoFlowProgress } from "../lib/progressMetrics.ts";
import { buildQrMatrix, QR_MATRIX_SIZE } from "../lib/qrSvg.ts";
import { QR_WHITE_ISLAND, getThemeTokens } from "../lib/tokens.ts";
import type {
  ApkReleaseMeta,
  DemoFlowStep,
  StudioTemplateOption,
  StudioVideoClip,
  WorkerMode,
} from "../lib/types.ts";
import { StudioChrome } from "./StudioChrome.tsx";
import { DashboardProgressBar } from "./DashboardProgressBar.tsx";
import { useStudioPreferences } from "./StudioPreferencesContext.tsx";

export interface DemoJudgeMirrorData {
  readonly mode: WorkerMode;
  readonly enabledTiers: readonly number[];
  readonly apk: ApkReleaseMeta;
  readonly flowSteps: readonly DemoFlowStep[];
  readonly feedItems: readonly StudioVideoClip[];
  readonly templates: readonly StudioTemplateOption[];
  readonly stats: {
    readonly totalReadyClips: number;
    readonly approvedArtistClips: number;
    readonly pendingWbtReview: number;
  };
}

export interface DemoJudgeMirrorProps {
  readonly initialData: DemoJudgeMirrorData;
}

export function DemoJudgeMirror({ initialData }: DemoJudgeMirrorProps) {
  const { locale, setLocale, themeMode, setThemeMode } = useStudioPreferences();
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [activeFeedIndex, setActiveFeedIndex] = useState(0);
  const [copiedApkUrl, setCopiedApkUrl] = useState(false);

  const copy = getStudioCopy(locale);
  const tokens = useMemo(() => getThemeTokens(themeMode), [themeMode]);
  const qrMatrix = useMemo(
    () => buildQrMatrix(initialData.apk.downloadUrl),
    [initialData.apk.downloadUrl],
  );

  const activeStep = initialData.flowSteps[activeStepIndex] ?? initialData.flowSteps[0];
  const activeClip =
    initialData.feedItems[activeFeedIndex] ?? initialData.feedItems[0] ?? null;

  const flowProgress = useMemo(
    () =>
      computeDemoFlowProgress({
        activeStepIndex,
        totalSteps: initialData.flowSteps.length,
        readyClips: initialData.stats.approvedArtistClips,
        totalClips: initialData.stats.totalReadyClips,
      }),
    [
      activeStepIndex,
      initialData.flowSteps.length,
      initialData.stats.approvedArtistClips,
      initialData.stats.totalReadyClips,
    ],
  );

  const handleCopyApkUrl = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(initialData.apk.downloadUrl);
      }
    } catch {
      // Clipboard API may be restricted in headless contexts; visual state still confirms action.
    }
    setCopiedApkUrl(true);
    setTimeout(() => setCopiedApkUrl(false), 2500);
  };

  const swipeBadgeLabel = (status: StudioVideoClip["swipe_status"]) => {
    switch (status) {
      case "APPROVED_ARTIST_QUEUE":
        return copy.approvedBadge;
      case "RECUT_REQUESTED":
        return copy.recutBadge;
      case "ARCHIVED":
        return copy.archivedBadge;
      default:
        return copy.pendingBadge;
    }
  };

  const qrQuiet = 2;
  const qrViewSize = QR_MATRIX_SIZE + qrQuiet * 2;

  return (
    <StudioChrome
      activeRoute="demo"
      locale={locale}
      onLocaleChange={setLocale}
      themeMode={themeMode}
      onThemeModeChange={setThemeMode}
      mode={initialData.mode}
    >
      {/* Hero Banner */}
      <section
        className="plum-hero-card"
        style={{
          marginBottom: 22,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <div style={{ maxWidth: 740 }}>
          <span className="coral-pill" style={{ marginBottom: 10 }}>
            {copy.demoEyebrow}
          </span>
          <h2
            style={{
              margin: "0 0 8px",
              fontFamily: "var(--font-display)",
              fontSize: 28,
              lineHeight: 1.33,
              color: "#FFFFFF",
            }}
          >
            {copy.demoTitle}
          </h2>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, opacity: 0.92 }}>
            {copy.demoSubtitle}
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
          <Link href="/studio" className="btn-orchid-primary">
            {copy.demoOpenStudio}
          </Link>
          <span style={{ fontSize: 12, opacity: 0.85 }}>{copy.readOnlyNote}</span>
        </div>
      </section>

      <div className="demo-grid">
        {/* Left Column: Android .apk QR Placeholder + Tier 1 Demo Flow + Templates */}
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          {/* Android .apk QR Download Placeholder */}
          <section
            className="editorial-card"
            aria-label={copy.apkCardTitle}
            data-testid="apk-qr-section"
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 20,
              }}
            >
              <div className="qr-white-island" data-testid="qr-white-island">
                <svg
                  viewBox={`0 0 ${qrViewSize} ${qrViewSize}`}
                  width={164}
                  height={164}
                  role="img"
                  aria-label={copy.apkQrBadge}
                >
                  <rect width={qrViewSize} height={qrViewSize} fill={QR_WHITE_ISLAND.background} />
                  {qrMatrix.map((row, rIdx) =>
                    row.map((on, cIdx) =>
                      on ? (
                        <rect
                          key={`${rIdx}-${cIdx}`}
                          x={cIdx + qrQuiet}
                          y={rIdx + qrQuiet}
                          width={1}
                          height={1}
                          fill={QR_WHITE_ISLAND.foreground}
                        />
                      ) : null,
                    ),
                  )}
                </svg>
              </div>

              <div style={{ flex: "1 1 280px", display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <span className="coral-pill">{copy.apkQrBadge}</span>
                  <span
                    className="tnum"
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: tokens.brand.orchidText,
                    }}
                  >
                    v{initialData.apk.version} · {initialData.apk.sizeMb}
                  </span>
                </div>

                <h3
                  style={{
                    margin: 0,
                    fontFamily: "var(--font-display)",
                    fontSize: 20,
                    lineHeight: 1.35,
                    color: tokens.text.primary,
                  }}
                >
                  {copy.apkCardTitle}
                </h3>

                <p style={{ margin: 0, fontSize: 14, color: tokens.text.secondary }}>
                  {copy.apkCardSubtitle}
                </p>

                <div
                  className="sunken-well tnum"
                  style={{
                    fontSize: 12,
                    color: tokens.text.secondary,
                    wordBreak: "break-all",
                  }}
                >
                  <div>{initialData.apk.sdkVersion}</div>
                  <div>{initialData.apk.downloadUrl}</div>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  <button
                    type="button"
                    className="btn-orchid-soft"
                    onClick={() => void handleCopyApkUrl()}
                  >
                    {copiedApkUrl ? copy.apkCopied : copy.apkCopyUrl}
                  </button>
                  <a
                    href={initialData.apk.downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-orchid-primary"
                  >
                    {copy.apkDirectLink}
                  </a>
                </div>
              </div>
            </div>
          </section>

          {/* StageBuddy Tier 1 Demo Flow */}
          <section className="editorial-card" aria-label={copy.flowHeading}>
            <div style={{ marginBottom: 14 }}>
              <h3
                style={{
                  margin: "0 0 4px",
                  fontFamily: "var(--font-display)",
                  fontSize: 20,
                  lineHeight: 1.35,
                }}
              >
                {copy.flowHeading}
              </h3>
              <p style={{ margin: 0, fontSize: 13, color: tokens.text.secondary }}>
                {copy.flowSubheading}
              </p>
            </div>

            <div style={{ marginBottom: 16 }}>
              <DashboardProgressBar
                testId="demo-flow-progress"
                label={copy.demoFlowProgressLabel}
                percent={flowProgress.percent}
                valueText={formatDemoStepValue(
                  locale,
                  flowProgress.currentStep,
                  flowProgress.totalSteps,
                  flowProgress.percent,
                )}
                ariaLabel={formatDemoStepAria(
                  locale,
                  flowProgress.currentStep,
                  flowProgress.totalSteps,
                  flowProgress.percent,
                )}
                subText={formatReadyRatio(
                  locale,
                  flowProgress.readyClips,
                  flowProgress.totalClips,
                  flowProgress.readyPercent,
                )}
              />
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
              {initialData.flowSteps.map((step, index) => (
                <button
                  key={step.id}
                  type="button"
                  className={activeStepIndex === index ? "btn-orchid-primary" : "btn-outline"}
                  style={{ padding: "8px 12px", fontSize: 12 }}
                  onClick={() => setActiveStepIndex(index)}
                  data-testid={`demo-flow-step-${step.stepNumber}`}
                >
                  {step.stepNumber}. {step.routeLabel}
                </button>
              ))}
            </div>

            {activeStep ? (
              <div
                className={
                  activeStep.surfaceTheme === "plum_hero"
                    ? "plum-hero-card"
                    : activeStep.surfaceTheme === "feed_plum"
                      ? "navy-card"
                      : "sunken-well"
                }
                style={{ display: "flex", flexDirection: "column", gap: 10 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.85 }}>
                    {activeStep.routeLabel}
                  </span>
                  <span className="coral-pill tnum">
                    {resolveI18nText(activeStep.slaTag, locale)}
                  </span>
                </div>

                <h4
                  style={{
                    margin: 0,
                    fontFamily: "var(--font-display)",
                    fontSize: 18,
                    lineHeight: 1.35,
                  }}
                >
                  {resolveI18nText(activeStep.title, locale)}
                </h4>

                <p style={{ margin: 0, fontSize: 14, opacity: 0.92 }}>
                  {resolveI18nText(activeStep.subtitle, locale)}
                </p>

                <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: 13, lineHeight: 1.55 }}>
                  {activeStep.highlights.map((item) => (
                    <li key={item.en}>{resolveI18nText(item, locale)}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          {/* Active Template Catalog Preview */}
          <section className="editorial-card" aria-label={copy.activeTemplatesTitle}>
            <h3
              style={{
                margin: "0 0 12px",
                fontFamily: "var(--font-display)",
                fontSize: 18,
                lineHeight: 1.35,
              }}
            >
              {copy.activeTemplatesTitle}
            </h3>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 12,
              }}
            >
              {initialData.templates.map((tpl) => (
                <article
                  key={tpl.id}
                  className={tpl.preview_card_theme === "navy" ? "navy-card" : "plum-hero-card"}
                  style={{ padding: 16, borderRadius: 20 }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: 8,
                    }}
                  >
                    <span className="coral-pill tnum">#{tpl.trend_rank}</span>
                    <span className="tnum" style={{ fontSize: 12, opacity: 0.85 }}>
                      {tpl.duration_sec}s · {formatCompactCount(tpl.usage_count, locale)}
                    </span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
                    {resolveI18nText(tpl.title_i18n, locale)}
                  </div>
                  <div style={{ fontSize: 12, opacity: 0.85 }}>
                    {resolveI18nText(tpl.theme_i18n, locale)}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Live Feed Preview (9:16 Read-Only Mirror) */}
        <aside className="editorial-card" aria-label={copy.feedPreviewHeading}>
          <div style={{ marginBottom: 12 }}>
            <h3
              style={{
                margin: "0 0 4px",
                fontFamily: "var(--font-display)",
                fontSize: 18,
                lineHeight: 1.35,
              }}
            >
              {copy.feedPreviewHeading}
            </h3>
            <p style={{ margin: 0, fontSize: 12, color: tokens.text.secondary }}>
              {copy.feedPreviewSubheading}
            </p>
          </div>

          {activeClip ? (
            <div className="phone-frame-plum" data-testid="demo-live-feed-frame">
              {/* Top Phone Chrome */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                <div style={{ display: "flex", gap: 12 }}>
                  <span style={{ borderBottom: "2px solid #FFFFFF", paddingBottom: 2 }}>Feed</span>
                  <span style={{ opacity: 0.7 }}>
                    {locale === "en" ? "Create clip" : "Creează clip"}
                  </span>
                </div>
                <span className="coral-pill">{swipeBadgeLabel(activeClip.swipe_status)}</span>
              </div>

              {/* Center Visual Stage + Right Rail */}
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-end",
                  justifyContent: "space-between",
                  gap: 12,
                  margin: "20px 0",
                }}
              >
                <div
                  style={{
                    flex: 1,
                    padding: 14,
                    borderRadius: 18,
                    backgroundColor: "rgba(255,255,255,0.08)",
                    border: "1px solid rgba(255,255,255,0.16)",
                  }}
                >
                  <div style={{ fontSize: 12, opacity: 0.85, marginBottom: 4 }}>
                    {copy.nextUpLabel} {activeClip.artist_name}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    {activeClip.trend_id} · {activeClip.duration_sec ?? 15}s
                  </div>
                  <div className="tnum" style={{ fontSize: 11, opacity: 0.85, marginTop: 4 }}>
                    {copy.usabilityLabel}: {activeClip.usability_score}/100 · {activeClip.audio_tier}
                  </div>
                </div>

                {/* Page 8 Right Engagement Rail */}
                <div
                  className="tnum"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 10,
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 9999,
                      backgroundColor: tokens.brand.orchidStart,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {activeClip.author_initials}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M12 21s-7-4.5-9.2-9A5.4 5.4 0 0 1 12 6.4 5.4 5.4 0 0 1 21.2 12C19 16.5 12 21 12 21z" />
                    </svg>
                    <span>{formatCompactCount(activeClip.likes_count, locale)}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
                    </svg>
                    <span>{formatCompactCount(activeClip.comments_count, locale)}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                    </svg>
                    <span>{formatCompactCount(activeClip.saves_count, locale)}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M14 5l7 7-7 7" />
                      <path d="M21 12H9a6 6 0 0 0-6 6" />
                    </svg>
                    <span>{formatCompactCount(activeClip.shares_count, locale)}</span>
                  </div>
                </div>
              </div>

              {/* Bottom Scrim Metadata */}
              <div>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
                  @{activeClip.author_handle.replace(/^@+/, "")}
                </div>
                <p style={{ margin: "0 0 6px", fontSize: 14, lineHeight: 1.38 }}>
                  {activeClip.caption}
                </p>
                <div style={{ fontSize: 12, opacity: 0.88, marginBottom: 10 }}>
                  {activeClip.hashtags.join(" ")}
                </div>
                <div style={{ fontSize: 12, opacity: 0.9, marginBottom: 12 }}>
                  {copy.originalSound} · {activeClip.audio_label}
                </div>
                <div
                  style={{
                    display: "inline-flex",
                    padding: "8px 14px",
                    borderRadius: 9999,
                    backgroundColor: "#FFFFFF",
                    color: tokens.brand.plum,
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {copy.useTemplateCta}
                </div>
              </div>
            </div>
          ) : null}

          {/* Feed Item Switcher (Read-Only) */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
            {initialData.feedItems.map((clip, index) => (
              <button
                key={clip.id}
                type="button"
                className={activeFeedIndex === index ? "btn-orchid-soft" : "btn-outline"}
                style={{
                  justifyContent: "space-between",
                  width: "100%",
                  textAlign: "left",
                  padding: "9px 12px",
                }}
                onClick={() => setActiveFeedIndex(index)}
                data-testid={`demo-feed-item-${index}`}
              >
                <span style={{ fontSize: 12, fontWeight: 700 }}>
                  @{clip.author_handle.replace(/^@+/, "")} · {clip.artist_name}
                </span>
                <span className="tnum" style={{ fontSize: 11 }}>
                  {formatCompactCount(clip.views_count, locale)} {copy.viewsLabel}
                </span>
              </button>
            ))}
          </div>
        </aside>
      </div>
    </StudioChrome>
  );
}
