"use client";

import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { resolveI18nText } from "../lib/i18n.ts";
import {
  auditEscrowEntry,
  canAccessOps,
  checkEscrowSettlementCompliance,
  clearHaltedStall,
  computeEscrowLedgerSummary,
  computeEscrowTaxBreakdown,
  computeShortestWalkRoute,
  confirmStallHalt,
  createInitialOpsState,
  filterVenueBundle,
  formatRonFromBani,
  getOpsCopy,
  POI_CATEGORIES,
  type EscrowAuditDecision,
  type EscrowAuditEntry,
  type FoodSafetyStallAlert,
  type OpsConsoleState,
  type OpsVenuePoi,
  type PoiCategory,
} from "../lib/opsStore.ts";
import { getThemeTokens, themeTokensToCssVars } from "../lib/tokens.ts";
import type { AppRole } from "../lib/types.ts";
import { useStudioPreferences } from "./StudioPreferencesContext.tsx";

export interface OpsConsoleProps {
  readonly initialState: OpsConsoleState;
  readonly initialRole: AppRole;
  /** Demo role switcher is only enabled in sandbox mode. */
  readonly roleSwitcherEnabled?: boolean;
}

type OpsTab = "all" | "venue" | "safety" | "escrow";
type EscrowFilter = "all" | "hold" | "blocked" | "settled";

