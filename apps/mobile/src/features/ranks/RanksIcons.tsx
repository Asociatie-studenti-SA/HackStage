import React from "react";
import Svg, { Circle, Line, Path, Polygon, Polyline, Rect } from "react-native-svg";
import type { OverviewPlatformId, VideoBoardPlatform } from "./types";

interface IconProps {
  readonly color: string;
  readonly size?: number;
  readonly strokeWidth?: number;
}

export function ChevronRightIcon({ color, size = 20, strokeWidth = 2.2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polyline
        points="9 18 15 12 9 6"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ChevronLeftIcon({ color, size = 20, strokeWidth = 2.2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polyline
        points="15 18 9 12 15 6"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function EyeMetricIcon({ color, size = 15, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="12" cy="12" r="2.8" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}

export function HeartMetricIcon({ color, size = 15, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20.4 5.4a5.2 5.2 0 0 0-7.4 0L12 6.4l-1-1a5.2 5.2 0 0 0-7.4 7.4l1 1L12 21l7.4-7.2 1-1a5.2 5.2 0 0 0 0-7.4z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ShieldCheckIcon({ color, size = 15, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 21s7-3.6 7-9.2V5.4L12 3 5 5.4v6.4C5 17.4 12 21 12 21z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Polyline
        points="9 12 11 14 15.5 9.5"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function PlaySmallIcon({ color, size = 13 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Polygon points="6,4 20,12 6,20" />
    </Svg>
  );
}

export function CompassIcon({ color, size = 20, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={strokeWidth} />
      <Polygon
        points="15.5 8.5 13.6 13.6 8.5 15.5 10.4 10.4 15.5 8.5"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function InfoCircleIcon({ color, size = 16, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={strokeWidth} />
      <Line x1="12" y1="11" x2="12" y2="16" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <Circle cx="12" cy="8" r="1" fill={color} />
    </Svg>
  );
}

export function DeltaArrowIcon({
  color,
  direction,
  size = 12,
}: IconProps & { readonly direction: "up" | "down" }): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      {direction === "up" ? (
        <Polygon points="12,5 20,17 4,17" />
      ) : (
        <Polygon points="4,7 20,7 12,19" />
      )}
    </Svg>
  );
}

export function PlatformGlyphIcon({
  platform,
  color,
  size = 20,
}: {
  readonly platform: OverviewPlatformId | VideoBoardPlatform;
  readonly color: string;
  readonly size?: number;
}): React.ReactElement {
  switch (platform) {
    case "instagram":
    case "ig_pro":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="3" y="3" width="18" height="18" rx="5" stroke={color} strokeWidth={2} />
          <Circle cx="12" cy="12" r="4" stroke={color} strokeWidth={2} />
          <Circle cx="17.2" cy="6.8" r="1.2" fill={color} />
        </Svg>
      );

    case "tiktok":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"
            stroke={color}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M14 4c1 2.4 3 4 5.5 4.2"
            stroke={color}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );

    case "youtube":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="2.5" y="5.5" width="19" height="13" rx="4" stroke={color} strokeWidth={2} />
          <Polygon points="10,9 16,12 10,15" fill={color} />
        </Svg>
      );

    case "in_app":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M7 4h10v5a5 5 0 0 1-10 0V4z"
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path d="M12 14v4M8.5 20.5h7" stroke={color} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );

    case "facebook":
    case "fb_pro":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M14.5 4H12a4 4 0 0 0-4 4v3H5.5v3.5H8V21h3.5v-6.5h3l.5-3.5h-3.5V8.2c0-.7.5-1.2 1.2-1.2h1.8V4z"
            stroke={color}
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );

    case "map_explorers":
      return <CompassIcon color={color} size={size} strokeWidth={2} />;
  }
}
