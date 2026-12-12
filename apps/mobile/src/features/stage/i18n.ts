import type { Locale } from "../../../../../packages/shared/src/index.ts";

export type { Locale };

export interface StageCopy {
  readonly title: string;
  readonly settingsA11y: string;
  readonly notificationsA11y: string;
  readonly liveNow: string;
  readonly openArtistA11y: string;
  readonly crowdPulse: string;
  readonly crowdPulseWarming: string;
  readonly votingClosed: string;
  readonly upvoteA11y: string;
  readonly downvoteA11y: string;
  readonly linkTicket: string;
  readonly topTracksTitle: string;
  readonly topTracksSeeAll: string;
  readonly playTrackA11y: string;
  readonly liveBroadcastTitle: string;
  readonly twoCameras: string;
  readonly cameraStage: string;
  readonly cameraPublic: string;
  readonly broadcastUnavailable: string;
  readonly openCameraA11y: string;
  /** Lineup heading — MUST stay "Urmează:" with comma-below diacritics. */
  readonly upNext: string;
  readonly bellArmA11y: string;
  readonly bellDisarmA11y: string;
  readonly bellArmedToast: string;
  readonly lightshowChip: string;
  readonly lightshowSafety: string;
  readonly gentleGlow: string;
  readonly startLabel: string;
  readonly endLabel: string;
}

const RO: StageCopy = {
  title: "Pe scenă",
  settingsA11y: "Setări",
  notificationsA11y: "Notificări",
  liveNow: "LIVE ACUM",
  openArtistA11y: "Deschide profilul artistului",
  crowdPulse: "Pulsul publicului LIVE",
  crowdPulseWarming: "Pulsul live se încălzește…",
  votingClosed: "Set încheiat — votul s-a închis",
  upvoteA11y: "Apreciază setul",
  downvoteA11y: "Nu-ți place setul",
  linkTicket: "Asociază biletul",
  topTracksTitle: "Cele mai ascultate piese",
  topTracksSeeAll: "Toate",
  playTrackA11y: "Redă previzualizarea piesei",
  liveBroadcastTitle: "Transmisiune live",
  twoCameras: "2 camere",
  cameraStage: "Camera scenă",
  cameraPublic: "Camera public",
  broadcastUnavailable: "Transmisiune indisponibilă",
  openCameraA11y: "Deschide transmisiunea pe tot ecranul",
  upNext: "Urmează:",
  bellArmA11y: "Activează alerta cu 15 minute înainte",
  bellDisarmA11y: "Dezactivează alerta",
  bellArmedToast: "Îți dăm un semn cu 15 minute înainte",
  lightshowChip: "✦ Light show",
  lightshowSafety: "Fără roșu saturat ≤ 2,5 Hz",
  gentleGlow: "Lumină blândă",
  startLabel: "Început",
  endLabel: "Final"
};

const EN: StageCopy = {
  title: "On stage",
  settingsA11y: "Settings",
  notificationsA11y: "Notifications",
  liveNow: "LIVE NOW",
  openArtistA11y: "Open artist profile",
  crowdPulse: "LIVE crowd pulse",
  crowdPulseWarming: "Live pulse warming up…",
  votingClosed: "Live set ended — voting closed",
  upvoteA11y: "Like the set",
  downvoteA11y: "Dislike the set",
  linkTicket: "Link ticket",
  topTracksTitle: "Most played tracks",
  topTracksSeeAll: "See all",
  playTrackA11y: "Play track preview",
  liveBroadcastTitle: "Live broadcast",
  twoCameras: "2 cameras",
  cameraStage: "Stage camera",
  cameraPublic: "Crowd camera",
  broadcastUnavailable: "Broadcast unavailable",
  openCameraA11y: "Open broadcast fullscreen",
  upNext: "Up next:",
  bellArmA11y: "Arm the 15-minute-ahead alert",
  bellDisarmA11y: "Disarm the alert",
  bellArmedToast: "We'll ping you 15 minutes ahead",
  lightshowChip: "✦ Light show",
  lightshowSafety: "No saturated red ≤ 2.5 Hz",
  gentleGlow: "Gentle glow",
  startLabel: "Start",
  endLabel: "End"
};

export const STAGE_COPY: Readonly<Record<Locale, StageCopy>> = Object.freeze({ ro: RO, en: EN });

export function getStageCopy(locale: Locale): StageCopy {
  return STAGE_COPY[locale] ?? RO;
}

/** T-15m bell label; the "15m" is a fixed window, not a live-updating number. */
export const BELL_LEAD_MINUTES = 15;
