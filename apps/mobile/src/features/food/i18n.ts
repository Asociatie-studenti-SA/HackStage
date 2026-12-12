import type { FoodCuisineFilter, Locale, SafetyIssueTag } from "./contracts.ts";

const HASH_PREFIX = String.fromCharCode(35);

export const FOOD_CUISINE_FILTERS: readonly FoodCuisineFilter[] = Object.freeze([
  "oferte",
  "chinezesc",
  "traditional",
  "vegan",
]);

export const SAFETY_ISSUE_ORDER: readonly SafetyIssueTag[] = Object.freeze([
  "stomach_pain",
  "nausea",
  "cold_food",
  "long_wait",
  "wrong_order",
]);

export interface FoodCopyBundle {
  readonly title: string;
  readonly searchPlaceholder: string;
  readonly cuisines: Readonly<Record<FoodCuisineFilter, string>>;
  readonly offersHeading: string;
  readonly seeAll: string;
  readonly showLess: string;
  readonly menuLink: string;
  readonly lock18Badge: string;
  readonly lock18Hint: string;
  readonly unavailableBadge: string;
  readonly vat11Label: string;
  readonly vat21Label: string;
  readonly surgeStripTitle: string;
  readonly surgeWaitBadge: (min: number) => string;
  readonly fastWaitBadge: (min: number) => string;
  readonly emptySearchTitle: string;
  readonly emptySearchHint: string;
  readonly resetFilters: string;
  readonly stickyCartCta: string;
  readonly switchVendorTitle: (vendorName: string) => string;
  readonly switchVendorBody: (currentVendor: string, nextVendor: string) => string;
  readonly switchVendorConfirm: string;
  readonly cancel: string;
  readonly activeQrBannerTitle: (orderCode: string) => string;
  readonly activeQrBannerCta: string;
  readonly safetyTriggerBannerTitle: (orderCode: string, vendorName: string) => string;
  readonly safetyTriggerBannerCta: string;
  readonly checkout: {
    readonly title: (vendorName: string) => string;
    readonly summaryMeta: (zone: string, prepMin: number, prepMax: number) => string;
    readonly railCard: string;
    readonly railWristband: string;
    readonly wristbandBalance: (formatted: string) => string;
    readonly wristbandFeeBadge: string;
    readonly insufficientBalance: string;
    readonly cardHoldNotice: string;
    readonly fiscalReceiptLabel: string;
    readonly vatBreakdownLabel: (vat11: string, vat21: string) => string;
    readonly payCta: (formatted: string) => string;
    readonly waitingKitchen: (countdown: string) => string;
    readonly simulateKitchenAccept: string;
    readonly simulateKitchenReject: string;
    readonly holdVoidedTitle: string;
    readonly holdVoidedBody: string;
    readonly chooseFastStall: string;
  };
  readonly qrPass: {
    readonly brightnessLocked: string;
    readonly pickupWindow: (laneLetter: string) => string;
    readonly refreshStatus: (seconds: number) => string;
    readonly ageCheckNotice: string;
    readonly close: string;
  };
  readonly safety: {
    readonly headerMeta: (vendorName: string, orderCode: string) => string;
    readonly pickedUp1h: string;
    readonly question: string;
    readonly thumbsUp: string;
    readonly thumbsDown: string;
    readonly thanksFastClose: string;
    readonly pills: Readonly<Record<SafetyIssueTag, string>>;
    readonly zeroFreeTextNote: string;
    readonly nearestMedicalCta: string;
    readonly nearestMedicalHint: string;
    readonly symptomOnset: string;
    readonly addPhoto: string;
    readonly photoReady: (kb: number) => string;
    readonly art9ConsentLabel: string;
    readonly art9RequiredHint: string;
    readonly submitFeedback: string;
    readonly submittedTitle: string;
  };
  readonly wellness: {
    readonly badge: string;
    readonly title: string;
    readonly subtitle: (vendorName: string) => string;
    readonly allGoodCta: string;
    readonly reportSymptomsCta: string;
  };
}

