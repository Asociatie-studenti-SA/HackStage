"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent,
} from "react";
import { formatCompactCount, getStudioCopy } from "../lib/i18n.ts";
import { formatCountPercent, formatReviewProgressAria } from "../lib/i18n.ts";
import { computeReviewProgress } from "../lib/progressMetrics.ts";
import {
  executeSandboxRequeueRecut,
  executeSandboxSwipe,
  executeSandboxUndo,
  getSandboxStudioSnapshot,
  resetSandboxStore,
} from "../lib/sandboxStore.ts";
import {
  canAccessStudio,
  formatFanCreditHandle,
  pickAlternativeTrendId,
  type EligibilityRejectionReason,
} from "../lib/swipeEngine.ts";
import type { StudioQueueSnapshot } from "../lib/studioApi.ts";
import { getThemeTokens } from "../lib/tokens.ts";
import type { AppRole, StudioRole, SwipeDirection } from "../lib/types.ts";
import { StudioChrome } from "./StudioChrome.tsx";
import { DashboardProgressBar } from "./DashboardProgressBar.tsx";
import { useStudioPreferences } from "./StudioPreferencesContext.tsx";

export interface SwipeDeckWorkspaceProps {
  readonly initialSnapshot: StudioQueueSnapshot;
  readonly initialRole: AppRole;
}

type InspectorTab = "approved" | "recut" | "excluded";

function formatReasonLabel(
  reason: EligibilityRejectionReason,
  copy: ReturnType<typeof getStudioCopy>,
): string {
  switch (reason) {
    case "SCORE_BELOW_THRESHOLD":
      return copy.reasonLowScore;
    case "OPT_IN_REQUIRED":
      return copy.reasonNoOptIn;
    case "PR_SAFETY_FLAGGED":
      return copy.reasonPrFlag;
    case "VIDEO_NOT_READY":
      return copy.reasonNotReady;
  }
}

