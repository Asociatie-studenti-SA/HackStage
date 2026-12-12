import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLayoutState } from "@shopify/flash-list";
import type {
  CampaignClaimResult,
  EscrowLedgerEntry,
  Locale,
  RankedPartnerCampaign,
  ThemeMode,
} from "./contracts.ts";
import { formatEurAmount, getPartnersCopy } from "./i18n.ts";
import { ChevronDownIcon, ShieldCheckIcon } from "./PartnerIcons.tsx";
import { computeNetPayoutPreview } from "./partnersLogic.ts";
import { getPartnerSemanticPalette, PARTNERS_GEOMETRY } from "./tokensAdapter.ts";

export interface EscrowDrawerProps {
  readonly campaign: RankedPartnerCampaign;
  readonly claim: CampaignClaimResult | null;
  readonly escrow: EscrowLedgerEntry | null;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
}

export function EscrowDrawer({
  campaign,
  claim,
  escrow,
  locale,
  themeMode,
}: EscrowDrawerProps): React.ReactElement {
  const [expanded, setExpanded] = useLayoutState(true);
  const copy = getPartnersCopy(locale);
  const palette = useMemo(() => getPartnerSemanticPalette(themeMode), [themeMode]);

  const activeStatus = escrow?.status ?? "BLOCAT";
  const isBlocked = activeStatus === "BLOCKED_COMPETITOR" || activeStatus === "DISPUTED_TAG_REMOVED";
  const isReleased = activeStatus === "ELIBERAT";

  const taxPreview = useMemo(() => {
    const grossCents = Math.max(campaign.payout_rate_eur_cents, 0);
    return {
      individual: computeNetPayoutPreview({ grossEurCents: grossCents, entityType: "INDIVIDUAL" }),
      pfa: computeNetPayoutPreview({ grossEurCents: grossCents, entityType: "PFA" }),
    };
  }, [campaign.payout_rate_eur_cents]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: {
          backgroundColor: palette.cerinteWellBg,
          borderRadius: PARTNERS_GEOMETRY.cerinteWellRadius,
          borderWidth: palette.borderWidth,
          borderColor: palette.cerinteWellBorder,
          paddingHorizontal: 12,
          paddingVertical: 10,
          gap: 8,
        },
        headerRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        },
        headerLeft: {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          flex: 1,
        },
        headerTitle: {
          color: palette.tokens.text.primary,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        statusChip: {
          paddingHorizontal: 8,
          paddingVertical: 3,
          borderRadius: 9999,
          backgroundColor: isBlocked
            ? palette.escrowNegativeBg
            : isReleased
              ? palette.escrowPositiveBg
              : palette.escrowWarningBg,
        },
        statusChipText: {
          color: isBlocked
            ? palette.escrowNegativeInk
            : isReleased
              ? palette.escrowPositiveInk
              : palette.escrowWarningInk,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
        },
        drawerBody: {
          minHeight: PARTNERS_GEOMETRY.escrowDrawerHeightPt,
          gap: 7,
          paddingTop: 2,
        },
        flowSummary: {
          color: palette.tokens.text.primary,
          fontSize: 12,
          lineHeight: 17,
          fontWeight: "700",
        },
        stepsRow: {
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
        },
        stepPill: {
          flex: 1,
          paddingVertical: 5,
          paddingHorizontal: 4,
          borderRadius: 8,
          backgroundColor: palette.tokens.bg.surface,
          borderWidth: palette.borderWidth,
          borderColor: palette.tokens.border.hairline,
          alignItems: "center",
        },
        stepPillActive: {
          backgroundColor: palette.tokens.brand.orchidSoft,
          borderColor: palette.tokens.brand.orchidText,
        },
        stepText: {
          color: palette.tokens.text.secondary,
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "600",
        },
        stepTextActive: {
          color: palette.tokens.brand.orchidText,
          fontWeight: "700",
        },
        visionNote: {
          color: palette.tokens.text.secondary,
          fontSize: 12,
          lineHeight: 17,
          fontWeight: "500",
        },
        taxBox: {
          gap: 2,
          paddingTop: 4,
          borderTopWidth: palette.borderWidth,
          borderTopColor: palette.tokens.border.hairline,
        },
        taxLine: {
          color: palette.tokens.text.secondary,
          fontSize: 11,
          lineHeight: 16,
          fontVariant: ["tabular-nums"],
        },
        ttlText: {
          color: palette.tokens.brand.orchidText,
          fontSize: 11,
          lineHeight: 15,
          fontWeight: "700",
          fontVariant: ["tabular-nums"],
        },
      }),
    [isBlocked, isReleased, palette],
  );

  const activeStepIndex =
    activeStatus === "ELIBERAT"
      ? 3
      : activeStatus === "T72_VERIFIED"
        ? 2
        : activeStatus === "T24_OK" || activeStatus === "T48_OK"
          ? 1
          : 0;

  return (
    <View style={styles.container} testID="escrow-vision-drawer">
      <Pressable
        accessibilityRole="button"
        onPress={() => setExpanded((prev) => !prev)}
        style={styles.headerRow}
        testID="escrow-drawer-toggle"
      >
        <View style={styles.headerLeft}>
          <ShieldCheckIcon color={palette.tokens.brand.orchidText} size={16} />
          <Text style={styles.headerTitle} numberOfLines={1}>
            {copy.detailSheet.escrowToggleTitle}
          </Text>
        </View>
        <View style={styles.statusChip}>
          <Text style={styles.statusChipText}>{copy.escrowStatuses[activeStatus]}</Text>
        </View>
        <ChevronDownIcon color={palette.tokens.text.secondary} size={16} rotated={expanded} />
      </Pressable>

      {expanded ? (
        <View style={styles.drawerBody} testID="escrow-drawer-body">
          <Text style={styles.flowSummary}>{copy.detailSheet.escrowFlowSummary}</Text>

          <View style={styles.stepsRow}>
            {copy.detailSheet.escrowSteps.map((step, index) => {
              const reached = !isBlocked && index <= activeStepIndex;
              return (
                <View
                  key={step}
                  style={[styles.stepPill, reached ? styles.stepPillActive : null]}
                >
                  <Text
                    style={[styles.stepText, reached ? styles.stepTextActive : null]}
                    numberOfLines={1}
                  >
                    {step}
                  </Text>
                </View>
              );
            })}
          </View>

          <Text style={styles.visionNote}>{copy.detailSheet.escrowVisionNote}</Text>

          {claim ? (
            <Text style={styles.ttlText}>
              {copy.detailSheet.claimedBadge(claim.ttl_hours)} · {claim.brand_handle}
            </Text>
          ) : null}

          {campaign.payout_rate_eur_cents > 0 ? (
            <View style={styles.taxBox}>
              <Text style={styles.taxLine}>
                {copy.detailSheet.taxIndividual(
                  formatEurAmount(taxPreview.individual.netEurCents, locale),
                  formatEurAmount(taxPreview.individual.withheldEurCents, locale),
                )}
              </Text>
              <Text style={styles.taxLine}>
                {copy.detailSheet.taxB2b(formatEurAmount(taxPreview.pfa.netEurCents, locale))} ·{" "}
                {copy.detailSheet.wristbandNote}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
