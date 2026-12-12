import React, { useCallback, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderUtilityButtons } from "../../components/ui/HeaderUtilityButtons";
import type { LineupEntry, Locale, LiveCamera, TopTrack } from "./contracts";
import { getStageCopy } from "./i18n";
import { CameraModal } from "./CameraModal";
import { FanReliefBanner } from "./FanReliefBanner";
import { LiveCamerasBand } from "./LiveCamerasBand";
import { LiveHero } from "./LiveHero";
import { LightshowOverlay } from "./LightshowOverlay";
import { prepareLightshowCue, type PreparedCue } from "./lightshow";
import { STAGE_UI_GEOMETRY } from "./motion";
import { StageSandboxStore } from "./sandboxApi";
import { TopTracksBand } from "./TopTracksBand";
import { UrmeazaCarousel } from "./UrmeazaCarousel";
import {
  openDeepLink,
  triggerRejectHaptic,
  triggerVoteHaptic
} from "./expoAdapters";
import type { ReliefCta } from "./weather";
import { type ThemeMode, type ThemeTokens } from "./tokensAdapter";

export interface StageScreenProps {
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly tokens: ThemeTokens;
  readonly onOpenSettings: () => void;
  readonly onOpenNotifications: () => void;
}

/** Assembles the four Page 2 editorial bands plus the SET ANULAT banner. */
export function StageScreen({
  locale,
  themeMode,
  tokens,
  onOpenSettings,
  onOpenNotifications
}: StageScreenProps) {
  const insets = useSafeAreaInsets();
  const copy = getStageCopy(locale);
  const storeRef = useRef(new StageSandboxStore());
  const store = storeRef.current;

  const liveSet = useMemo(() => store.getLiveSet(), [store]);
  const banner = useMemo(() => store.getFanReliefBanner(), [store]);

  const [sentiment, setSentiment] = useState(() => store.getSentiment());
  const [lineup, setLineup] = useState<readonly LineupEntry[]>(() => store.getLineup());
  const [activeCamera, setActiveCamera] = useState<LiveCamera | null>(null);
  const [lightshowCue, setLightshowCue] = useState<PreparedCue | null>(null);
  const lastVoteAtRef = useRef<number>(Number.NEGATIVE_INFINITY);

  const handleVote = useCallback(
    (choice: "up" | "down") => {
      const now = Date.now();
      const msSinceLastVote = now - lastVoteAtRef.current;
      const decision = store.castVote(choice, msSinceLastVote);
      if (decision.ok) {
        lastVoteAtRef.current = now;
        setSentiment(store.getSentiment());
        triggerVoteHaptic();
      } else {
        triggerRejectHaptic();
      }
    },
    [store]
  );

  const handleToggleBell = useCallback(
    (entry: LineupEntry) => {
      store.toggleLineupBell(entry.id);
      setLineup(store.getLineup());
    },
    [store]
  );

  const handlePlayTrack = useCallback((track: TopTrack) => {
    void openDeepLink(track.outboundUrl ?? track.previewUrl ?? "");
  }, []);

  const handleReliefCta = useCallback((cta: ReliefCta) => {
    void openDeepLink(cta.deepLink);
  }, []);

  const handlePressLightshow = useCallback(() => {
    // Safe-mosaic fallback cue: frequency is clamped <= 2.5 Hz inside prepare.
    const cue = prepareLightshowCue(
      {
        scriptId: "stage-lightshow",
        startAtUtcMs: Date.now(),
        requestedHz: 2,
        gentleGlow: false
      },
      { cameraBusy: true, torchSupported: false, thermalThrottled: false, gentleGlow: false },
      0
    );
    setLightshowCue(cue);
  }, []);

  return (
    <View style={[styles.root, { backgroundColor: tokens.bg.canvas }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Text style={[styles.title, { color: tokens.text.primary }]}>{copy.title}</Text>
        <HeaderUtilityButtons
          onPressSettings={onOpenSettings}
          onPressNotifications={onOpenNotifications}
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + STAGE_UI_GEOMETRY.bottomDockClearance }
        ]}
      >
        <FanReliefBanner
          banner={banner}
          locale={locale}
          themeMode={themeMode}
          tokens={tokens}
          onPressCta={handleReliefCta}
        />

        <LiveHero
          set={liveSet}
          sentiment={sentiment}
          copy={copy}
          locale={locale}
          themeMode={themeMode}
          tokens={tokens}
          onOpenArtist={() => undefined}
          onVote={handleVote}
          onPressLightshow={handlePressLightshow}
        />

        <TopTracksBand
          tracks={store.getTopTracks()}
          copy={copy}
          themeMode={themeMode}
          tokens={tokens}
          onPlay={handlePlayTrack}
          onSeeAll={() => openDeepLink("stagebuddy://stage/tracks")}
        />

        <LiveCamerasBand
          cameras={store.getCameras()}
          copy={copy}
          locale={locale}
          themeMode={themeMode}
          tokens={tokens}
          onOpenCamera={setActiveCamera}
        />

        <UrmeazaCarousel
          entries={lineup}
          copy={copy}
          themeMode={themeMode}
          tokens={tokens}
          onToggleBell={handleToggleBell}
        />
      </ScrollView>

      <CameraModal
        camera={activeCamera}
        copy={copy}
        locale={locale}
        themeMode={themeMode}
        tokens={tokens}
        onClose={() => setActiveCamera(null)}
      />

      <LightshowOverlay
        cue={lightshowCue}
        copy={copy}
        themeMode={themeMode}
        tokens={tokens}
        onClose={() => setLightshowCue(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  title: {
    fontSize: 30,
    fontWeight: "700"
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 24
  }
});
