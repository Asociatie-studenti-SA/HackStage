import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Locale } from "./contracts";
import { STAGE_UI_GEOMETRY } from "./motion";
import type { FanReliefBanner as FanReliefBannerModel, ReliefCta } from "./weather";
import { resolveBorderWidth, resolveReliefSurface, type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface FanReliefBannerProps {
  readonly banner: FanReliefBannerModel;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onPressCta: (cta: ReliefCta) => void;
}

/** SET ANULAT Fan Relief banner: refund + water CTAs, never wallet-gated. */
export function FanReliefBanner({
  banner,
  locale,
  themeMode,
  tokens,
  onPressCta
}: FanReliefBannerProps) {
  if (!banner.visible) return null;

  const surface = resolveReliefSurface(themeMode, tokens);
  const borderWidth = resolveBorderWidth(themeMode) + 0.5;
  const title = locale === "ro" ? banner.titleRo : banner.titleEn;

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        { backgroundColor: surface.background, borderColor: surface.border, borderWidth }
      ]}
    >
      <Text style={[styles.title, { color: surface.ink }]}>{title}</Text>
      <View style={styles.ctaRow}>
        {banner.ctas.map((cta) => (
          <Pressable
            key={cta.kind}
            accessibilityRole="button"
            onPress={() => onPressCta(cta)}
            style={[styles.cta, { borderColor: surface.border }]}
          >
            <Text style={[styles.ctaText, { color: surface.border }]}>
              {locale === "ro" ? cta.labelRo : cta.labelEn}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: STAGE_UI_GEOMETRY.bannerRadius,
    padding: 14,
    gap: 12
  },
  title: {
    fontSize: 15,
    fontWeight: "700"
  },
  ctaRow: {
    flexDirection: "row",
    gap: 10
  },
  cta: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 9999,
    paddingVertical: 10,
    alignItems: "center"
  },
  ctaText: {
    fontSize: 13,
    fontWeight: "700"
  }
});
