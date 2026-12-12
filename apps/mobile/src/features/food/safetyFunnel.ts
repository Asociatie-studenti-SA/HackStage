import type {
  FoodOrder,
  SafetyIssueTag,
  SafetyPhotoAttachment,
  SafetyReportRequest,
  WellnessCardModel,
} from "./contracts.ts";
import { SAFETY_ISSUE_ORDER } from "./i18n.ts";
import { FOOD_GEOMETRY } from "./tokensAdapter.ts";

/** Strictly 5 structured +1h issue pills; zero free-text input exists. */
export const SAFETY_PILL_IDS: readonly SafetyIssueTag[] = SAFETY_ISSUE_ORDER;

/** Issue pills that reveal Stage 3 (Zero-Consent Medical CTA + Art. 9 checkbox). */
export const MEDICAL_TRIGGER_TAGS: ReadonlySet<SafetyIssueTag> = new Set([
  "stomach_pain",
  "nausea",
]);

/** +6h Silent In-App Wellness Card uses zero OS push notification slots. */
export const WELLNESS_PUSH_SLOTS_USED = 0 as const;

export const WELLNESS_DELAY_MS = 6 * 60 * 60 * 1000;

export interface SafetySheetState {
  readonly orderId: string;
  readonly vendorName: string;
  readonly orderNumber: number;
  readonly stage: 1 | 2 | 3;
  readonly rating: "up" | "down" | null;
  readonly selectedTags: readonly SafetyIssueTag[];
  /** GDPR Art. 9 explicit consent; ALWAYS false (unchecked) by default. */
  readonly medicalConsent: boolean;
  readonly photo: SafetyPhotoAttachment | null;
  readonly closingFast: boolean;
  readonly submitted: boolean;
  /** Enforces zero free-text fields in the +1h sheet. */
  readonly freeTextSupported: false;
}

export function createInitialSafetySheetState(
  order: Pick<FoodOrder, "order_id" | "vendor_name" | "order_number">,
): SafetySheetState {
  return {
    orderId: order.order_id,
    vendorName: order.vendor_name,
    orderNumber: order.order_number,
    stage: 1,
    rating: null,
    selectedTags: [],
    medicalConsent: false,
    photo: null,
    closingFast: false,
    submitted: false,
    freeTextSupported: false,
  };
}

/** Stage 1 👍 closes warmly in < 850 ms (600 ms target). */
export function selectThumbsUp(state: SafetySheetState): {
  readonly nextState: SafetySheetState;
  readonly closeDelayMs: number;
} {
  return {
    nextState: {
      ...state,
      rating: "up",
      closingFast: true,
    },
    closeDelayMs: FOOD_GEOMETRY.thumbsUpCloseDelayMs,
  };
}

/** Stage 1 👎 reveals Stage 2 with the 5 structured pills (zero free-text). */
export function selectThumbsDown(state: SafetySheetState): SafetySheetState {
  return {
    ...state,
    rating: "down",
    stage: hasMedicalIssueSelected(state.selectedTags) ? 3 : 2,
    closingFast: false,
  };
}

export function hasMedicalIssueSelected(tags: readonly SafetyIssueTag[]): boolean {
  return tags.some((tag) => MEDICAL_TRIGGER_TAGS.has(tag));
}

export function toggleSafetyIssueTag(
  state: SafetySheetState,
  tag: SafetyIssueTag,
): SafetySheetState {
  const exists = state.selectedTags.includes(tag);
  const nextTags = exists
    ? state.selectedTags.filter((t) => t !== tag)
    : [...state.selectedTags, tag];

  return {
    ...state,
    rating: "down",
    selectedTags: nextTags,
    stage: hasMedicalIssueSelected(nextTags) ? 3 : 2,
  };
}

export function setArt9MedicalConsent(
  state: SafetySheetState,
  checked: boolean,
): SafetySheetState {
  return {
    ...state,
    medicalConsent: Boolean(checked),
  };
}

export function validatePhotoAttachment(
  photo: SafetyPhotoAttachment,
): { readonly ok: true; readonly photo: SafetyPhotoAttachment } | { readonly ok: false; readonly reason: string } {
  if (!photo.exifStripped) {
    return { ok: false, reason: "EXIF_NOT_STRIPPED" };
  }
  if (!Number.isFinite(photo.byteSize) || photo.byteSize <= 0) {
    return { ok: false, reason: "INVALID_PHOTO_SIZE" };
  }
  if (photo.byteSize > FOOD_GEOMETRY.maxSafetyPhotoBytes) {
    return { ok: false, reason: "PHOTO_EXCEEDS_300KB" };
  }
  return { ok: true, photo };
}

export function attachValidatedPhoto(
  state: SafetySheetState,
  photo: SafetyPhotoAttachment | null,
): SafetySheetState {
  if (!photo) {
    return { ...state, photo: null };
  }
  const check = validatePhotoAttachment(photo);
  if (!check.ok) {
    return state;
  }
  return { ...state, photo: check.photo };
}

/**
 * Zero-Consent Nearest Medical Point CTA is ALWAYS available without checking
 * the GDPR Art. 9 consent box.
 */
export function canOpenNearestMedicalPoint(state: SafetySheetState): boolean {
  return state.stage === 3 || hasMedicalIssueSelected(state.selectedTags);
}

/**
 * Clinical submission when stomach_pain / nausea is selected requires explicit
 * opt-in on the unchecked-by-default GDPR Art. 9 checkbox.
 */
export function canSubmitSafetyReport(state: SafetySheetState): boolean {
  if (state.submitted || state.selectedTags.length === 0) {
    return false;
  }
  if (hasMedicalIssueSelected(state.selectedTags) && !state.medicalConsent) {
    return false;
  }
  if (state.photo && !validatePhotoAttachment(state.photo).ok) {
    return false;
  }
  return true;
}

export function buildSafetyReportPayload(state: SafetySheetState): SafetyReportRequest {
  return {
    order_id: state.orderId,
    issue_tags: state.selectedTags,
    medical_consent: state.medicalConsent,
    has_photo: Boolean(state.photo),
    photo: state.photo,
  };
}

/**
 * +6h / 10:00 AM Silent In-App Wellness Card.
 * Strictly 0 push slots used; renders in-app for completed orders >= 6h after pickup
 * (or when a morning check-in is simulated).
 */
export function resolveSilentWellnessCard(
  completedOrders: readonly FoodOrder[],
  dismissedOrderIds: ReadonlySet<string>,
  reportedOrderIds: ReadonlySet<string>,
  nowMs: number,
  forcePreview = false,
): WellnessCardModel | null {
  const candidate = completedOrders.find((order) => {
    if (order.status !== "QR_SCANNED_COMPLETED") return false;
    if (dismissedOrderIds.has(order.order_id)) return false;
    if (reportedOrderIds.has(order.order_id)) return false;
    if (forcePreview) return true;
    const refMs = order.completed_at_ms ?? order.created_at_ms;
    return nowMs - refMs >= WELLNESS_DELAY_MS;
  });

  if (!candidate) {
    return null;
  }

  return {
    visible: true,
    order_id: candidate.order_id,
    vendor_name: candidate.vendor_name,
    push_slots_used: WELLNESS_PUSH_SLOTS_USED,
  };
}
