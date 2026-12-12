/**
 * Tier 5 `+1h` / `+6h` Food Safety Funnel & 3-Signal Outbreak Engine (docs/SPEC.md Section 10.2).
 *
 * Parity with `services/ai-worker/safety_escrow_worker/outbreak_detector.py`:
 *   - Structured 5-pill `+1h` feedback (zero free-text) + GDPR Art. 9 unchecked-by-default consent
 *     + Zero-Consent "Cel mai apropiat Punct Medical" CTA.
 *   - Anti-sabotage: strictly 1 report per `QR_SCANNED_COMPLETED` order + `COUNT(DISTINCT user_id)`.
 *   - Signal A (Dynamic Exact Binomial): 0.5% normal vs 1.0% >=35C heatwave / high-alcohol baseline.
 *   - Signal B (Poisson CUSUM): detects slow-burn fridge degradation across sliding windows.
 *   - Signal C (2x2 Fisher's Exact Co-Exposure): isolates implicated SKU via exact hypergeometric p-value & RR.
 *   - Sabotage-safe Ops halt confirmation & <= 4.0 C fridge-probe clearance.
 */

import type { I18nCopy } from "./vatAndLegal.ts";

export const SAFETY_ISSUE_TAG_IDS = [
  "stomach_pain",
  "nausea",
  "cold_food",
  "long_wait",
  "wrong_order",
] as const;
export type SafetyIssueTag = (typeof SAFETY_ISSUE_TAG_IDS)[number];

export const MEDICAL_ISSUE_TAG_SET: ReadonlySet<SafetyIssueTag> = new Set([
  "stomach_pain",
  "nausea",
]);

export interface SafetyIssuePill {
  readonly id: SafetyIssueTag;
  readonly labelI18n: I18nCopy;
  readonly isMedical: boolean;
}

export const SAFETY_ISSUE_PILLS: readonly SafetyIssuePill[] = Object.freeze([
  { id: "stomach_pain", labelI18n: { ro: "Dureri de stomac", en: "Stomach pain" }, isMedical: true },
  { id: "nausea", labelI18n: { ro: "Greață", en: "Nausea" }, isMedical: true },
  { id: "cold_food", labelI18n: { ro: "Mâncare rece", en: "Cold food" }, isMedical: false },
  { id: "long_wait", labelI18n: { ro: "Așteptare lungă", en: "Long wait" }, isMedical: false },
  { id: "wrong_order", labelI18n: { ro: "Comandă greșită", en: "Wrong order" }, isMedical: false },
]);

export const MAX_SAFETY_PHOTO_BYTES = 300 * 1024; // < 300 KB EXIF-stripped
export const BASELINE_ILLNESS_RATE_NORMAL = 0.005;
export const BASELINE_ILLNESS_RATE_HEATWAVE = 0.01;
export const HEATWAVE_TEMP_THRESHOLD_C = 35.0;

export const BINOMIAL_AMBER_P_THRESHOLD = 0.003;
export const BINOMIAL_RED_P_THRESHOLD = 0.0005;
export const BINOMIAL_MIN_CASES = 3;

export const CUSUM_AMBER_THRESHOLD = 3.0;
export const CUSUM_RED_THRESHOLD = 4.5;
export const CUSUM_OUT_OF_CONTROL_MULTIPLIER = 4.0;
export const CUSUM_MIN_EXPECTED_RATE = 0.1;

export const FISHER_AMBER_P_THRESHOLD = 0.01;
export const FISHER_RED_P_THRESHOLD = 0.001;
export const FISHER_MIN_EXPOSED_CASES = 3;
export const FISHER_MIN_RELATIVE_RISK = 2.0;

export const FRIDGE_CLEARANCE_MAX_TEMP_C = 4.0;

export type OutbreakSeverity = "NONE" | "AMBER" | "RED";
export type OutbreakAlertState =
  | "NO_ALERT"
  | "PENDING_OPS_CONFIRMATION"
  | "HALTED_PENDING_PROBE"
  | "CLEARED";

export interface CompletedFoodOrder {
  readonly orderId: string;
  readonly userId: string;
  readonly vendorId: string;
  readonly skuIds: readonly string[];
  readonly status: string;
}

