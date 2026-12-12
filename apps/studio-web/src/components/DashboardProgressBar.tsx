"use client";

import type { ReactNode } from "react";
import type { ReviewSegment } from "../lib/progressMetrics.ts";

/**
 * Reusable, accessible live progress bar for the Studio and Demo dashboards.
 *
 * Renders a semantic `role="progressbar"` with `aria-valuenow`,
 * `aria-valuemin`, `aria-valuemax`, and a human-readable `aria-label`. The fill
 * uses the light_plum orchid gradient (`#9428AA -> #C22DA6`) via CSS theme
 * variables; night_oled and sunlight_hbm add a high-contrast track outline
 * through `[data-theme-mode]` selectors in globals.css, keeping WCAG AA
 * contrast across all three modes.
 */

export interface ProgressLegendItem {
  readonly key: ReviewSegment["key"];
  readonly label: string;
  readonly count: number;
}

export interface DashboardProgressBarProps {
  /** Uppercase eyebrow label above the bar. */
  readonly label: string;
  /** Integer completion percentage, 0..100 (used for width and aria-valuenow). */
  readonly percent: number;
  /** Accessible description, e.g. "Review progress: 3 of 8 (38%)". */
  readonly ariaLabel: string;
  /** Right-aligned numeric readout (rendered with tabular-nums). */
  readonly valueText: string;
  /**
   * Optional stacked segments. When present the track renders one slice per
   * segment instead of a single gradient fill, and a colour-keyed legend below.
   */
  readonly segments?: readonly ReviewSegment[];
  readonly legend?: readonly ProgressLegendItem[];
  /** Optional sub-line under the bar (e.g. demo ready/approved clip ratio). */
  readonly subText?: ReactNode;
  readonly testId?: string;
}

const SEGMENT_CLASS: Readonly<Record<ReviewSegment["key"], string>> = {
  approved: "dashboard-progress-seg--approved",
  recut: "dashboard-progress-seg--recut",
  archived: "dashboard-progress-seg--archived",
  pending: "dashboard-progress-seg--pending",
};

const DOT_CLASS: Readonly<Record<ReviewSegment["key"], string>> = {
  approved: "dashboard-progress-dot--approved",
  recut: "dashboard-progress-dot--recut",
  archived: "dashboard-progress-dot--archived",
  pending: "dashboard-progress-dot--pending",
};

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function DashboardProgressBar({
  label,
  percent,
  ariaLabel,
  valueText,
  segments,
  legend,
  subText,
  testId,
}: DashboardProgressBarProps) {
  const safePercent = clampPercent(percent);
  const safeSegments = segments ?? [];
  const isSegmented = safeSegments.length > 0;

  return (
    <div className="dashboard-progress" data-testid={testId}>
      <div className="dashboard-progress-head">
        <span className="dashboard-progress-label">{label}</span>
        <span className="dashboard-progress-value tnum">{valueText}</span>
      </div>

      <div
        className={`dashboard-progress-track${isSegmented ? " is-segmented" : ""}`}
        role="progressbar"
        aria-valuenow={safePercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={ariaLabel}
        data-testid={testId ? `${testId}-track` : undefined}
      >
        {isSegmented ? (
          safeSegments.map((segment) => (
            <div
              key={segment.key}
              className={`dashboard-progress-seg ${SEGMENT_CLASS[segment.key]}`}
              style={{ width: `${clampPercent(segment.percent)}%` }}
              data-testid={testId ? `${testId}-seg-${segment.key}` : undefined}
            />
          ))
        ) : (
          <div className="dashboard-progress-fill" style={{ width: `${safePercent}%` }} />
        )}
      </div>

      {legend && legend.length > 0 ? (
        <div className="dashboard-progress-legend">
          {legend.map((item) => (
            <span key={item.key} className="dashboard-progress-legend-item">
              <span className={`dashboard-progress-dot ${DOT_CLASS[item.key]}`} aria-hidden="true" />
              {item.label}: <span className="tnum">{item.count}</span>
            </span>
          ))}
        </div>
      ) : null}

      {subText ? <div className="dashboard-progress-sub">{subText}</div> : null}
    </div>
  );
}
