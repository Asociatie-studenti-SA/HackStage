"""3-Signal Food Safety Outbreak Detector and stall halt/clearance state machine.

Implements docs/SPEC.md Section 10.2 & Architecture 03 Section 2.D:
  - Anti-sabotage ingestion: strictly 1 biological report per ``QR_SCANNED_COMPLETED``
    order and ``COUNT(DISTINCT user_id)`` deduplication per vendor/SKU.
  - Signal A (Dynamic Exact Binomial): shifts baseline from ``0.5%`` (normal) to
    ``1.0%`` under ``>= 35°C`` heatwave or high-alcohol context (e.g., ``>= 3/50``
    at 0.5% vs ``>= 4`` Amber / ``>= 5`` Red at 1.0%).
  - Signal B (Poisson CUSUM): accumulates slow-burn elevated illness rates across
    time windows (catching failing fridges while decaying isolated sporadic cases).
  - Signal C (2x2 Fisher's Exact Co-Exposure): pinpoints contaminated SKUs by
    comparing exposed vs unexposed attack rates and Relative Risk (``RR``),
    separating contaminated food SKUs from innocent high-traffic drink stands.
  - Ops & Inspector safety gates: requires 1-tap Ops confirmation before halting
    a stall and requires a timestamped ``<= 4.0°C`` fridge-probe photo to clear.
"""

from __future__ import annotations

import math
import uuid
from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from typing import Literal

Severity = Literal["NONE", "AMBER", "RED"]
AlertState = Literal[
    "NO_ALERT",
    "PENDING_OPS_CONFIRMATION",
    "HALTED_PENDING_PROBE",
    "CLEARED",
]

COMPLETED_ORDER_STATUS = "QR_SCANNED_COMPLETED"

BASELINE_ILLNESS_RATE_NORMAL = 0.005
BASELINE_ILLNESS_RATE_HEATWAVE = 0.010
HEATWAVE_TEMP_THRESHOLD_C = 35.0

BINOMIAL_AMBER_P_THRESHOLD = 0.003
BINOMIAL_RED_P_THRESHOLD = 0.0005
BINOMIAL_MIN_CASES = 3

CUSUM_AMBER_THRESHOLD = 3.0
CUSUM_RED_THRESHOLD = 4.5
CUSUM_OUT_OF_CONTROL_MULTIPLIER = 4.0
CUSUM_MIN_EXPECTED_RATE = 0.1

FISHER_AMBER_P_THRESHOLD = 0.01
FISHER_RED_P_THRESHOLD = 0.001
FISHER_MIN_EXPOSED_CASES = 3
FISHER_MIN_RELATIVE_RISK = 2.0

FRIDGE_CLEARANCE_MAX_TEMP_C = 4.0
HIGH_VOLUME_ORDER_THRESHOLD = 50
CHEAP_ITEM_THRESHOLD_BANI = 3500

ALERT_RECIPIENTS: tuple[str, ...] = ("MEDICS", "FOOD_SAFETY_INSPECTOR", "OPS")

BIOLOGICAL_SYMPTOM_CODES: frozenset[str] = frozenset(
    {
        "stomach_pain",
        "stomach_pain_nausea",
        "nausea",
        "cramps",
        "vomiting",
        "diarrhea",
        "food_poisoning",
        "fever",
    }
)


@dataclass(frozen=True)
class FoodOrderRecord:
    """Completed or pending festival food order."""

    order_id: str
    user_id: str
    vendor_id: str
    sku_ids: tuple[str, ...]
    status: str = COMPLETED_ORDER_STATUS
    redeemed_at_utc: datetime | None = None
    total_bani: int = 0


@dataclass(frozen=True)
class SafetyReportRecord:
    """Structured +1h / +6h food-safety feedback report."""

    report_id: str
    order_id: str
    user_id: str
    vendor_id: str
    issue_code: str
    sku_ids: tuple[str, ...] = ()
    symptom_tags: tuple[str, ...] = ()
    onset_bucket: str | None = None
    gdpr_art9_consent: bool = False
    photo_url: str | None = None
    photo_exif_stripped: bool = True
    reported_at_utc: datetime | None = None
    notes: str | None = None