export interface RawSafetyReport {
  readonly reportId: string;
  readonly orderId: string;
  readonly userId: string;
  readonly vendorId: string;
  readonly issueTags: readonly string[];
  readonly medicalConsent?: boolean;
  readonly photoBytes?: number;
  readonly photoExifStripped?: boolean;
}

export interface SafetyReportIngestionResult {
  readonly acceptedReports: readonly RawSafetyReport[];
  readonly rejectedReasons: ReadonlyMap<string, string>;
  readonly distinctMedicalReportersByVendor: ReadonlyMap<string, number>;
}

export interface BinomialSignalResult {
  readonly vendorId: string;
  readonly observedCases: number;
  readonly totalOrders: number;
  readonly baselineRate: number;
  readonly heatwaveAdjusted: boolean;
  readonly pValue: number;
  readonly severity: OutbreakSeverity;
  readonly triggered: boolean;
}

export interface CusumWindowInput {
  readonly windowId: string;
  readonly ordersCount: number;
  readonly casesCount: number;
}

export interface CusumSignalResult {
  readonly vendorId: string;
  readonly finalCusum: number;
  readonly maxCusum: number;
  readonly totalCases: number;
  readonly totalOrders: number;
  readonly cusumTrace: readonly number[];
  readonly severity: OutbreakSeverity;
  readonly triggered: boolean;
}

export interface FisherCoExposureResult {
  readonly vendorId: string;
  readonly skuId: string;
  readonly exposedIll: number;
  readonly exposedWell: number;
  readonly unexposedIll: number;
  readonly unexposedWell: number;
  readonly attackRateExposed: number;
  readonly attackRateUnexposed: number;
  readonly relativeRisk: number | null;
  readonly oddsRatio: number | null;
  readonly pValue: number;
  readonly severity: OutbreakSeverity;
  readonly implicated: boolean;
}

export interface StallOutbreakAlertState {
  readonly vendorId: string;
  readonly distinctReporters: number;
  readonly completedOrders: number;
  readonly signalA: BinomialSignalResult;
  readonly signalB: CusumSignalResult;
  readonly signalCFisher: readonly FisherCoExposureResult[];
  readonly signalsFiring: number;
  readonly severity: OutbreakSeverity;
  readonly state: OutbreakAlertState;
  readonly opsConfirmationRequired: boolean;
  readonly stallHalted: boolean;
  readonly haltedBy: string | null;
  readonly fridgeCleared: boolean;
  readonly clearanceProbeTempC: number | null;
  readonly clearancePhotoUrl: string | null;
}

// ---------------------------------------------------------------------------
// Funnel & Anti-Sabotage Ingestion
// ---------------------------------------------------------------------------

export function isMedicalSymptomSelection(issueTags: readonly string[]): boolean {
  return issueTags.some((tag) => MEDICAL_ISSUE_TAG_SET.has(tag as SafetyIssueTag));
}

export function buildMedicalFunnelPrompt(issueTags: readonly string[]): {
  readonly medicalCtaShown: boolean;
  readonly defaultMedicalConsent: false;
  readonly ctaI18n: I18nCopy | null;
} {
  const medical = isMedicalSymptomSelection(issueTags);
  return {
    medicalCtaShown: medical,
    defaultMedicalConsent: false, // GDPR Art. 9 unchecked by default
    ctaI18n: medical
      ? {
          ro: "Mergi la cel mai apropiat Punct Medical",
          en: "Go to the nearest Medical Point",
        }
      : null,
  };
}

/**
 * Enforces anti-sabotage ingestion:
 *   - Strictly 1 report per `QR_SCANNED_COMPLETED` order
 *   - Reporter must own the order
 *   - Only the 5 structured issue pills (zero free-text)
 *   - Deduplicates medical reporters by `COUNT(DISTINCT user_id)` per vendor
 */
