"""PII-stripped Inspector Triage Brief generator with Gemini & offline sandbox.

Implements docs/SPEC.md Section 10.2 & Architecture 03 Section 2.D:
  - Strips all user PII (emails, phones, CNPs, IBANs, IPs, @handles, ticket
    codes, wristband UIDs, raw user IDs, EXIF, exact coordinates, and explicit
    reporter names) BEFORE any payload reaches Gemini or the Ops brief.
  - Enforces 1-tap Ops confirmation before stall halt and <= 4.0°C fridge-probe
    clearance to lift a halt.
  - Routes alerts to Festival Medics + Food-Safety Inspector + Ops.
"""

from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
import uuid
from collections import Counter
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from .outbreak_detector import (
    ALERT_RECIPIENTS,
    FRIDGE_CLEARANCE_MAX_TEMP_C,
    SafetyReportRecord,
    StallOutbreakAlert,
)

DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
HTTP_TIMEOUT_SEC = 8.0

PII_FIELD_NAMES: frozenset[str] = frozenset(
    {
        "user_id",
        "email",
        "phone",
        "phone_number",
        "full_name",
        "first_name",
        "last_name",
        "display_name",
        "handle",
        "ticket_code",
        "wristband_qr_uid",
        "cnp",
        "iban",
        "ip_address",
        "photo_exif",
        "lat",
        "lng",
    }
)

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?<!\w)(?:\+?40[\s.-]?|07\d{2}[\s.-]?)\d{3}[\s.-]?\d{3}(?!\w)|\+\d{1,3}[\s.-]?\d{6,12}")
_CNP_RE = re.compile(r"(?<!\d)[1-8]\d{12}(?!\d)")
_IBAN_RE = re.compile(r"\bRO\d{2}[A-Z]{4}[A-Z0-9]{16}\b", re.IGNORECASE)
_IP_RE = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
_HANDLE_RE = re.compile(r"(?<!\w)@[A-Za-z0-9_.-]{2,}")
_TICKET_RE = re.compile(r"\b(?:TKT|SB|WB|QR)[-_]?[A-Z0-9]{4,}\b", re.IGNORECASE)
_UUID_RE = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.IGNORECASE)

_PII_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("EMAIL", _EMAIL_RE),
    ("PHONE", _PHONE_RE),
    ("CNP", _CNP_RE),
    ("IBAN", _IBAN_RE),
    ("IP_ADDRESS", _IP_RE),
    ("HANDLE", _HANDLE_RE),
    ("TICKET_TOKEN", _TICKET_RE),
    ("UUID", _UUID_RE),
)


@dataclass(frozen=True)
class HttpRequest:
    """Transport-agnostic HTTP request used by Gemini triage client and tests."""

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
        raise RuntimeError(f"Gemini triage transport failed for {request.url.split('?', 1)[0]}: {exc}") from exc


@dataclass(frozen=True)
class SanitizedReportSummary:
    """De-identified report summary safe to pass to LLM summarization."""

    anon_ref: str
    vendor_id: str
    sku_ids: tuple[str, ...]
    issue_code: str
    symptom_tags: tuple[str, ...]
    onset_bucket: str | None
    has_photo_evidence: bool
    reported_hour_utc: str | None


@dataclass(frozen=True)
class InspectorTriageBrief:
    """PII-free Ops/Medic/Inspector outbreak triage brief."""

    brief_id: str
    alert_id: str
    vendor_id: str
    vendor_name: str
    severity: str
    state: str
    suspected_skus: tuple[str, ...]
    distinct_reporters: int
    total_completed_orders: int
    symptom_breakdown: Mapping[str, int]
    signal_summary: Mapping[str, Any]
    ops_confirmation_required: bool
    stall_halted: bool
    requires_fridge_probe_le_4c: bool
    fridge_clearance_max_temp_c: float
    recipients: tuple[str, ...]
    summary_ro: str
    summary_en: str
    recommended_actions: tuple[str, ...]
    sanitized_reports: tuple[SanitizedReportSummary, ...]
    pii_stripped: bool
    llm_provider: str
    generated_at_utc: datetime