@dataclass(frozen=True)
class ReportIngestionResult:
    """Anti-sabotage validated reports and deduplicated distinct-user counts."""

    accepted_reports: tuple[SafetyReportRecord, ...]
    rejected_reports: tuple[tuple[str, str], ...]
    distinct_reporters_by_vendor: Mapping[str, int]
    distinct_reporters_by_sku: Mapping[tuple[str, str], int]


@dataclass(frozen=True)
class BinomialSignalResult:
    """Output of Signal A (Dynamic Exact Binomial)."""

    vendor_id: str
    observed_cases: int
    total_orders: int
    baseline_rate: float
    ambient_temp_c: float
    heatwave_adjusted: bool
    p_value: float
    severity: Severity


@dataclass(frozen=True)
class CusumWindowObservation:
    """Hourly or sliding-window order and biological case count."""

    window_id: str
    orders_count: int
    cases_count: int
    window_start_utc: datetime | None = None


@dataclass(frozen=True)
class CusumSignalResult:
    """Output of Signal B (Poisson CUSUM)."""

    vendor_id: str
    final_cusum: float
    max_cusum: float
    total_cases: int
    total_orders: int
    cusum_trace: tuple[float, ...]
    severity: Severity


@dataclass(frozen=True)
class FisherCoExposureResult:
    """Output of Signal C (2x2 Fisher's Exact Co-Exposure) for a single SKU."""

    vendor_id: str
    sku_id: str
    sku_name: str
    exposed_ill: int
    exposed_well: int
    unexposed_ill: int
    unexposed_well: int
    attack_rate_exposed: float
    attack_rate_unexposed: float
    relative_risk: float | None
    odds_ratio: float | None
    p_value: float
    severity: Severity
    implicated: bool


@dataclass(frozen=True)
class StallOutbreakAlert:
    """Unified stall outbreak alert with Ops confirmation and <=4C clearance state."""

    alert_id: str
    vendor_id: str
    vendor_name: str
    suspected_sku_ids: tuple[str, ...]
    severity: Severity
    state: AlertState
    ops_confirmation_required: bool
    stall_halted: bool
    recipients: tuple[str, ...]
    binomial_result: BinomialSignalResult | None
    cusum_result: CusumSignalResult | None
    fisher_results: tuple[FisherCoExposureResult, ...]
    distinct_reporters: int
    total_completed_orders: int
    halted_by: str | None = None
    halted_at_utc: datetime | None = None
    clearance_probe_temp_c: float | None = None
    clearance_photo_ref: str | None = None
    cleared_by: str | None = None
    cleared_at_utc: datetime | None = None
    last_probe_rejection_reason: str | None = None
    created_at_utc: datetime = datetime.now(timezone.utc)


def _severity_rank(severity: Severity) -> int:
    if severity == "RED":
        return 2
    if severity == "AMBER":
        return 1
    return 0


def _max_severity(*severities: Severity) -> Severity:
    best: Severity = "NONE"
    for item in severities:
        if _severity_rank(item) > _severity_rank(best):
            best = item
    return best


def is_biological_report(report: SafetyReportRecord) -> bool:
    """Return True if the report reflects gastrointestinal / foodborne symptoms."""
    issue = report.issue_code.strip().lower()
    if issue in BIOLOGICAL_SYMPTOM_CODES:
        return True
    return any(tag.strip().lower() in BIOLOGICAL_SYMPTOM_CODES for tag in report.symptom_tags)


def dynamic_baseline_rate(
    ambient_temp_c: float = 22.0,
    *,
    high_alcohol_context: bool = False,
) -> float:
    """Adjust expected illness baseline for >=35C heatwaves or high-alcohol zones."""
    if ambient_temp_c >= HEATWAVE_TEMP_THRESHOLD_C or high_alcohol_context:
        return BASELINE_ILLNESS_RATE_HEATWAVE
    return BASELINE_ILLNESS_RATE_NORMAL