export function ingestSafetyReportsAntiSabotage(
  orders: readonly CompletedFoodOrder[],
  reports: readonly RawSafetyReport[],
): SafetyReportIngestionResult {
  const ordersById = new Map(orders.map((o) => [o.orderId, o]));
  const seenOrders = new Set<string>();
  const acceptedReports: RawSafetyReport[] = [];
  const rejectedReasons = new Map<string, string>();
  const medicalUsersByVendor = new Map<string, Set<string>>();

  for (const report of reports) {
    const order = ordersById.get(report.orderId);
    if (!order) {
      rejectedReasons.set(report.reportId, "ORDER_NOT_FOUND");
      continue;
    }
    if (order.userId !== report.userId) {
      rejectedReasons.set(report.reportId, "NOT_ORDER_OWNER");
      continue;
    }
    if (order.status !== "QR_SCANNED_COMPLETED") {
      rejectedReasons.set(report.reportId, "ORDER_NOT_COMPLETED");
      continue;
    }
    if (seenOrders.has(order.orderId)) {
      rejectedReasons.set(report.reportId, "REPORT_ALREADY_SUBMITTED");
      continue;
    }
    if (
      report.issueTags.length === 0 ||
      report.issueTags.some((tag) => !SAFETY_ISSUE_TAG_IDS.includes(tag as SafetyIssueTag))
    ) {
      rejectedReasons.set(report.reportId, "INVALID_ISSUE_TAG");
      continue;
    }
    if (report.photoBytes !== undefined && report.photoBytes > MAX_SAFETY_PHOTO_BYTES) {
      rejectedReasons.set(report.reportId, "PHOTO_TOO_LARGE");
      continue;
    }

    seenOrders.add(order.orderId);
    acceptedReports.push(report);

    if (isMedicalSymptomSelection(report.issueTags)) {
      let users = medicalUsersByVendor.get(order.vendorId);
      if (!users) {
        users = new Set<string>();
        medicalUsersByVendor.set(order.vendorId, users);
      }
      users.add(report.userId);
    }
  }

  const distinctMedicalReportersByVendor = new Map<string, number>();
  for (const [vendorId, users] of medicalUsersByVendor) {
    distinctMedicalReportersByVendor.set(vendorId, users.size);
  }

  return { acceptedReports, rejectedReasons, distinctMedicalReportersByVendor };
}

// ---------------------------------------------------------------------------
// Math Utilities: Lanczos log-gamma for exact Binomial & Fisher tests
// ---------------------------------------------------------------------------

const LANCZOS_COEFFS: readonly number[] = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
];

function logGamma(z: number): number {
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const shifted = z - 1;
  let x = LANCZOS_COEFFS[0] ?? 1;
  for (let i = 1; i < LANCZOS_COEFFS.length; i++) {
    x += (LANCZOS_COEFFS[i] ?? 0) / (shifted + i);
  }
  const t = shifted + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(x);
}

function logFactorial(n: number): number {
  if (n <= 1) return 0;
  return logGamma(n + 1);
}

// ---------------------------------------------------------------------------
// Signal A: Dynamic Exact Binomial
// ---------------------------------------------------------------------------

export function dynamicBaselineRate(params: {
  readonly ambientTempC?: number;
  readonly highAlcoholContext?: boolean;
} = {}): number {
  const temp = params.ambientTempC ?? 22.0;
  if (temp >= HEATWAVE_TEMP_THRESHOLD_C || params.highAlcoholContext) {
    return BASELINE_ILLNESS_RATE_HEATWAVE;
  }
  return BASELINE_ILLNESS_RATE_NORMAL;
}

export function exactBinomialUpperTailP(
  observedCases: number,
  totalOrders: number,
  baselineRate: number,
): number {
  if (totalOrders < 0 || !Number.isInteger(totalOrders)) {
    throw new RangeError("totalOrders must be a non-negative integer");
  }
  if (baselineRate < 0 || baselineRate > 1) {
    throw new RangeError("baselineRate must be within [0, 1]");
  }
  if (observedCases <= 0) return 1.0;
  if (observedCases > totalOrders) return 0.0;
  if (baselineRate === 0) return 0.0;
  if (baselineRate === 1) return 1.0;

  let prob = 0;
  for (let k = observedCases; k <= totalOrders; k++) {
    const logCoeff = logFactorial(totalOrders) - logFactorial(k) - logFactorial(totalOrders - k);
    const logPmf = logCoeff + k * Math.log(baselineRate) + (totalOrders - k) * Math.log(1 - baselineRate);
    prob += Math.exp(logPmf);
  }
  return Math.min(1.0, Math.max(0.0, prob));
}

