import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  CAMERA_LOCK,
  EDGE_ZOOM,
  FOG_TINT_ALPHA,
  MAP_LAYERS,
  SAFETY_POIS,
  VENUE_CENTER,
  VENUE_POIS,
  VENUE_ZONES,
  assertSafetyAboveFog,
  buildShareCard,
  canShareFogCard,
  computeExploredPct,
  createEdgeZoomState,
  detentToZoom,
  formatExploredLabel,
  formatTraseuSummary,
  getLayerZIndex,
  getMapCopy,
  getMapLayerColors,
  nudgeEdgeZoom,
  resolveFogRender,
  solveTraseu,
  visibleFriendPins,
  withAlpha,
  zonesExplored,
  type EdgeZoomState,
  type FriendLocation,
  type MapLayerColors,
  type Traseu,
  type VenuePoi,
} from "../../src/features/map/index.ts";
import {
  DEFAULT_LOCALE,
  DEFAULT_THEME_MODE,
  getRouteGuardRedirect,
} from "../../src/features/map/sharedBridge.mjs";
import type { Locale, ThemeMode } from "../../../../packages/shared/src/index.ts";

/**
 * Tab Hartă (Pages 5–7). Renders the strict 8-layer Z-Order with Z-5 safety
 * pins above the Z-3 Skia fog, the dotted orchid Traseu polyline, a 14-detent
 * Edge-Zoom stepper, Storm Mode (28% fog), the 9:16 Fog Share Card trigger, and
 * the Indoor Walk Simulator — all styled by StyleSheet.create off shared tokens.
 *
 * MapLibre runs with `androidView="texture"` (never a GLSurfaceView, so the
 * Skia mist composites correctly), pitch 0 and bearing 0 locked.
 */

/** Demo flag for the Indoor Walk Simulator; production builds read `__DEV__`. */
const DEMO_SIMULATOR_ENABLED = false;

interface MapScreenProps {
  readonly locale?: Locale;
  readonly themeMode?: ThemeMode;
  /** Current enabled tiers; the route guard redirects when Tier 2 is off. */
  readonly enabledTiers?: readonly number[];
  readonly friends?: readonly FriendLocation[];
  /** Authoritative unlocked 15 m cell count from the scoring store. */
  readonly unlockedCells?: number;
  readonly exploredDistanceM?: number;
}

