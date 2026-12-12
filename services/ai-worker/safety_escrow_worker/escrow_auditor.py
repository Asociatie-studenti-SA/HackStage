"""Brand Partner Vision competitor-exclusion, T+24/48/72h SHA-256 escrow, and Art. 114 tax auditor.

Implements docs/SPEC.md Section 11.1 & 11.2 and Architecture 03 Section 3:
  - Brand Partner Vision guard: blocks rival competitor logos/brands from
    ``competitor_exclusions`` (Gemini Vision / OCR with offline sandbox).
  - OUG 18/2026 anti-greenwashing gate: blocks unsubstantiated environmental
    claims unless verified substantiation is supplied.
  - EU DSA Art. 28 (double-blind ``18_PLUS_VERIFIED``), DSA Art. 30
    (``sponsor_cui_vat``), Legea 148/2000 (alcohol age lock), CNA 116/2026
    (>=100k creator notice), and TIER_A_BRAND_AD / Voice-Only audio lock.
  - Legea 363/2007 T+0h / T+24h / T+48h / T+72h SHA-256 ``#publicitate``
    persistence auditor (freezing escrow if ``#publicitate`` disappears,
    post is deleted, or disclosure hash drifts).
  - Romanian Fiscal Code Art. 114 10% withholding tax for non-PFA/SRL
    individuals vs 0% B2B invoice for PFA/SRL, and 0-RON-fee Cashless
    Wristband Cloud Pocket / VIP Festival Perks.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import urllib.error
import urllib.request
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Literal

EntityType = Literal["INDIVIDUAL", "PFA", "SRL"]
PayoutRail = Literal["STRIPE_CONNECT_EXPRESS", "BT_IBAN", "WRISTBAND_POCKET", "VIP_PERKS"]
EscrowStatus = Literal[
    "BLOCKED_COMPLIANCE",
    "LOCKED_IN_PROGRESS",
    "RELEASED",
    "FROZEN_CHECKPOINT_FAILED",
]

REQUIRED_CHECKPOINT_HOURS: tuple[int, ...] = (0, 24, 48, 72)
REQUIRED_DISCLOSURE_HASHTAG = "#publicitate"
ALLOWED_AD_AUDIO_TIERS: frozenset[str] = frozenset(
    {"TIER_A_BRAND_AD", "ORIGINAL_MIC_VOICE_ONLY", "VOICE_ONLY"}
)

ART_114_TAX_RATE_BPS = 1000  # 10.00%
CNA_FOLLOWER_THRESHOLD = 100_000
DEFAULT_GEMINI_VISION_MODEL = "gemini-2.5-flash"
HTTP_TIMEOUT_SEC = 8.0

# Diacritic folding without embedding literal Turkish cedilla glyphs in source.
_FOLD_MAP: dict[int, str] = {
    ord("ă"): "a",
    ord("â"): "a",
    ord("î"): "i",
    0x0219: "s",  # ș
    0x021B: "t",  # ț
    0x015F: "s",  # Turkish s-cedilla (normalized defensively on external inputs)
    0x0163: "t",  # Turkish t-cedilla (normalized defensively on external inputs)
}

_HASHTAG_RE = re.compile(r"#[\w]+", re.UNICODE)

_GREENWASHING_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("100% eco", re.compile(r"\b100%\s*eco\b", re.IGNORECASE)),
    ("eco-friendly", re.compile(r"\beco[\s-]?friendly\b", re.IGNORECASE)),
    ("climate neutral", re.compile(r"\bclimate[\s-]?neutral\b", re.IGNORECASE)),
    ("carbon neutral", re.compile(r"\bcarbon[\s-]?neutral\b", re.IGNORECASE)),
    ("net zero", re.compile(r"\bnet[\s-]?zero\b", re.IGNORECASE)),
    ("zero emissions", re.compile(r"\bzero\s+(?:emisii|emissions)\b", re.IGNORECASE)),
    ("prietenos cu mediul", re.compile(r"\bprietenos\s+cu\s+mediul\b", re.IGNORECASE)),
    ("neutru climatic", re.compile(r"\bneutru\s+climatic\b", re.IGNORECASE)),
    (
        "fara impact asupra mediului",
        re.compile(r"\bfara\s+impact\s+asupra\s+mediului\b", re.IGNORECASE),
    ),
    ("100% sustenabil", re.compile(r"\b100%\s*(?:sustenabil|sustainable)\b", re.IGNORECASE)),
    (
        "100% biodegradabil",
        re.compile(r"\b100%\s*(?:biodegradabil|biodegradable)\b", re.IGNORECASE),
    ),
    ("100% verde", re.compile(r"\b100%\s*(?:verde|green)\b", re.IGNORECASE)),
)


@dataclass(frozen=True)
class HttpRequest:
    """Transport-agnostic HTTP request used by Gemini Vision and tests."""

    method: str
    url: str
    headers: Mapping[str, str]
    body: bytes | None = None
    timeout: float = HTTP_TIMEOUT_SEC


Transport = Callable[[HttpRequest], Any]


def urllib_transport(request: HttpRequest) -> Any:
    """Minimal standard-library JSON HTTP transport."""
    req = urllib.request.Request(
        request.url,
        data=request.body,
        headers=dict(request.headers),
        method=request.method,
    )
    try:
        with urllib.request.urlopen(req, timeout=request.timeout) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Escrow auditor transport failed for {request.url.split('?', 1)[0]}: {exc}") from exc


@dataclass(frozen=True)
class BrandCampaignSpec:
    """Brand Partner campaign specification & commercial compliance guardrails."""

    campaign_id: str
    brand_name: str
    platform: str
    sponsor_cui_vat: str
    required_hashtags: tuple[str, ...] = (REQUIRED_DISCLOSURE_HASHTAG,)
    competitor_exclusions: tuple[str, ...] = ()
    is_alcohol_campaign: bool = False
    targets_minors: bool = False
    payout_rate_eur_cents: int = 2000
    payout_per_views: int = 10_000
    max_payout_bani: int | None = None
    require_native_paid_partnership: bool = True


@dataclass(frozen=True)
class CreatorAuditProfile:
    """Creator verification & Romanian tax regime profile."""

    creator_id: str
    handle: str
    age_tier: str
    followers: int
    entity_type: EntityType = "INDIVIDUAL"
    payout_rail: PayoutRail = "BT_IBAN"
    cna_116_acknowledged: bool = False


@dataclass(frozen=True)
class VisionAuditInput:
    """Frame/OCR/logo signals extracted from claimed campaign deliverable."""

    deliverable_id: str
    detected_logos: tuple[str, ...] = ()
    ocr_texts: tuple[str, ...] = ()
    transcript_text: str = ""
    frame_labels: tuple[str, ...] = ()
    image_urls: tuple[str, ...] = ()


@dataclass(frozen=True)
class VisionAuditResult:
    """Outcome of competitor-exclusion & greenwashing visual/OCR screening."""

    passed: bool
    blocked_competitors: tuple[str, ...]
    greenwashing_matches: tuple[str, ...]
    reasons: tuple[str, ...]
    provider: str


@dataclass(frozen=True)
class PostCheckpointSnapshot:
    """Observed deliverable state at T+0h, T+24h, T+48h, or T+72h."""

    checkpoint_hours: int
    post_exists: bool
    caption: str
    hashtags: tuple[str, ...] = ()
    native_disclosure_ok: bool = True
    views: int = 0
    likes: int = 0
    checked_at_utc: datetime | None = None
    ocr_texts: tuple[str, ...] = ()
    transcript_text: str = ""
    green_claim_substantiated: bool = False


@dataclass(frozen=True)
class CheckpointAuditRecord:
    """Cryptographic persistence record for a single T+0/24/48/72h poll."""

    checkpoint_hours: int
    passed: bool
    has_publicitate: bool
    native_disclosure_ok: bool
    post_exists: bool
    snapshot_sha256: str
    baseline_sha256: str
    hash_matches_baseline: bool
    failure_reasons: tuple[str, ...]
    checked_at_utc: datetime


@dataclass(frozen=True)
class TaxBreakdown:
    """Romanian Fiscal Code Art. 114 / B2B / Wristband settlement breakdown."""

    entity_type: EntityType
    payout_rail: PayoutRail
    gross_bani: int
    withholding_tax_rate_bps: int
    withholding_tax_bani: int
    platform_fee_bani: int
    net_payout_bani: int
    tax_law_reference: str
    settlement_mode: str


@dataclass(frozen=True)
class EscrowAuditResult:
    """Complete escrow audit verdict and payout authorization."""

    deliverable_id: str
    campaign_id: str
    creator_id: str
    escrow_status: EscrowStatus
    payout_eligible: bool
    t0_passed: bool
    vision_result: VisionAuditResult
    checkpoints: tuple[CheckpointAuditRecord, ...]
    baseline_sha256: str | None
    tax_breakdown: TaxBreakdown | None
    failure_reasons: tuple[str, ...]
    cna_116_notice_required: bool
    audited_at_utc: datetime


def _fold_text(value: str) -> str:
    return value.lower().translate(_FOLD_MAP)


def extract_normalized_hashtags(caption: str, explicit_hashtags: Sequence[str] = ()) -> tuple[str, ...]:
    """Return sorted unique lowercase hashtags from caption and metadata."""
    tags: set[str] = set()
    for match in _HASHTAG_RE.findall(caption):
        tags.add(_fold_text(match))
    for tag in explicit_hashtags:
        cleaned = tag.strip()
        if not cleaned:
            continue
        if not cleaned.startswith("#"):
            cleaned = f"#{cleaned}"
        tags.add(_fold_text(cleaned))
    return tuple(sorted(tags))


def compute_disclosure_sha256(
    deliverable_id: str,
    platform: str,
    caption: str,
    hashtags: Sequence[str],
    native_disclosure_ok: bool,
) -> str:
    """Compute canonical SHA-256 snapshot of commercial disclosure state."""
    normalized_caption = " ".join(_fold_text(caption).split())
    normalized_tags = extract_normalized_hashtags(caption, hashtags)
    canonical = {
        "deliverable_id": deliverable_id,
        "platform": platform.strip().lower(),
        "normalized_caption": normalized_caption,
        "hashtags": list(normalized_tags),
        "native_disclosure_ok": bool(native_disclosure_ok),
    }
    encoded = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def detect_competitor_logos(
    competitor_exclusions: Iterable[str],
    *,
    detected_logos: Sequence[str] = (),
    ocr_texts: Sequence[str] = (),
    transcript_text: str = "",
    frame_labels: Sequence[str] = (),
) -> tuple[str, ...]:
    """Match rival brand logos, OCR frames, and transcripts against exclusions."""
    folded_logos = [_fold_text(logo.strip()) for logo in detected_logos if logo.strip()]
    haystack = "\n".join(
        _fold_text(text)
        for text in (*detected_logos, *ocr_texts, *frame_labels, transcript_text)
        if text and text.strip()
    )
    matched: list[str] = []
    for competitor in competitor_exclusions:
        raw_name = competitor.strip()
        if not raw_name:
            continue
        folded = _fold_text(raw_name)
        pattern = re.compile(rf"(?<!\w){re.escape(folded)}(?!\w)")
        logo_hit = any(logo == folded or bool(pattern.search(logo)) for logo in folded_logos)
        text_hit = bool(haystack and pattern.search(haystack))
        if logo_hit or text_hit:
            matched.append(raw_name)
    return tuple(dict.fromkeys(matched))


def detect_greenwashing_claims(
    texts: Sequence[str],
    *,
    substantiated: bool = False,
) -> tuple[str, ...]:
    """Detect unsubstantiated environmental claims barred by OUG 18/2026."""
    if substantiated:
        return ()
    combined = "\n".join(_fold_text(t) for t in texts if t and t.strip())
    if not combined:
        return ()
    hits: list[str] = []
    for label, pattern in _GREENWASHING_PATTERNS:
        if pattern.search(combined):
            hits.append(label)
    return tuple(hits)


def compute_views_payout_bani(
    views: int,
    payout_rate_eur_cents: int,
    *,
    payout_per_views: int = 10_000,
    eur_to_ron_rate_bps: int = 49_750,
    max_payout_bani: int | None = None,
) -> int:
    """Compute gross payout in integer RON bani from views and campaign EUR rate."""
    if views < 0:
        raise ValueError("views must be non-negative")
    if payout_rate_eur_cents < 0 or payout_per_views <= 0 or eur_to_ron_rate_bps <= 0:
        raise ValueError("Invalid payout conversion parameters")
    eur_cents = (views * payout_rate_eur_cents) // payout_per_views
    # 1 EUR cent = 0.01 EUR; eur_to_ron_rate_bps / 10000 gives RON/EUR, * 100 bani/RON.
    gross_bani = (eur_cents * eur_to_ron_rate_bps) // 10_000
    if max_payout_bani is not None:
        gross_bani = min(gross_bani, max_payout_bani)
    return max(0, gross_bani)


def compute_art_114_tax(
    gross_bani: int,
    entity_type: EntityType,
    payout_rail: PayoutRail = "BT_IBAN",
) -> TaxBreakdown:
    """Compute Romanian Fiscal Code Art. 114 10% withholding vs PFA/SRL B2B."""
    if gross_bani < 0:
        raise ValueError("gross_bani must be non-negative")

    if entity_type in ("PFA", "SRL"):
        return TaxBreakdown(
            entity_type=entity_type,
            payout_rail=payout_rail,
            gross_bani=gross_bani,
            withholding_tax_rate_bps=0,
            withholding_tax_bani=0,
            platform_fee_bani=0,
            net_payout_bani=gross_bani,
            tax_law_reference="B2B_INVOICE_NO_WITHHOLDING",
            settlement_mode="B2B_INVOICE",
        )

    if entity_type != "INDIVIDUAL":
        raise ValueError(f"Unsupported entity_type: {entity_type}")

    if payout_rail == "VIP_PERKS":
        return TaxBreakdown(
            entity_type=entity_type,
            payout_rail=payout_rail,
            gross_bani=gross_bani,
            withholding_tax_rate_bps=0,
            withholding_tax_bani=0,
            platform_fee_bani=0,
            net_payout_bani=gross_bani,
            tax_law_reference="VIP_FESTIVAL_PERK_0_FEE",
            settlement_mode="VIP_FESTIVAL_PERKS",
        )

    tax_bani = (gross_bani * ART_114_TAX_RATE_BPS + 5_000) // 10_000
    net_bani = gross_bani - tax_bani
    settlement_mode = (
        "WRISTBAND_CLOUD_POCKET" if payout_rail == "WRISTBAND_POCKET" else "CASH_PAYOUT_NET_OF_TAX"
    )
    return TaxBreakdown(
        entity_type=entity_type,
        payout_rail=payout_rail,
        gross_bani=gross_bani,
        withholding_tax_rate_bps=ART_114_TAX_RATE_BPS,
        withholding_tax_bani=tax_bani,
        platform_fee_bani=0,
        net_payout_bani=net_bani,
        tax_law_reference="RO_FISCAL_CODE_ART_114_10PCT",
        settlement_mode=settlement_mode,
    )


class EscrowAuditor:
    """Audits Brand Partner Vision exclusions, T+24/48/72h SHA-256 persistence, and payouts."""

    def __init__(
        self,
        *,
        gemini_api_key: str | None = None,
        vision_model: str = DEFAULT_GEMINI_VISION_MODEL,
        transport: Transport | None = None,
    ) -> None:
        self._api_key = (
            gemini_api_key
            if gemini_api_key is not None
            else os.environ.get("GEMINI_API_KEY", "").strip()
        )
        self._vision_model = vision_model
        self._transport = transport or urllib_transport

    def audit_vision(
        self,
        campaign: BrandCampaignSpec,
        vision_input: VisionAuditInput,
        *,
        caption: str = "",
        green_claim_substantiated: bool = False,
    ) -> VisionAuditResult:
        """Screen video frames/OCR/transcript for rival logos and greenwashing."""
        detected_logos = list(vision_input.detected_logos)
        ocr_texts = list(vision_input.ocr_texts)
        provider = "sandbox_deterministic"

        if self._api_key and vision_input.image_urls:
            remote_logos, remote_ocr = self._call_gemini_vision_safely(campaign, vision_input)
            if remote_logos is not None:
                detected_logos.extend(remote_logos)
                ocr_texts.extend(remote_ocr)
                provider = f"gemini_vision:{self._vision_model}"

        competitors = detect_competitor_logos(
            campaign.competitor_exclusions,
            detected_logos=detected_logos,
            ocr_texts=ocr_texts,
            transcript_text=vision_input.transcript_text,
            frame_labels=vision_input.frame_labels,
        )
        greenwashing = detect_greenwashing_claims(
            (caption, *ocr_texts, vision_input.transcript_text),
            substantiated=green_claim_substantiated,
        )

        reasons: list[str] = []
        for competitor in competitors:
            reasons.append(f"COMPETITOR_LOGO_DETECTED:{competitor}")
        for claim in greenwashing:
            reasons.append(f"GREENWASHING_OUG_18_2026:{claim}")

        return VisionAuditResult(
            passed=not reasons,
            blocked_competitors=competitors,
            greenwashing_matches=greenwashing,
            reasons=tuple(reasons),
            provider=provider,
        )

    def _call_gemini_vision_safely(
        self,
        campaign: BrandCampaignSpec,
        vision_input: VisionAuditInput,
    ) -> tuple[list[str] | None, list[str]]:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self._vision_model}:generateContent"
        )
        prompt = (
            "Inspect these campaign keyframes and return JSON "
            '{"detected_logos": [...], "ocr_texts": [...]} checking for '
            f"competitors: {list(campaign.competitor_exclusions)} and image_urls: "
            f"{list(vision_input.image_urls)}."
        )
        body = json.dumps({"contents": [{"parts": [{"text": prompt}]}]}).encode("utf-8")
        req = HttpRequest(
            method="POST",
            url=url,
            headers={"Content-Type": "application/json", "x-goog-api-key": self._api_key},
            body=body,
        )
        try:
            response = self._transport(req)
            candidates = response.get("candidates", []) if isinstance(response, Mapping) else []
            text = candidates[0]["content"]["parts"][0]["text"]
            parsed = json.loads(text)
            logos = [str(x) for x in parsed.get("detected_logos", [])]
            ocr = [str(x) for x in parsed.get("ocr_texts", [])]
            return logos, ocr
        except Exception:
            return None, []

    def audit_checkpoint(
        self,
        campaign: BrandCampaignSpec,
        baseline_sha256: str,
        deliverable_id: str,
        snapshot: PostCheckpointSnapshot,
        *,
        green_claim_substantiated: bool = False,
        now: datetime | None = None,
    ) -> CheckpointAuditRecord:
        """Audit T+0/24/48/72h persistence, #publicitate tag, and SHA-256 integrity."""
        checked_at = snapshot.checked_at_utc or now or datetime.now(timezone.utc)
        hours = snapshot.checkpoint_hours
        if hours not in REQUIRED_CHECKPOINT_HOURS:
            raise ValueError(f"Unsupported checkpoint hour: {hours}")

        tags = extract_normalized_hashtags(snapshot.caption, snapshot.hashtags)
        has_publicitate = REQUIRED_DISCLOSURE_HASHTAG in tags
        native_ok = (
            snapshot.native_disclosure_ok
            if campaign.require_native_paid_partnership
            else True
        )
        snapshot_sha = compute_disclosure_sha256(
            deliverable_id,
            campaign.platform,
            snapshot.caption,
            snapshot.hashtags,
            snapshot.native_disclosure_ok,
        )
        effective_baseline = baseline_sha256 or snapshot_sha
        hash_matches = snapshot_sha == effective_baseline

        reasons: list[str] = []
        if not snapshot.post_exists:
            reasons.append(f"POST_DELETED_AT_T{hours}")
        if not has_publicitate:
            reasons.append(f"MISSING_PUBLICITATE_AT_T{hours}")
        for req_tag in campaign.required_hashtags:
            norm_req = _fold_text(req_tag if req_tag.startswith("#") else f"#{req_tag}")
            if norm_req not in tags:
                reasons.append(f"MISSING_REQUIRED_TAG_{norm_req}_AT_T{hours}")
        if not native_ok:
            reasons.append(f"MISSING_NATIVE_PAID_DISCLOSURE_AT_T{hours}")
        if not hash_matches:
            reasons.append(f"DISCLOSURE_SHA256_DRIFT_AT_T{hours}")

        greenwashing = detect_greenwashing_claims(
            (snapshot.caption, *snapshot.ocr_texts, snapshot.transcript_text),
            substantiated=green_claim_substantiated or snapshot.green_claim_substantiated,
        )
        for claim in greenwashing:
            reasons.append(f"GREENWASHING_OUG_18_2026_AT_T{hours}:{claim}")

        return CheckpointAuditRecord(
            checkpoint_hours=hours,
            passed=not reasons,
            has_publicitate=has_publicitate,
            native_disclosure_ok=native_ok,
            post_exists=snapshot.post_exists,
            snapshot_sha256=snapshot_sha,
            baseline_sha256=effective_baseline,
            hash_matches_baseline=hash_matches,
            failure_reasons=tuple(dict.fromkeys(reasons)),
            checked_at_utc=checked_at,
        )

    def audit_deliverable(
        self,
        campaign: BrandCampaignSpec,
        creator: CreatorAuditProfile,
        vision_input: VisionAuditInput,
        checkpoints: Sequence[PostCheckpointSnapshot],
        *,
        audio_tier: str = "TIER_A_BRAND_AD",
        gross_bani: int | None = None,
        eur_to_ron_rate_bps: int = 49_750,
        green_claim_substantiated: bool = False,
        now: datetime | None = None,
    ) -> EscrowAuditResult:
        """Run full commercial, Vision, T+24/48/72h persistence, and Art. 114 audit."""
        audited_at = now or datetime.now(timezone.utc)
        compliance_failures: list[str] = []

        if not campaign.sponsor_cui_vat.strip():
            compliance_failures.append("MISSING_DSA_ART_30_SPONSOR_CUI_VAT")
        if campaign.targets_minors:
            compliance_failures.append("BLOCKED_DSA_ART_28_MINOR_TARGETING")
        if creator.age_tier != "18_PLUS_VERIFIED":
            compliance_failures.append("BLOCKED_DSA_ART_28_AGE_TIER_NOT_18_PLUS")
        if campaign.is_alcohol_campaign and creator.age_tier != "18_PLUS_VERIFIED":
            compliance_failures.append("BLOCKED_LEGEA_148_2000_ALCOHOL_UNDER_18")
        if audio_tier not in ALLOWED_AD_AUDIO_TIERS:
            compliance_failures.append(f"BLOCKED_UNLICENSED_AD_AUDIO_TIER:{audio_tier}")

        cna_required = creator.followers >= CNA_FOLLOWER_THRESHOLD
        if cna_required and not creator.cna_116_acknowledged:
            compliance_failures.append("MISSING_CNA_116_2026_CREATOR_NOTICE_ACK")

        ordered_snaps = sorted(checkpoints, key=lambda s: s.checkpoint_hours)
        t0_snap = next((s for s in ordered_snaps if s.checkpoint_hours == 0), None)
        t0_caption = t0_snap.caption if t0_snap is not None else ""

        vision_result = self.audit_vision(
            campaign,
            vision_input,
            caption=t0_caption,
            green_claim_substantiated=green_claim_substantiated,
        )
        compliance_failures.extend(vision_result.reasons)

        if t0_snap is None:
            compliance_failures.append("MISSING_T0_CHECKPOINT")
            return EscrowAuditResult(
                deliverable_id=vision_input.deliverable_id,
                campaign_id=campaign.campaign_id,
                creator_id=creator.creator_id,
                escrow_status="BLOCKED_COMPLIANCE",
                payout_eligible=False,
                t0_passed=False,
                vision_result=vision_result,
                checkpoints=(),
                baseline_sha256=None,
                tax_breakdown=None,
                failure_reasons=tuple(dict.fromkeys(compliance_failures)),
                cna_116_notice_required=cna_required,
                audited_at_utc=audited_at,
            )

        baseline_sha = compute_disclosure_sha256(
            vision_input.deliverable_id,
            campaign.platform,
            t0_snap.caption,
            t0_snap.hashtags,
            t0_snap.native_disclosure_ok,
        )

        audited_checkpoints: list[CheckpointAuditRecord] = []
        seen_hours: set[int] = set()
        for snap in ordered_snaps:
            if snap.checkpoint_hours in seen_hours:
                continue
            seen_hours.add(snap.checkpoint_hours)
            audited_checkpoints.append(
                self.audit_checkpoint(
                    campaign,
                    baseline_sha,
                    vision_input.deliverable_id,
                    snap,
                    green_claim_substantiated=green_claim_substantiated,
                    now=audited_at,
                )
            )

        t0_record = audited_checkpoints[0]
        t0_passed = t0_record.passed and not compliance_failures
        all_failures = list(compliance_failures)
        for cp in audited_checkpoints:
            all_failures.extend(cp.failure_reasons)

        later_failures = [
            cp for cp in audited_checkpoints if cp.checkpoint_hours in (24, 48, 72) and not cp.passed
        ]

        if compliance_failures or not t0_record.passed:
            status: EscrowStatus = "BLOCKED_COMPLIANCE"
            payout_eligible = False
        elif later_failures:
            status = "FROZEN_CHECKPOINT_FAILED"
            payout_eligible = False
        elif all(h in seen_hours for h in REQUIRED_CHECKPOINT_HOURS):
            status = "RELEASED"
            payout_eligible = True
        else:
            status = "LOCKED_IN_PROGRESS"
            payout_eligible = False

        tax_breakdown: TaxBreakdown | None = None
        if payout_eligible:
            latest_views = max((s.views for s in ordered_snaps), default=0)
            resolved_gross = (
                gross_bani
                if gross_bani is not None
                else compute_views_payout_bani(
                    latest_views,
                    campaign.payout_rate_eur_cents,
                    payout_per_views=campaign.payout_per_views,
                    eur_to_ron_rate_bps=eur_to_ron_rate_bps,
                    max_payout_bani=campaign.max_payout_bani,
                )
            )
            tax_breakdown = compute_art_114_tax(
                resolved_gross,
                creator.entity_type,
                creator.payout_rail,
            )

        return EscrowAuditResult(
            deliverable_id=vision_input.deliverable_id,
            campaign_id=campaign.campaign_id,
            creator_id=creator.creator_id,
            escrow_status=status,
            payout_eligible=payout_eligible,
            t0_passed=t0_passed,
            vision_result=vision_result,
            checkpoints=tuple(audited_checkpoints),
            baseline_sha256=baseline_sha,
            tax_breakdown=tax_breakdown,
            failure_reasons=tuple(dict.fromkeys(all_failures)),
            cna_116_notice_required=cna_required,
            audited_at_utc=audited_at,
        )