export function evaluateSignalABinomial(params: {
  readonly vendorId: string;
  readonly observedCases: number;
  readonly totalOrders: number;
  readonly ambientTempC?: number;
  readonly highAlcoholContext?: boolean;
}): BinomialSignalResult {
  const ambientTempC = params.ambientTempC ?? 22.0;
  const baselineRate = dynamicBaselineRate({
    ambientTempC,
    highAlcoholContext: params.highAlcoholContext,
  });
  const heatwaveAdjusted = baselineRate > BASELINE_ILLNESS_RATE_NORMAL;

  if (params.totalOrders <= 0 || params.observedCases <= 0) {
    return {
      vendorId: params.vendorId,
      observedCases: Math.max(0, params.observedCases),
      totalOrders: Math.max(0, params.totalOrders),
      baselineRate,
      heatwaveAdjusted,
      pValue: 1.0,
      severity: "NONE",
      triggered: false,
    };
  }

  const pValue = exactBinomialUpperTailP(params.observedCases, params.totalOrders, baselineRate);
  const observedRate = params.observedCases / params.totalOrders;
  let severity: OutbreakSeverity = "NONE";
  if (params.observedCases >= BINOMIAL_MIN_CASES && observedRate > baselineRate) {
    if (pValue <= BINOMIAL_RED_P_THRESHOLD) {
      severity = "RED";
    } else if (pValue <= BINOMIAL_AMBER_P_THRESHOLD) {
      severity = "AMBER";
    }
  }

  return {
    vendorId: params.vendorId,
    observedCases: params.observedCases,
    totalOrders: params.totalOrders,
    baselineRate,
    heatwaveAdjusted,
    pValue,
    severity,
    triggered: severity !== "NONE",
  };
}

// ---------------------------------------------------------------------------
// Signal B: Poisson CUSUM
// ---------------------------------------------------------------------------

export function evaluateSignalBCusum(params: {
  readonly vendorId: string;
  readonly windows: readonly CusumWindowInput[];
  readonly ambientTempC?: number;
  readonly highAlcoholContext?: boolean;
  readonly multiplier?: number;
}): CusumSignalResult {
  const multiplier = params.multiplier ?? CUSUM_OUT_OF_CONTROL_MULTIPLIER;
  if (multiplier <= 1.0) {
    throw new RangeError("CUSUM multiplier must exceed 1.0");
  }
  const baselineRate = dynamicBaselineRate({
    ambientTempC: params.ambientTempC,
    highAlcoholContext: params.highAlcoholContext,
  });

  let cusum = 0;
  let maxCusum = 0;
  let totalCases = 0;
  let totalOrders = 0;
  const trace: number[] = [];
  const lnMult = Math.log(multiplier);

  for (const w of params.windows) {
    const orders = Math.max(0, w.ordersCount);
    const cases = Math.max(0, w.casesCount);
    totalOrders += orders;
    totalCases += cases;

    if (orders === 0 && cases === 0) {
      trace.push(Number(cusum.toFixed(6)));
      continue;
    }

    const lambda0 = Math.max(orders * baselineRate, CUSUM_MIN_EXPECTED_RATE);
    const lambda1 = lambda0 * multiplier;
    const kRef = (lambda1 - lambda0) / lnMult;
    cusum = Math.max(0, cusum + (cases - kRef));
    if (cusum > maxCusum) {
      maxCusum = cusum;
    }
    trace.push(Number(cusum.toFixed(6)));
  }

  let severity: OutbreakSeverity = "NONE";
  if (maxCusum >= CUSUM_RED_THRESHOLD) {
    severity = "RED";
  } else if (maxCusum >= CUSUM_AMBER_THRESHOLD) {
    severity = "AMBER";
  }

  return {
    vendorId: params.vendorId,
    finalCusum: Number(cusum.toFixed(6)),
    maxCusum: Number(maxCusum.toFixed(6)),
    totalCases,
    totalOrders,
    cusumTrace: trace,
    severity,
    triggered: severity !== "NONE",
  };
}

// ---------------------------------------------------------------------------
// Signal C: 2x2 Fisher's Exact Co-Exposure
// ---------------------------------------------------------------------------

