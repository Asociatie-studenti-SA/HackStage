export type Locale = "ro" | "en";
export type TemplateCategoryKey = "toate" | "prietenie" | "dans" | "mancare" | "noapte";

export interface VideoCopy {
  readonly segments: {
    readonly feed: string;
    readonly create: string;
  };
  readonly header: {
    readonly settingsA11y: string;
    readonly notificationsA11y: string;
  };
  readonly feed: {
    readonly share: string;
    readonly useTemplate: string;
    readonly following: string;
    readonly follow: string;
    readonly commentsTitle: string;
    readonly commentPlaceholder: string;
    readonly commentSend: string;
    readonly emptyComments: string;
    readonly playA11y: string;
    readonly pauseA11y: string;
    readonly emptyTitle: string;
    readonly retry: string;
    readonly sharedToast: string;
    readonly templateLockedBanner: string;
    readonly clearTemplateLock: string;
  };
  readonly templates: {
    readonly title: string;
    readonly subtitle: string;
    readonly categories: Readonly<Record<TemplateCategoryKey, string>>;
    readonly trendBadgeSuffix: string;
    readonly usedPrefix: string;
    readonly usedSuffix: string;
    readonly detailsHeading: string;
    readonly targetLabel: string;
    readonly themeLabel: string;
    readonly durationLabel: string;
    readonly durationUnit: string;
    readonly generateClip: string;
    readonly uploadClip: string;
    readonly draftsHeading: string;
    readonly weakSignalDraft: string;
    readonly retryDraft: string;
    readonly analyzingSteps: readonly [string, string, string];
    readonly syncingTitle: string;
    readonly retakeTitle: string;
    readonly retakeBlackPocket: string;
    readonly retakeBlurry: string;
    readonly retakeAction: string;
    readonly safetyBlockedTitle: string;
    readonly safetyBlockedBody: string;
    readonly close: string;
  };
  readonly capture: {
    readonly title: string;
    readonly safeBoxHint: string;
    readonly startRec: string;
    readonly stopRec: string;
    readonly permissionNeeded: string;
    readonly simulatorHint: string;
    readonly cancel: string;
  };
  readonly exportSheet: {
    readonly title: string;
    readonly hookLoopBadge: string;
    readonly fullClipBadge: string;
    readonly watchFull: string;
    readonly watchLoop: string;
    readonly mute: string;
    readonly unmute: string;
    readonly changeVibe: string;
    readonly recutting: string;
    readonly audioTierLabels: {
      readonly TIER_A_GLOBAL: string;
      readonly TIER_A_BRAND_AD: string;
      readonly TIER_B_ORGANIC: string;
    };
    readonly aiDisclosure: string;
    readonly captionLabel: string;
    readonly hashtagsCounter: string;
    readonly burnDisabledHint: string;
    readonly disclosureLockedNotice: string;
    readonly publishDestinations: string;
    readonly feedStageBuddy: string;
    readonly artistPoolOptIn: string;
    readonly tiktokLabel: string;
    readonly igLabel: string;
    readonly fbLabel: string;
    readonly tiktokComplianceHeading: string;
    readonly tiktokCreatorPrefix: string;
    readonly privacyLabel: string;
    readonly privacyPlaceholder: string;
    readonly privacyOptions: {
      readonly PUBLIC_TO_EVERYONE: string;
      readonly MUTUAL_FOLLOW_FRIENDS: string;
      readonly FOLLOWER_OF_CREATOR: string;
      readonly SELF_ONLY: string;
    };
    readonly allowComment: string;
    readonly allowDuet: string;
    readonly allowStitch: string;
    readonly brandContentToggle: string;
    readonly yourBrandToggle: string;
    readonly musicUsageConfirmation: string;
    readonly sharePubliclyTikTok: string;
    readonly publishStepPrefix: string;
    readonly publishDone: string;
    readonly clipboardCopiedToast: string;
    readonly stepLabels: {
      readonly stagebuddy: string;
      readonly tiktok: string;
      readonly meta: string;
    };
    readonly errors: {
      readonly privacyRequired: string;
      readonly musicConfirmRequired: string;
      readonly selfOnlyCommercialConflict: string;
      readonly maxHashtagsExceeded: string;
      readonly noDestinationSelected: string;
    };
  };
  readonly jitTicket: {
    readonly title: string;
    readonly subtitle: string;
    readonly ticketCodeLabel: string;
    readonly dobLabel: string;
    readonly submit: string;
    readonly cancel: string;
    readonly parentalRequired: string;
    readonly ticketNotFound: string;
  };
  readonly notifications: {
    readonly milestone10kTitle: string;
    readonly milestone10kBody: string;
  };
}