def _log_binomial_pmf(k: int, n: int, p: float) -> float:
    if k < 0 or k > n:
        return float("-inf")
    if p <= 0.0:
        return 0.0 if k == 0 else float("-inf")
    if p >= 1.0:
        return 0.0 if k == n else float("-inf")
    log_coeff = math.lgamma(n + 1) - math.lgamma(k + 1) - math.lgamma(n - k + 1)
    return log_coeff + k * math.log(p) + (n - k) * math.log(1.0 - p)


def exact_binomial_upper_tail_p(observed: int, total: int, baseline_rate: float) -> float:
    """Compute exact P(X >= observed | X ~ Binomial(total, baseline_rate))."""
    if total < 0:
        raise ValueError("total must be non-negative")
    if not 0.0 <= baseline_rate <= 1.0:
        raise ValueError("baseline_rate must be within [0, 1]")
    if observed <= 0:
        return 1.0
    if observed > total:
        return 0.0
    if baseline_rate == 0.0:
        return 0.0
    if baseline_rate == 1.0:
        return 1.0

    total_prob = 0.0
    for i in range(observed, total + 1):
        total_prob += math.exp(_log_binomial_pmf(i, total, baseline_rate))
    return min(1.0, max(0.0, total_prob))


def evaluate_signal_a_binomial(
    vendor_id: str,
    observed_cases: int,
    total_orders: int,
    *,
    ambient_temp_c: float = 22.0,
    high_alcohol_context: bool = False,
    baseline_override: float | None = None,
) -> BinomialSignalResult:
    """Evaluate Signal A (Dynamic Exact Binomial) for a vendor or SKU."""
    baseline = (
        baseline_override
        if baseline_override is not None
        else dynamic_baseline_rate(ambient_temp_c, high_alcohol_context=high_alcohol_context)
    )
    heatwave_adjusted = baseline > BASELINE_ILLNESS_RATE_NORMAL
    if total_orders <= 0 or observed_cases <= 0:
        return BinomialSignalResult(
            vendor_id=vendor_id,
            observed_cases=max(0, observed_cases),
            total_orders=max(0, total_orders),
            baseline_rate=baseline,
            ambient_temp_c=ambient_temp_c,
            heatwave_adjusted=heatwave_adjusted,
            p_value=1.0,
            severity="NONE",
        )

    p_value = exact_binomial_upper_tail_p(observed_cases, total_orders, baseline)
    observed_rate = observed_cases / total_orders
    severity: Severity = "NONE"
    if observed_cases >= BINOMIAL_MIN_CASES and observed_rate > baseline:
        if p_value <= BINOMIAL_RED_P_THRESHOLD:
            severity = "RED"
        elif p_value <= BINOMIAL_AMBER_P_THRESHOLD:
            severity = "AMBER"

    return BinomialSignalResult(
        vendor_id=vendor_id,
        observed_cases=observed_cases,
        total_orders=total_orders,
        baseline_rate=baseline,
        ambient_temp_c=ambient_temp_c,
        heatwave_adjusted=heatwave_adjusted,
        p_value=p_value,
        severity=severity,
    )