export function fisherExactRightTailP(a: number, b: number, c: number, d: number): number {
  if (Math.min(a, b, c, d) < 0) {
    throw new RangeError("2x2 contingency counts must be non-negative");
  }
  const exposedTotal = a + b;
  const unexposedTotal = c + d;
  const totalIll = a + c;
  const nTotal = exposedTotal + unexposedTotal;
  if (nTotal === 0 || exposedTotal === 0 || unexposedTotal === 0 || totalIll === 0) {
    return 1.0;
  }

  const upper = Math.min(exposedTotal, totalIll);
  if (a > upper) return 0.0;

  let prob = 0;
  for (let i = a; i <= upper; i++) {
    if (totalIll - i <= unexposedTotal) {
      const logP =
        logFactorial(exposedTotal) -
        logFactorial(i) -
        logFactorial(exposedTotal - i) +
        logFactorial(unexposedTotal) -
        logFactorial(totalIll - i) -
        logFactorial(unexposedTotal - (totalIll - i)) -
        logFactorial(nTotal) +
        logFactorial(totalIll) +
        logFactorial(nTotal - totalIll);
      prob += Math.exp(logP);
    }
  }
  return Math.min(1.0, Math.max(0.0, prob));
}

export function evaluateSignalCFisher(params: {
  readonly vendorId: string;
  readonly skuId: string;
  readonly exposedIll: number;
  readonly exposedWell: number;
  readonly unexposedIll: number;
  readonly unexposedWell: number;
}): FisherCoExposureResult {
  const exposedTotal = params.exposedIll + params.exposedWell;
  const unexposedTotal = params.unexposedIll + params.unexposedWell;
  const attackExposed = exposedTotal > 0 ? params.exposedIll / exposedTotal : 0;
  const attackUnexposed = unexposedTotal > 0 ? params.unexposedIll / unexposedTotal : 0;

  let relativeRisk: number | null;
  if (exposedTotal === 0 || unexposedTotal === 0) {
    relativeRisk = null;
  } else if (attackUnexposed === 0) {
    relativeRisk = attackExposed > 0 ? Number.POSITIVE_INFINITY : 1.0;
  } else {
    relativeRisk = Number((attackExposed / attackUnexposed).toFixed(4));
  }

  const bc = params.exposedWell * params.unexposedIll;
  let oddsRatio: number | null;
  if (bc > 0) {
    oddsRatio = Number(((params.exposedIll * params.unexposedWell) / bc).toFixed(4));
  } else if (params.exposedIll > 0 && params.unexposedWell > 0) {
    oddsRatio = Number.POSITIVE_INFINITY;
  } else {
    oddsRatio = null;
  }

  const pValue = fisherExactRightTailP(
    params.exposedIll,
    params.exposedWell,
    params.unexposedIll,
    params.unexposedWell,
  );

  const rrPasses = relativeRisk !== null && relativeRisk >= FISHER_MIN_RELATIVE_RISK;
  let severity: OutbreakSeverity = "NONE";
  if (params.exposedIll >= FISHER_MIN_EXPOSED_CASES && rrPasses) {
    if (pValue <= FISHER_RED_P_THRESHOLD) {
      severity = "RED";
    } else if (pValue <= FISHER_AMBER_P_THRESHOLD) {
      severity = "AMBER";
    }
  }

  return {
    vendorId: params.vendorId,
    skuId: params.skuId,
    exposedIll: params.exposedIll,
    exposedWell: params.exposedWell,
    unexposedIll: params.unexposedIll,
    unexposedWell: params.unexposedWell,
    attackRateExposed: Number(attackExposed.toFixed(4)),
    attackRateUnexposed: Number(attackUnexposed.toFixed(4)),
    relativeRisk,
    oddsRatio,
    pValue,
    severity,
    implicated: severity !== "NONE",
  };
}

// ---------------------------------------------------------------------------
// Unified Outbreak State Machine + 1-Tap Ops Halt & <=4C Fridge Clearance
// ---------------------------------------------------------------------------

function severityRank(s: OutbreakSeverity): number {
  if (s === "RED") return 2;
  if (s === "AMBER") return 1;
  return 0;
}

function maxSeverity(...items: OutbreakSeverity[]): OutbreakSeverity {
  let best: OutbreakSeverity = "NONE";
  for (const s of items) {
    if (severityRank(s) > severityRank(best)) best = s;
  }
  return best;
}

