/**
 * Bilingual RO / EN UI dictionary for apps/studio-web.
 * Romanian uses Unicode comma-below glyphs ONLY: Ș (U+0218), ș (U+0219),
 * Ț (U+021A), ț (U+021B), plus ă, â, î. Zero Turkish cedillas.
 */

import type { I18nText, Locale } from "./types.ts";

export const DEFAULT_LOCALE: Locale = "ro";

const CEDILLA_MAP: Readonly<Record<string, string>> = {
  "\u015E": "\u0218",
  "\u015F": "\u0219",
  "\u0162": "\u021A",
  "\u0163": "\u021B",
};

const TURKISH_CEDILLA_RE = /[\u015E\u015F\u0162\u0163]/g;

export function containsTurkishCedilla(text: string): boolean {
  return /[\u015E\u015F\u0162\u0163]/.test(text);
}

export function toCommaBelow(text: string): string {
  return text.replace(TURKISH_CEDILLA_RE, (ch) => CEDILLA_MAP[ch] ?? ch);
}

export function resolveI18nText(text: I18nText, locale: Locale): string {
  return text[locale] || text[DEFAULT_LOCALE];
}

export function formatCompactCount(count: number, locale: Locale): string {
  if (!Number.isFinite(count) || count < 0) return "0";
  const whole = Math.floor(count);
  const units = [
    { threshold: 1_000_000, suffix: "M" },
    { threshold: 1_000, suffix: "K" },
  ] as const;
  const unit = units.find((u) => whole >= u.threshold);
  if (!unit) return String(whole);
  const scaled = Math.floor((whole / unit.threshold) * 10) / 10;
  const sep = locale === "ro" ? "," : ".";
  return `${String(scaled).replace(".", sep)}${unit.suffix}`;
}