export const VIDEO_COPY: Readonly<Record<Locale, VideoCopy>> = {
  ro: {
    segments: {
      feed: "Feed",
      create: "Creează clip"
    },
    header: {
      settingsA11y: "Deschide Setări",
      notificationsA11y: "Deschide Notificări"
    },
    feed: {
      share: "Trimite",
      useTemplate: "Folosește template-ul",
      following: "Urmărești",
      follow: "Urmărește",
      commentsTitle: "Comentarii",
      commentPlaceholder: "Scrie un comentariu...",
      commentSend: "Trimite",
      emptyComments: "Fii primul care lasă un comentariu.",
      playA11y: "Redă clipul",
      pauseA11y: "Pune pauză",
      emptyTitle: "Semnal slab — feed-ul se încarcă din cache.",
      retry: "Reîncearcă",
      sharedToast: "Link pregătit pentru distribuire.",
      templateLockedBanner: "Template selectat din Feed",
      clearTemplateLock: "Resetează"
    },
    templates: {
      title: "Template-uri",
      subtitle: "Alege un template și generează clipul tău",
      categories: {
        toate: "Toate",
        prietenie: "Prietenie",
        dans: "Dans",
        mancare: "Mâncare",
        noapte: "Noapte"
      },
      trendBadgeSuffix: "în trend",
      usedPrefix: "Folosit de",
      usedSuffix: "ori",
      detailsHeading: "DETALII",
      targetLabel: "Target",
      themeLabel: "Temă",
      durationLabel: "Durată",
      durationUnit: "sec",
      generateClip: "Generează clip",
      uploadClip: "Încarcă clip",
      draftsHeading: "Ciorne offline",
      weakSignalDraft: "Semnal slab — clipul rămâne în Ciorne.",
      retryDraft: "Reia upload-ul",
      analyzingSteps: ["Analiză beat", "B-roll", "Render"],
      syncingTitle: "Se analizează beat-ul...",
      retakeTitle: "Necesită refilmarea clipului",
      retakeBlackPocket: "Obiectivul pare acoperit (cadre negre detectate). Filmează din nou cu lumină clară.",
      retakeBlurry: "Clipul este prea neclar pentru montaj automat. Încearcă o filmare mai stabilă.",
      retakeAction: "Filmează din nou",
      safetyBlockedTitle: "Clip respins la verificarea de siguranță",
      safetyBlockedBody: "Acest material nu respectă regulile de siguranță ale festivalului și nu poate fi publicat.",
      close: "Închide"
    },
    capture: {
      title: "Captură 9:16",
      safeBoxHint: "Încadrează subiectul în zona sigură 9:16",
      startRec: "Pornește filmarea",
      stopRec: "Oprește filmarea",
      permissionNeeded: "Permite accesul la cameră pentru a filma clipul.",
      simulatorHint: "Previzualizare cameră pregătită",
      cancel: "Renunță"
    },
    exportSheet: {
      title: "Exportă Clipul",
      hookLoopBadge: "Loop 3.0s",
      fullClipBadge: "Clip complet",
      watchFull: "Vezi tot clipul",
      watchLoop: "Înapoi la loop 3s",
      mute: "Dezactivează sunetul",
      unmute: "Activează sunetul",
      changeVibe: "Schimbă Vibe",
      recutting: "Se re-montează pe noul vibe...",
      audioTierLabels: {
        TIER_A_GLOBAL: "Tier-A Master",
        TIER_A_BRAND_AD: "Audio Brand",
        TIER_B_ORGANIC: "Mic Live"
      },
      aiDisclosure: "Editat cu StageBuddy AI Assist · Fără watermark",
      captionLabel: "Descriere și hashtag-uri",
      hashtagsCounter: "hashtag-uri",
      burnDisabledHint: "Hashtag-urile rămân doar în text (fără text ars pe video).",
      disclosureLockedNotice: "Parteneriat comercial activ: #publicitate este blocat conform legii.",
      publishDestinations: "Destinații publicare",
      feedStageBuddy: "Feed StageBuddy",
      artistPoolOptIn: "Trimite și în WBT Artist Pool",
      tiktokLabel: "TikTok",
      igLabel: "Instagram Reels",
      fbLabel: "Facebook",
      tiktokComplianceHeading: "Setări obligatorii TikTok",
      tiktokCreatorPrefix: "Creator:",
      privacyLabel: "Cine poate vedea clipul (obligatoriu)",
      privacyPlaceholder: "Selectează vizibilitatea...",
      privacyOptions: {
        PUBLIC_TO_EVERYONE: "Public (toată lumea)",
        MUTUAL_FOLLOW_FRIENDS: "Prieteni (urmărire reciprocă)",
        FOLLOWER_OF_CREATOR: "Urmăritori",
        SELF_ONLY: "Doar eu (privat)"
      },
      allowComment: "Permite comentarii",
      allowDuet: "Permite Duet",
      allowStitch: "Permite Stitch",
      brandContentToggle: "Conținut sponsorizat (Brand Content)",
      yourBrandToggle: "Promovează propriul brand",
      musicUsageConfirmation: "Prin publicare, ești de acord cu Confirmarea Utilizării Muzicii TikTok.",
      sharePubliclyTikTok: "Distribuie public pe TikTok",
      publishStepPrefix: "Publică Pasul",
      publishDone: "Montajul a fost publicat cu succes!",
      clipboardCopiedToast: "Caption copiat în clipboard!",
      stepLabels: {
        stagebuddy: "StageBuddy Feed",
        tiktok: "TikTok",
        meta: "Instagram / Facebook"
      },
      errors: {
        privacyRequired: "Selectează vizibilitatea TikTok înainte de publicare.",
        musicConfirmRequired: "Confirmă utilizarea muzicii TikTok pentru a continua.",
        selfOnlyCommercialConflict: "Conținutul comercial nu poate fi setat ca Privat (Doar eu).",
        maxHashtagsExceeded: "Maxim 5 hashtag-uri sunt permise.",
        noDestinationSelected: "Alege cel puțin o destinație de publicare."
      }
    },
    jitTicket: {
      title: "Asociază biletul pentru a posta",
      subtitle: "Verificare rapidă a biletului și vârstei pentru publicare în siguranță.",
      ticketCodeLabel: "Cod bilet",
      dobLabel: "Data nașterii (YYYY-MM-DD)",
      submit: "Confirmă biletul",
      cancel: "Mai târziu",
      parentalRequired: "Conturile sub 16 ani necesită acord parental pentru publicare.",
      ticketNotFound: "Codul de bilet nu a fost găsit."
    },
    notifications: {
      milestone10kTitle: "Clipul tău a trecut de 10K vizualizări",
      milestone10kBody: "Felicitări! Continuă tot așa"
    }
  },
  en: {
    segments: {
      feed: "Feed",
      create: "Create clip"
    },
    header: {
      settingsA11y: "Open Settings",
      notificationsA11y: "Open Notifications"
    },
    feed: {
      share: "Share",
      useTemplate: "Use this template",
      following: "Following",
      follow: "Follow",
      commentsTitle: "Comments",
      commentPlaceholder: "Write a comment...",
      commentSend: "Send",
      emptyComments: "Be the first to leave a comment.",
      playA11y: "Play clip",
      pauseA11y: "Pause clip",
      emptyTitle: "Weak signal — serving feed from local cache.",
      retry: "Retry",
      sharedToast: "Share link ready.",
      templateLockedBanner: "Template locked from Feed",
      clearTemplateLock: "Clear"
    },
    templates: {
      title: "Templates",
      subtitle: "Pick a template and generate your clip",
      categories: {
        toate: "All",
        prietenie: "Friendship",
        dans: "Dance",
        mancare: "Food",
        noapte: "Night"
      },
      trendBadgeSuffix: "trending",
      usedPrefix: "Used",
      usedSuffix: "times",
      detailsHeading: "DETAILS",
      targetLabel: "Target",
      themeLabel: "Theme",
      durationLabel: "Duration",
      durationUnit: "sec",
      generateClip: "Generate clip",
      uploadClip: "Upload clip",
      draftsHeading: "Offline drafts",
      weakSignalDraft: "Weak signal — saved to Drafts.",
      retryDraft: "Resume upload",
      analyzingSteps: ["Beat analysis", "B-roll", "Render"],
      syncingTitle: "Syncing to beat...",
      retakeTitle: "Retake required",
      retakeBlackPocket: "Pocket black frames detected. Please record again with clear lighting.",
      retakeBlurry: "Clip is too blurry for automated beat editing. Try a steadier take.",
      retakeAction: "Record again",
      safetyBlockedTitle: "Clip blocked by safety check",
      safetyBlockedBody: "This recording violates festival safety policies and cannot be published.",
      close: "Close"
    },
    capture: {
      title: "9:16 Capture",
      safeBoxHint: "Keep subjects inside the 9:16 safe box",
      startRec: "Start recording",
      stopRec: "Stop recording",
      permissionNeeded: "Allow camera access to record your clip.",
      simulatorHint: "Camera preview ready",
      cancel: "Cancel"
    },
    exportSheet: {
      title: "Export Clip",
      hookLoopBadge: "3.0s Loop",
      fullClipBadge: "Full clip",
      watchFull: "Watch full clip",
      watchLoop: "Back to 3s loop",
      mute: "Mute audio",
      unmute: "Unmute audio",
      changeVibe: "Change Vibe",
      recutting: "Re-cutting to new vibe...",
      audioTierLabels: {
        TIER_A_GLOBAL: "Tier-A Master",
        TIER_A_BRAND_AD: "Brand Audio",
        TIER_B_ORGANIC: "Live Mic"
      },
      aiDisclosure: "Edited with StageBuddy AI Assist · No watermark",
      captionLabel: "Caption and hashtags",
      hashtagsCounter: "hashtags",
      burnDisabledHint: "Hashtags stay in sidecar metadata only (never burned onto video).",
      disclosureLockedNotice: "Commercial deal active: #publicitate is locked per ad law.",
      publishDestinations: "Publish destinations",
      feedStageBuddy: "StageBuddy Feed",
      artistPoolOptIn: "Submit to Official Artist Pool",
      tiktokLabel: "TikTok",
      igLabel: "Instagram Reels",
      fbLabel: "Facebook",
      tiktokComplianceHeading: "Mandatory TikTok Controls",
      tiktokCreatorPrefix: "Creator:",
      privacyLabel: "Who can watch this video (required)",
      privacyPlaceholder: "Select privacy...",
      privacyOptions: {
        PUBLIC_TO_EVERYONE: "Public (Everyone)",
        MUTUAL_FOLLOW_FRIENDS: "Friends (Mutual follow)",
        FOLLOWER_OF_CREATOR: "Followers",
        SELF_ONLY: "Only me (Private)"
      },
      allowComment: "Allow comments",
      allowDuet: "Allow Duet",
      allowStitch: "Allow Stitch",
      brandContentToggle: "Branded content disclosure",
      yourBrandToggle: "Your brand / promotional content",
      musicUsageConfirmation: "By posting, you agree to TikTok's Music Usage Confirmation.",
      sharePubliclyTikTok: "Share Publicly to TikTok",
      publishStepPrefix: "Publish Step",
      publishDone: "Your clip has been published!",
      clipboardCopiedToast: "Caption copied to clipboard!",
      stepLabels: {
        stagebuddy: "StageBuddy Feed",
        tiktok: "TikTok",
        meta: "Instagram / Facebook"
      },
      errors: {
        privacyRequired: "Choose a TikTok privacy setting before publishing.",
        musicConfirmRequired: "Confirm TikTok Music Usage before posting.",
        selfOnlyCommercialConflict: "Commercial disclosure cannot be combined with Only Me privacy.",
        maxHashtagsExceeded: "Maximum 5 hashtags allowed.",
        noDestinationSelected: "Select at least one publish destination."
      }
    },
    jitTicket: {
      title: "Link ticket to publish",
      subtitle: "Quick ticket and age verification before publishing.",
      ticketCodeLabel: "Ticket code",
      dobLabel: "Date of birth (YYYY-MM-DD)",
      submit: "Verify ticket",
      cancel: "Later",
      parentalRequired: "Accounts under 16 require parental consent to publish.",
      ticketNotFound: "Ticket code not found."
    },
    notifications: {
      milestone10kTitle: "Your clip passed 10K views",
      milestone10kBody: "Congrats! Keep it going"
    }
  }
};

export function formatCompactCount(count: number, locale: Locale): string {
  const safeCount = Math.max(0, Math.floor(count));
  if (safeCount >= 1_000_000) {
    const val = (safeCount / 1_000_000).toFixed(1).replace(/\.0$/, "");
    return locale === "ro" ? `${val.replace(".", ",")}M` : `${val}M`;
  }
  if (safeCount >= 1_000) {
    const val = (safeCount / 1_000).toFixed(1).replace(/\.0$/, "");
    return locale === "ro" ? `${val.replace(".", ",")}K` : `${val}K`;
  }
  return String(safeCount);
}

export function formatDurationClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

export function formatRecClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `REC ${mins < 10 ? "0" : ""}${mins}:${secs < 10 ? "0" : ""}${secs}`;
}
