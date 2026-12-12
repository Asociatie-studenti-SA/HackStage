import React from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";

export type UiGlyphName =
  | "home"
  | "map"
  | "mic"
  | "trophy"
  | "utensils"
  | "handshake"
  | "settings"
  | "bell"
  | "close"
  | "ticket";

export interface TabGlyphIconProps {
  readonly name: UiGlyphName;
  readonly color: string;
  readonly size?: number;
  readonly strokeWidth?: number;
}

export function TabGlyphIcon({
  name,
  color,
  size = 20,
  strokeWidth = 2,
}: TabGlyphIconProps): React.ReactElement {
  const strokeProps = {
    stroke: color,
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none" as const,
  };

  switch (name) {
    case "home":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M3 10.5L12 3l9 7.5V20a1.5 1.5 0 0 1-1.5 1.5H4.5A1.5 1.5 0 0 1 3 20v-9.5z" {...strokeProps} />
          <Path d="M9.5 21.5V14h5v7.5" {...strokeProps} />
        </Svg>
      );

    case "map":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M3 6l6-2.5L15 6l6-2.5V18l-6 2.5L9 18l-6 2.5V6z" {...strokeProps} />
          <Path d="M9 3.5V18" {...strokeProps} />
          <Path d="M15 6v14.5" {...strokeProps} />
        </Svg>
      );

    case "mic":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Rect x="9" y="3" width="6" height="11" rx="3" {...strokeProps} />
          <Path d="M5 11a7 7 0 0 0 14 0" {...strokeProps} />
          <Path d="M12 18v3.5" {...strokeProps} />
          <Path d="M8.5 21.5h7" {...strokeProps} />
        </Svg>
      );

    case "trophy":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M7 4h10v5a5 5 0 0 1-10 0V4z" {...strokeProps} />
          <Path d="M7 6H4.5A1.5 1.5 0 0 0 3 7.5V8a3 3 0 0 0 3 3h1" {...strokeProps} />
          <Path d="M17 6h2.5A1.5 1.5 0 0 1 21 7.5V8a3 3 0 0 1-3 3h-1" {...strokeProps} />
          <Path d="M12 14v4" {...strokeProps} />
          <Path d="M8 21h8" {...strokeProps} />
        </Svg>
      );

    case "utensils":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M5 3v7a3 3 0 0 0 6 0V3" {...strokeProps} />
          <Path d="M8 3v18" {...strokeProps} />
          <Path d="M16 3c2 2.5 2.5 6 2 9h-2v9" {...strokeProps} />
        </Svg>
      );

    case "handshake":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Rect x="3" y="7" width="18" height="13" rx="2.5" {...strokeProps} />
          <Path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h5A1.5 1.5 0 0 1 16 5.5V7" {...strokeProps} />
          <Path d="M3 12.5h18" {...strokeProps} />
        </Svg>
      );

    case "settings":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Circle cx="12" cy="12" r="3.2" {...strokeProps} />
          <Path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            {...strokeProps}
          />
        </Svg>
      );

    case "bell":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M18 8.5a6 6 0 1 0-12 0c0 6-2.5 7.5-2.5 7.5h17S18 14.5 18 8.5z" {...strokeProps} />
          <Path d="M10 19.5a2.2 2.2 0 0 0 4 0" {...strokeProps} />
        </Svg>
      );

    case "close":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d="M6 6l12 12" {...strokeProps} />
          <Path d="M18 6L6 18" {...strokeProps} />
        </Svg>
      );

    case "ticket":
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path
            d="M3 8.5A1.5 1.5 0 0 1 4.5 7h15A1.5 1.5 0 0 1 21 8.5v2a2 2 0 0 0 0 4v2a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5v-2a2 2 0 0 0 0-4v-2z"
            {...strokeProps}
          />
          <Path d="M9.5 7v11" {...strokeProps} />
        </Svg>
      );
  }
}