export const STUDIO_COPY = {
  ro: {
    brandName: "StageBuddy Studio",
    brandTagline: "WBT Artist Swipe Deck & Oglindă Juriu",
    navStudio: "Studio Swipe Deck",
    navDemo: "Oglindă Demo /demo",
    navOps: "Consolă Ops /ops",
    modeSandbox: "Mod Sandbox Offline",
    modeLive: "Mod Live Conectat",
    localeToggleLabel: "Limbă",
    themeLight: "Plum Editorial",
    themeNight: "Nocturn OLED",
    themeSunlight: "Mod Soare",
    roleLabel: "Rol activ",
    roleWbtOps: "WBT Ops",
    roleArtistManager: "Manager Artist",
    roleAdmin: "Admin",
    roleAttendee: "Participant (Blocat)",
    roleGateEyebrow: "ACCES RESTRICȚIONAT PE ROL",
    roleGateTitle: "Swipe Deck rezervat echipei WBT și managerilor de artiști",
    roleGateBody:
      "Conturile de participant nu pot accesa coada de selecție WBT. Comută pe rol autorizat în modul sandbox sau deschide oglinda publică pentru juriu.",
    roleGateCtaDemo: "Deschide Oglinda /demo",
    roleGateCtaSwitch: "Autentifică ca WBT Ops (Sandbox)",
    deckHeading: "Coadă selecție WBT & Artist Manager",
    deckSubheading:
      "Filtrează strict clipurile cu scor de utilizabilitate >= 78, opt-in Artist Pool și zero alerte PR.",
    filterRuleLabel: "Filtru activ: scor >= 78 · opt-in activ · PR sigur",
    pendingCounter: "Eligibile în așteptare",
    approvedCounter: "Coadă Artist (@credit)",
    recutCounter: "Re-Cut (/v1/recut-vibe)",
    excludedCounter: "Excluse de filtru",
    swipeLeftLabel: "Arhivează",
    swipeLeftHint: "Stânga · ARCHIVED",
    swipeUpLabel: "Re-Cut Vibe",
    swipeUpHint: "Sus · /v1/recut-vibe",
    swipeRightLabel: "Aprobă cu @credit",
    swipeRightHint: "Dreapta · APPROVED_ARTIST_QUEUE",
    undoLabel: "Anulează ultimul swipe",
    resetSandboxLabel: "Resetează coada sandbox",
    recutTrendLabel: "Rețetă trend pentru Re-Cut",
    usabilityLabel: "Scor utilizabilitate",
    optInActive: "Opt-in Artist Pool: DA",
    prSafeLabel: "Siguranță PR: CURAT",
    audioTierLabel: "Nivel audio",
    fanCreditBadge: "Credit fan",
    queueEmptyTitle: "Toate clipurile eligibile au fost procesate",
    queueEmptyBody:
      "Poți verifica deciziile în panourile laterale, readuce un clip din Re-Cut sau reseta coada demo.",
    tabApproved: "Coadă Artist",
    tabRecut: "Re-Cut Modal",
    tabExcluded: "Arhivă & Excluse",
    requeueAction: "Trimite din nou în deck",
    telemetrySafeBox: "Safe box 823x960",
    telemetryLufs: "-14 LUFS",
    telemetryLock7030: "Autenticitate 70/30",
    telemetryLoop3s: "Loop 3,0s",
    reasonLowScore: "Scor < 78",
    reasonNoOptIn: "Fără opt-in Artist Pool",
    reasonPrFlag: "Alertă PR / siguranță",
    reasonNotReady: "Status clip != READY",
    lastActionPrefix: "Ultima acțiune",
    keyboardHint: "Taste rapide: ← Arhivează · ↑ Re-Cut · → Aprobă · Z Anulează",
    demoEyebrow: "OGLINDĂ LIVE JURIU · DOAR CITIRE",
    demoTitle: "StageBuddy · Prezentare Live & Descărcare Android",
    demoSubtitle:
      "Experiență completă Tiers 1–6 (Acasă, Hartă, Scenă, Clasament, Mâncare, Colaborări + WBT Swipe + Ops). Toate cele 6 tab-uri sunt active prin ENABLED_TIERS = [1, 2, 3, 4, 5, 6].",
    demoOpenStudio: "Deschide WBT Studio (/studio)",
    apkCardTitle: "Instalare Android .apk (EAS Preview)",
    apkCardSubtitle:
      "Scanează codul QR de pe un telefon Android pentru instalare în 1-2 minute (fără Metro). Pentru iPhone fără UDID, folosește oglinda interactivă de mai jos.",
    apkQrBadge: "Placeholder QR · Android .apk",
    apkCopyUrl: "Copiază link .apk",
    apkCopied: "Link .apk copiat",
    apkDirectLink: "Descarcă .apk",
    flowHeading: "Flux Demo StageBuddy (ENABLED_TIERS = [1, 2, 3, 4, 5, 6])",
    flowSubheading:
      "Selectează oricare dintre cei 5 pași pentru a inspecta arhitectura și regulile de conformitate.",
    feedPreviewHeading: "Previzualizare Live Feed (Read-Only)",
    feedPreviewSubheading:
      "Sincronizat cu starea curentă din WBT Studio și catalogul Tier 1 (fallback offline inclus).",
    nextUpLabel: "Urmează:",
    useTemplateCta: "Folosește template-ul",
    originalSound: "Sunet original",
    viewsLabel: "vizualizări",
    approvedBadge: "Aprobat în Coada Artist",
    pendingBadge: "În așteptare WBT",
    recutBadge: "Re-Cut solicitat",
    archivedBadge: "Arhivat",
    readOnlyNote: "Doar citire · Acțiunile de moderare se execută în /studio",
    activeTemplatesTitle: "Catalog Template-uri active (Agent 1 · trends_playbook.md)",
    reviewProgressLabel: "Progres selecție WBT",
    reviewProgressAriaPrefix: "Progres selecție WBT",
    reviewProgressUnit: "clipuri procesate",
    segApproved: "Aprobate",
    segRecut: "Re-Cut",
    segArchived: "Arhivate",
    segPending: "În așteptare",
    reviewProgressEmpty: "Nicio înregistrare eligibilă în coadă",
    demoFlowProgressLabel: "Progres flux demo",
    demoFlowStepWord: "Pasul",
    demoReadyRatioPrefix: "Clipuri pregătite/aprobate",
  },
  en: {
    brandName: "StageBuddy Studio",
    brandTagline: "WBT Artist Swipe Deck & Live Judge Mirror",
    navStudio: "Studio Swipe Deck",
    navDemo: "Judge Mirror /demo",
    navOps: "Ops Console /ops",
    modeSandbox: "Offline Sandbox Mode",
    modeLive: "Live Connected Mode",
    localeToggleLabel: "Language",
    themeLight: "Plum Editorial",
    themeNight: "Night OLED",
    themeSunlight: "Sunlight HBM",
    roleLabel: "Active role",
    roleWbtOps: "WBT Ops",
    roleArtistManager: "Artist Manager",
    roleAdmin: "Admin",
    roleAttendee: "Attendee (Blocked)",
    roleGateEyebrow: "ROLE-GATED WORKSPACE",
    roleGateTitle: "Swipe Deck restricted to WBT Ops and Artist Managers",
    roleGateBody:
      "Attendee accounts cannot access the WBT curation queue. Switch to an authorized role in sandbox mode or open the read-only live judge mirror.",
    roleGateCtaDemo: "Open Judge Mirror /demo",
    roleGateCtaSwitch: "Sign in as WBT Ops (Sandbox)",
    deckHeading: "WBT & Artist Manager Swipe Deck",
    deckSubheading:
      "Strictly filters clips where usability_score >= 78, artist_pool_opt_in is true, and pr_safety_flag is false.",
    filterRuleLabel: "Active filter: score >= 78 · opt-in true · PR clean",
    pendingCounter: "Eligible pending",
    approvedCounter: "Artist Queue (@credit)",
    recutCounter: "Re-Cut (/v1/recut-vibe)",
    excludedCounter: "Filtered out",
    swipeLeftLabel: "Archive",
    swipeLeftHint: "Left · ARCHIVED",
    swipeUpLabel: "Re-Cut Vibe",
    swipeUpHint: "Up · /v1/recut-vibe",
    swipeRightLabel: "Approve with @credit",
    swipeRightHint: "Right · APPROVED_ARTIST_QUEUE",
    undoLabel: "Undo last swipe",
    resetSandboxLabel: "Reset sandbox queue",
    recutTrendLabel: "Target trend recipe for Re-Cut",
    usabilityLabel: "Usability score",
    optInActive: "Artist Pool opt-in: YES",
    prSafeLabel: "PR Safety: CLEAN",
    audioTierLabel: "Audio tier",
    fanCreditBadge: "Fan credit",
    queueEmptyTitle: "All eligible clips have been triaged",
    queueEmptyBody:
      "Inspect decisions in the side panels, re-queue a completed Re-Cut, or reset the sandbox deck.",
    tabApproved: "Artist Queue",
    tabRecut: "Modal Re-Cut",
    tabExcluded: "Archive & Guardrails",
    requeueAction: "Return to deck",
    telemetrySafeBox: "823x960 Safe Box",
    telemetryLufs: "-14 LUFS",
    telemetryLock7030: "70/30 Authenticity",
    telemetryLoop3s: "3.0s Loop",
    reasonLowScore: "Score < 78",
    reasonNoOptIn: "No Artist Pool opt-in",
    reasonPrFlag: "PR / safety flagged",
    reasonNotReady: "Status != READY",
    lastActionPrefix: "Last action",
    keyboardHint: "Shortcuts: ← Archive · ↑ Re-Cut · → Approve · Z Undo",
    demoEyebrow: "LIVE JUDGE MIRROR · READ-ONLY",
    demoTitle: "StageBuddy · Live Flow & Android Download",
    demoSubtitle:
      "Full Tiers 1–6 showcase (Home, Map, Stage, Ranks, Food, Partners + WBT Swipe + Ops). All 6 tabs are live via ENABLED_TIERS = [1, 2, 3, 4, 5, 6].",
    demoOpenStudio: "Open WBT Studio (/studio)",
    apkCardTitle: "Android .apk Install (EAS Preview)",
    apkCardSubtitle:
      "Scan the QR code on any Android device for a 1-2 minute standalone install (no Metro needed). For non-UDID iPhones, browse the live mirror below.",
    apkQrBadge: "QR Placeholder · Android .apk",
    apkCopyUrl: "Copy .apk URL",
    apkCopied: ".apk URL copied",
    apkDirectLink: "Download .apk",
    flowHeading: "StageBuddy Demo Flow (ENABLED_TIERS = [1, 2, 3, 4, 5, 6])",
    flowSubheading:
      "Select any of the 5 steps to inspect the live mobile surface and compliance gates.",
    feedPreviewHeading: "Live Feed Preview (Read-Only)",
    feedPreviewSubheading:
      "Synced with current WBT Studio queue state and Tier 1 catalog (offline fallback active).",
    nextUpLabel: "Up next:",
    useTemplateCta: "Use this template",
    originalSound: "Original sound",
    viewsLabel: "views",
    approvedBadge: "Approved for Artist Queue",
    pendingBadge: "Pending WBT review",
    recutBadge: "Recut requested",
    archivedBadge: "Archived",
    readOnlyNote: "Read-only · Moderation actions live in /studio",
    activeTemplatesTitle: "Active Trend Templates (Agent 1 · trends_playbook.md)",
    reviewProgressLabel: "WBT review progress",
    reviewProgressAriaPrefix: "WBT review progress",
    reviewProgressUnit: "clips triaged",
    segApproved: "Approved",
    segRecut: "Re-Cut",
    segArchived: "Archived",
    segPending: "Pending",
    reviewProgressEmpty: "No eligible clips in the queue",
    demoFlowProgressLabel: "Demo flow progress",
    demoFlowStepWord: "Step",
    demoReadyRatioPrefix: "Ready/approved clips",
  },
} as const;