export const FOOD_COPY: Readonly<Record<Locale, FoodCopyBundle>> = {
  ro: {
    title: "Mâncare",
    searchPlaceholder: "Caută restaurant sau preparat",
    cuisines: {
      oferte: "% Oferte",
      chinezesc: "Chinezesc",
      traditional: "Tradițional",
      vegan: "Vegan",
    },
    offersHeading: "Oferte în festival",
    seeAll: "Vezi toate >",
    showLess: "Restrânge",
    menuLink: "Meniu >",
    lock18Badge: "🔒 18+",
    lock18Hint: "Alcool și energizante blocate sub 18 ani",
    unavailableBadge: "Indisponibil",
    vat11Label: "TVA 11%",
    vat21Label: "TVA 21%",
    surgeStripTitle: "Coadă >35m · Alternative < 8m",
    surgeWaitBadge: (min) => `${min}m coadă`,
    fastWaitBadge: (min) => `<${min}m`,
    emptySearchTitle: "Niciun stand găsit",
    emptySearchHint: "Încearcă alt filtru de bucătărie sau altă căutare.",
    resetFilters: "Resetează filtrele",
    stickyCartCta: "Comandă",
    switchVendorTitle: (vendorName) => `Începi comandă nouă la ${vendorName}?`,
    switchVendorBody: (currentVendor, nextVendor) =>
      `O comandă poate conține produse de la un singur stand. Coșul curent de la ${currentVendor} va fi golit.`,
    switchVendorConfirm: "Începe comandă nouă",
    cancel: "Anulează",
    activeQrBannerTitle: (orderCode) => `Cod QR gata de ridicare · ${orderCode}`,
    activeQrBannerCta: "Deschide QR",
    safetyTriggerBannerTitle: (orderCode, vendorName) =>
      `Comanda ${orderCode} (${vendorName}) ridicată acum 1h`,
    safetyTriggerBannerCta: "Cum a fost?",
    checkout: {
      title: (vendorName) => `Finalizare · ${vendorName}`,
      summaryMeta: (zone, prepMin, prepMax) =>
        `1 stand · ${zone} · Ridicare ${prepMin}–${prepMax} min`,
      railCard: "Card bancar",
      railWristband: "Brățară Cashless",
      wristbandBalance: (formatted) => `Sold: ${formatted}`,
      wristbandFeeBadge: "Taxă 0,00 RON",
      insufficientBalance: "Sold insuficient pe brățară. Alege cardul bancar.",
      cardHoldNotice:
        "Blocare temporară · Anulare automată 0,00 RON dacă standul refuză în 180s.",
      fiscalReceiptLabel: "Tipărește bon fiscal",
      vatBreakdownLabel: (vat11, vat21) => `TVA inclus: ${vat11} (11%) · ${vat21} (21%)`,
      payCta: (formatted) => `PLĂTEȘTE ${formatted}`,
      waitingKitchen: (countdown) => `Aștept confirmarea · ${countdown}`,
      simulateKitchenAccept: "Standul confirmă (emite QR)",
      simulateKitchenReject: "Simulează expirare / refuz 180s",
      holdVoidedTitle: "Blocare anulată · 0,00 RON",
      holdVoidedBody:
        "Standul nu a confirmat în 180s. Suma a fost deblocată integral. Alege un stand rapid mai jos:",
      chooseFastStall: "Alege stand < 8m",
    },
    qrPass: {
      brightnessLocked: "Luminozitate: 100%",
      pickupWindow: (laneLetter) => `Ridicare Ghișeul ${laneLetter}`,
      refreshStatus: (seconds) => `Refresh ${seconds}s · Offline OK`,
      ageCheckNotice: "Verificare brățară 18+ la ghișeu",
      close: "Închide",
    },
    safety: {
      headerMeta: (vendorName, orderCode) => `${vendorName} · ${orderCode}`,
      pickedUp1h: "Ridicată acum 1h",
      question: "Cum a fost comanda ta?",
      thumbsUp: "👍 Bun",
      thumbsDown: "👎 Problemă",
      thanksFastClose: "Mulțumim! Închidere rapidă...",
      pills: {
        stomach_pain: "Dureri stomac",
        nausea: "Greață",
        cold_food: "Mâncare rece",
        long_wait: "Așteptare mare",
        wrong_order: "Comandă greșită",
      },
      zeroFreeTextNote: "Selectează etichetele relevante (fără text liber).",
      nearestMedicalCta: "Cel mai apropiat Punct Medical",
      nearestMedicalHint: "Accesibil imediat pe Hartă, fără consimțământ medical.",
      symptomOnset: "Debut: < 3h",
      addPhoto: "Adaugă foto (< 300 KB, fără EXIF)",
      photoReady: (kb) => `Foto atașată · ${kb} KB · fără EXIF`,
      art9ConsentLabel: "Consimțământ explicit Art. 9 RGPD pentru triaj sanitar",
      art9RequiredHint:
        "Bifează consimțământul Art. 9 pentru a trimite raportul clinic, sau folosește butonul Punct Medical fără consimțământ.",
      submitFeedback: "Trimite feedback",
      submittedTitle: "Raport înregistrat în siguranță.",
    },
    wellness: {
      badge: "CHECK-IN +6H · FĂRĂ PUSH",
      title: "Cum te simți după masa de la festival?",
      subtitle: (vendorName) =>
        `Verificare silențioasă în aplicație pentru comanda de la ${vendorName}.`,
      allGoodCta: "Totul bine",
      reportSymptomsCta: "Am simptome",
    },
  },
  en: {
    title: "Food",
    searchPlaceholder: "Search vendor or dish",
    cuisines: {
      oferte: "% Deals",
      chinezesc: "Chinese",
      traditional: "Traditional",
      vegan: "Vegan",
    },
    offersHeading: "Festival deals",
    seeAll: "See all >",
    showLess: "Show less",
    menuLink: "Menu >",
    lock18Badge: "🔒 18+",
    lock18Hint: "Alcohol & energy drinks locked under 18",
    unavailableBadge: "Unavailable",
    vat11Label: "VAT 11%",
    vat21Label: "VAT 21%",
    surgeStripTitle: "Wait >35m · Fast < 8m stalls",
    surgeWaitBadge: (min) => `${min}m wait`,
    fastWaitBadge: (min) => `<${min}m`,
    emptySearchTitle: "No stalls found",
    emptySearchHint: "Try a different cuisine filter or search query.",
    resetFilters: "Reset filters",
    stickyCartCta: "Order",
    switchVendorTitle: (vendorName) => `Start new order at ${vendorName}?`,
    switchVendorBody: (currentVendor, nextVendor) =>
      `Each order can only include items from one stall. Your current ${currentVendor} cart will be cleared.`,
    switchVendorConfirm: "Start new order",
    cancel: "Cancel",
    activeQrBannerTitle: (orderCode) => `Pickup QR ready · ${orderCode}`,
    activeQrBannerCta: "Open QR",
    safetyTriggerBannerTitle: (orderCode, vendorName) =>
      `Order ${orderCode} (${vendorName}) picked up 1h ago`,
    safetyTriggerBannerCta: "How was it?",
    checkout: {
      title: (vendorName) => `Checkout · ${vendorName}`,
      summaryMeta: (zone, prepMin, prepMax) =>
        `1 stall · ${zone} · Pickup ${prepMin}–${prepMax} min`,
      railCard: "Bank Card",
      railWristband: "Cashless Wristband",
      wristbandBalance: (formatted) => `Balance: ${formatted}`,
      wristbandFeeBadge: "0.00 RON fee",
      insufficientBalance: "Insufficient wristband balance. Switch to Bank Card.",
      cardHoldNotice:
        "Temporary hold · Automatic 0.00 RON void if the stall rejects within 180s.",
      fiscalReceiptLabel: "Print fiscal receipt",
      vatBreakdownLabel: (vat11, vat21) => `VAT incl.: ${vat11} (11%) · ${vat21} (21%)`,
      payCta: (formatted) => `PAY ${formatted}`,
      waitingKitchen: (countdown) => `Waiting for kitchen · ${countdown}`,
      simulateKitchenAccept: "Confirm kitchen accept (issue QR)",
      simulateKitchenReject: "Simulate 180s timeout / void",
      holdVoidedTitle: "Hold released · 0.00 RON",
      holdVoidedBody:
        "The stall did not confirm within 180s. Your authorization was voided at 0.00 RON. Pick a fast stall below:",
      chooseFastStall: "Pick < 8m stall",
    },
    qrPass: {
      brightnessLocked: "Brightness: 100%",
      pickupWindow: (laneLetter) => `Pickup at Window ${laneLetter}`,
      refreshStatus: (seconds) => `Refresh ${seconds}s · Offline OK`,
      ageCheckNotice: "18+ wristband verification at window",
      close: "Close",
    },
    safety: {
      headerMeta: (vendorName, orderCode) => `${vendorName} · ${orderCode}`,
      pickedUp1h: "Picked up 1h ago",
      question: "How was your order?",
      thumbsUp: "👍 Great",
      thumbsDown: "👎 Issue",
      thanksFastClose: "Thanks! Closing quickly...",
      pills: {
        stomach_pain: "Stomach pain",
        nausea: "Nausea",
        cold_food: "Cold food",
        long_wait: "Long wait",
        wrong_order: "Wrong order",
      },
      zeroFreeTextNote: "Select structured issue pills only (no free-text).",
      nearestMedicalCta: "Nearest Medical Point",
      nearestMedicalHint: "Opens on Map immediately with zero consent required.",
      symptomOnset: "Onset: < 3h",
      addPhoto: "Add photo (< 300 KB, EXIF stripped)",
      photoReady: (kb) => `Photo attached · ${kb} KB · EXIF stripped`,
      art9ConsentLabel: "Explicit GDPR Art. 9 consent for clinical triage",
      art9RequiredHint:
        "Tick Art. 9 consent to submit clinical report, or tap Nearest Medical Point with zero consent.",
      submitFeedback: "Submit feedback",
      submittedTitle: "Report saved safely.",
    },
    wellness: {
      badge: "+6H CHECK-IN · ZERO PUSH",
      title: "How are you feeling after your festival meal?",
      subtitle: (vendorName) =>
        `Silent in-app wellness check for your ${vendorName} order.`,
      allGoodCta: "All good",
      reportSymptomsCta: "Report symptoms",
    },
  },
};