export function SwipeDeckWorkspace({
  initialSnapshot,
  initialRole,
}: SwipeDeckWorkspaceProps) {
  const [snapshot, setSnapshot] = useState<StudioQueueSnapshot>(initialSnapshot);
  const [actorRole, setActorRole] = useState<AppRole>(initialRole);
  const { locale, setLocale, themeMode, setThemeMode } = useStudioPreferences();
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("approved");
  const [selectedTrendId, setSelectedTrendId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const copy = getStudioCopy(locale);
  const tokens = useMemo(() => getThemeTokens(themeMode), [themeMode]);
  const isAuthorized = canAccessStudio(actorRole);
  const topCard = snapshot.pendingDeck[0] ?? null;

  const reviewProgress = useMemo(
    () =>
      computeReviewProgress({
        approved: snapshot.approvedQueue.length,
        recut: snapshot.recutQueue.length,
        archived: snapshot.archivedQueue.length,
        pending: snapshot.pendingDeck.length,
      }),
    [
      snapshot.approvedQueue.length,
      snapshot.recutQueue.length,
      snapshot.archivedQueue.length,
      snapshot.pendingDeck.length,
    ],
  );

  useEffect(() => {
    if (topCard) {
      setSelectedTrendId(pickAlternativeTrendId(topCard.trend_id));
    }
  }, [topCard]);

  const refreshQueue = useCallback(
    async (role: StudioRole) => {
      try {
        const res = await fetch(`/api/studio/queue?role=${encodeURIComponent(role)}`, {
          headers: { "x-stagebuddy-role": role },
          cache: "no-store",
        });
        if (res.ok) {
          const data = (await res.json()) as StudioQueueSnapshot;
          setSnapshot(data);
          return;
        }
      } catch {
        // Offline / client-only fallback keeps sandbox interactive.
      }
      if (snapshot.mode === "sandbox") {
        setSnapshot(getSandboxStudioSnapshot());
      }
    },
    [snapshot.mode],
  );

  const handleRoleSwitch = useCallback(
    async (nextRole: AppRole) => {
      setActorRole(nextRole);
      setErrorBanner(null);
      if (canAccessStudio(nextRole)) {
        await refreshQueue(nextRole);
      }
    },
    [refreshQueue],
  );

  const handleSwipe = useCallback(
    async (direction: SwipeDirection) => {
      if (!topCard || busy || !canAccessStudio(actorRole)) return;
      setBusy(true);
      setErrorBanner(null);
      const targetTrendId =
        direction === "up"
          ? selectedTrendId || pickAlternativeTrendId(topCard.trend_id)
          : undefined;

      try {
        const res = await fetch("/api/studio/swipe", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-stagebuddy-role": actorRole,
          },
          body: JSON.stringify({
            action: "swipe",
            clipId: topCard.id,
            direction,
            targetTrendId,
            actorRole,
          }),
        });
        if (res.ok) {
          const payload = (await res.json()) as { snapshot?: StudioQueueSnapshot };
          if (payload.snapshot) {
            setSnapshot(payload.snapshot);
            if (direction === "right") setInspectorTab("approved");
            if (direction === "up") setInspectorTab("recut");
            if (direction === "left") setInspectorTab("excluded");
            setBusy(false);
            return;
          }
        }
      } catch {
        // Fall back to pure local sandbox engine when offline.
      }

      const local = executeSandboxSwipe({
        clipId: topCard.id,
        direction,
        actorRole,
        targetTrendId,
      });
      if (local.ok) {
        setSnapshot(local.snapshot);
        if (direction === "right") setInspectorTab("approved");
        if (direction === "up") setInspectorTab("recut");
        if (direction === "left") setInspectorTab("excluded");
      } else {
        setErrorBanner(local.message);
      }
      setBusy(false);
    },
    [actorRole, busy, selectedTrendId, topCard],
  );

  const handleUndo = useCallback(async () => {
    if (busy || !canAccessStudio(actorRole)) return;
    setBusy(true);
    try {
      const res = await fetch("/api/studio/swipe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-stagebuddy-role": actorRole,
        },
        body: JSON.stringify({ action: "undo", actorRole }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { snapshot?: StudioQueueSnapshot };
        if (payload.snapshot) {
          setSnapshot(payload.snapshot);
          setBusy(false);
          return;
        }
      }
    } catch {
      // Offline fallback below.
    }
    const local = executeSandboxUndo(actorRole);
    if (local.ok) setSnapshot(local.snapshot);
    setBusy(false);
  }, [actorRole, busy]);

  const handleReset = useCallback(async () => {
    if (busy || !canAccessStudio(actorRole)) return;
    setBusy(true);
    try {
      const res = await fetch("/api/studio/swipe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-stagebuddy-role": actorRole,
        },
        body: JSON.stringify({ action: "reset", actorRole }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { snapshot?: StudioQueueSnapshot };
        if (payload.snapshot) {
          setSnapshot(payload.snapshot);
          setBusy(false);
          return;
        }
      }
    } catch {
      // Offline fallback below.
    }
    resetSandboxStore();
    await refreshQueue(actorRole);
    setBusy(false);
  }, [actorRole, busy, refreshQueue]);

  const handleRequeueRecut = useCallback(
    async (clipId: string) => {
      if (busy || !canAccessStudio(actorRole)) return;
      setBusy(true);
      try {
        const res = await fetch("/api/studio/swipe", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-stagebuddy-role": actorRole,
          },
          body: JSON.stringify({ action: "requeue", clipId, actorRole }),
        });
        if (res.ok) {
          const payload = (await res.json()) as { snapshot?: StudioQueueSnapshot };
          if (payload.snapshot) {
            setSnapshot(payload.snapshot);
            setBusy(false);
            return;
          }
        }
      } catch {
        // Offline fallback.
      }
      const local = executeSandboxRequeueRecut(clipId, actorRole);
      if (local.ok) setSnapshot(local.snapshot);
      setBusy(false);
    },
    [actorRole, busy],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isAuthorized || busy) return;
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        void handleSwipe("right");
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        void handleSwipe("up");
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        void handleSwipe("left");
      } else if (event.key.toLowerCase() === "z") {
        event.preventDefault();
        void handleUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, handleSwipe, handleUndo, isAuthorized]);

  const dragIntent: SwipeDirection | null =
    dragOffset.x > 64
      ? "right"
      : dragOffset.x < -64
        ? "left"
        : dragOffset.y < -64
          ? "up"
          : null;

  return (
    <StudioChrome
      activeRoute="studio"
      locale={locale}
      onLocaleChange={setLocale}
      themeMode={themeMode}
      onThemeModeChange={setThemeMode}
      mode={snapshot.mode}
    >
      {/* Role Switcher & Gate Bar */}
      <section
        className="editorial-card"
        style={{
          marginBottom: 20,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
        aria-label={copy.roleLabel}
      >
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: tokens.text.secondary,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            {copy.roleLabel}:
          </span>
          {(
            [
              { role: "wbt_ops", label: copy.roleWbtOps },
              { role: "artist_manager", label: copy.roleArtistManager },
              { role: "admin", label: copy.roleAdmin },
              { role: "attendee", label: copy.roleAttendee },
            ] as const
          ).map((item) => (
            <button
              key={item.role}
              type="button"
              className={actorRole === item.role ? "btn-orchid-primary" : "btn-outline"}
              style={{ padding: "7px 12px", fontSize: 12 }}
              onClick={() => void handleRoleSwitch(item.role)}
              data-testid={`role-switch-${item.role}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {isAuthorized ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              className="btn-orchid-soft"
              disabled={busy || snapshot.historyCount === 0}
              onClick={() => void handleUndo()}
              style={{ opacity: snapshot.historyCount === 0 ? 0.55 : 1 }}
            >
              {copy.undoLabel}
            </button>
            <button type="button" className="btn-outline" disabled={busy} onClick={() => void handleReset()}>
              {copy.resetSandboxLabel}
            </button>
          </div>
        ) : null}
      </section>

      {!isAuthorized ? (
        <section
          className="plum-hero-card"
          data-testid="role-gate-blocked"
          style={{ maxWidth: 680, margin: "32px auto", textAlign: "left" }}
        >
          <span className="coral-pill" style={{ marginBottom: 12 }}>
            {copy.roleGateEyebrow}
          </span>
          <h2
            style={{
              margin: "0 0 10px",
              fontFamily: "var(--font-display)",
              fontSize: 26,
              lineHeight: 1.33,
            }}
          >
            {copy.roleGateTitle}
          </h2>
          <p style={{ margin: "0 0 20px", opacity: 0.9, fontSize: 15, lineHeight: 1.5 }}>
            {copy.roleGateBody}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            <Link href="/demo" className="btn-orchid-primary">
              {copy.roleGateCtaDemo}
            </Link>
            {snapshot.mode === "sandbox" ? (
              <button
                type="button"
                className="btn-orchid-soft"
                onClick={() => void handleRoleSwitch("wbt_ops")}
              >
                {copy.roleGateCtaSwitch}
              </button>
            ) : null}
          </div>
        </section>
      ) : (
        <>
          {/* Header & KPI Strip */}
          <section
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 16,
              marginBottom: 20,
            }}
          >
            <div>
              <h2
                style={{
                  margin: "0 0 6px",
                  fontFamily: "var(--font-display)",
                  fontSize: 28,
                  lineHeight: 1.33,
                  color: tokens.text.primary,
                }}
              >
                {copy.deckHeading}
              </h2>
              <p style={{ margin: 0, color: tokens.text.secondary, fontSize: 14 }}>
                {copy.deckSubheading}
              </p>
            </div>
            <div
              className="sunken-well"
              style={{
                padding: "8px 14px",
                fontSize: 12,
                fontWeight: 600,
                color: tokens.brand.orchidText,
              }}
            >
              {copy.filterRuleLabel}
            </div>
          </section>

          <section
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 12,
              marginBottom: 22,
            }}
          >
            {[
              {
                label: copy.pendingCounter,
                value: snapshot.pendingDeck.length,
                accent: tokens.brand.orchidText,
              },
              {
                label: copy.approvedCounter,
                value: snapshot.approvedQueue.length,
                accent: tokens.status.positive,
              },
              {
                label: copy.recutCounter,
                value: snapshot.recutQueue.length,
                accent: tokens.brand.plum,
              },
              {
                label: copy.excludedCounter,
                value: snapshot.excludedDiagnostics.length,
                accent: tokens.accent.coral,
              },
            ].map((kpi) => (
              <div key={kpi.label} className="editorial-card" style={{ padding: "14px 16px" }}>
                <div style={{ fontSize: 12, color: tokens.text.secondary, fontWeight: 600 }}>
                  {kpi.label}
                </div>
                <div
                  className="tnum"
                  style={{
                    fontSize: 26,
                    lineHeight: 1.35,
                    fontWeight: 700,
                    color: kpi.accent,
                    marginTop: 2,
                  }}
                >
                  {kpi.value}
                </div>
              </div>
            ))}
          </section>

          <section className="editorial-card" style={{ marginBottom: 22 }} aria-label={copy.reviewProgressLabel}>
            <DashboardProgressBar
              testId="studio-review-progress"
              label={copy.reviewProgressLabel}
              percent={reviewProgress.percent}
              valueText={formatCountPercent(
                reviewProgress.reviewed,
                reviewProgress.totalEligible,
                reviewProgress.percent,
              )}
              ariaLabel={formatReviewProgressAria(
                locale,
                reviewProgress.reviewed,
                reviewProgress.totalEligible,
                reviewProgress.percent,
              )}
              segments={reviewProgress.segments}
              legend={[
                { key: "approved", label: copy.segApproved, count: reviewProgress.counts.approved },
                { key: "recut", label: copy.segRecut, count: reviewProgress.counts.recut },
                { key: "archived", label: copy.segArchived, count: reviewProgress.counts.archived },
                { key: "pending", label: copy.segPending, count: reviewProgress.counts.pending },
              ]}
              subText={reviewProgress.isEmpty ? copy.reviewProgressEmpty : undefined}
            />
          </section>

          {errorBanner ? (
            <div
              className="editorial-card"
              role="alert"
              style={{
                marginBottom: 18,
                borderColor: tokens.status.negative,
                color: tokens.status.negative,
                fontWeight: 600,
              }}
            >
              {errorBanner}
            </div>
          ) : null}

          <div className="studio-grid">
            {/* Left Column: Active Swipe Deck */}
            <section className="editorial-card" aria-label={copy.deckHeading}>
              {topCard ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div
                    className="phone-frame-plum"
                    style={{
                      transform: `translate(${dragOffset.x}px, ${dragOffset.y}px) rotate(${dragOffset.x * 0.03}deg)`,
                      transition: dragStartRef.current ? "none" : "transform 180ms ease",
                      cursor: "grab",
                      touchAction: "none",
                      userSelect: "none",
                    }}
                    onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
                      dragStartRef.current = { x: e.clientX, y: e.clientY };
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e: PointerEvent<HTMLDivElement>) => {
                      if (!dragStartRef.current) return;
                      setDragOffset({
                        x: Math.max(-130, Math.min(130, e.clientX - dragStartRef.current.x)),
                        y: Math.max(-130, Math.min(40, e.clientY - dragStartRef.current.y)),
                      });
                    }}
                    onPointerUp={() => {
                      if (!dragStartRef.current) return;
                      const intent = dragIntent;
                      dragStartRef.current = null;
                      setDragOffset({ x: 0, y: 0 });
                      if (intent) {
                        void handleSwipe(intent);
                      }
                    }}
                    onPointerCancel={() => {
                      dragStartRef.current = null;
                      setDragOffset({ x: 0, y: 0 });
                    }}
                    data-testid="active-swipe-card"
                  >
                    {/* Card Top Metadata */}
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: 9999,
                            backgroundColor: tokens.brand.orchidStart,
                            color: "#FFFFFF",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: 700,
                            fontSize: 14,
                          }}
                        >
                          {topCard.author_initials}
                        </span>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {formatFanCreditHandle(topCard.author_handle)}
                          </div>
                          <div style={{ fontSize: 12, opacity: 0.85 }}>
                            {topCard.artist_name} · {topCard.trend_id}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span className="coral-pill tnum">
                          {copy.usabilityLabel}: {topCard.usability_score}/100
                        </span>
                      </div>
                    </div>

                    {/* Gesture Overlay Indicator */}
                    {dragIntent ? (
                      <div
                        style={{
                          alignSelf: "center",
                          padding: "10px 18px",
                          borderRadius: 9999,
                          fontWeight: 700,
                          fontSize: 14,
                          backgroundColor:
                            dragIntent === "right"
                              ? tokens.status.positive
                              : dragIntent === "up"
                                ? tokens.brand.orchidStart
                                : tokens.accent.coral,
                          color: "#FFFFFF",
                        }}
                      >
                        {dragIntent === "right"
                          ? copy.swipeRightHint
                          : dragIntent === "up"
                            ? copy.swipeUpHint
                            : copy.swipeLeftHint}
                      </div>
                    ) : (
                      <div
                        style={{
                          margin: "18px 0",
                          padding: 16,
                          borderRadius: 20,
                          border: "1px dashed rgba(255,255,255,0.28)",
                          backgroundColor: "rgba(255,255,255,0.06)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 12,
                            opacity: 0.9,
                          }}
                        >
                          <span>{copy.telemetrySafeBox}</span>
                          <span className="tnum">{copy.telemetryLoop3s}</span>
                          <span className="tnum">{copy.telemetryLufs}</span>
                        </div>
                        <div
                          style={{
                            height: 6,
                            borderRadius: 9999,
                            backgroundColor: "rgba(255,255,255,0.2)",
                            overflow: "hidden",
                            display: "flex",
                          }}
                        >
                          <div
                            style={{
                              width: `${Math.round((topCard.real_footage_ratio ?? 0.72) * 100)}%`,
                              backgroundColor: tokens.status.positive,
                            }}
                          />
                          <div
                            style={{
                              width: `${Math.round((topCard.broll_ratio ?? 0.28) * 100)}%`,
                              backgroundColor: tokens.brand.orchidEnd,
                            }}
                          />
                        </div>
                        <div
                          className="tnum"
                          style={{ fontSize: 12, opacity: 0.88, display: "flex", gap: 12 }}
                        >
                          <span>{copy.optInActive}</span>
                          <span>{copy.prSafeLabel}</span>
                        </div>
                      </div>
                    )}

                    {/* Bottom Card Info */}
                    <div>
                      <p style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 700, lineHeight: 1.38 }}>
                        {topCard.caption}
                      </p>
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 6,
                          marginBottom: 10,
                          fontSize: 12,
                          opacity: 0.9,
                        }}
                      >
                        {topCard.hashtags.map((tag) => (
                          <span key={tag}>{tag}</span>
                        ))}
                      </div>
                      <div
                        className="tnum"
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          gap: 8,
                          fontSize: 12,
                          opacity: 0.9,
                          borderTop: "1px solid rgba(255,255,255,0.16)",
                          paddingTop: 10,
                        }}
                      >
                        <span>
                          {topCard.audio_label} · {topCard.audio_tier}
                        </span>
                        <span>
                          {formatCompactCount(topCard.views_count, locale)} {copy.viewsLabel} ·{" "}
                          {formatCompactCount(topCard.likes_count, locale)}{" "}
                          {locale === "en" ? "likes" : "aprecieri"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Target Trend Picker for Swipe Up (/v1/recut-vibe) */}
                  <div
                    className="sunken-well"
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <label
                      htmlFor="recut-trend-select"
                      style={{ fontSize: 13, fontWeight: 600, color: tokens.text.secondary }}
                    >
                      {copy.recutTrendLabel}:
                    </label>
                    <select
                      id="recut-trend-select"
                      value={selectedTrendId}
                      onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                        setSelectedTrendId(e.target.value)
                      }
                      style={{
                        borderRadius: 10,
                        padding: "7px 12px",
                        border: `1px solid ${tokens.border.input}`,
                        backgroundColor: tokens.bg.surface,
                        color: tokens.text.primary,
                        fontSize: 13,
                        fontWeight: 600,
                      }}
                    >
                      {snapshot.templates.map((tpl) => (
                        <option key={tpl.trend_id} value={tpl.trend_id}>
                          #{tpl.trend_rank} {tpl.trend_id} ·{" "}
                          {locale === "en" ? tpl.title_i18n.en : tpl.title_i18n.ro}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Three Explicit Swipe Controls */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                      gap: 10,
                    }}
                  >
                    <button
                      type="button"
                      className="btn-outline"
                      disabled={busy}
                      onClick={() => void handleSwipe("left")}
                      data-testid="swipe-left-btn"
                      style={{ flexDirection: "column", gap: 2, padding: "12px 10px" }}
                    >
                      <span>{copy.swipeLeftLabel}</span>
                      <span style={{ fontSize: 11, color: tokens.text.muted }}>
                        {copy.swipeLeftHint}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="btn-orchid-soft"
                      disabled={busy}
                      onClick={() => void handleSwipe("up")}
                      data-testid="swipe-up-btn"
                      style={{ flexDirection: "column", gap: 2, padding: "12px 10px" }}
                    >
                      <span>{copy.swipeUpLabel}</span>
                      <span style={{ fontSize: 11 }}>{copy.swipeUpHint}</span>
                    </button>

                    <button
                      type="button"
                      className="btn-orchid-primary"
                      disabled={busy}
                      onClick={() => void handleSwipe("right")}
                      data-testid="swipe-right-btn"
                      style={{ flexDirection: "column", gap: 2, padding: "12px 10px" }}
                    >
                      <span>{copy.swipeRightLabel}</span>
                      <span style={{ fontSize: 11, opacity: 0.92 }}>{copy.swipeRightHint}</span>
                    </button>
                  </div>

                  <p style={{ margin: 0, fontSize: 12, color: tokens.text.muted, textAlign: "center" }}>
                    {copy.keyboardHint}
                  </p>
                </div>
              ) : (
                <div className="sunken-well" style={{ textAlign: "center", padding: "36px 20px" }}>
                  <h3 style={{ margin: "0 0 8px", fontSize: 18, color: tokens.text.primary }}>
                    {copy.queueEmptyTitle}
                  </h3>
                  <p style={{ margin: "0 0 18px", fontSize: 14, color: tokens.text.secondary }}>
                    {copy.queueEmptyBody}
                  </p>
                  <button
                    type="button"
                    className="btn-orchid-primary"
                    disabled={busy}
                    onClick={() => void handleReset()}
                  >
                    {copy.resetSandboxLabel}
                  </button>
                </div>
              )}
            </section>

            {/* Right Column: Queues & Guardrail Diagnostics */}
            <aside className="editorial-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="pill-control" style={{ width: "100%", justifyContent: "space-between" }}>
                <button
                  type="button"
                  className={`pill-segment-btn ${inspectorTab === "approved" ? "active" : ""}`}
                  style={{ flex: 1 }}
                  onClick={() => setInspectorTab("approved")}
                >
                  {copy.tabApproved} ({snapshot.approvedQueue.length})
                </button>
                <button
                  type="button"
                  className={`pill-segment-btn ${inspectorTab === "recut" ? "active" : ""}`}
                  style={{ flex: 1 }}
                  onClick={() => setInspectorTab("recut")}
                >
                  {copy.tabRecut} ({snapshot.recutQueue.length})
                </button>
                <button
                  type="button"
                  className={`pill-segment-btn ${inspectorTab === "excluded" ? "active" : ""}`}
                  style={{ flex: 1 }}
                  onClick={() => setInspectorTab("excluded")}
                >
                  {copy.tabExcluded} ({snapshot.archivedQueue.length + snapshot.excludedDiagnostics.length})
                </button>
              </div>

              {snapshot.lastAction ? (
                <div
                  className="sunken-well"
                  style={{ fontSize: 12, color: tokens.text.secondary }}
                  data-testid="last-swipe-action"
                >
                  <strong>{copy.lastActionPrefix}:</strong> {snapshot.lastAction.nextStatus}
                  {snapshot.lastAction.fanCreditHandle
                    ? ` · ${snapshot.lastAction.fanCreditHandle}`
                    : ""}
                  {snapshot.lastAction.targetTrendId
                    ? ` · ${snapshot.lastAction.targetTrendId}`
                    : ""}
                </div>
              ) : null}

              {inspectorTab === "approved" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {snapshot.approvedQueue.map((clip) => (
                    <article
                      key={clip.id}
                      className="sunken-well"
                      style={{ display: "flex", flexDirection: "column", gap: 6 }}
                      data-testid={`approved-clip-${clip.id}`}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <strong style={{ fontSize: 14, color: tokens.text.primary }}>
                          {clip.artist_name}
                        </strong>
                        <span
                          className="tnum"
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: tokens.status.positive,
                          }}
                        >
                          {clip.usability_score}/100
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: tokens.text.primary }}>{clip.caption}</div>
                      <div
                        style={{
                          display: "inline-flex",
                          alignSelf: "flex-start",
                          padding: "4px 10px",
                          borderRadius: 9999,
                          backgroundColor: tokens.brand.orchidSoft,
                          color: tokens.brand.orchidText,
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {copy.fanCreditBadge}:{" "}
                        {clip.fan_credit_handle ?? formatFanCreditHandle(clip.author_handle)}
                      </div>
                    </article>
                  ))}
                </div>
              ) : null}

              {inspectorTab === "recut" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {snapshot.recutQueue.length === 0 ? (
                    <div className="sunken-well" style={{ fontSize: 13, color: tokens.text.secondary }}>
                      {copy.swipeUpHint}
                    </div>
                  ) : (
                    snapshot.recutQueue.map((clip) => (
                      <article
                        key={clip.id}
                        className="sunken-well"
                        style={{ display: "flex", flexDirection: "column", gap: 8 }}
                        data-testid={`recut-clip-${clip.id}`}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                          <strong style={{ fontSize: 14 }}>
                            {formatFanCreditHandle(clip.author_handle)} →{" "}
                            {clip.recut_target_trend_id ?? clip.trend_id}
                          </strong>
                          <span className="coral-pill">RECUT_REQUESTED</span>
                        </div>
                        <div className="tnum" style={{ fontSize: 12, color: tokens.text.secondary }}>
                          Job: {clip.recut_job_id ?? "pending"} ·{" "}
                          {clip.last_edit_response?.render_plan.safe_box ?? "823x960"} ·{" "}
                          {clip.last_edit_response?.render_plan.lufs_target ?? -14} LUFS ·{" "}
                          {clip.last_edit_response?.latency_ms ?? 8400} ms
                        </div>
                        <button
                          type="button"
                          className="btn-orchid-soft"
                          disabled={busy}
                          onClick={() => void handleRequeueRecut(clip.id)}
                          style={{ alignSelf: "flex-start", padding: "7px 12px", fontSize: 12 }}
                        >
                          {copy.requeueAction}
                        </button>
                      </article>
                    ))
                  )}
                </div>
              ) : null}

              {inspectorTab === "excluded" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {snapshot.archivedQueue.map((clip) => (
                    <article key={clip.id} className="sunken-well">
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>
                          {formatFanCreditHandle(clip.author_handle)}
                        </strong>
                        <span style={{ fontSize: 11, fontWeight: 700, color: tokens.text.muted }}>
                          ARCHIVED
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: tokens.text.secondary }}>{clip.caption}</div>
                    </article>
                  ))}

                  {snapshot.excludedDiagnostics.map(({ clip, reasons }) => (
                    <article
                      key={clip.id}
                      className="sunken-well"
                      style={{ borderLeft: `3px solid ${tokens.accent.coral}` }}
                      data-testid={`excluded-clip-${clip.id}`}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>
                          {formatFanCreditHandle(clip.author_handle)}
                        </strong>
                        <span className="tnum" style={{ fontSize: 12, fontWeight: 700 }}>
                          {clip.usability_score}/100
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: tokens.text.secondary, margin: "4px 0" }}>
                        {clip.caption}
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {reasons.map((reason) => (
                          <span key={reason} className="coral-pill">
                            {formatReasonLabel(reason, copy)}
                          </span>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              ) : null}
            </aside>
          </div>
        </>
      )}
    </StudioChrome>
  );
}
