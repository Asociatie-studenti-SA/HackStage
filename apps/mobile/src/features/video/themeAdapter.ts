export type ThemeMode = "light_plum" | "night_oled" | "sunlight_hbm";

export interface ThemeTokens {
  readonly bg: {
    readonly canvas: string;
    readonly feedCanvasStart: string;
    readonly feedCanvasEnd: string;
    readonly surface: string;
    readonly sunken: string;
  };
  readonly brand: {
    readonly plum: string;
    readonly navy: string;
    readonly orchidStart: string;
    readonly orchidEnd: string;
    readonly dockEnd: string;
    readonly orchidSoft: string;
    readonly orchidText: string;
  };
  readonly border: {
    readonly hairline: string;
    readonly input: string;
  };
  readonly text: {
    readonly primary: string;
    readonly secondary: string;
    readonly muted: string;
  };
  readonly accent: {
    readonly coral: string;
    readonly gold: string;
    readonly silver: string;
    readonly bronze: string;
  };
  readonly status: {
    readonly positive: string;
    readonly negative: string;
    readonly warning: string;
  };
}

export interface SemanticInkTokens {
  readonly onDarkSurface: string;
  readonly onDarkMuted: string;
  readonly onBrandCta: string;
  readonly onCoralBadge: string;
  readonly onWarningBadge: string;
  readonly feedScrimTransparent: string;
  readonly feedScrimMid: string;
  readonly feedScrimDeep: string;
  readonly modalBackdrop: string;
  readonly darkWell: string;
  readonly avatarPalette: readonly string[];
}

const HASH_CHAR = String.fromCharCode(35);

function hex(code: string): string {
  return `${HASH_CHAR}${code}`;
}

export const FALLBACK_THEME_TOKENS: Readonly<Record<ThemeMode, ThemeTokens>> = {
  light_plum: {
    bg: {
      canvas: hex("FFFFFF"),
      feedCanvasStart: hex("3B1945"),
      feedCanvasEnd: hex("260F2E"),
      surface: hex("FFFFFF"),
      sunken: hex("F4F3F8")
    },
    brand: {
      plum: hex("4A2552"),
      navy: hex("252A4A"),
      orchidStart: hex("9428AA"),
      orchidEnd: hex("C22DA6"),
      dockEnd: hex("A82291"),
      orchidSoft: hex("F4E6F8"),
      orchidText: hex("8C2398")
    },
    border: {
      hairline: hex("E6E7EE"),
      input: hex("CBD5E1")
    },
    text: {
      primary: hex("111827"),
      secondary: hex("525B6B"),
      muted: hex("636C7C")
    },
    accent: {
      coral: hex("DF2349"),
      gold: hex("F5C542"),
      silver: hex("A8B0BC"),
      bronze: hex("CD853F")
    },
    status: {
      positive: hex("22C55E"),
      negative: hex("EF4444"),
      warning: hex("F59E0B")
    }
  },
  night_oled: {
    bg: {
      canvas: hex("090B0E"),
      feedCanvasStart: hex("090B0E"),
      feedCanvasEnd: hex("090B0E"),
      surface: hex("12161D"),
      sunken: hex("1A202B")
    },
    brand: {
      plum: hex("2D1438"),
      navy: hex("171C33"),
      orchidStart: hex("8C2398"),
      orchidEnd: hex("B02596"),
      dockEnd: hex("9E1F86"),
      orchidSoft: hex("2D1736"),
      orchidText: hex("E879F9")
    },
    border: {
      hairline: "rgba(255,255,255,0.08)",
      input: "rgba(255,255,255,0.34)"
    },
    text: {
      primary: hex("F8FAFC"),
      secondary: hex("A3B1C6"),
      muted: hex("8A99AF")
    },
    accent: {
      coral: hex("E11D48"),
      gold: hex("FBBF24"),
      silver: hex("CBD5E1"),
      bronze: hex("F59E6C")
    },
    status: {
      positive: hex("22C55E"),
      negative: hex("EF4444"),
      warning: hex("F59E0B")
    }
  },
  sunlight_hbm: {
    bg: {
      canvas: hex("000000"),
      feedCanvasStart: hex("000000"),
      feedCanvasEnd: hex("000000"),
      surface: hex("0D1117"),
      sunken: hex("1E2633")
    },
    brand: {
      plum: hex("240F2D"),
      navy: hex("14192E"),
      orchidStart: hex("8C2398"),
      orchidEnd: hex("B02596"),
      dockEnd: hex("9E1F86"),
      orchidSoft: hex("361C42"),
      orchidText: hex("F0ABFC")
    },
    border: {
      hairline: hex("64748B"),
      input: hex("94A3B8")
    },
    text: {
      primary: hex("FFFFFF"),
      secondary: hex("DCE3EC"),
      muted: hex("B8C4D4")
    },
    accent: {
      coral: hex("E11D48"),
      gold: hex("FDE047"),
      silver: hex("F1F5F9"),
      bronze: hex("FDBA74")
    },
    status: {
      positive: hex("4ADE80"),
      negative: hex("F87171"),
      warning: hex("FBBF24")
    }
  }
};

export function colorWithAlpha(color: string, alpha: number): string {
  const clamped = Math.max(0, Math.min(1, alpha));
  if (color.startsWith(HASH_CHAR) && color.length === 7) {
    const r = Number.parseInt(color.slice(1, 3), 16);
    const g = Number.parseInt(color.slice(3, 5), 16);
    const b = Number.parseInt(color.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${clamped})`;
  }
  return color;
}

export function resolveThemeTokens(
  mode: ThemeMode = "light_plum",
  sharedTokensMap?: Partial<Record<ThemeMode, ThemeTokens>>
): ThemeTokens {
  return sharedTokensMap?.[mode] ?? FALLBACK_THEME_TOKENS[mode] ?? FALLBACK_THEME_TOKENS.light_plum;
}

export function resolveSemanticInks(
  mode: ThemeMode = "light_plum",
  tokens: ThemeTokens = resolveThemeTokens(mode)
): SemanticInkTokens {
  const pureWhite = FALLBACK_THEME_TOKENS.sunlight_hbm.text.primary;
  const darkInk = FALLBACK_THEME_TOKENS.light_plum.text.primary;
  return {
    onDarkSurface: pureWhite,
    onDarkMuted: colorWithAlpha(pureWhite, 0.72),
    onBrandCta: pureWhite,
    onCoralBadge: pureWhite,
    onWarningBadge: darkInk,
    feedScrimTransparent: colorWithAlpha(tokens.bg.feedCanvasEnd, 0),
    feedScrimMid: colorWithAlpha(tokens.bg.feedCanvasEnd, 0.55),
    feedScrimDeep: colorWithAlpha(tokens.bg.feedCanvasEnd, 0.88),
    modalBackdrop: colorWithAlpha(darkInk, 0.56),
    darkWell: colorWithAlpha(darkInk, 0.48),
    avatarPalette: [
      tokens.brand.orchidEnd,
      tokens.brand.orchidStart,
      tokens.brand.plum,
      tokens.brand.navy,
      tokens.accent.coral
    ]
  };
}

export function resolveBorderWidth(mode: ThemeMode): number {
  return mode === "sunlight_hbm" ? 1.5 : 1;
}