def evaluate_signal_b_cusum(
    vendor_id: str,
    windows: Sequence[CusumWindowObservation],
    *,
    ambient_temp_c: float = 22.0,
    high_alcohol_context: bool = False,
    baseline_override: float | None = None,
    multiplier: float = CUSUM_OUT_OF_CONTROL_MULTIPLIER,
) -> CusumSignalResult:
    """Evaluate Signal B (Poisson CUSUM) across ordered time windows."""
    if multiplier <= 1.0:
        raise ValueError("CUSUM multiplier must exceed 1.0")

    baseline = (
        baseline_override
        if baseline_override is not None
        else dynamic_baseline_rate(ambient_temp_c, high_alcohol_context=high_alcohol_context)
    )

    cusum = 0.0
    max_cusum = 0.0
    total_cases = 0
    total_orders = 0
    trace: list[float] = []
    ln_mult = math.log(multiplier)

    for window in windows:
        orders = max(0, window.orders_count)
        cases = max(0, window.cases_count)
        total_orders += orders
        total_cases += cases

        if orders == 0 and cases == 0:
            trace.append(round(cusum, 6))
            continue

        lambda_0 = max(orders * baseline, CUSUM_MIN_EXPECTED_RATE)
        lambda_1 = lambda_0 * multiplier
        k_ref = (lambda_1 - lambda_0) / ln_mult
        cusum = max(0.0, cusum + (cases - k_ref))
        if cusum > max_cusum:
            max_cusum = cusum
        trace.append(round(cusum, 6))

    severity: Severity = "NONE"
    if max_cusum >= CUSUM_RED_THRESHOLD:
        severity = "RED"
    elif max_cusum >= CUSUM_AMBER_THRESHOLD:
        severity = "AMBER"

    return CusumSignalResult(
        vendor_id=vendor_id,
        final_cusum=round(cusum, 6),
        max_cusum=round(max_cusum, 6),
        total_cases=total_cases,
        total_orders=total_orders,
        cusum_trace=tuple(trace),
        severity=severity,
    )


def _log_hypergeometric(a: int, exposed_total: int, unexposed_total: int, total_ill: int, n_total: int) -> float:
    return (
        math.lgamma(exposed_total + 1)
        - math.lgamma(a + 1)
        - math.lgamma(exposed_total - a + 1)
        + math.lgamma(unexposed_total + 1)
        - math.lgamma(total_ill - a + 1)
        - math.lgamma(unexposed_total - (total_ill - a) + 1)
        - math.lgamma(n_total + 1)
        + math.lgamma(total_ill + 1)
        + math.lgamma(n_total - total_ill + 1)
    )


def fisher_exact_right_tail_p(a: int, b: int, c: int, d: int) -> float:
    """One-sided (right-tailed) Fisher's exact test p-value for a 2x2 table."""
    if min(a, b, c, d) < 0:
        raise ValueError("2x2 contingency counts must be non-negative")
    exposed_total = a + b
    unexposed_total = c + d
    total_ill = a + c
    n_total = exposed_total + unexposed_total
    if n_total == 0 or exposed_total == 0 or unexposed_total == 0 or total_ill == 0:
        return 1.0

    upper = min(exposed_total, total_ill)
    if a > upper:
        return 0.0

    prob = 0.0
    for i in range(a, upper + 1):
        if total_ill - i <= unexposed_total:
            prob += math.exp(_log_hypergeometric(i, exposed_total, unexposed_total, total_ill, n_total))
    return min(1.0, max(0.0, prob))


