import React from "react";
import Svg, { Circle, Line, Path, Polyline } from "react-native-svg";

export type FriendsIconName =
  | "x"
  | "check"
  | "user-plus"
  | "user-x"
  | "map-pin"
  | "ban"
  | "trash";

interface IconProps {
  readonly name: FriendsIconName;
  readonly color: string;
  readonly size?: number;
  readonly strokeWidth?: number;
}

export function FriendsVectorIcon({
  name,
  color,
  size = 18,
  strokeWidth = 2,
}: IconProps): React.ReactElement {
  const common = {
    stroke: color,
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none" as const,
  };

  switch (name) {
    case "x":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Line x1="18" y1="6" x2="6" y2="18" {...common} />
          <Line x1="6" y1="6" x2="18" y2="18" {...common} />
        </Svg>
      );
    case "check":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Polyline points="20 6 9 17 4 12" {...common} />
        </Svg>
      );
    case "user-plus":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" {...common} />
          <Circle cx="9" cy="7" r="4" {...common} />
          <Line x1="19" y1="8" x2="19" y2="14" {...common} />
          <Line x1="22" y1="11" x2="16" y2="11" {...common} />
        </Svg>
      );
    case "user-x":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" {...common} />
          <Circle cx="9" cy="7" r="4" {...common} />
          <Line x1="17" y1="8" x2="22" y2="13" {...common} />
          <Line x1="22" y1="8" x2="17" y2="13" {...common} />
        </Svg>
      );
    case "map-pin":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M21 10c0 7-9 12-9 12s-9-5-9-12a9 9 0 0 1 18 0z" {...common} />
          <Circle cx="12" cy="10" r="3" {...common} />
        </Svg>
      );
    case "ban":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="10" {...common} />
          <Line x1="4.93" y1="4.93" x2="19.07" y2="19.07" {...common} />
        </Svg>
      );
    case "trash":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Polyline points="3 6 5 6 21 6" {...common} />
          <Path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" {...common} />
        </Svg>
      );
    default:
      return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" />;
  }
}
