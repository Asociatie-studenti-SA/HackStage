import React from "react";
import Svg, { Circle, Path, Polygon } from "react-native-svg";

export interface StageIconProps {
  readonly size?: number;
  readonly color: string;
  readonly filled?: boolean;
}

export function ThumbUpIcon({ size = 20, color }: StageIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M7 10v10H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3Zm3 0 3.2-6.4A1.8 1.8 0 0 1 15 2.6c1 .3 1.6 1.3 1.4 2.3L15.8 9H20a2 2 0 0 1 2 2.3l-1.1 7A2 2 0 0 1 18.9 20H10V10Z"
        fill={color}
      />
    </Svg>
  );
}

export function ThumbDownIcon({ size = 20, color }: StageIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M17 14V4h3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-3Zm-3 0-3.2 6.4A1.8 1.8 0 0 1 9 21.4c-1-.3-1.6-1.3-1.4-2.3L8.2 15H4a2 2 0 0 1-2-2.3l1.1-7A2 2 0 0 1 5.1 4H14v10Z"
        fill={color}
      />
    </Svg>
  );
}

export function BellIcon({ size = 20, color, filled = false }: StageIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9Z"
        fill={filled ? color : "none"}
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Path
        d="M13.73 21a2 2 0 0 1-3.46 0"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function PlayIcon({ size = 20, color }: StageIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polygon points="8,5 19,12 8,19" fill={color} />
    </Svg>
  );
}

export function LiveDotIcon({ size = 10, color }: StageIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 10 10" fill="none">
      <Circle cx={5} cy={5} r={5} fill={color} />
    </Svg>
  );
}

export function EyeIcon({ size = 16, color }: StageIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={1.8} />
    </Svg>
  );
}

export function ChevronRightIcon({ size = 18, color }: StageIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="m9 6 6 6-6 6"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