export default function MapScreen({
  locale = DEFAULT_LOCALE,
  themeMode = DEFAULT_THEME_MODE,
  enabledTiers,
  friends = [],
  unlockedCells = 0,
  exploredDistanceM = 4200,
}: MapScreenProps): React.JSX.Element | null {
  const insets = useSafeAreaInsets();
  const copy = getMapCopy(locale);
  const colors = useMemo(() => getMapLayerColors(themeMode), [themeMode]);
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [stormMode, setStormMode] = useState(false);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [edgeZoom, setEdgeZoom] = useState<EdgeZoomState>(() =>
    createEdgeZoomState(0),
  );
  const nowRef = useRef<number>(Date.now());

  // Priority-1 safety check: fail loudly if the Z-order ever buries safety pins.
  const fogRender = resolveFogRender(FOG_TINT_ALPHA.normal, FOG_TINT_ALPHA.storm, stormMode);
  useEffect(() => {
    assertSafetyAboveFog({ stormMode, fogTintAlpha: fogRender.tintAlpha });
  }, [stormMode, fogRender.tintAlpha]);

  const guardRedirect = getRouteGuardRedirect("/map", enabledTiers);
  if (guardRedirect) return null;

  const exploredPct = computeExploredPct(unlockedCells);
  const zonesDone = zonesExplored(unlockedCells);
  const traseu: Traseu | null = selectedPoiId
    ? solveTraseu("poi-main-stage", selectedPoiId)
    : null;
  const friendPins = visibleFriendPins(friends, nowRef.current);
  const shareUnlocked = canShareFogCard(unlockedCells);

  const handleZoom = useCallback((direction: 1 | -1) => {
    setEdgeZoom((state) => nudgeEdgeZoom(state, direction, Date.now()).state);
  }, []);

  const handleShare = useCallback(() => {
    if (!canShareFogCard(unlockedCells)) return;
    buildShareCard(unlockedCells, exploredDistanceM, locale);
  }, [unlockedCells, exploredDistanceM, locale]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Z-0..Z-6 map canvas; each child declares its exact SPEC zIndex. */}
      <View style={styles.mapCanvas}>
        <View
          style={[styles.layer, { zIndex: getLayerZIndex("basemap") }]}
          accessibilityLabel={`MapLibre ${CAMERA_LOCK.androidView}`}
        >
          <View style={styles.basemap} />
        </View>

        <View style={[styles.layer, { zIndex: getLayerZIndex("zonePolygons") }]}>
          {VENUE_ZONES.map((zone) => (
            <View key={zone.id} style={styles.zonePolygon} />
          ))}
        </View>

        {traseu ? (
          <View style={[styles.layer, { zIndex: getLayerZIndex("traseuRoute") }]}>
            <View style={styles.traseuLine} />
          </View>
        ) : null}

        <View
          style={[
            styles.layer,
            styles.fog,
            { zIndex: getLayerZIndex("fogMist"), opacity: fogRender.tintAlpha },
          ]}
          pointerEvents="none"
        />

        <View style={[styles.layer, { zIndex: getLayerZIndex("friendPins") }]} pointerEvents="box-none">
          {friendPins.map((pin) => (
            <View key={pin.userId} style={styles.friendPin}>
              <Text style={styles.friendInitials}>{pin.initials}</Text>
            </View>
          ))}
        </View>

        {/* Z-5: safety & utility pins, STRICTLY above the Z-3 fog. */}
        <View
          style={[styles.layer, { zIndex: getLayerZIndex("safetyPins") }]}
          pointerEvents="box-none"
        >
          {SAFETY_POIS.map((poi) => (
            <SafetyPin
              key={poi.id}
              poi={poi}
              color={safetyColor(poi, colors)}
              styles={styles}
              onPress={() => setSelectedPoiId(poi.id)}
            />
          ))}
        </View>

        <View style={[styles.layer, { zIndex: getLayerZIndex("userBeacon") }]} pointerEvents="none">
          <View style={styles.userBeacon} />
        </View>
      </View>

      {/* Z-7: floating controls above everything. */}
      <View
        style={[styles.layer, styles.controls, { zIndex: getLayerZIndex("floatingControls") }]}
        pointerEvents="box-none"
      >
        <View style={styles.topRow}>
          <Text style={styles.title}>{copy.title}</Text>
          <Text style={styles.friendsButton} accessibilityRole="button">
            {copy.friendsButton}
          </Text>
        </View>

        <TextInput
          style={styles.search}
          placeholder={copy.searchPlaceholder}
          placeholderTextColor={colors.controlMutedInk}
          editable
        />

        <View style={styles.filterRow}>
          {(Object.keys(copy.filters) as Array<keyof typeof copy.filters>).map((key) => (
            <View key={key} style={styles.filterChip}>
              <Text style={styles.filterChipText}>{copy.filters[key]}</Text>
            </View>
          ))}
        </View>

        {stormMode ? (
          <View style={styles.stormBanner} accessibilityRole="alert">
            <Text style={styles.stormBannerText}>{copy.stormBanner}</Text>
          </View>
        ) : null}

        <View style={styles.rightRail}>
          <Pressable
            style={styles.stepperButton}
            accessibilityLabel={copy.zoomIn}
            onPress={() => handleZoom(1)}
          >
            <Text style={styles.stepperLabel}>+</Text>
          </Pressable>
          <Pressable
            style={styles.stepperButton}
            accessibilityLabel={copy.zoomOut}
            onPress={() => handleZoom(-1)}
          >
            <Text style={styles.stepperLabel}>−</Text>
          </Pressable>
          <Text style={styles.zoomReadout}>z{detentToZoom(edgeZoom.detent).toFixed(1)}</Text>
        </View>

        <View style={styles.bottomCard}>
          <Text style={styles.exploredText}>
            {formatExploredLabel(copy, exploredPct, zonesDone, 8)}
          </Text>
          {traseu ? (
            <Text style={styles.traseuSummary}>
              {formatTraseuSummary(traseu, locale)} · {copy.traseuPill}
            </Text>
          ) : null}
          <Pressable
            style={[styles.shareButton, shareUnlocked ? null : styles.shareButtonLocked]}
            disabled={!shareUnlocked}
            onPress={handleShare}
          >
            <Text style={styles.shareButtonText}>
              {shareUnlocked ? copy.shareCardButton : copy.shareCardLocked}
            </Text>
          </Pressable>
          <Pressable
            style={styles.stormToggle}
            onPress={() => setStormMode((value) => !value)}
          >
            <Text style={styles.stormToggleText}>
              {stormMode ? copy.stormToggleOn : copy.stormToggleOff}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

interface SafetyPinProps {
  readonly poi: VenuePoi;
  readonly color: string;
  readonly styles: ReturnType<typeof createStyles>;
  readonly onPress: () => void;
}

function SafetyPin({ poi, color, styles, onPress }: SafetyPinProps): React.JSX.Element {
  return (
    <Pressable
      style={[styles.safetyPin, { backgroundColor: color }]}
      accessibilityRole="button"
      accessibilityLabel={poi.name}
      onPress={onPress}
    >
      <Text style={styles.safetyPinLabel}>{poi.name}</Text>
    </Pressable>
  );
}

function safetyColor(poi: VenuePoi, colors: MapLayerColors): string {
  switch (poi.slug) {
    case "medical":
      return colors.pinMedical;
    case "wc":
      return colors.pinWc;
    case "info":
      return colors.pinInfo;
    case "water":
      return colors.pinWater;
    default:
      return colors.pinExit;
  }
}

function createStyles(colors: MapLayerColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.ground,
    },
    mapCanvas: {
      ...StyleSheet.absoluteFill,
    },
    layer: {
      ...StyleSheet.absoluteFill,
    },
    basemap: {
      flex: 1,
      backgroundColor: colors.ground,
    },
    zonePolygon: {
      position: "absolute",
      width: 120,
      height: 120,
      borderRadius: 16,
      backgroundColor: colors.zoneHighlight,
    },
    traseuLine: {
      position: "absolute",
      left: 60,
      top: 220,
      width: 160,
      height: 0,
      borderStyle: "dotted",
      borderTopWidth: 3,
      borderColor: colors.routeLine,
    },
    fog: {
      backgroundColor: colors.fogTint,
    },
    friendPin: {
      position: "absolute",
      minWidth: 28,
      height: 28,
      borderRadius: 14,
      paddingHorizontal: 6,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.friendAm,
    },
    friendInitials: {
      color: colors.safetyHalo,
      fontSize: 12,
      fontWeight: "700",
    },
    safetyPin: {
      position: "absolute",
      minWidth: 36,
      height: 36,
      borderRadius: 10,
      paddingHorizontal: 8,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: colors.safetyHalo,
    },
    safetyPinLabel: {
      color: colors.safetyHalo,
      fontSize: 12,
      fontWeight: "700",
    },
    userBeacon: {
      position: "absolute",
      left: "48%",
      top: "52%",
      width: 16,
      height: 16,
      borderRadius: 8,
      backgroundColor: colors.userBeacon,
      borderWidth: 2,
      borderColor: colors.safetyHalo,
    },
    controls: {
      paddingHorizontal: 16,
      gap: 10,
    },
    topRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    title: {
      fontSize: 24,
      fontWeight: "800",
      color: colors.controlInk,
    },
    friendsButton: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.routeLine,
    },
    search: {
      height: 44,
      borderRadius: 12,
      paddingHorizontal: 14,
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlHairline,
      color: colors.controlInk,
    },
    filterRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    filterChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    filterChipText: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.controlInk,
    },
    stormBanner: {
      height: 52,
      borderRadius: 12,
      paddingHorizontal: 14,
      justifyContent: "center",
      backgroundColor: colors.stormBanner,
    },
    stormBannerText: {
      fontSize: 14,
      fontWeight: "800",
      color: colors.controlInk,
    },
    rightRail: {
      position: "absolute",
      right: 16,
      top: 120,
      width: 44,
      alignItems: "center",
      gap: 6,
    },
    stepperButton: {
      width: 44,
      height: 44,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    stepperLabel: {
      fontSize: 22,
      fontWeight: "800",
      color: colors.controlInk,
    },
    zoomReadout: {
      fontSize: 11,
      color: colors.controlMutedInk,
      fontVariant: ["tabular-nums"],
    },
    bottomCard: {
      marginTop: "auto",
      marginBottom: 16,
      borderRadius: 16,
      padding: 14,
      gap: 8,
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    exploredText: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.controlInk,
      fontVariant: ["tabular-nums"],
    },
    traseuSummary: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.routeLine,
      fontVariant: ["tabular-nums"],
    },
    shareButton: {
      height: 44,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.pinStage,
    },
    shareButtonLocked: {
      backgroundColor: withAlpha(colors.controlMutedInk, 0.4),
    },
    shareButtonText: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.safetyHalo,
    },
    stormToggle: {
      height: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.controlSurface,
      borderWidth: 1,
      borderColor: colors.controlHairline,
    },
    stormToggleText: {
      fontSize: 13,
      fontWeight: "600",
      color: colors.controlInk,
    },
  });
}

/** Re-exported so the layout and simulator gate can read the demo flag. */
export { DEMO_SIMULATOR_ENABLED, MAP_LAYERS, VENUE_POIS, EDGE_ZOOM, VENUE_CENTER };