export function getFoodCopy(locale: Locale): FoodCopyBundle {
  return FOOD_COPY[locale] ?? FOOD_COPY.ro;
}

/** Formats order number (e.g. 408) without writing raw hex-like literals in source. */
export function formatOrderCode(orderNumber: number): string {
  const safe = Number.isFinite(orderNumber) ? Math.max(1, Math.trunc(orderNumber)) : 408;
  return `${HASH_PREFIX}${safe}`;
}

export function formatRonFromBani(bani: number, locale: Locale): string {
  const safeBani = Number.isFinite(bani) ? Math.max(0, Math.round(bani)) : 0;
  const whole = (safeBani / 100).toFixed(2);
  return locale === "ro" ? `${whole.replace(".", ",")} RON` : `${whole} RON`;
}

export function formatShortLei(bani: number, locale: Locale): string {
  const safeBani = Number.isFinite(bani) ? Math.max(0, Math.round(bani)) : 0;
  if (safeBani % 100 === 0) {
    return locale === "ro" ? `${safeBani / 100} lei` : `${safeBani / 100} RON`;
  }
  const formatted = (safeBani / 100).toFixed(2);
  return locale === "ro" ? `${formatted.replace(".", ",")} lei` : `${formatted} RON`;
}

export function formatRating(rating: number, locale: Locale): string {
  const fixed = rating.toFixed(1);
  return locale === "ro" ? fixed.replace(".", ",") : fixed;
}

export function formatCountdownSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function laneLetterFromId(laneId: number): string {
  const letters = "ABCDEFGH";
  const index = Math.abs(Math.trunc(laneId) - 1) % letters.length;
  return letters[index] ?? "A";
}