def evaluate_signal_c_fisher(
    vendor_id: str,
    sku_id: str,
    sku_name: str,
    exposed_ill: int,
    exposed_well: int,
    unexposed_ill: int,
    unexposed_well: int,
) -> FisherCoExposureResult:
    """Evaluate Signal C (2x2 Fisher's Exact Co-Exposure) for a single SKU."""
    exposed_total = exposed_ill + exposed_well
    unexposed_total = unexposed_ill + unexposed_well
    attack_exposed = (exposed_ill / exposed_total) if exposed_total > 0 else 0.0
    attack_unexposed = (unexposed_ill / unexposed_total) if unexposed_total > 0 else 0.0

    relative_risk: float | None
    if unexposed_total == 0 or exposed_total == 0:
        relative_risk = None
    elif attack_unexposed == 0.0:
        relative_risk = float("inf") if attack_exposed > 0.0 else 1.0
    else:
        relative_risk = round(attack_exposed / attack_unexposed, 4)

    odds_ratio: float | None
    if b_c := (exposed_well * unexposed_ill):
        odds_ratio = round((exposed_ill * unexposed_well) / b_c, 4)
    elif exposed_ill > 0 and unexposed_well > 0:
        odds_ratio = float("inf")
    else:
        odds_ratio = None

    p_value = fisher_exact_right_tail_p(exposed_ill, exposed_well, unexposed_ill, unexposed_well)

    rr_passes = relative_risk is not None and relative_risk >= FISHER_MIN_RELATIVE_RISK
    severity: Severity = "NONE"
    if exposed_ill >= FISHER_MIN_EXPOSED_CASES and rr_passes:
        if p_value <= FISHER_RED_P_THRESHOLD:
            severity = "RED"
        elif p_value <= FISHER_AMBER_P_THRESHOLD:
            severity = "AMBER"

    return FisherCoExposureResult(
        vendor_id=vendor_id,
        sku_id=sku_id,
        sku_name=sku_name,
        exposed_ill=exposed_ill,
        exposed_well=exposed_well,
        unexposed_ill=unexposed_ill,
        unexposed_well=unexposed_well,
        attack_rate_exposed=round(attack_exposed, 6),
        attack_rate_unexposed=round(attack_unexposed, 6),
        relative_risk=relative_risk,
        odds_ratio=odds_ratio,
        p_value=p_value,
        severity=severity,
        implicated=severity in ("AMBER", "RED"),
    )


def ingest_safety_reports(
    orders: Iterable[FoodOrderRecord],
    reports: Iterable[SafetyReportRecord],
) -> ReportIngestionResult:
    """Enforce 1-report-per-QR_SCANNED_COMPLETED-order and COUNT(DISTINCT user_id)."""
    order_map: dict[str, FoodOrderRecord] = {order.order_id: order for order in orders}
    seen_orders: set[str] = set()
    seen_vendor_users: set[tuple[str, str]] = set()

    accepted: list[SafetyReportRecord] = []
    rejected: list[tuple[str, str]] = []
    vendor_users: dict[str, set[str]] = defaultdict(set)
    sku_users: dict[tuple[str, str], set[str]] = defaultdict(set)

    sorted_reports = sorted(
        reports,
        key=lambda r: (
            r.reported_at_utc or datetime.min.replace(tzinfo=timezone.utc),
            r.report_id,
        ),
    )

    for report in sorted_reports:
        order = order_map.get(report.order_id)
        if order is None:
            rejected.append((report.report_id, "ORDER_NOT_FOUND"))
            continue
        if order.status != COMPLETED_ORDER_STATUS:
            rejected.append((report.report_id, "ORDER_NOT_QR_COMPLETED"))
            continue
        if report.user_id != order.user_id:
            rejected.append((report.report_id, "ORDER_USER_MISMATCH"))
            continue
        if report.vendor_id != order.vendor_id:
            rejected.append((report.report_id, "ORDER_VENDOR_MISMATCH"))
            continue
        if report.order_id in seen_orders:
            rejected.append((report.report_id, "DUPLICATE_ORDER_REPORT"))
            continue
        if not is_biological_report(report):
            rejected.append((report.report_id, "NON_BIOLOGICAL_COMPLAINT"))
            continue

        vendor_user_key = (report.vendor_id, report.user_id)
        if vendor_user_key in seen_vendor_users:
            rejected.append((report.report_id, "DUPLICATE_USER_VENDOR_REPORT"))
            continue

        seen_orders.add(report.order_id)
        seen_vendor_users.add(vendor_user_key)

        order_sku_set = set(order.sku_ids)
        matching_report_skus = tuple(s for s in report.sku_ids if s in order_sku_set)
        effective_skus = matching_report_skus or order.sku_ids
        normalized = replace(report, sku_ids=effective_skus)
        accepted.append(normalized)
        vendor_users[report.vendor_id].add(report.user_id)
        for sku_id in effective_skus:
            sku_users[(report.vendor_id, sku_id)].add(report.user_id)

    return ReportIngestionResult(
        accepted_reports=tuple(accepted),
        rejected_reports=tuple(rejected),
        distinct_reporters_by_vendor={k: len(v) for k, v in vendor_users.items()},
        distinct_reporters_by_sku={k: len(v) for k, v in sku_users.items()},
    )


