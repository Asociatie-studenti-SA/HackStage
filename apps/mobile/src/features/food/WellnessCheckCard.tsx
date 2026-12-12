import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Locale, WellnessCardModel } from "./contracts.ts";
import { getFoodCopy } from "./i18n.ts";
import { getFoodSemanticPalette, type ThemeMode } from "./tokensAdapter.ts";

export interface WellnessCheckCardProps {
  readonly model: WellnessCardModel | null;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onAllGood: (orderId: string) => void;
  readonly onReportSymptoms: (orderId: string) => void;
}

/**
 * +6h / 10:00 AM Silent In-App Wellness Card (docs/SPEC.md Section 10.2, Skill 05).
 * Strictly in-app only — uses 0 OS push notification slots.
 */
export function WellnessCheckCard({
  model,
  locale,
  themeMode,
  onAllGood,
  onReportSymptoms,
}: WellnessCheckCardProps): React.ReactElement | null {
  const copy = getFoodCopy(locale);
  const palette = useMemo(() => getFoodSemanticPalette(themeMode), [themeMode]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        card: {
          backgroundColor: palette.wellnessBg,
          borderRadius: 18,
          padding: 14,
          borderWidth: palette.borderWidth,
          borderColor: palette.wellnessBorder,
          gap: 8,
        },
        badge: {
          color: palette.wellnessInk,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
          letterSpacing: 0.4,
        },
        title: {
          color: palette.tokens.text.primary,
          fontSize: 15,
          lineHeight: 20,
          fontWeight: "700",
        },
        subtitle: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 17,
        },
        actionsRow: {
          flexDirection: "row",
          gap: 8,
          marginTop: 2,
        },
        goodBtn: {
          flex: 1,
          backgroundColor: palette.tokens.bg.surface,
          borderRadius: 12,
          paddingVertical: 10,
          alignItems: "center",
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
        },
        goodText: {
          color: palette.tokens.text.primary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        symptomBtn: {
          flex: 1,
          backgroundColor: palette.tokens.brand.plum,
          borderRadius: 12,
          paddingVertical: 10,
          alignItems: "center",
        },
        symptomText: {
          color: palette.pureWhite,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
      }),
    [palette],
  );

  if (!model || !model.visible) {
    return null;
  }

  return (
    <View style={styles.card} testID="wellness-6h-card">
      <Text style={styles.badge}>{copy.wellness.badge}</Text>
      <Text style={styles.title}>{copy.wellness.title}</Text>
      <Text style={styles.subtitle}>{copy.wellness.subtitle(model.vendor_name)}</Text>
      <View style={styles.actionsRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => onAllGood(model.order_id)}
          style={styles.goodBtn}
          testID="wellness-all-good-btn"
        >
          <Text style={styles.goodText}>{copy.wellness.allGoodCta}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => onReportSymptoms(model.order_id)}
          style={styles.symptomBtn}
          testID="wellness-symptoms-btn"
        >
          <Text style={styles.symptomText}>{copy.wellness.reportSymptomsCta}</Text>
        </Pressable>
      </View>
    </View>
  );
}
