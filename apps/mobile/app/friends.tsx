import React, { useMemo } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import { useAppState } from "../src/state/AppStateContext";
import {
  FriendsVectorIcon,
  computeInitials,
  getFriendsCopy,
  useFriendsStore,
  type Friend,
  type FriendsIconName,
  type FriendshipAction,
} from "../src/features/friends";

function triggerSelectionHaptic(): void {
  try {
    if (Platform.OS !== "web") {
      void Haptics.selectionAsync();
    }
  } catch {
    // Haptics are best-effort; unsupported hardware must never break the flow.
  }
}

interface FriendActionButton {
  readonly action: FriendshipAction;
  readonly label: string;
  readonly icon: FriendsIconName;
  readonly tone: "primary" | "neutral" | "danger";
}

export default function FriendsScreen(): React.ReactElement {
  const router = useRouter();
  const { tokens, locale } = useAppState();
  const {
    groups,
    visiblePins,
    shareLocationOnMap,
    applyAction,
    setShareLocation,
  } = useFriendsStore();

  const copy = useMemo(() => getFriendsCopy(locale), [locale]);
  const visiblePinIds = useMemo(
    () => new Set(visiblePins.map((pin) => pin.friendship_id)),
    [visiblePins],
  );

  const handleClose = (): void => {
    triggerSelectionHaptic();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const handleAction = (friendshipId: string, action: FriendshipAction): void => {
    triggerSelectionHaptic();
    applyAction(friendshipId, action);
  };

  const handleToggleShareLocation = (next: boolean): void => {
    triggerSelectionHaptic();
    setShareLocation(next);
  };

  const buttonsFor = (friend: Friend): readonly FriendActionButton[] => {
    if (friend.status === "pending" && friend.pending_direction === "incoming") {
      return [
        { action: "accept", label: copy.accept, icon: "check", tone: "primary" },
        { action: "decline", label: copy.decline, icon: "user-x", tone: "neutral" },
      ];
    }
    if (friend.status === "pending" && friend.pending_direction === "outgoing") {
      return [{ action: "cancel", label: copy.cancel, icon: "x", tone: "neutral" }];
    }
    if (friend.status === "accepted") {
      return [
        { action: "remove", label: copy.remove, icon: "trash", tone: "neutral" },
        { action: "block", label: copy.block, icon: "ban", tone: "danger" },
      ];
    }
    return [{ action: "unblock", label: copy.unblock, icon: "user-plus", tone: "primary" }];
  };

  const renderActionButton = (
    friendshipId: string,
    button: FriendActionButton,
  ): React.ReactElement => {
    const background =
      button.tone === "primary"
        ? tokens.brand.orchidStart
        : button.tone === "danger"
          ? tokens.accent.coral
          : tokens.bg.sunken;
    const foreground =
      button.tone === "neutral" ? tokens.text.primary : tokens.bg.canvas;
    return (
      <Pressable
        key={button.action}
        accessibilityRole="button"
        accessibilityLabel={button.label}
        onPress={() => handleAction(friendshipId, button.action)}
        style={({ pressed }) => [
          styles.actionButton,
          { backgroundColor: background, opacity: pressed ? 0.82 : 1 },
        ]}
      >
        <FriendsVectorIcon name={button.icon} color={foreground} size={15} />
        <Text style={[styles.actionButtonText, { color: foreground }]} numberOfLines={1}>
          {button.label}
        </Text>
      </Pressable>
    );
  };

  const renderFriendRow = (friend: Friend): React.ReactElement => {
    const initials = computeInitials(friend.display_name);
    const isOnMap = visiblePinIds.has(friend.id);
    const tag =
      friend.status === "pending" && friend.pending_direction === "incoming"
        ? copy.incomingTag
        : friend.status === "pending" && friend.pending_direction === "outgoing"
          ? copy.outgoingTag
          : null;

    return (
      <View
        key={friend.id}
        style={[
          styles.friendRow,
          { backgroundColor: tokens.bg.surface, borderColor: tokens.border.hairline },
        ]}
      >
        <View style={styles.friendHeader}>
          <View
            style={[styles.avatarPill, { backgroundColor: friend.avatar_color_token
              ? resolveTokenColor(friend.avatar_color_token, tokens)
              : tokens.brand.orchidStart }]}
          >
            <Text style={[styles.avatarInitials, { color: tokens.bg.canvas }]}>
              {initials}
            </Text>
          </View>
          <View style={styles.friendInfo}>
            <Text
              style={[styles.friendName, { color: tokens.text.primary }]}
              numberOfLines={1}
            >
              {friend.display_name}
            </Text>
            <Text
              style={[styles.friendHandle, { color: tokens.text.secondary }]}
              numberOfLines={1}
            >
              {friend.handle.startsWith("@") ? friend.handle : `@${friend.handle}`}
            </Text>
          </View>
          {isOnMap ? (
            <View style={[styles.mapBadge, { backgroundColor: tokens.brand.orchidSoft }]}>
              <FriendsVectorIcon name="map-pin" color={tokens.brand.orchidText} size={13} />
              <Text style={[styles.mapBadgeText, { color: tokens.brand.orchidText }]}>
                {copy.onMapBadge}
              </Text>
            </View>
          ) : null}
        </View>
        {tag ? (
          <Text style={[styles.friendTag, { color: tokens.text.muted }]}>{tag}</Text>
        ) : null}
        <View style={styles.actionRow}>
          {buttonsFor(friend).map((button) => renderActionButton(friend.id, button))}
        </View>
      </View>
    );
  };

  const renderSection = (
    title: string,
    items: readonly Friend[],
  ): React.ReactElement | null => {
    if (items.length === 0) {
      return null;
    }
    return (
      <View style={styles.sectionBlock}>
        <Text style={[styles.sectionHeader, { color: tokens.text.secondary }]}>
          {`${title} (${items.length})`}
        </Text>
        {items.map((friend) => renderFriendRow(friend))}
      </View>
    );
  };

  const hasAnyFriend =
    groups.pending.length + groups.accepted.length + groups.blocked.length > 0;

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[styles.safeArea, { backgroundColor: tokens.bg.canvas }]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerTextWrap}>
          <Text
            style={[styles.headerTitle, { color: tokens.text.primary }]}
            maxFontSizeMultiplier={1.25}
          >
            {copy.title}
          </Text>
          <Text style={[styles.headerSubtitle, { color: tokens.text.secondary }]}>
            {copy.subtitle}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.close}
          hitSlop={8}
          onPress={handleClose}
          style={({ pressed }) => [
            styles.closeButton,
            { backgroundColor: tokens.bg.sunken, opacity: pressed ? 0.78 : 1 },
          ]}
        >
          <FriendsVectorIcon name="x" color={tokens.text.primary} size={20} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.shareCard,
            { backgroundColor: tokens.brand.plum },
          ]}
        >
          <View style={styles.shareCardText}>
            <Text style={[styles.shareLabel, { color: tokens.bg.canvas }]}>
              {copy.shareLocationLabel}
            </Text>
            <Text style={[styles.shareHint, { color: tokens.accent.silver }]}>
              {shareLocationOnMap ? copy.shareLocationHintOn : copy.shareLocationHintOff}
            </Text>
          </View>
          <Switch
            value={shareLocationOnMap}
            onValueChange={handleToggleShareLocation}
            trackColor={{ false: tokens.brand.navy, true: tokens.brand.orchidStart }}
            thumbColor={tokens.bg.canvas}
            accessibilityLabel={copy.shareLocationLabel}
          />
        </View>

        {!shareLocationOnMap ? (
          <View
            style={[
              styles.noticeBanner,
              { backgroundColor: tokens.bg.sunken, borderColor: tokens.border.hairline },
            ]}
          >
            <Text style={[styles.noticeText, { color: tokens.text.secondary }]}>
              {copy.hiddenWhenOff}
            </Text>
          </View>
        ) : null}

        {hasAnyFriend ? (
          <>
            {renderSection(copy.sectionPending, groups.pending)}
            {renderSection(copy.sectionAccepted, groups.accepted)}
            {renderSection(copy.sectionBlocked, groups.blocked)}
          </>
        ) : (
          <View style={styles.emptyState}>
            <Text style={[styles.emptyTitle, { color: tokens.text.primary }]}>
              {copy.emptyTitle}
            </Text>
            <Text style={[styles.emptyBody, { color: tokens.text.secondary }]}>
              {copy.emptyBody}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

type ThemeTokenBundle = ReturnType<typeof useAppState>["tokens"];

/** Maps a `group.key` avatar token string to its resolved colour for the active theme. */
function resolveTokenColor(token: string, tokens: ThemeTokenBundle): string {
  const [group, key] = token.split(".");
  const groupRecord = (tokens as unknown as Record<string, Record<string, string>>)[group];
  const resolved = groupRecord ? groupRecord[key] : undefined;
  return resolved ?? tokens.brand.orchidStart;
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: 12,
  },
  headerTitle: {
    fontSize: 30,
    lineHeight: 40,
    fontWeight: "700",
    includeFontPadding: false,
  },
  headerSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    marginTop: 2,
    includeFontPadding: false,
  },
  closeButton: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  shareCard: {
    borderRadius: 20,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  shareCardText: {
    flex: 1,
    paddingRight: 12,
  },
  shareLabel: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    includeFontPadding: false,
  },
  shareHint: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    marginTop: 3,
    includeFontPadding: false,
  },
  noticeBanner: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  noticeText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    includeFontPadding: false,
  },
  sectionBlock: {
    marginBottom: 18,
  },
  sectionHeader: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    letterSpacing: 0.6,
    marginBottom: 8,
    marginLeft: 4,
    includeFontPadding: false,
  },
  friendRow: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  friendHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarPill: {
    width: 44,
    height: 44,
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarInitials: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    includeFontPadding: false,
  },
  friendInfo: {
    flex: 1,
  },
  friendName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    includeFontPadding: false,
  },
  friendHandle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    marginTop: 1,
    includeFontPadding: false,
  },
  mapBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  mapBadgeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
    includeFontPadding: false,
  },
  friendTag: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
    marginTop: 8,
    marginLeft: 56,
    includeFontPadding: false,
  },
  actionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  actionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    minHeight: 40,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  actionButtonText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    includeFontPadding: false,
  },
  emptyState: {
    alignItems: "center",
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: "700",
    includeFontPadding: false,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
    marginTop: 6,
    textAlign: "center",
    includeFontPadding: false,
  },
});
