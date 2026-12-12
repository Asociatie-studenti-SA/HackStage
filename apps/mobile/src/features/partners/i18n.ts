import type {
  AudioChoice,
  CampaignPlatform,
  CampaignPlatformFilter,
  EscrowStatus,
  Locale,
  PayoutRail,
  TaxRegime,
} from "./contracts.ts";

export const PARTNER_PLATFORM_FILTERS: readonly CampaignPlatformFilter[] = [
  "all",
  "tiktok",
  "instagram",
  "youtube",
] as const;

export interface PartnersCopyBundle {
  readonly title: string;
  readonly subtitle: string;
  readonly filters: Readonly<Record<CampaignPlatformFilter, string>>;
  readonly savedToggleLabel: string;
  readonly platformNames: Readonly<Record<CampaignPlatform, string>>;
  readonly youtubeBanner: {
    readonly connectCta: string;
    readonly connectedLabel: (handle: string, followers: string) => string;
    readonly verifyFastPill: string;
  };
  readonly card: {
    readonly cerinteLabel: string;
    readonly targetAge: (range: string) => string;
    readonly minFollowers: (formatted: string) => string;
    readonly saveCta: string;
    readonly savedCta: string;
    readonly detailsCta: string;
    readonly disclosureTag: string;
    readonly stretchBadge: (deltaFollowers: number) => string;
    readonly recheckStatsCta: string;
    readonly microPerkBadge: string;
    readonly locked18PlusBadge: string;
    readonly expandDetails: string;
    readonly hideDetails: string;
  };
  readonly sections: {
    readonly tier1Title: string;
    readonly tier2Title: string;
    readonly tier3Title: string;
  };
  readonly dsa: {
    readonly ageGateBannerTitle: string;
    readonly ageGateBannerBody: string;
    readonly dsaArticleLink: string;
    readonly linkTicketCta: string;
  };
  readonly detailSheet: {
    readonly briefLabel: string;
    readonly audioTitle: string;
    readonly audioOptions: Readonly<Record<AudioChoice, string>>;
    readonly disclosureLockNote: string;
    readonly matchLine: (pct: number, slots: number, ttlHours: number) => string;
    readonly cnaNotice: string;
    readonly escrowToggleTitle: string;
    readonly escrowFlowSummary: string;
    readonly escrowVisionNote: string;
    readonly escrowSteps: readonly string[];
    readonly taxTitle: string;
    readonly taxIndividual: (netText: string, withheldText: string) => string;
    readonly taxB2b: (netText: string) => string;
    readonly wristbandNote: string;
    readonly applyAndFilmCta: string;
    readonly claimedBadge: (ttlHours: number) => string;
    readonly alreadyClaimedCta: string;
    readonly lockedCta: string;
    readonly closeLabel: string;
  };
  readonly ytSheet: {
    readonly title: string;
    readonly step1Label: string;
    readonly copyCodeCta: string;
    readonly copiedCodeCta: string;
    readonly step2Label: string;
    readonly handlePlaceholder: string;
    readonly verifyCta: string;
    readonly verifyingCta: string;
    readonly verifiedMessage: (code: string, latencyMs: number) => string;
    readonly notFoundError: (code: string) => string;
    readonly serverNote: string;
  };
  readonly empty: {
    readonly title: string;
    readonly savedTitle: string;
    readonly subtitle: string;
    readonly retryCta: string;
  };
  readonly escrowStatuses: Readonly<Record<EscrowStatus, string>>;
  readonly payoutRails: Readonly<Record<PayoutRail, string>>;
  readonly taxRegimes: Readonly<Record<TaxRegime, string>>;
}