export function evaluateStallOutbreak(params: {
  readonly vendorId: string;
  readonly distinctReporters: number;
  readonly completedOrders: number;
  readonly windows: readonly CusumWindowInput[];
  readonly skuExposures?: readonly {
    readonly skuId: string;
    readonly exposedIll: number;
    readonly exposedWell: number;
    readonly unexposedIll: number;
    readonly unexposedWell: number;
  }[];
  readonly ambientTempC?: number;
  readonly highAlcoholContext?: boolean;
}): StallOutbreakAlertState {
  const signalA = evaluateSignalABinomial({
    vendorId: params.vendorId,
    observedCases: params.distinctReporters,
    totalOrders: params.completedOrders,
    ambientTempC: params.ambientTempC,
    highAlcoholContext: params.highAlcoholContext,
  });
  const signalB = evaluateSignalBCusum({
    vendorId: params.vendorId,
    windows: params.windows,
    ambientTempC: params.ambientTempC,
    highAlcoholContext: params.highAlcoholContext,
  });
  const signalCFisher = (params.skuExposures ?? []).map((sku) =>
    evaluateSignalCFisher({
      vendorId: params.vendorId,
      skuId: sku.skuId,
      exposedIll: sku.exposedIll,
      exposedWell: sku.exposedWell,
      unexposedIll: sku.unexposedIll,
      unexposedWell: sku.unexposedWell,
    }),
  );

  const fisherSeverity = maxSeverity(...signalCFisher.map((f) => f.severity));
  const signalsFiring =
    Number(signalA.triggered) + Number(signalB.triggered) + Number(signalCFisher.some((f) => f.implicated));
  const severity = maxSeverity(signalA.severity, signalB.severity, fisherSeverity);

  return {
    vendorId: params.vendorId,
    distinctReporters: params.distinctReporters,
    completedOrders: params.completedOrders,
    signalA,
    signalB,
    signalCFisher,
    signalsFiring,
    severity,
    state: severity === "NONE" ? "NO_ALERT" : "PENDING_OPS_CONFIRMATION",
    opsConfirmationRequired: true,
    stallHalted: false,
    haltedBy: null,
    fridgeCleared: false,
    clearanceProbeTempC: null,
    clearancePhotoUrl: null,
  };
}

/** 1-tap Ops confirmation required before halting a stall (sabotage guard). */
export function confirmStallHalt(params: {
  readonly alert: StallOutbreakAlertState;
  readonly opsUserId: string;
  readonly opsRole: "wbt_ops" | "admin" | "attendee" | "artist_manager";
}): StallOutbreakAlertState {
  if (params.opsRole !== "wbt_ops" && params.opsRole !== "admin") {
    throw new Error("FORBIDDEN_OPS_ROLE");
  }
  if (params.alert.severity === "NONE") {
    throw new Error("NO_ACTIVE_OUTBREAK_ALERT");
  }
  return {
    ...params.alert,
    stallHalted: true,
    haltedBy: params.opsUserId,
    state: "HALTED_PENDING_PROBE",
    fridgeCleared: false,
  };
}

/** Timestamped <= 4.0 C fridge-probe photo clearance reopens a halted stall. */
export function clearStallWithFridgeProbe(params: {
  readonly alert: StallOutbreakAlertState;
  readonly probeTempC: number;
  readonly photoUrl: string;
  readonly opsRole: "wbt_ops" | "admin" | "attendee" | "artist_manager";
}): StallOutbreakAlertState {
  if (params.opsRole !== "wbt_ops" && params.opsRole !== "admin") {
    throw new Error("FORBIDDEN_OPS_ROLE");
  }
  if (!Number.isFinite(params.probeTempC) || params.probeTempC > FRIDGE_CLEARANCE_MAX_TEMP_C) {
    throw new Error("PROBE_TEMP_TOO_HIGH");
  }
  if (!params.photoUrl.trim()) {
    throw new Error("PROBE_PHOTO_REQUIRED");
  }
  return {
    ...params.alert,
    stallHalted: false,
    fridgeCleared: true,
    clearanceProbeTempC: params.probeTempC,
    clearancePhotoUrl: params.photoUrl.trim(),
    state: "CLEARED",
  };
}