export type StudioCopy = (typeof STUDIO_COPY)["ro"] | (typeof STUDIO_COPY)["en"];

export function getStudioCopy(locale: Locale): StudioCopy {
  return locale === "en" ? STUDIO_COPY.en : STUDIO_COPY.ro;
}

/** Compact "reviewed/total · percent%" readout shared by the progress bars. */
export function formatCountPercent(done: number, total: number, percent: number): string {
  return `${done}/${total} · ${percent}%`;
}

/** Accessible label: "<prefix>: <done> din/of <total> <unit> (<percent>%)". */
export function formatReviewProgressAria(
  locale: Locale,
  reviewed: number,
  total: number,
  percent: number,
): string {
  const copy = getStudioCopy(locale);
  const connector = locale === "en" ? "of" : "din";
  return `${copy.reviewProgressAriaPrefix}: ${reviewed} ${connector} ${total} ${copy.reviewProgressUnit} (${percent}%)`;
}

/** "Step N/Total · percent%" value readout for the demo flow bar. */
export function formatDemoStepValue(
  locale: Locale,
  step: number,
  total: number,
  percent: number,
): string {
  const copy = getStudioCopy(locale);
  return `${copy.demoFlowStepWord} ${step}/${total} · ${percent}%`;
}

/** Accessible label for the demo flow bar. */
export function formatDemoStepAria(
  locale: Locale,
  step: number,
  total: number,
  percent: number,
): string {
  const copy = getStudioCopy(locale);
  const connector = locale === "en" ? "of" : "din";
  return `${copy.demoFlowProgressLabel}: ${copy.demoFlowStepWord.toLowerCase()} ${step} ${connector} ${total} (${percent}%)`;
}

/** "<prefix>: ready/total (percent%)" sub-line for the demo ready ratio. */
export function formatReadyRatio(
  locale: Locale,
  ready: number,
  total: number,
  percent: number,
): string {
  const copy = getStudioCopy(locale);
  return `${copy.demoReadyRatioPrefix}: ${ready}/${total} (${percent}%)`;
}
