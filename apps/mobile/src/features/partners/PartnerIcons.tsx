import React from "react";
import { StyleSheet } from "react-native";
import Svg, { Circle, Line, Path, Polyline, Rect } from "react-native-svg";
import type { CampaignPlatform } from "./contracts.ts";

const iconStyles = StyleSheet.create({
  rotated: {
    transform: [{ rotate: "180deg" }],
  },
});

interface IconProps {
  readonly color: string;
  readonly size?: number;
  readonly strokeWidth?: number;
}

export function CloseIcon({ color, size = 18, strokeWidth = 2.2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1="6" y1="6" x2="18" y2="18" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <Line x1="18" y1="6" x2="6" y2="18" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

export function BookmarkIcon({
  color,
  size = 16,
  strokeWidth = 2,
  filled = false,
}: IconProps & { readonly filled?: boolean }): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : "none"}>
      <Path
        d="M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function TargetIcon({ color, size = 15, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9" stroke={color} strokeWidth={strokeWidth} />
      <Circle cx="12" cy="12" r="5" stroke={color} strokeWidth={strokeWidth} />
      <Circle cx="12" cy="12" r="1.5" fill={color} />
    </Svg>
  );
}

export function UsersIcon({ color, size = 15, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="9" cy="8" r="3.5" stroke={color} strokeWidth={strokeWidth} />
      <Path d="M3 19c0-3 2.5-5 6-5s6 2 6 5" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <Path d="M16 14c2.6 0 4.5 1.7 5 5" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

export function VideoCamIcon({ color, size = 15, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="3" y="6" width="13" height="12" rx="2.5" stroke={color} strokeWidth={strokeWidth} />
      <Path d="M16 10l5-3v10l-5-3v-4z" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" />
    </Svg>
  );
}

export function ShieldCheckIcon({ color, size = 16, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <Polyline
        points="9 12 11 14 15 10"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CopyIcon({ color, size = 15, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="9" y="9" width="11" height="11" rx="2" stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function LockBadgeIcon({ color, size = 15, strokeWidth = 2 }: IconProps): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="5" y="11" width="14" height="10" rx="2" stroke={color} strokeWidth={strokeWidth} />
      <Path d="M8 11V7a4 4 0 0 1 8 0v4" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

export function PlatformIcon({
  platform,
  color,
  size = 14,
  strokeWidth = 2,
}: IconProps & { readonly platform: CampaignPlatform }): React.ReactElement {
  if (platform === "tiktok") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5c.4 0 .8.1 1.2.2"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        <Path
          d="M14 4c1.2 2.2 3 3.5 5 3.8"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
      </Svg>
    );
  }
  if (platform === "instagram") {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Rect x="4" y="4" width="16" height="16" rx="4.5" stroke={color} strokeWidth={strokeWidth} />
        <Circle cx="12" cy="12" r="3.5" stroke={color} strokeWidth={strokeWidth} />
        <Circle cx="17" cy="7" r="1" fill={color} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="3" y="6" width="18" height="12" rx="3.5" stroke={color} strokeWidth={strokeWidth} />
      <Path d="M10 9.5l5 2.5-5 2.5v-5z" fill={color} />
    </Svg>
  );
}

export function ChevronDownIcon({
  color,
  size = 16,
  strokeWidth = 2,
  rotated = false,
}: IconProps & { readonly rotated?: boolean }): React.ReactElement {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      style={rotated ? iconStyles.rotated : undefined}
    >
      <Polyline
        points="6 9 12 15 18 9"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