def _token_pattern(token: str) -> re.Pattern[str]:
    return re.compile(rf"(?<!\w){re.escape(token)}(?!\w)", re.IGNORECASE)


def strip_pii_from_text(
    text: str,
    *,
    extra_pii_tokens: Iterable[str] = (),
) -> str:
    """Redact personal identifiers from arbitrary strings before LLM/brief output."""
    cleaned = text
    for token in sorted((t.strip() for t in extra_pii_tokens if t and t.strip()), key=len, reverse=True):
        cleaned = _token_pattern(token).sub("[REDACTED]", cleaned)
    for label, pattern in _PII_PATTERNS:
        cleaned = pattern.sub(f"[REDACTED_{label}]", cleaned)
    return cleaned


def assert_no_pii(
    text: str,
    *,
    extra_pii_tokens: Iterable[str] = (),
) -> None:
    """Raise ValueError if any PII pattern or explicit personal token remains."""
    for token in extra_pii_tokens:
        needle = token.strip()
        if needle and _token_pattern(needle).search(text):
            raise ValueError("PII token detected in sanitized payload")
    for label, pattern in _PII_PATTERNS:
        if pattern.search(text):
            raise ValueError(f"PII pattern ({label}) detected in sanitized payload")


def sanitize_reports_for_triage(
    reports: Sequence[SafetyReportRecord],
    *,
    extra_pii_tokens: Iterable[str] = (),
) -> tuple[SanitizedReportSummary, ...]:
    """Strip all user PII and map each report to an anonymous sequential ref."""
    sanitized: list[SanitizedReportSummary] = []
    tokens = list(extra_pii_tokens)
    for idx, report in enumerate(reports, start=1):
        if report.user_id:
            tokens.append(report.user_id)
        hour_bucket = (
            report.reported_at_utc.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:00Z")
            if report.reported_at_utc is not None
            else None
        )
        sanitized.append(
            SanitizedReportSummary(
                anon_ref=f"anon_{idx:03d}",
                vendor_id=report.vendor_id,
                sku_ids=tuple(strip_pii_from_text(s, extra_pii_tokens=tokens) for s in report.sku_ids),
                issue_code=strip_pii_from_text(report.issue_code, extra_pii_tokens=tokens),
                symptom_tags=tuple(strip_pii_from_text(t, extra_pii_tokens=tokens) for t in report.symptom_tags),
                onset_bucket=strip_pii_from_text(report.onset_bucket, extra_pii_tokens=tokens)
                if report.onset_bucket
                else None,
                has_photo_evidence=bool(report.photo_url and report.photo_exif_stripped),
                reported_hour_utc=hour_bucket,
            )
        )
    return tuple(sanitized)


def _extract_gemini_text(response_json: Mapping[str, Any]) -> str | None:
    candidates = response_json.get("candidates")
    if not isinstance(candidates, list) or not candidates:
        return None
    content = candidates[0].get("content") if isinstance(candidates[0], Mapping) else None
    parts = content.get("parts") if isinstance(content, Mapping) else None
    if not isinstance(parts, list) or not parts:
        return None
    text = parts[0].get("text") if isinstance(parts[0], Mapping) else None
    return str(text).strip() if text else None