class OutbreakDetector:
    """Coordinates Signals A, B, C, Ops 1-tap halt, and <=4C fridge clearance."""

    def evaluate_vendor(
        self,
        vendor_id: str,
        vendor_name: str,
        orders: Sequence[FoodOrderRecord],
        reports: Sequence[SafetyReportRecord],
        *,
        sku_names: Mapping[str, str] | None = None,
        cusum_windows: Sequence[CusumWindowObservation] = (),
        ambient_temp_c: float = 22.0,
        high_alcohol_context: bool = False,
        now: datetime | None = None,
    ) -> StallOutbreakAlert:
        """Run anti-sabotage ingestion and Signals A, B, and C for a target vendor."""
        current_time = now or datetime.now(timezone.utc)
        completed_orders = [o for o in orders if o.status == COMPLETED_ORDER_STATUS]
        ingestion = ingest_safety_reports(completed_orders, reports)

        vendor_completed_users: set[str] = {
            o.user_id for o in completed_orders if o.vendor_id == vendor_id
        }
        vendor_order_count = sum(1 for o in completed_orders if o.vendor_id == vendor_id)
        vendor_cases = ingestion.distinct_reporters_by_vendor.get(vendor_id, 0)

        signal_a = evaluate_signal_a_binomial(
            vendor_id,
            vendor_cases,
            max(vendor_order_count, len(vendor_completed_users)),
            ambient_temp_c=ambient_temp_c,
            high_alcohol_context=high_alcohol_context,
        )

        signal_b: CusumSignalResult | None = None
        if cusum_windows:
            signal_b = evaluate_signal_b_cusum(
                vendor_id,
                cusum_windows,
                ambient_temp_c=ambient_temp_c,
                high_alcohol_context=high_alcohol_context,
            )

        fisher_results = self._evaluate_vendor_skus_fisher(
            vendor_id=vendor_id,
            completed_orders=completed_orders,
            accepted_reports=ingestion.accepted_reports,
            sku_names=sku_names or {},
        )

        fisher_severity = _max_severity(*(r.severity for r in fisher_results)) if fisher_results else "NONE"
        overall_severity = _max_severity(
            signal_a.severity,
            signal_b.severity if signal_b else "NONE",
            fisher_severity,
        )

        suspected_skus = tuple(r.sku_id for r in fisher_results if r.implicated)
        if not suspected_skus and overall_severity != "NONE":
            suspected_skus = tuple(
                sorted(
                    {
                        sku_id
                        for (_, sku_id), count in ingestion.distinct_reporters_by_sku.items()
                        if count > 0 and any(r.vendor_id == vendor_id and sku_id in r.sku_ids for r in ingestion.accepted_reports)
                    }
                )
            )

        has_alert = overall_severity != "NONE"
        state: AlertState = "PENDING_OPS_CONFIRMATION" if has_alert else "NO_ALERT"

        return StallOutbreakAlert(
            alert_id=f"alert_{uuid.uuid4().hex[:12]}",
            vendor_id=vendor_id,
            vendor_name=vendor_name,
            suspected_sku_ids=suspected_skus,
            severity=overall_severity,
            state=state,
            ops_confirmation_required=has_alert,
            stall_halted=False,
            recipients=ALERT_RECIPIENTS if has_alert else (),
            binomial_result=signal_a,
            cusum_result=signal_b,
            fisher_results=fisher_results,
            distinct_reporters=vendor_cases,
            total_completed_orders=vendor_order_count,
            created_at_utc=current_time,
        )

    def _evaluate_vendor_skus_fisher(
        self,
        *,
        vendor_id: str,
        completed_orders: Sequence[FoodOrderRecord],
        accepted_reports: Sequence[SafetyReportRecord],
        sku_names: Mapping[str, str],
    ) -> tuple[FisherCoExposureResult, ...]:
        all_users: set[str] = {o.user_id for o in completed_orders}
        ill_users: set[str] = {r.user_id for r in accepted_reports}
        sku_exposed_users: dict[str, set[str]] = defaultdict(set)
        vendor_skus: set[str] = set()

        for order in completed_orders:
            if order.vendor_id == vendor_id:
                for sku_id in order.sku_ids:
                    vendor_skus.add(sku_id)
                    sku_exposed_users[sku_id].add(order.user_id)

        results: list[FisherCoExposureResult] = []
        for sku_id in sorted(vendor_skus):
            exposed = sku_exposed_users[sku_id]
            unexposed = all_users - exposed
            a = len(exposed & ill_users)
            b = len(exposed - ill_users)
            c = len(unexposed & ill_users)
            d = len(unexposed - ill_users)
            results.append(
                evaluate_signal_c_fisher(
                    vendor_id=vendor_id,
                    sku_id=sku_id,
                    sku_name=sku_names.get(sku_id, sku_id),
                    exposed_ill=a,
                    exposed_well=b,
                    unexposed_ill=c,
                    unexposed_well=d,
                )
            )
        results.sort(key=lambda r: (r.p_value, -(r.relative_risk or 0.0), r.sku_id))
        return tuple(results)

    def confirm_stall_halt(
        self,
        alert: StallOutbreakAlert,
        ops_actor_id: str,
        *,
        confirmed_at: datetime | None = None,
    ) -> StallOutbreakAlert:
        """Require explicit 1-tap Ops/Inspector confirmation before halting stall."""
        actor = ops_actor_id.strip()
        if not actor:
            raise ValueError("ops_actor_id is required to confirm a stall halt")
        if alert.state == "NO_ALERT":
            raise ValueError("Cannot halt a stall with NO_ALERT status")
        if alert.state == "CLEARED":
            raise ValueError("Cannot halt an already cleared alert")

        return replace(
            alert,
            state="HALTED_PENDING_PROBE",
            ops_confirmation_required=False,
            stall_halted=True,
            halted_by=actor,
            halted_at_utc=confirmed_at or datetime.now(timezone.utc),
        )

    def submit_fridge_probe_clearance(
        self,
        alert: StallOutbreakAlert,
        inspector_id: str,
        probe_temp_c: float,
        photo_ref: str,
        *,
        measured_at: datetime | None = None,
    ) -> StallOutbreakAlert:
        """Clear a halted stall ONLY when a timestamped <=4.0C fridge probe photo passes."""
        inspector = inspector_id.strip()
        photo = photo_ref.strip()
        if not inspector:
            raise ValueError("inspector_id is required for fridge probe clearance")
        if not photo:
            raise ValueError("photo_ref (timestamped fridge probe photo) is required")
        if alert.state != "HALTED_PENDING_PROBE":
            raise ValueError(f"Stall must be HALTED_PENDING_PROBE before clearance (got {alert.state})")

        timestamp = measured_at or datetime.now(timezone.utc)
        if probe_temp_c > FRIDGE_CLEARANCE_MAX_TEMP_C:
            return replace(
                alert,
                stall_halted=True,
                clearance_probe_temp_c=probe_temp_c,
                clearance_photo_ref=photo,
                last_probe_rejection_reason=(
                    f"PROBE_TEMP_ABOVE_4C ({probe_temp_c:.1f}C > {FRIDGE_CLEARANCE_MAX_TEMP_C:.1f}C)"
                ),
            )

        return replace(
            alert,
            state="CLEARED",
            stall_halted=False,
            clearance_probe_temp_c=probe_temp_c,
            clearance_photo_ref=photo,
            cleared_by=inspector,
            cleared_at_utc=timestamp,
            last_probe_rejection_reason=None,
        )
