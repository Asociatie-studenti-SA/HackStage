import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  DOCK_GEOMETRY,
  getTabLabel,
  getVisibleDockTabs,
  resolveOnBrandPalette,
} from "../../state/navigation.mjs";
import { useAppState } from "../../state/AppStateContext";
import { triggerSelectionHaptic } from "./haptics";
import { TabGlyphIcon } from "./TabGlyphIcon";

export interface LegacyTabNavigation {
  readonly navigate: (routeName: string) => void;
  readonly emit: (options: {
    readonly type: "tabPress" | "tabLongPress";
    readonly target: string;
    readonly canPreventDefault?: boolean;
  }) => { readonly defaultPrevented?: boolean };
}

export interface FloatingPillDockProps
  extends Pick<BottomTabBarProps, "state">,
    Partial<Omit<BottomTabBarProps, "state">> {
  readonly navigation?: LegacyTabNavigation;
  readonly enabledTiersOverride?: readonly number[];
}

export function FloatingPillDock({
  state,
  emitter,
  navigateToTab,
  insets,
  navigation,
  enabledTiersOverride,
}: FloatingPillDockProps): React.ReactElement | null {
  const safeAreaInsets = useSafeAreaInsets();
  const { enabledTiers, locale, themeMode, tokens } = useAppState();

  const activeTiers = enabledTiersOverride ?? enabledTiers;
  const visibleTabs = useMemo(() => getVisibleDockTabs(activeTiers), [activeTiers]);
  const onBrand = useMemo(
    () => resolveOnBrandPalette(themeMode, tokens),
    [themeMode, tokens],
  );

  const bottomOffset =
    Math.max(insets?.bottom ?? safeAreaInsets.bottom, 0) + DOCK_GEOMETRY.bottomInsetOffsetPt;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        dockContainer: {
          position: "absolute",
          left: DOCK_GEOMETRY.sideInsetPt,
          right: DOCK_GEOMETRY.sideInsetPt,
          bottom: bottomOffset,
          height: DOCK_GEOMETRY.heightPt,
          borderRadius: DOCK_GEOMETRY.borderRadiusPt,
          overflow: "hidden",
          borderWidth: themeMode === "sunlight_hbm" ? 1.5 : 0,
          borderColor: tokens.border.hairline,
          shadowColor: tokens.brand.plum,
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: themeMode === "light_plum" ? 0.18 : 0.35,
          shadowRadius: 12,
          elevation: 8,
        },
        gradientPill: {
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: DOCK_GEOMETRY.horizontalPaddingPt,
        },
        slotButton: {
          flex: 1,
          height: "100%",
          alignItems: "center",
          justifyContent: "center",
          paddingVertical: 4,
        },
        slotPressed: {
          transform: [{ scale: 0.96 }],
        },
        iconBoxBase: {
          width: DOCK_GEOMETRY.activeIconBoxSizePt,
          height: DOCK_GEOMETRY.activeIconBoxSizePt,
          borderRadius: DOCK_GEOMETRY.activeIconBoxRadiusPt,
          alignItems: "center",
          justifyContent: "center",
        },
        iconBoxActive: {
          backgroundColor: onBrand.activePillBgColor,
        },
        iconBoxInactive: {
          opacity: DOCK_GEOMETRY.inactiveOpacity,
        },
        labelBase: {
          fontSize: DOCK_GEOMETRY.labelFontSizePt,
          lineHeight: DOCK_GEOMETRY.labelLineHeightPt,
          includeFontPadding: false,
          textAlign: "center",
          marginTop: 1,
          color: onBrand.onBrandTextColor,
        },
        labelActive: {
          fontWeight: "700",
        },
        labelInactive: {
          fontWeight: "500",
          opacity: DOCK_GEOMETRY.inactiveOpacity,
        },
      }),
    [bottomOffset, onBrand, themeMode, tokens],
  );

  if (visibleTabs.length <= 1) {
    return null;
  }

  const focusedRouteName = state.routes[state.index]?.name;

  return (
    <View style={styles.dockContainer} pointerEvents="box-none" testID="floating-pill-dock">
      <LinearGradient
        colors={[tokens.brand.orchidStart, tokens.brand.dockEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradientPill}
      >
        {visibleTabs.map((tab) => {
          if (!tab) {
            return null;
          }
          const matchingRoute = state.routes.find((route) => route.name === tab.routeName);
          const isFocused = focusedRouteName === tab.routeName;
          const label = getTabLabel(tab, locale);

          const handlePress = () => {
            if (!matchingRoute) {
              navigation?.navigate(tab.routeName);
              return;
            }
            const event = emitter
              ? emitter.emit({
                  type: "tabPress",
                  target: matchingRoute.key,
                  canPreventDefault: true,
                })
              : navigation?.emit({
                  type: "tabPress",
                  target: matchingRoute.key,
                  canPreventDefault: true,
                });
            if (!isFocused && !event?.defaultPrevented) {
              if (navigateToTab) {
                navigateToTab(matchingRoute.key);
              } else {
                navigation?.navigate(matchingRoute.name);
              }
            }
          };

          const handleLongPress = () => {
            if (!matchingRoute) {
              return;
            }
            if (emitter) {
              emitter.emit({
                type: "tabLongPress",
                target: matchingRoute.key,
              });
              return;
            }
            navigation?.emit({
              type: "tabLongPress",
              target: matchingRoute.key,
            });
          };

          return (
            <Pressable
              key={tab.routeName}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={label}
              hitSlop={4}
              onPressIn={triggerSelectionHaptic}
              onPress={handlePress}
              onLongPress={handleLongPress}
              style={({ pressed }) => [styles.slotButton, pressed ? styles.slotPressed : null]}
              testID={`dock-tab-${tab.routeName}`}
            >
              <View
                style={[
                  styles.iconBoxBase,
                  isFocused ? styles.iconBoxActive : styles.iconBoxInactive,
                ]}
              >
                <TabGlyphIcon
                  name={tab.iconName}
                  color={isFocused ? onBrand.activeIconColor : onBrand.onBrandTextColor}
                  size={20}
                  strokeWidth={2}
                />
              </View>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                maxFontSizeMultiplier={DOCK_GEOMETRY.maxFontSizeMultiplier}
                style={[
                  styles.labelBase,
                  isFocused ? styles.labelActive : styles.labelInactive,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </LinearGradient>
    </View>
  );
}