class TriageBriefGenerator:
    """Generates PII-stripped Inspector Triage Briefs via Gemini or offline sandbox."""

    def __init__(
        self,
        *,
        gemini_api_key: str | None = None,
        model: str = DEFAULT_GEMINI_MODEL,
        transport: Transport | None = None,
    ) -> None:
        self._api_key = (
            gemini_api_key
            if gemini_api_key is not None
            else os.environ.get("GEMINI_API_KEY", "").strip()
        )
        self._model = model
        self._transport = transport or urllib_transport

    def generate_brief(
        self,
        alert: StallOutbreakAlert,
        reports: Sequence[SafetyReportRecord],
        *,
        sku_names: Mapping[str, str] | None = None,
        extra_pii_tokens: Iterable[str] = (),
        now: datetime | None = None,
    ) -> InspectorTriageBrief:
        """Build a de-identified triage brief and enforce Ops + <=4C gates."""
        current_time = now or datetime.now(timezone.utc)
        vendor_reports = [r for r in reports if r.vendor_id == alert.vendor_id]
        pii_tokens = list(extra_pii_tokens) + [r.user_id for r in vendor_reports if r.user_id]
        sanitized = sanitize_reports_for_triage(vendor_reports, extra_pii_tokens=pii_tokens)

        symptom_counts: Counter[str] = Counter()
        for item in sanitized:
            symptom_counts[item.issue_code] += 1
            for tag in item.symptom_tags:
                if tag != item.issue_code:
                    symptom_counts[tag] += 1

        sku_labels = tuple(
            (sku_names or {}).get(sku_id, sku_id) for sku_id in alert.suspected_sku_ids
        )
        signal_summary = self._build_signal_summary(alert)
        payload = {
            "alert_id": alert.alert_id,
            "vendor_id": alert.vendor_id,
            "vendor_name": strip_pii_from_text(alert.vendor_name, extra_pii_tokens=pii_tokens),
            "severity": alert.severity,
            "state": alert.state,
            "suspected_skus": list(sku_labels),
            "distinct_reporters": alert.distinct_reporters,
            "total_completed_orders": alert.total_completed_orders,
            "symptom_breakdown": dict(symptom_counts),
            "signals": signal_summary,
            "reports": [
                {
                    "anon_ref": s.anon_ref,
                    "sku_ids": list(s.sku_ids),
                    "issue_code": s.issue_code,
                    "symptom_tags": list(s.symptom_tags),
                    "onset_bucket": s.onset_bucket,
                    "reported_hour_utc": s.reported_hour_utc,
                }
                for s in sanitized
            ],
            "ops_confirmation_required": alert.ops_confirmation_required,
            "clearance_requirement": f"Timestamped fridge probe photo <= {FRIDGE_CLEARANCE_MAX_TEMP_C:.1f}°C",
        }
        payload_json = json.dumps(payload, ensure_ascii=False, sort_keys=True)
        assert_no_pii(payload_json, extra_pii_tokens=pii_tokens)

        llm_provider = "sandbox_deterministic"
        gemini_summary: str | None = None
        if self._api_key:
            gemini_summary = self._call_gemini_safely(payload_json, pii_tokens)
            if gemini_summary:
                llm_provider = f"gemini:{self._model}"

        summary_en, summary_ro = self._render_summaries(
            alert=alert,
            sku_labels=sku_labels,
            symptom_counts=dict(symptom_counts),
            gemini_summary=gemini_summary,
        )
        assert_no_pii(summary_en, extra_pii_tokens=pii_tokens)
        assert_no_pii(summary_ro, extra_pii_tokens=pii_tokens)

        actions = (
            "1. Confirm 1-tap Ops stall halt before blocking vendor POS."
            if alert.ops_confirmation_required
            else "1. Stall halted pending physical inspection.",
            "2. Dispatch Festival Medics + Food-Safety Inspector to stall.",
            f"3. Require timestamped fridge probe photo <= {FRIDGE_CLEARANCE_MAX_TEMP_C:.1f}°C before clearance.",
        )

        return InspectorTriageBrief(
            brief_id=f"brief_{uuid.uuid4().hex[:12]}",
            alert_id=alert.alert_id,
            vendor_id=alert.vendor_id,
            vendor_name=alert.vendor_name,
            severity=alert.severity,
            state=alert.state,
            suspected_skus=alert.suspected_sku_ids,
            distinct_reporters=alert.distinct_reporters,
            total_completed_orders=alert.total_completed_orders,
            symptom_breakdown=dict(symptom_counts),
            signal_summary=signal_summary,
            ops_confirmation_required=alert.ops_confirmation_required,
            stall_halted=alert.stall_halted,
            requires_fridge_probe_le_4c=True,
            fridge_clearance_max_temp_c=FRIDGE_CLEARANCE_MAX_TEMP_C,
            recipients=alert.recipients or ALERT_RECIPIENTS,
            summary_ro=summary_ro,
            summary_en=summary_en,
            recommended_actions=actions,
            sanitized_reports=sanitized,
            pii_stripped=True,
            llm_provider=llm_provider,
            generated_at_utc=current_time,
        )

    def _build_signal_summary(self, alert: StallOutbreakAlert) -> dict[str, Any]:
        summary: dict[str, Any] = {}
        if alert.binomial_result is not None:
            summary["signal_a_binomial"] = {
                "severity": alert.binomial_result.severity,
                "observed_cases": alert.binomial_result.observed_cases,
                "total_orders": alert.binomial_result.total_orders,
                "baseline_rate": alert.binomial_result.baseline_rate,
                "p_value": round(alert.binomial_result.p_value, 6),
            }
        if alert.cusum_result is not None:
            summary["signal_b_cusum"] = {
                "severity": alert.cusum_result.severity,
                "max_cusum": alert.cusum_result.max_cusum,
                "final_cusum": alert.cusum_result.final_cusum,
            }
        if alert.fisher_results:
            top = alert.fisher_results[0]
            summary["signal_c_fisher_top"] = {
                "sku_id": top.sku_id,
                "sku_name": top.sku_name,
                "relative_risk": top.relative_risk,
                "p_value": round(top.p_value, 8),
                "implicated": top.implicated,
            }
        return summary

    def _call_gemini_safely(self, payload_json: str, pii_tokens: Sequence[str]) -> str | None:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self._model}:generateContent"
        )
        prompt = (
            "Summarize this de-identified festival food-safety alert for the "
            "Food-Safety Inspector and Ops lead in 2 concise clinical sentences. "
            "Do not invent any personal identifiers.\n"
            f"{payload_json}"
        )
        body = json.dumps(
            {"contents": [{"parts": [{"text": prompt}]}]}
        ).encode("utf-8")
        req = HttpRequest(
            method="POST",
            url=url,
            headers={"Content-Type": "application/json", "x-goog-api-key": self._api_key},
            body=body,
        )
        try:
            response = self._transport(req)
        except Exception:
            return None
        if not isinstance(response, Mapping):
            return None
        text = _extract_gemini_text(response)
        if not text:
            return None
        return strip_pii_from_text(text, extra_pii_tokens=pii_tokens)

    def _render_summaries(
        self,
        *,
        alert: StallOutbreakAlert,
        sku_labels: Sequence[str],
        symptom_counts: Mapping[str, int],
        gemini_summary: str | None,
    ) -> tuple[str, str]:
        sku_text = ", ".join(sku_labels) if sku_labels else "unspecified menu items"
        symptoms_text = (
            ", ".join(f"{k}={v}" for k, v in sorted(symptom_counts.items()))
            if symptom_counts
            else "none"
        )
        ops_note_en = (
            "1-tap Ops confirmation required before stall halt."
            if alert.ops_confirmation_required
            else "Stall halted; awaiting probe clearance."
        )
        ops_note_ro = (
            "Necesită confirmare Ops printr-o atingere înainte de oprirea standului."
            if alert.ops_confirmation_required
            else "Stand oprit; așteaptă verificare cu sondă."
        )
        base_en = (
            f"[{alert.severity}] {alert.vendor_name}: {alert.distinct_reporters} distinct "
            f"completed-order reporters across {alert.total_completed_orders} orders "
            f"(suspected SKUs: {sku_text}; symptoms: {symptoms_text}). "
            f"{ops_note_en} Clearance requires timestamped fridge probe photo <= {FRIDGE_CLEARANCE_MAX_TEMP_C:.1f}°C."
        )
        if gemini_summary:
            summary_en = f"{gemini_summary} {ops_note_en}"
        else:
            summary_en = base_en

        summary_ro = (
            f"[{alert.severity}] {alert.vendor_name}: {alert.distinct_reporters} raportări unice "
            f"din {alert.total_completed_orders} comenzi finalizate "
            f"(produse suspecte: {sku_text}; simptome: {symptoms_text}). "
            f"{ops_note_ro} Redeschiderea necesită fotografie datată cu sondă frigorifică <= {FRIDGE_CLEARANCE_MAX_TEMP_C:.1f}°C."
        )
        return summary_en, summary_ro