function toSvgPoint(lat: number, lng: number): { readonly x: number; readonly y: number } {
  const minLng = 28.6348;
  const maxLng = 28.6412;
  const minLat = 43.9501;
  const maxLat = 43.9539;
  const x = ((lng - minLng) / (maxLng - minLng)) * 480 + 20;
  const y = (1 - (lat - minLat) / (maxLat - minLat)) * 220 + 20;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

function severityPillStyle(severity: FoodSafetyStallAlert["severity"]): CSSProperties {
  if (severity === "RED") {
    return {
      backgroundColor: "var(--accent-coral)",
      color: "#FFFFFF",
    };
  }
  if (severity === "AMBER") {
    return {
      backgroundColor: "var(--status-warning)",
      color: "#111827",
    };
  }
  return {
    backgroundColor: "var(--brand-orchid-soft)",
    color: "var(--brand-orchid-text)",
  };
}

function statusPillStyle(status: FoodSafetyStallAlert["status"] | EscrowAuditEntry["status"]): CSSProperties {
  if (status === "CLEARED" || status === "SETTLED") {
    return {
      backgroundColor: "var(--status-positive)",
      color: "#111827",
    };
  }
  if (status === "HALTED" || status === "VISION_BLOCKED") {
    return {
      backgroundColor: "var(--accent-coral)",
      color: "#FFFFFF",
    };
  }
  return {
    backgroundColor: "var(--status-warning)",
    color: "#111827",
  };
}

export function OpsConsole({
  initialState,
  initialRole,
  roleSwitcherEnabled = true,
}: OpsConsoleProps) {
  const [opsState, setOpsState] = useState<OpsConsoleState>(initialState);
  const [actorRole, setActorRole] = useState<AppRole>(initialRole);
  const { locale, setLocale, themeMode, setThemeMode, hydrated } = useStudioPreferences();
  const [activeTab, setActiveTab] = useState<OpsTab>("all");

  // Venue inspector state
  const [zoneFilter, setZoneFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<PoiCategory | "all">("all");
  const [safetyOnly, setSafetyOnly] = useState<boolean>(false);
  const [accessibleOnly, setAccessibleOnly] = useState<boolean>(true);
  const [selectedPoiSlug, setSelectedPoiSlug] = useState<string>("medical");
  const [routeFromNode, setRouteFromNode] = useState<string>("food-court");
  const [routeToNode, setRouteToNode] = useState<string>("beach-deck");

  // Food safety state
  const [pendingConfirmStallId, setPendingConfirmStallId] = useState<string | null>(null);
  const [probeTempInputs, setProbeTempInputs] = useState<Record<string, string>>({
    "alert-stall-poke": "3.2",
    "alert-stall-crispy": "3.4",
    "alert-stall-limonada": "3.0",
  });
  const [probePhotoInputs, setProbePhotoInputs] = useState<Record<string, string>>({
    "alert-stall-poke": "probe-2026-07-12T20:15Z.jpg",
    "alert-stall-crispy": "probe-2026-07-12T20:20Z.jpg",
    "alert-stall-limonada": "probe-2026-07-12T20:25Z.jpg",
  });
  const [safetyFeedback, setSafetyFeedback] = useState<{
    readonly stallId: string;
    readonly message: string;
    readonly isError: boolean;
  } | null>(null);

  // Escrow state
  const [escrowFilter, setEscrowFilter] = useState<EscrowFilter>("all");
  const [escrowError, setEscrowError] = useState<string | null>(null);

  const copy = getOpsCopy(locale);
  const tokens = useMemo(() => getThemeTokens(themeMode), [themeMode]);
  const cssVars = useMemo(() => themeTokensToCssVars(themeMode), [themeMode]);
  const isAuthorized = canAccessOps(actorRole);

  const filteredVenue = useMemo(
    () =>
      filterVenueBundle(opsState.venueBundle, {
        zoneSlug: zoneFilter,
        category: categoryFilter,
        safetyOnly,
        accessibleOnly,
      }),
    [opsState.venueBundle, zoneFilter, categoryFilter, safetyOnly, accessibleOnly],
  );

  const routePreview = useMemo(
    () =>
      computeShortestWalkRoute(opsState.venueBundle, routeFromNode, routeToNode, {
        accessibleOnly,
      }),
    [opsState.venueBundle, routeFromNode, routeToNode, accessibleOnly],
  );

  const selectedPoi: OpsVenuePoi | null = useMemo(
    () =>
      opsState.venueBundle.pois.find((p) => p.slug === selectedPoiSlug) ??
      opsState.venueBundle.pois[0] ??
      null,
    [opsState.venueBundle.pois, selectedPoiSlug],
  );

  const escrowSummary = useMemo(
    () => computeEscrowLedgerSummary(opsState.escrowLedger),
    [opsState.escrowLedger],
  );

  const filteredEscrow = useMemo(
    () =>
      opsState.escrowLedger.filter((entry) => {
        if (escrowFilter === "hold") {
          return (
            entry.status === "ESCROW_HOLD" ||
            entry.status === "CLAIM_ACTIVE_24H" ||
            entry.status === "VISION_PENDING"
          );
        }
        if (escrowFilter === "blocked") return entry.status === "VISION_BLOCKED";
        if (escrowFilter === "settled") return entry.status === "SETTLED";
        return true;
      }),
    [opsState.escrowLedger, escrowFilter],
  );

  const safetyPinsCount = useMemo(
    () => opsState.venueBundle.pois.filter((p) => p.isSafetyPin).length,
    [opsState.venueBundle.pois],
  );
  const haltedCount = useMemo(
    () => opsState.safetyAlerts.filter((a) => a.status === "HALTED").length,
    [opsState.safetyAlerts],
  );

  const handleResetSandbox = () => {
    setOpsState(createInitialOpsState(opsState.mode));
    setPendingConfirmStallId(null);
    setSafetyFeedback(null);
    setEscrowError(null);
  };

  const handleConfirmHalt = (stallId: string) => {
    const result = confirmStallHalt(opsState, {
      stallId,
      actorRole,
      confirmed: true,
    });
    if (!result.ok) {
      setSafetyFeedback({
        stallId,
        message:
          result.errorCode === "CONFIRMATION_REQUIRED" ? copy.safetyErrorConfirm : result.message,
        isError: true,
      });
      return;
    }
    setOpsState(result.state);
    setPendingConfirmStallId(null);
    setSafetyFeedback({
      stallId,
      message: `${result.item.vendorName}: ${copy.safetyStatusHalted}`,
      isError: false,
    });
  };

  const handleClearStall = (stallId: string) => {
    const rawTemp = (probeTempInputs[stallId] ?? "").replace(",", ".").trim();
    const parsedTemp = rawTemp === "" ? NaN : Number(rawTemp);
    const photoRef = probePhotoInputs[stallId] ?? "";

    const result = clearHaltedStall(opsState, {
      stallId,
      actorRole,
      probeTempC: parsedTemp,
      probePhotoRef: photoRef,
    });

    if (!result.ok) {
      const msg =
        result.errorCode === "PROBE_TEMP_TOO_HIGH"
          ? copy.safetyErrorTemp
          : result.errorCode === "PROBE_PHOTO_REQUIRED"
            ? copy.safetyErrorPhoto
            : result.message;
      setSafetyFeedback({ stallId, message: msg, isError: true });
      return;
    }

    setOpsState(result.state);
    setSafetyFeedback({
      stallId,
      message: `${result.item.vendorName}: ${copy.safetyStatusCleared} (${result.item.clearedTempC} °C)`,
      isError: false,
    });
  };

  const handleEscrowDecision = (entryId: string, decision: EscrowAuditDecision) => {
    setEscrowError(null);
    const result = auditEscrowEntry(opsState, {
      entryId,
      actorRole,
      decision,
    });
    if (!result.ok) {
      setEscrowError(
        result.errorCode === "COMPLIANCE_GATE_FAILED"
          ? copy.escrowComplianceBlockedError
          : result.message,
      );
      return;
    }
    setOpsState(result.state);
  };

  const nodeCoordsMap = useMemo(
    () =>
      new Map(
        opsState.venueBundle.walkNodes.map((node) => [node.id, toSvgPoint(node.lat, node.lng)]),
      ),
    [opsState.venueBundle.walkNodes],
  );

  const showVenue = activeTab === "all" || activeTab === "venue";
  const showSafety = activeTab === "all" || activeTab === "safety";
  const showEscrow = activeTab === "all" || activeTab === "escrow";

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

          <nav className="studio-nav-row" aria-label="StageBuddy Operations Navigation">
            <Link href="/studio" className="pill-nav-link">
              {copy.navStudio}
            </Link>
            <Link href="/demo" className="pill-nav-link">
              {copy.navDemo}
            </Link>
            <Link href="/ops" className="pill-nav-link active">
              {copy.navOps}
            </Link>

            <span className="mode-badge" data-testid="ops-runtime-mode-badge">
              <span className="mode-dot" aria-hidden="true" />
              {opsState.mode === "live" ? copy.modeLive : copy.modeSandbox}
            </span>

            <div className="pill-control" role="group" aria-label={copy.localeToggleLabel}>
              <button
                type="button"
                className={`pill-segment-btn ${locale === "ro" ? "active" : ""}`}
                aria-pressed={locale === "ro"}
                onClick={() => setLocale("ro")}
              >
                RO
              </button>
              <button
                type="button"
                className={`pill-segment-btn ${locale === "en" ? "active" : ""}`}
                aria-pressed={locale === "en"}
                onClick={() => setLocale("en")}
              >
                EN
              </button>
            </div>

            <div className="pill-control" role="group" aria-label="Theme">
              <button
                type="button"
                className={`pill-segment-btn ${themeMode === "light_plum" ? "active" : ""}`}
                aria-pressed={themeMode === "light_plum"}
                onClick={() => setThemeMode("light_plum")}
              >
                {copy.themeLight}
              </button>
              <button
                type="button"
                className={`pill-segment-btn ${themeMode === "night_oled" ? "active" : ""}`}
                aria-pressed={themeMode === "night_oled"}
                onClick={() => setThemeMode("night_oled")}
              >
                {copy.themeNight}
              </button>
              <button
                type="button"
                className={`pill-segment-btn ${themeMode === "sunlight_hbm" ? "active" : ""}`}
                aria-pressed={themeMode === "sunlight_hbm"}
                onClick={() => setThemeMode("sunlight_hbm")}
              >
                {copy.themeSunlight}
              </button>
            </div>
          </nav>
        </div>
      </header>

      <main className="studio-container">
        {/* Role Switcher & Control Bar */}
        <section
          className="editorial-card"
          style={{
            marginBottom: 18,
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-secondary)" }}>
              {copy.roleLabel}:
            </span>
            <div className="pill-control" role="group" aria-label={copy.roleLabel}>
              {(
                [
                  ["wbt_ops", copy.roleWbtOps],
                  ["admin", copy.roleAdmin],
                  ["artist_manager", copy.roleArtistManager],
                  ["attendee", copy.roleAttendee],
                ] as const
              ).map(([roleVal, roleLabel]) => (
                <button
                  key={roleVal}
                  type="button"
                  className={`pill-segment-btn ${actorRole === roleVal ? "active" : ""}`}
                  aria-pressed={actorRole === roleVal}
                  disabled={!roleSwitcherEnabled && actorRole !== roleVal}
                  onClick={() => {
                    if (roleSwitcherEnabled) setActorRole(roleVal);
                  }}
                >
                  {roleLabel}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="btn-outline" onClick={handleResetSandbox}>
            {copy.resetSandboxBtn}
          </button>
        </section>

        {!isAuthorized ? (
          <section className="plum-hero-card" data-testid="ops-role-gate">
            <span className="coral-pill" style={{ marginBottom: 10 }}>
              {copy.roleGateEyebrow}
            </span>
            <h2
              style={{
                margin: "0 0 8px",
                fontFamily: "var(--font-display)",
                fontSize: 26,
                lineHeight: 1.33,
                color: "#FFFFFF",
              }}
            >
              {copy.roleGateTitle}
            </h2>
            <p style={{ margin: "0 0 18px", maxWidth: 680, opacity: 0.92 }}>
              {copy.roleGateBody}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              <button
                type="button"
                className="btn-orchid-primary"
                onClick={() => setActorRole("wbt_ops")}
              >
                {copy.roleGateCtaSwitch}
              </button>
              <Link
                href="/demo"
                className="btn-outline"
                style={{ backgroundColor: "#FFFFFF", color: "#111827" }}
              >
                {copy.roleGateCtaDemo}
              </Link>
            </div>
          </section>
        ) : (
          <>
            {/* Hero + Panel Switcher */}
            <section className="plum-hero-card" style={{ marginBottom: 20 }}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 16,
                }}
              >
                <div style={{ maxWidth: 720 }}>
                  <span className="coral-pill" style={{ marginBottom: 10 }}>
                    {copy.heroEyebrow}
                  </span>
                  <h2
                    style={{
                      margin: "0 0 8px",
                      fontFamily: "var(--font-display)",
                      fontSize: 26,
                      lineHeight: 1.33,
                      color: "#FFFFFF",
                    }}
                  >
                    {copy.heroTitle}
                  </h2>
                  <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, opacity: 0.92 }}>
                    {copy.heroSubtitle}
                  </p>
                </div>

                <div
                  style={{ display: "flex", flexWrap: "wrap", gap: 8 }}
                  role="tablist"
                  aria-label="Ops Panels"
                >
                  {(
                    [
                      ["all", copy.tabAll],
                      ["venue", copy.tabVenue],
                      ["safety", copy.tabSafety],
                      ["escrow", copy.tabEscrow],
                    ] as const
                  ).map(([tabId, label]) => (
                    <button
                      key={tabId}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === tabId}
                      className={`pill-nav-link ${activeTab === tabId ? "active" : ""}`}
                      style={
                        activeTab === tabId
                          ? undefined
                          : { backgroundColor: "rgba(255,255,255,0.12)", color: "#FFFFFF", borderColor: "rgba(255,255,255,0.22)" }
                      }
                      onClick={() => setActiveTab(tabId)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* KPI Strip */}
              <div
                style={{
                  marginTop: 18,
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))",
                  gap: 12,
                }}
              >
                {[
                  {
                    label: copy.kpiZonesPois,
                    value: `${opsState.venueBundle.zones.length} / ${opsState.venueBundle.pois.length}`,
                  },
                  { label: copy.kpiSafetyPins, value: `${safetyPinsCount} Z-5` },
                  { label: copy.kpiHaltedStalls, value: `${haltedCount}` },
                  {
                    label: copy.kpiEscrowLocked,
                    value: formatRonFromBani(escrowSummary.totalLockedBani, locale),
                  },
                  {
                    label: copy.kpiEscrowSettled,
                    value: formatRonFromBani(escrowSummary.totalSettledBani, locale),
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    style={{
                      backgroundColor: "rgba(255,255,255,0.1)",
                      border: "1px solid rgba(255,255,255,0.16)",
                      borderRadius: 16,
                      padding: "12px 14px",
                    }}
                  >
                    <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.85 }}>{kpi.label}</div>
                    <div
                      className="tnum"
                      style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.35, marginTop: 4 }}
                    >
                      {kpi.value}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* PANEL 1: VENUE BUNDLE INSPECTOR */}
            {showVenue ? (
              <section
                className="editorial-card"
                style={{ marginBottom: 22 }}
                data-testid="ops-venue-panel"
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    marginBottom: 16,
                  }}
                >
                  <div>
                    <h3
                      style={{
                        margin: "0 0 4px",
                        fontFamily: "var(--font-display)",
                        fontSize: 20,
                        lineHeight: 1.35,
                      }}
                    >
                      {copy.venueHeading}
                    </h3>
                    <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                      {copy.venueSubheading}
                    </p>
                  </div>
                  <div className="mode-badge tnum">
                    {copy.venueCenterLabel}: {opsState.venueBundle.venueCenter.lat.toFixed(3)}°N,{" "}
                    {opsState.venueBundle.venueCenter.lng.toFixed(3)}°E
                  </div>
                </div>

                {/* Filters */}
                <div
                  className="sunken-well"
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 14,
                    marginBottom: 18,
                  }}
                >
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 }}>
                    {copy.venueFilterZone}:
                    <select
                      value={zoneFilter}
                      onChange={(e) => setZoneFilter(e.target.value)}
                      style={{
                        padding: "6px 10px",
                        borderRadius: 10,
                        border: "1px solid var(--border-input)",
                        backgroundColor: "var(--bg-surface)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <option value="all">{copy.venueAllZones}</option>
                      {opsState.venueBundle.zones.map((z) => (
                        <option key={z.slug} value={z.slug}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 }}>
                    {copy.venueFilterCategory}:
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value as PoiCategory | "all")}
                      style={{
                        padding: "6px 10px",
                        borderRadius: 10,
                        border: "1px solid var(--border-input)",
                        backgroundColor: "var(--bg-surface)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <option value="all">{copy.venueAllCategories}</option>
                      {POI_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={safetyOnly}
                      onChange={(e) => setSafetyOnly(e.target.checked)}
                    />
                    {copy.venueSafetyOnly}
                  </label>

                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={accessibleOnly}
                      onChange={(e) => setAccessibleOnly(e.target.checked)}
                    />
                    {copy.venueAccessibleOnly}
                  </label>
                </div>

                {/* Schematic Map + Dijkstra Traseu Simulator */}
                <div className="studio-grid" style={{ marginBottom: 18 }}>
                  <div className="sunken-well">
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                      {copy.venueMapTitle}
                    </div>
                    <svg
                      viewBox="0 0 520 260"
                      role="img"
                      aria-label={copy.venueMapTitle}
                      style={{
                        width: "100%",
                        height: "auto",
                        borderRadius: 14,
                        backgroundColor: tokens.brand.navy,
                        border: "1px solid var(--border-hairline)",
                      }}
                    >
                      {opsState.venueBundle.zones.map((zone) => {
                        const pts = zone.polygon
                          .map(([lng, lat]) => {
                            const p = toSvgPoint(lat, lng);
                            return `${p.x},${p.y}`;
                          })
                          .join(" ");
                        return (
                          <polygon
                            key={zone.slug}
                            points={pts}
                            fill={
                              zone.slug === zoneFilter
                                ? "rgba(194, 45, 166, 0.24)"
                                : "rgba(255, 255, 255, 0.05)"
                            }
                            stroke="rgba(255, 255, 255, 0.28)"
                            strokeWidth={1.2}
                          />
                        );
                      })}

                      {filteredVenue.edges.map((edge) => {
                        const from = nodeCoordsMap.get(edge.fromNodeId);
                        const to = nodeCoordsMap.get(edge.toNodeId);
                        if (!from || !to) return null;
                        return (
                          <line
                            key={`${edge.fromNodeId}-${edge.toNodeId}`}
                            x1={from.x}
                            y1={from.y}
                            x2={to.x}
                            y2={to.y}
                            stroke={edge.isAccessible ? "rgba(255,255,255,0.45)" : tokens.status.warning}
                            strokeWidth={edge.isAccessible ? 1.8 : 2}
                            strokeDasharray={edge.isAccessible ? undefined : "4 3"}
                          />
                        );
                      })}

                      {routePreview.reachable && routePreview.nodeIds.length >= 2 ? (
                        <polyline
                          points={routePreview.nodeIds
                            .map((id) => {
                              const pt = nodeCoordsMap.get(id);
                              return pt ? `${pt.x},${pt.y}` : "";
                            })
                            .filter(Boolean)
                            .join(" ")}
                          fill="none"
                          stroke={tokens.brand.orchidEnd}
                          strokeWidth={3.5}
                          strokeDasharray="6 4"
                        />
                      ) : null}

                      {filteredVenue.pois.map((poi) => {
                        const pt = toSvgPoint(poi.lat, poi.lng);
                        const isSelected = selectedPoi?.slug === poi.slug;
                        return (
                          <g
                            key={poi.slug}
                            onClick={() => setSelectedPoiSlug(poi.slug)}
                            style={{ cursor: "pointer" }}
                          >
                            {poi.isSafetyPin ? (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={isSelected ? 11 : 9}
                                fill="none"
                                stroke={tokens.status.positive}
                                strokeWidth={2}
                              />
                            ) : null}
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={isSelected ? 6 : 4.5}
                              fill={
                                poi.isSafetyPin
                                  ? tokens.status.positive
                                  : tokens.brand.orchidEnd
                              }
                            />
                            <text
                              x={pt.x + 8}
                              y={pt.y + 4}
                              fontSize="9.5"
                              fill="#FFFFFF"
                              fontWeight={isSelected ? "700" : "500"}
                            >
                              {poi.name}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  {/* Dijkstra Traseu + Selected POI Inspector */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div className="sunken-well">
                      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>
                        {copy.venueRouteTitle}
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                        <label style={{ fontSize: 12, fontWeight: 600 }}>
                          {copy.venueRouteFrom}
                          <select
                            value={routeFromNode}
                            onChange={(e) => setRouteFromNode(e.target.value)}
                            style={{
                              width: "100%",
                              marginTop: 4,
                              padding: "6px 8px",
                              borderRadius: 10,
                              border: "1px solid var(--border-input)",
                              backgroundColor: "var(--bg-surface)",
                              color: "var(--text-primary)",
                            }}
                          >
                            {opsState.venueBundle.walkNodes.map((n) => (
                              <option key={n.id} value={n.id}>
                                {n.id}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label style={{ fontSize: 12, fontWeight: 600 }}>
                          {copy.venueRouteTo}
                          <select
                            value={routeToNode}
                            onChange={(e) => setRouteToNode(e.target.value)}
                            style={{
                              width: "100%",
                              marginTop: 4,
                              padding: "6px 8px",
                              borderRadius: 10,
                              border: "1px solid var(--border-input)",
                              backgroundColor: "var(--bg-surface)",
                              color: "var(--text-primary)",
                            }}
                          >
                            {opsState.venueBundle.walkNodes.map((n) => (
                              <option key={n.id} value={n.id}>
                                {n.id}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {routePreview.reachable ? (
                        <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                          <div className="tnum">
                            <strong>{copy.venueRouteDistance}:</strong> {routePreview.distanceM} m ·{" "}
                            <strong>{copy.venueRouteTime}:</strong> ~{routePreview.walkMinutes} min
                          </div>
                          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
                            <strong>{copy.venueRouteSteps}:</strong> {routePreview.nodeIds.join(" -> ")}
                          </div>
                        </div>
                      ) : (
                        <div style={{ fontSize: 13, color: "var(--accent-coral)", fontWeight: 600 }}>
                          {copy.venueRouteBlocked}
                        </div>
                      )}
                    </div>

                    {selectedPoi ? (
                      <div className="sunken-well" data-testid="ops-selected-poi">
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                            marginBottom: 6,
                          }}
                        >
                          <strong>{selectedPoi.name}</strong>
                          {selectedPoi.isSafetyPin ? (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                padding: "3px 9px",
                                borderRadius: 9999,
                                backgroundColor: "var(--status-positive)",
                                color: "#111827",
                              }}
                            >
                              {copy.venueSafetyBadge}
                            </span>
                          ) : null}
                        </div>
                        <div className="tnum" style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                          slug: <code>{selectedPoi.slug}</code> · category: <code>{selectedPoi.category}</code> · node:{" "}
                          <code>{selectedPoi.walkNodeId}</code>
                          <br />
                          coords: {selectedPoi.lat.toFixed(5)}°N, {selectedPoi.lng.toFixed(5)}°E
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Zones, POIs & Walk Edges Tables */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
                    gap: 14,
                  }}
                >
                  <div className="sunken-well">
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                      {copy.venueZonesTitle} ({opsState.venueBundle.zones.length})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {opsState.venueBundle.zones.map((zone) => (
                        <div
                          key={zone.slug}
                          style={{
                            padding: "8px 10px",
                            borderRadius: 12,
                            backgroundColor: "var(--bg-surface)",
                            border: "1px solid var(--border-hairline)",
                            fontSize: 12,
                          }}
                        >
                          <div style={{ fontWeight: 700 }}>{zone.name}</div>
                          <div className="tnum" style={{ color: "var(--text-secondary)" }}>
                            {zone.slug} ({zone.zoneType}) · {zone.polygon.length} pts ·{" "}
                            {zone.center.lat.toFixed(4)}, {zone.center.lng.toFixed(4)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="sunken-well">
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                      {copy.venuePoisTitle} ({filteredVenue.pois.length})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 240, overflowY: "auto" }}>
                      {filteredVenue.pois.map((poi) => (
                        <button
                          key={poi.slug}
                          type="button"
                          onClick={() => setSelectedPoiSlug(poi.slug)}
                          style={{
                            textAlign: "left",
                            padding: "8px 10px",
                            borderRadius: 12,
                            backgroundColor: "var(--bg-surface)",
                            border:
                              selectedPoi?.slug === poi.slug
                                ? "2px solid var(--brand-orchid-start)"
                                : "1px solid var(--border-hairline)",
                            color: "var(--text-primary)",
                            cursor: "pointer",
                            fontSize: 12,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                            <strong>{poi.name}</strong>
                            <span>{poi.isSafetyPin ? "Z-5" : poi.category}</span>
                          </div>
                          <div className="tnum" style={{ color: "var(--text-secondary)" }}>
                            {poi.zoneSlug} · {poi.walkNodeId}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="sunken-well">
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                      {copy.venueEdgesTitle} ({filteredVenue.edges.length})
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 240, overflowY: "auto" }}>
                      {filteredVenue.edges.map((edge) => (
                        <div
                          key={`${edge.fromNodeId}-${edge.toNodeId}`}
                          style={{
                            padding: "8px 10px",
                            borderRadius: 12,
                            backgroundColor: "var(--bg-surface)",
                            border: "1px solid var(--border-hairline)",
                            fontSize: 12,
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <span>
                            {edge.fromNodeId} ↔ {edge.toNodeId}
                          </span>
                          <span className="tnum" style={{ fontWeight: 700 }}>
                            {edge.distanceM}m ·{" "}
                            <span
                              style={{
                                color: edge.isAccessible
                                  ? "var(--status-positive)"
                                  : "var(--status-warning)",
                              }}
                            >
                              {edge.isAccessible ? copy.venueAccessibleBadge : copy.venueStairsBadge}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            ) : null}

            {/* PANEL 2: FOOD SAFETY OUTBREAK TRIAGE & STALL HALT / <= 4C CLEARANCE */}
            {showSafety ? (
              <section
                className="editorial-card"
                style={{ marginBottom: 22 }}
                data-testid="ops-safety-panel"
              >
                <div style={{ marginBottom: 16 }}>
                  <h3
                    style={{
                      margin: "0 0 4px",
                      fontFamily: "var(--font-display)",
                      fontSize: 20,
                      lineHeight: 1.35,
                    }}
                  >
                    {copy.safetyHeading}
                  </h3>
                  <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                    {copy.safetySubheading}
                  </p>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {opsState.safetyAlerts.map((alert) => {
                    const isPendingConfirm = pendingConfirmStallId === alert.id;
                    const alertFeedback =
                      safetyFeedback && safetyFeedback.stallId === alert.id ? safetyFeedback : null;

                    return (
                      <article
                        key={alert.id}
                        className="sunken-well"
                        style={{
                          border:
                            alert.status === "HALTED"
                              ? "2px solid var(--accent-coral)"
                              : "1px solid var(--border-hairline)",
                        }}
                        data-testid={`safety-stall-${alert.id}`}
                      >
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 10,
                            marginBottom: 12,
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                              <strong style={{ fontSize: 16 }}>{alert.vendorName}</strong>
                              <span
                                style={{
                                  ...severityPillStyle(alert.severity),
                                  padding: "3px 10px",
                                  borderRadius: 9999,
                                  fontSize: 11,
                                  fontWeight: 700,
                                }}
                              >
                                {alert.severity}
                              </span>
                              <span
                                style={{
                                  ...statusPillStyle(alert.status),
                                  padding: "3px 10px",
                                  borderRadius: 9999,
                                  fontSize: 11,
                                  fontWeight: 700,
                                }}
                              >
                                {alert.status === "HALTED"
                                  ? copy.safetyStatusHalted
                                  : alert.status === "CLEARED"
                                    ? copy.safetyStatusCleared
                                    : copy.safetyStatusPending}
                              </span>
                            </div>
                            <div className="tnum" style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
                              SKU: <strong>{alert.skuName}</strong> · {copy.safetyReportsLabel}:{" "}
                              <strong>
                                {alert.distinctReporters}/{alert.totalCompletedOrders}
                              </strong>{" "}
                              · {copy.safetyBaselineLabel}: {(alert.baselineRate * 100).toFixed(1)}% @{" "}
                              {alert.ambientTempC} °C
                            </div>
                          </div>

                          {alert.status !== "HALTED" && !isPendingConfirm ? (
                            <button
                              type="button"
                              className="btn-orchid-primary"
                              style={{ background: "var(--accent-coral)" }}
                              onClick={() => {
                                setSafetyFeedback(null);
                                setPendingConfirmStallId(alert.id);
                              }}
                              data-testid={`initiate-halt-${alert.id}`}
                            >
                              {copy.safetyInitiateHalt}
                            </button>
                          ) : null}
                        </div>

                        {/* Signals A / B / C */}
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                            gap: 10,
                            marginBottom: 12,
                          }}
                        >
                          <div
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              borderRadius: 12,
                              padding: 10,
                              border: "1px solid var(--border-hairline)",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}>
                              <span>{copy.safetySignalA}</span>
                              <span
                                style={{
                                  color: alert.signalA.triggered
                                    ? "var(--accent-coral)"
                                    : "var(--status-positive)",
                                }}
                              >
                                {alert.signalA.triggered ? copy.safetyTriggered : copy.safetyNormal}
                              </span>
                            </div>
                            <div className="tnum" style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
                              {alert.signalA.thresholdLabel} · p={alert.signalA.pValue}
                            </div>
                          </div>

                          <div
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              borderRadius: 12,
                              padding: 10,
                              border: "1px solid var(--border-hairline)",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}>
                              <span>{copy.safetySignalB}</span>
                              <span
                                style={{
                                  color: alert.signalB.triggered
                                    ? "var(--accent-coral)"
                                    : "var(--status-positive)",
                                }}
                              >
                                {alert.signalB.triggered ? copy.safetyTriggered : copy.safetyNormal}
                              </span>
                            </div>
                            <div className="tnum" style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
                              CUSUM: {alert.signalB.cusumScore.toFixed(1)} / {alert.signalB.threshold.toFixed(1)}
                            </div>
                          </div>

                          <div
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              borderRadius: 12,
                              padding: 10,
                              border: "1px solid var(--border-hairline)",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700 }}>
                              <span>{copy.safetySignalC}</span>
                              <span
                                style={{
                                  color: alert.signalC.triggered
                                    ? "var(--accent-coral)"
                                    : "var(--status-positive)",
                                }}
                              >
                                {alert.signalC.triggered ? copy.safetyTriggered : copy.safetyNormal}
                              </span>
                            </div>
                            <div className="tnum" style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
                              RR = {alert.signalC.relativeRisk.toFixed(2)} · p={alert.signalC.fisherPValue}
                            </div>
                          </div>
                        </div>

                        {/* PII-Stripped Triage Brief */}
                        <div
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderRadius: 12,
                            padding: "10px 12px",
                            border: "1px solid var(--border-hairline)",
                            fontSize: 12,
                            marginBottom: isPendingConfirm || alert.status === "HALTED" || alert.status === "CLEARED" ? 12 : 0,
                          }}
                        >
                          <div style={{ fontWeight: 700, marginBottom: 3 }}>
                            {copy.safetyTriageBriefLabel}
                          </div>
                          <div style={{ color: "var(--text-secondary)" }}>
                            {resolveI18nText(alert.triageBrief, locale)}
                          </div>
                        </div>

                        {/* Explicit 1-Tap Ops Confirmation Box (Sabotage Guard) */}
                        {isPendingConfirm ? (
                          <div
                            style={{
                              backgroundColor: "var(--brand-plum)",
                              color: "#FFFFFF",
                              borderRadius: 16,
                              padding: 14,
                            }}
                            data-testid={`confirm-halt-box-${alert.id}`}
                          >
                            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
                              {copy.safetyConfirmTitle}
                            </div>
                            <p style={{ margin: "0 0 12px", fontSize: 12, opacity: 0.92 }}>
                              {copy.safetyConfirmHint}
                            </p>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                              <button
                                type="button"
                                className="btn-orchid-primary"
                                style={{ background: "var(--accent-coral)" }}
                                onClick={() => handleConfirmHalt(alert.id)}
                                data-testid={`confirm-halt-btn-${alert.id}`}
                              >
                                {copy.safetyConfirmAction}
                              </button>
                              <button
                                type="button"
                                className="btn-outline"
                                style={{ backgroundColor: "#FFFFFF", color: "#111827" }}
                                onClick={() => setPendingConfirmStallId(null)}
                              >
                                {copy.safetyCancelAction}
                              </button>
                            </div>
                          </div>
                        ) : null}

                        {/* <= 4.0 C Fridge Probe Clearance Reset */}
                        {alert.status === "HALTED" ? (
                          <div
                            style={{
                              backgroundColor: "var(--bg-surface)",
                              borderRadius: 16,
                              padding: 14,
                              border: "1px solid var(--border-input)",
                            }}
                            data-testid={`clearance-box-${alert.id}`}
                          >
                            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>
                              {copy.safetyClearanceTitle}
                            </div>
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                                gap: 10,
                                marginBottom: 10,
                              }}
                            >
                              <label style={{ fontSize: 12, fontWeight: 600 }}>
                                {copy.safetyProbeTempLabel}
                                <input
                                  type="number"
                                  step="0.1"
                                  value={probeTempInputs[alert.id] ?? ""}
                                  onChange={(e) =>
                                    setProbeTempInputs((prev) => ({
                                      ...prev,
                                      [alert.id]: e.target.value,
                                    }))
                                  }
                                  style={{
                                    width: "100%",
                                    marginTop: 4,
                                    padding: "7px 10px",
                                    borderRadius: 10,
                                    border: "1px solid var(--border-input)",
                                    backgroundColor: "var(--bg-canvas)",
                                    color: "var(--text-primary)",
                                  }}
                                />
                              </label>
                              <label style={{ fontSize: 12, fontWeight: 600 }}>
                                {copy.safetyProbePhotoLabel}
                                <input
                                  type="text"
                                  value={probePhotoInputs[alert.id] ?? ""}
                                  onChange={(e) =>
                                    setProbePhotoInputs((prev) => ({
                                      ...prev,
                                      [alert.id]: e.target.value,
                                    }))
                                  }
                                  style={{
                                    width: "100%",
                                    marginTop: 4,
                                    padding: "7px 10px",
                                    borderRadius: 10,
                                    border: "1px solid var(--border-input)",
                                    backgroundColor: "var(--bg-canvas)",
                                    color: "var(--text-primary)",
                                  }}
                                />
                              </label>
                            </div>
                            <button
                              type="button"
                              className="btn-orchid-primary"
                              onClick={() => handleClearStall(alert.id)}
                              data-testid={`clear-stall-btn-${alert.id}`}
                            >
                              {copy.safetyClearAction}
                            </button>
                          </div>
                        ) : null}

                        {alert.status === "CLEARED" && alert.clearedTempC !== null ? (
                          <div
                            className="tnum"
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              color: "var(--status-positive)",
                              marginTop: 4,
                            }}
                          >
                            {copy.safetyClearedSummary}: {alert.clearedTempC} °C ·{" "}
                            {alert.probePhotoRef}
                          </div>
                        ) : null}

                        {alertFeedback ? (
                          <div
                            role="status"
                            style={{
                              marginTop: 10,
                              padding: "8px 12px",
                              borderRadius: 10,
                              fontSize: 12,
                              fontWeight: 700,
                              backgroundColor: alertFeedback.isError
                                ? "var(--brand-orchid-soft)"
                                : "var(--bg-surface)",
                              color: alertFeedback.isError
                                ? "var(--accent-coral)"
                                : "var(--status-positive)",
                              border: "1px solid var(--border-hairline)",
                            }}
                          >
                            {alertFeedback.message}
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* PANEL 3: BRAND PARTNER ESCROW & VISION AUDIT LEDGER */}
            {showEscrow ? (
              <section
                className="editorial-card"
                style={{ marginBottom: 22 }}
                data-testid="ops-escrow-panel"
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    marginBottom: 14,
                  }}
                >
                  <div>
                    <h3
                      style={{
                        margin: "0 0 4px",
                        fontFamily: "var(--font-display)",
                        fontSize: 20,
                        lineHeight: 1.35,
                      }}
                    >
                      {copy.escrowHeading}
                    </h3>
                    <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                      {copy.escrowSubheading}
                    </p>
                  </div>

                  <div className="pill-control" role="group" aria-label="Escrow filter">
                    {(
                      [
                        ["all", copy.escrowFilterAll],
                        ["hold", copy.escrowFilterHold],
                        ["blocked", copy.escrowFilterBlocked],
                        ["settled", copy.escrowFilterSettled],
                      ] as const
                    ).map(([filterVal, label]) => (
                      <button
                        key={filterVal}
                        type="button"
                        className={`pill-segment-btn ${escrowFilter === filterVal ? "active" : ""}`}
                        onClick={() => setEscrowFilter(filterVal)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Escrow Totals */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                    gap: 12,
                    marginBottom: 16,
                  }}
                >
                  <div className="sunken-well">
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)" }}>
                      {copy.escrowSummaryLocked}
                    </div>
                    <div className="tnum" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                      {formatRonFromBani(escrowSummary.totalLockedBani, locale)}
                    </div>
                  </div>
                  <div className="sunken-well">
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)" }}>
                      {copy.escrowSummarySettled}
                    </div>
                    <div
                      className="tnum"
                      style={{ fontSize: 18, fontWeight: 700, marginTop: 4, color: "var(--status-positive)" }}
                    >
                      {formatRonFromBani(escrowSummary.totalSettledBani, locale)}
                    </div>
                  </div>
                  <div className="sunken-well">
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)" }}>
                      {copy.escrowSummaryTax}
                    </div>
                    <div className="tnum" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                      {formatRonFromBani(escrowSummary.totalWithholdingBani, locale)}
                    </div>
                  </div>
                </div>

                {escrowError ? (
                  <div
                    role="alert"
                    style={{
                      marginBottom: 14,
                      padding: "10px 14px",
                      borderRadius: 12,
                      backgroundColor: "var(--brand-orchid-soft)",
                      color: "var(--accent-coral)",
                      fontWeight: 700,
                      fontSize: 13,
                    }}
                  >
                    {escrowError}
                  </div>
                ) : null}

                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {filteredEscrow.map((entry) => {
                    const tax = computeEscrowTaxBreakdown(entry.grossAmountBani, entry.payoutRail);
                    const compliance = checkEscrowSettlementCompliance(entry);

                    return (
                      <article
                        key={entry.id}
                        className="sunken-well"
                        data-testid={`escrow-entry-${entry.id}`}
                      >
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 10,
                            marginBottom: 10,
                          }}
                        >
                          <div>
                            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                              <strong style={{ fontSize: 15 }}>{entry.brandName}</strong>
                              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                                {entry.platform} · {entry.creatorHandle}
                              </span>
                              <span
                                style={{
                                  ...statusPillStyle(entry.status),
                                  padding: "3px 10px",
                                  borderRadius: 9999,
                                  fontSize: 11,
                                  fontWeight: 700,
                                }}
                              >
                                {entry.status}
                              </span>
                            </div>
                            <div className="tnum" style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
                              {copy.escrowGrossLabel}: <strong>{formatRonFromBani(tax.grossBani, locale)}</strong>{" "}
                              · {copy.escrowTaxLabel}: <strong>{formatRonFromBani(tax.taxBani, locale)}</strong>{" "}
                              · {copy.escrowNetLabel}: <strong>{formatRonFromBani(tax.netBani, locale)}</strong>{" "}
                              · <code>{entry.payoutRail}</code>
                            </div>
                          </div>

                          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                            {entry.status !== "SETTLED" ? (
                              <button
                                type="button"
                                className="btn-orchid-primary"
                                onClick={() => handleEscrowDecision(entry.id, "APPROVE_SETTLEMENT")}
                                data-testid={`escrow-approve-${entry.id}`}
                              >
                                {copy.escrowApproveBtn}
                              </button>
                            ) : null}
                            {entry.status !== "ESCROW_HOLD" ? (
                              <button
                                type="button"
                                className="btn-outline"
                                onClick={() => handleEscrowDecision(entry.id, "HOLD_REVIEW")}
                              >
                                {copy.escrowHoldBtn}
                              </button>
                            ) : null}
                            {entry.status !== "VISION_BLOCKED" ? (
                              <button
                                type="button"
                                className="btn-orchid-soft"
                                onClick={() => handleEscrowDecision(entry.id, "BLOCK_VIOLATION")}
                              >
                                {copy.escrowBlockBtn}
                              </button>
                            ) : null}
                          </div>
                        </div>

                        {/* Vision & Legal Compliance Matrix */}
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                          {[
                            { label: copy.escrowCompetitorCheck, ok: entry.competitorExclusionOk },
                            { label: copy.escrowDisclosureCheck, ok: entry.disclosureOk },
                            { label: copy.escrowDsaAgeCheck, ok: entry.dsaAgeVerified },
                            { label: copy.escrowGreenwashCheck, ok: !entry.greenwashingDetected },
                            ...(entry.cna116NoticeRequired
                              ? [{ label: copy.escrowCnaNotice, ok: entry.cna116NoticeAccepted }]
                              : []),
                          ].map((gate) => (
                            <span
                              key={gate.label}
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                padding: "4px 10px",
                                borderRadius: 9999,
                                backgroundColor: "var(--bg-surface)",
                                border: "1px solid var(--border-hairline)",
                                color: gate.ok ? "var(--status-positive)" : "var(--accent-coral)",
                              }}
                            >
                              {gate.label}: {gate.ok ? copy.escrowPass : copy.escrowFail}
                            </span>
                          ))}
                        </div>

                        {/* T+24h/48h/72h SHA-256 Snapshots */}
                        <div
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            borderRadius: 12,
                            padding: "8px 12px",
                            border: "1px solid var(--border-hairline)",
                            marginBottom: 8,
                          }}
                        >
                          <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>
                            {copy.escrowSnapshotsTitle}
                          </div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 12 }} className="tnum">
                            {entry.persistenceSnapshots.map((snap) => (
                              <span key={snap.checkpoint}>
                                <strong>{snap.checkpoint}</strong>: <code>{snap.sha256Prefix}</code> ·{" "}
                                {snap.views.toLocaleString(locale === "ro" ? "ro-RO" : "en-US")} views (
                                {snap.intact ? "OK" : "MISSING"})
                              </span>
                            ))}
                          </div>
                        </div>

                        <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                          {resolveI18nText(entry.auditNote, locale)}
                          {!compliance.compliant ? (
                            <span style={{ marginLeft: 8, color: "var(--accent-coral)", fontWeight: 700 }}>
                              [{compliance.failingGates.join(", ")}]
                            </span>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Session Audit Log */}
            <section className="editorial-card" data-testid="ops-audit-log">
              <h3
                style={{
                  margin: "0 0 10px",
                  fontFamily: "var(--font-display)",
                  fontSize: 16,
                  lineHeight: 1.35,
                }}
              >
                {copy.auditLogTitle}
              </h3>
              {opsState.auditLog.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                  {copy.auditLogEmpty}
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {opsState.auditLog.map((log) => (
                    <div
                      key={log.id}
                      className="sunken-well tnum"
                      style={{
                        padding: "8px 12px",
                        fontSize: 12,
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <span>
                        <strong>[{log.category}]</strong> {resolveI18nText(log.detail, locale)}
                      </span>
                      <span style={{ color: "var(--text-secondary)" }}>
                        {log.actorRole} · {log.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