export const PARTNERS_COPY: Readonly<Record<Locale, PartnersCopyBundle>> = {
  ro: {
    title: "Colaborări",
    subtitle: "Oferte de la branduri pentru creatori",
    filters: {
      all: "Toate",
      tiktok: "TikTok",
      instagram: "Instagram",
      youtube: "YouTube",
    },
    savedToggleLabel: "Salvate",
    platformNames: {
      tiktok: "TikTok",
      instagram: "Instagram",
      youtube: "YouTube",
    },
    youtubeBanner: {
      connectCta: "Conectează YouTube (@handle)",
      connectedLabel: (handle, followers) => `YouTube verificat · ${handle} (${followers})`,
      verifyFastPill: "<500ms Bio-Code",
    },
    card: {
      cerinteLabel: "CERINȚE",
      targetAge: (range) => `Public țintă: ${range} ani`,
      minFollowers: (formatted) => `Minimum ${formatted} urmăritori`,
      saveCta: "Salvează",
      savedCta: "Salvat",
      detailsCta: "Vezi detalii",
      disclosureTag: "#publicitate",
      stretchBadge: (deltaFollowers) =>
        `Aproape deblocat · +${formatCompactRo(deltaFollowers)} pentru țintă`,
      recheckStatsCta: "Reverifică statistici",
      microPerkBadge: "Micro-Misiuni Festival (<1k & <18)",
      locked18PlusBadge: "Necesită verificare 18+ (DSA Art. 28)",
      expandDetails: "Detalii eligibilitate",
      hideDetails: "Ascunde detalii",
    },
    sections: {
      tier1Title: "Eligibile acum",
      tier2Title: "Aproape deblocat",
      tier3Title: "Micro-Misiuni Festival (<1k & <18)",
    },
    dsa: {
      ageGateBannerTitle: "Necesită verificare 18+ (DSA Art. 28)",
      ageGateBannerBody:
        "Campaniile comerciale plătite și cele cu alcool sunt restricționate exclusiv pe baza biletului verificat pe server, fără bife auto-declarate.",
      dsaArticleLink: "Regulamentul UE DSA Art. 28 (Paragraful 48)",
      linkTicketCta: "Asociază biletul acum",
    },
    detailSheet: {
      briefLabel: "Brief & Dezvăluire",
      audioTitle: "Politica audio pre-blocată",
      audioOptions: {
        TIER_A_BRAND_AD: "Piesă Licențiată (TIER_A_BRAND_AD)",
        ORIGINAL_MIC_VOICE_ONLY: "Voce / Mic Original",
      },
      disclosureLockNote: "Legea 363/2007: #publicitate #ad sunt blocate automat la publicare.",
      matchLine: (pct, slots, ttlHours) => `${pct}% Potrivire · ${slots} locuri · ${ttlHours}h`,
      cnaNotice: "CNA 116/2026: Notificare necesară pentru audiențe >= 100K.",
      escrowToggleTitle: "Escrow & Verificare Vision",
      escrowFlowSummary: "Escrow: BLOCAT -> T24 -> T72h + Vision",
      escrowVisionNote: "Vision (Fără logo-uri rivale!) · Tag-uri blocate SHA-256",
      escrowSteps: ["BLOCAT", "T24_OK", "T72_VERIFIED", "ELIBERAT"],
      taxTitle: "Simulator plată netă (Art. 114 Cod Fiscal)",
      taxIndividual: (netText, withheldText) =>
        `Persoană fizică: ${netText} net (reținere 10%: ${withheldText})`,
      taxB2b: (netText) => `PFA / SRL B2B: ${netText} net (0% reținere la sursă)`,
      wristbandNote: "Brățară festival: 0 RON comision",
      applyAndFilmCta: "Aplică și filmează →",
      claimedBadge: (ttlHours) => `Loc rezervat (${ttlHours}h TTL)`,
      alreadyClaimedCta: "Continuă filmarea în Acasă →",
      lockedCta: "Verifică eligibilitatea",
      closeLabel: "Închide",
    },
    ytSheet: {
      title: "Conectează YouTube (@handle)",
      step1Label: "Pas 1: Copiază în bio:",
      copyCodeCta: "Copiază",
      copiedCodeCta: "Copiat",
      step2Label: "Pas 2: Handle:",
      handlePlaceholder: "@andrei.vibe",
      verifyCta: "Verifică",
      verifyingCta: "Se verifică...",
      verifiedMessage: (code, latencyMs) =>
        `Verificat (${latencyMs} ms) — poți șterge ${code} din bio.`,
      notFoundError: (code) =>
        `Codul ${code} lipsește din descrierea canalului. Adaugă-l în bio și reîncearcă.`,
      serverNote: "Verificare securizată pe server (channels.list?forHandle · 0 chei în client).",
    },
    empty: {
      title: "Nicio campanie disponibilă pe acest filtru.",
      savedTitle: "Nu ai salvat nicio campanie încă.",
      subtitle: "Schimbă platforma sau verifică statisticile canalului tău.",
      retryCta: "Reîncarcă ofertele",
    },
    escrowStatuses: {
      BLOCAT: "BLOCAT (T+0h)",
      T24_OK: "T24_OK",
      T48_OK: "T48_OK",
      T72_VERIFIED: "T72_VERIFIED",
      ELIBERAT: "ELIBERAT",
      DISPUTED_TAG_REMOVED: "DISPUTAT (#publicitate șters)",
      BLOCKED_COMPETITOR: "BLOCAT (Logo rival)",
    },
    payoutRails: {
      wristband: "Brățară",
      stripe: "Stripe",
      iban: "IBAN",
    },
    taxRegimes: {
      individual: "Persoană fizică (10%)",
      pfa_srl: "PFA / SRL (B2B)",
    },
  },
  en: {
    title: "Collabs",
    subtitle: "Brand offers for festival creators",
    filters: {
      all: "All",
      tiktok: "TikTok",
      instagram: "Instagram",
      youtube: "YouTube",
    },
    savedToggleLabel: "Saved",
    platformNames: {
      tiktok: "TikTok",
      instagram: "Instagram",
      youtube: "YouTube",
    },
    youtubeBanner: {
      connectCta: "Connect YouTube (@handle)",
      connectedLabel: (handle, followers) => `YouTube verified · ${handle} (${followers})`,
      verifyFastPill: "<500ms Bio-Code",
    },
    card: {
      cerinteLabel: "REQUIREMENTS",
      targetAge: (range) => `Target audience: ages ${range}`,
      minFollowers: (formatted) => `Min ${formatted} followers`,
      saveCta: "Save",
      savedCta: "Saved",
      detailsCta: "View details",
      disclosureTag: "#publicitate",
      stretchBadge: (deltaFollowers) =>
        `Almost unlocked · +${formatCompactEn(deltaFollowers)} to unlock`,
      recheckStatsCta: "Recheck stats",
      microPerkBadge: "Festival Micro-Quests (<1k & <18)",
      locked18PlusBadge: "Requires 18+ verification (DSA Art. 28)",
      expandDetails: "Eligibility details",
      hideDetails: "Hide details",
    },
    sections: {
      tier1Title: "Ready to claim",
      tier2Title: "Almost unlocked",
      tier3Title: "Festival Micro-Quests (<1k & <18)",
    },
    dsa: {
      ageGateBannerTitle: "Requires 18+ verification (DSA Art. 28)",
      ageGateBannerBody:
        "Paid commercial deals and alcohol promotions are gated strictly by server-verified ticket age claims with zero self-declared checkboxes.",
      dsaArticleLink: "EU DSA Art. 28 (Paragraph 48)",
      linkTicketCta: "Link ticket to continue",
    },
    detailSheet: {
      briefLabel: "Brief & Disclosure",
      audioTitle: "Pre-locked audio policy",
      audioOptions: {
        TIER_A_BRAND_AD: "Licensed Track (TIER_A_BRAND_AD)",
        ORIGINAL_MIC_VOICE_ONLY: "Voice Only / Original Mic",
      },
      disclosureLockNote: "Law 363/2007: #publicitate #ad are automatically locked at publish.",
      matchLine: (pct, slots, ttlHours) => `${pct}% Match · ${slots} slots · ${ttlHours}h`,
      cnaNotice: "CNA 116/2026: Broadcast notice applies for >= 100K reach.",
      escrowToggleTitle: "Escrow & Vision Verification",
      escrowFlowSummary: "Escrow: BLOCAT -> T24 -> T72h + Vision",
      escrowVisionNote: "Vision (No rival logos!) · SHA-256 locked disclosure snapshot",
      escrowSteps: ["BLOCAT", "T24_OK", "T72_VERIFIED", "ELIBERAT"],
      taxTitle: "Net payout preview (Tax Code Art. 114)",
      taxIndividual: (netText, withheldText) =>
        `Individual: ${netText} net (10% withheld: ${withheldText})`,
      taxB2b: (netText) => `PFA / SRL B2B: ${netText} net (0% platform withholding)`,
      wristbandNote: "Festival wristband: 0 RON fee",
      applyAndFilmCta: "Apply & film →",
      claimedBadge: (ttlHours) => `Slot reserved (${ttlHours}h TTL)`,
      alreadyClaimedCta: "Continue filming in Home →",
      lockedCta: "Check eligibility",
      closeLabel: "Close",
    },
    ytSheet: {
      title: "Connect YouTube (@handle)",
      step1Label: "Step 1: Copy to bio:",
      copyCodeCta: "Copy",
      copiedCodeCta: "Copied",
      step2Label: "Step 2: Handle:",
      handlePlaceholder: "@andrei.vibe",
      verifyCta: "Verify",
      verifyingCta: "Checking...",
      verifiedMessage: (code, latencyMs) =>
        `Verified (${latencyMs} ms) — you can remove ${code} from bio.`,
      notFoundError: (code) =>
        `Code ${code} was not found in your channel bio. Add it and retry.`,
      serverNote: "Server-side lookup (channels.list?forHandle · 0 client keys).",
    },
    empty: {
      title: "No brand campaigns match this filter.",
      savedTitle: "No saved campaigns yet.",
      subtitle: "Switch platform or verify your channel metrics.",
      retryCta: "Reload offers",
    },
    escrowStatuses: {
      BLOCAT: "LOCKED (T+0h)",
      T24_OK: "T24_OK",
      T48_OK: "T48_OK",
      T72_VERIFIED: "T72_VERIFIED",
      ELIBERAT: "RELEASED",
      DISPUTED_TAG_REMOVED: "DISPUTED (Tag removed)",
      BLOCKED_COMPETITOR: "BLOCKED (Rival logo)",
    },
    payoutRails: {
      wristband: "Wristband",
      stripe: "Stripe",
      iban: "IBAN",
    },
    taxRegimes: {
      individual: "Individual (10%)",
      pfa_srl: "PFA / SRL (B2B)",
    },
  },
};

function formatCompactRo(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return String(value);
}

function formatCompactEn(value: number): string {
  return formatCompactRo(value);
}

export function formatCompactFollowers(value: number): string {
  return formatCompactRo(Math.max(0, Math.round(value)));
}

export function formatEurFromCents(eurCents: number, locale: Locale): string {
  const euros = eurCents / 100;
  const formatted = Number.isInteger(euros)
    ? String(euros)
    : locale === "ro"
      ? euros.toFixed(2).replace(".", ",")
      : euros.toFixed(2);
  return locale === "ro" ? `până la ${formatted} € / 10K vizualizări` : `up to €${formatted} / 10K views`;
}

export function formatEurAmount(eurCents: number, locale: Locale): string {
  const euros = eurCents / 100;
  const formatted = Number.isInteger(euros)
    ? String(euros)
    : locale === "ro"
      ? euros.toFixed(2).replace(".", ",")
      : euros.toFixed(2);
  return `${formatted} €`;
}

export function getPartnersCopy(locale: Locale): PartnersCopyBundle {
  return PARTNERS_COPY[locale] ?? PARTNERS_COPY.ro;
}
