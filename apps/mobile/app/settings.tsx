import React, { useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import {
  formatVersionLabel,
  getCopy,
  getDerivedModalSurfaces,
  getThemeTokens,
  getVisibleSettingsSections,
  SettingsVectorIcon,
  type Locale,
  type SettingsToggleKey,
  type ThemeMode,
  useSettingsStore,
} from "../src/features/settings";

const CARD_PRESS_SPRING = {
  mass: 1,
  stiffness: 500,
  damping: 35,
  reduceMotion: ReduceMotion.System,
};

function triggerSelectionHaptic(): void {
  try {
    if (Platform.OS !== "web") {
      void Haptics.selectionAsync();
    }
  } catch {
    // Ignore haptic failures on unsupported hardware.
  }
}

type ActiveModal =
  | "none"
  | "edit_profile"
  | "language"
  | "theme"
  | "help"
  | "privacy"
  | "delete_confirm";

export default function SettingsScreen(): React.ReactElement {
  const router = useRouter();
  const {
    profile,
    settings,
    enabledTiers,
    demoWalkEnabled,
    isSignedOut,
    isDeleted,
    updateSettings,
    updateProfile,
    signOut,
    deleteAccount,
    tapVersion,
  } = useSettingsStore();

  const tokens = useMemo(() => getThemeTokens(settings.theme_mode), [settings.theme_mode]);
  const surfaces = useMemo(
    () => getDerivedModalSurfaces(settings.theme_mode),
    [settings.theme_mode],
  );
  const copy = useMemo(() => getCopy(settings.locale), [settings.locale]);
  const visibleSections = useMemo(
    () => getVisibleSettingsSections(enabledTiers, settings, settings.locale),
    [enabledTiers, settings, settings.locale],
  );

  const [activeModal, setActiveModal] = useState<ActiveModal>("none");
  const [draftName, setDraftName] = useState(profile.display_name);
  const [draftHandle, setDraftHandle] = useState(profile.handle);
  const [profileError, setProfileError] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const profileScale = useSharedValue(1);
  const profileAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: profileScale.value }],
  }));

  const handleClose = (): void => {
    triggerSelectionHaptic();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  const handleToggleSwitch = (key: SettingsToggleKey, nextValue: boolean): void => {
    triggerSelectionHaptic();
    void updateSettings({ [key]: nextValue });
  };

  const handleOpenProfileEditor = (): void => {
    triggerSelectionHaptic();
    setDraftName(profile.display_name);
    setDraftHandle(profile.handle);
    setProfileError(false);
    setActiveModal("edit_profile");
  };

  const handleSaveProfile = (): void => {
    triggerSelectionHaptic();
    const saved = updateProfile(draftName, draftHandle);
    if (!saved) {
      setProfileError(true);
      return;
    }
    setProfileError(false);
    setActiveModal("none");
  };

  const handleSelectLocale = (locale: Locale): void => {
    triggerSelectionHaptic();
    void updateSettings({ locale });
    setActiveModal("none");
  };

  const handleSelectTheme = (themeMode: ThemeMode): void => {
    triggerSelectionHaptic();
    void updateSettings({ theme_mode: themeMode });
    setActiveModal("none");
  };

  const handleSignOut = (): void => {
    triggerSelectionHaptic();
    signOut();
    setStatusBanner(copy.signedOutBanner);
  };

  const handleConfirmDeleteAccount = async (): Promise<void> => {
    triggerSelectionHaptic();
    await deleteAccount();
    setActiveModal("none");
    setStatusBanner(copy.accountDeletedStatus);
  };

  const handleVersionTap = (): void => {
    const toggled = tapVersion(Date.now());
    if (toggled) {
      triggerSelectionHaptic();
      if (enabledTiers.includes(2)) {
        setStatusBanner(
          !demoWalkEnabled ? copy.demoWalkEnabledBadge : copy.demoWalkDisabledBadge,
        );
      }
    }
  };

  const renderRowPressAction = (rowId: string, settingKey?: string): (() => void) | undefined => {
    if (settingKey === "locale") {
      return () => {
        triggerSelectionHaptic();
        setActiveModal("language");
      };
    }
    if (settingKey === "theme_mode") {
      return () => {
        triggerSelectionHaptic();
        setActiveModal("theme");
      };
    }
    if (rowId === "help_support") {
      return () => {
        triggerSelectionHaptic();
        setActiveModal("help");
      };
    }
    if (rowId === "terms_privacy") {
      return () => {
        triggerSelectionHaptic();
        setActiveModal("privacy");
      };
    }
    return undefined;
  };

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[styles.safeArea, { backgroundColor: tokens.bg.canvas }]}
    >
      <View style={styles.headerRow}>
        <Text
          style={[styles.headerTitle, { color: tokens.text.primary }]}
          maxFontSizeMultiplier={1.25}
        >
          {copy.settingsTitle}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.cancel}
          hitSlop={8}
          onPress={handleClose}
          style={({ pressed }) => [
            styles.closeButton,
            { backgroundColor: tokens.bg.sunken, opacity: pressed ? 0.78 : 1 },
          ]}
        >
          <SettingsVectorIcon name="x" color={tokens.text.primary} size={20} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={[
            styles.profileCard,
            { backgroundColor: tokens.brand.plum },
            profileAnimatedStyle,
          ]}
        >
          <View style={[styles.avatarCircle, { backgroundColor: tokens.brand.orchidStart }]}>
            <Text style={[styles.avatarInitials, { color: surfaces.onDarkInk }]}>
              {profile.initials}
            </Text>
          </View>
          <View style={styles.profileInfo}>
            <Text
              numberOfLines={1}
              style={[styles.profileName, { color: surfaces.onDarkInk }]}
            >
              {profile.display_name}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.profileHandle, { color: surfaces.onDarkSubtleInk }]}
            >
              {profile.handle.startsWith("@") ? profile.handle : `@${profile.handle}`}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPressIn={() => {
              profileScale.value = withSpring(0.97, CARD_PRESS_SPRING);
            }}
            onPressOut={() => {
              profileScale.value = withSpring(1, CARD_PRESS_SPRING);
            }}
            onPress={handleOpenProfileEditor}
            style={({ pressed }) => [
              styles.editPill,
              { backgroundColor: surfaces.editButtonBg, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={[styles.editPillText, { color: surfaces.editButtonText }]}>
              {copy.editProfile}
            </Text>
          </Pressable>
        </Animated.View>

        {statusBanner ? (
          <View
            style={[
              styles.statusBanner,
              {
                backgroundColor: tokens.bg.sunken,
                borderColor: tokens.border.hairline,
                borderWidth: surfaces.hairlineWidth,
              },
            ]}
          >
            <Text style={[styles.statusBannerText, { color: tokens.text.primary }]}>
              {statusBanner}
            </Text>
          </View>
        ) : null}

        {visibleSections.map((section) => (
          <View key={section.id} style={styles.sectionBlock}>
            <Text style={[styles.sectionHeader, { color: tokens.text.secondary }]}>
              {section.title}
            </Text>
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: tokens.bg.surface,
                  borderColor: tokens.border.hairline,
                  borderWidth: surfaces.hairlineWidth,
                },
              ]}
            >
              {section.rows.map((row, index) => {
                const isLast = index === section.rows.length - 1;
                const onPressRow = renderRowPressAction(row.id, row.settingKey);

                const rowContent = (
                  <View style={styles.settingRow}>
                    <View
                      style={[
                        styles.rowIconWell,
                        { backgroundColor: tokens.brand.orchidSoft },
                      ]}
                    >
                      <SettingsVectorIcon
                        name={row.icon}
                        color={tokens.brand.orchidText}
                        size={18}
                      />
                    </View>
                    <Text
                      style={[styles.rowLabel, { color: tokens.text.primary }]}
                      numberOfLines={2}
                    >
                      {row.label}
                    </Text>

                    {row.kind === "switch" && row.settingKey ? (
                      <Switch
                        value={Boolean(row.booleanValue)}
                        onValueChange={(next) =>
                          handleToggleSwitch(row.settingKey as SettingsToggleKey, next)
                        }
                        trackColor={{
                          false: surfaces.switchOffTrack,
                          true: tokens.brand.orchidStart,
                        }}
                        thumbColor={surfaces.switchThumb}
                        accessibilityLabel={row.label}
                      />
                    ) : (
                      <View style={styles.rowTrailing}>
                        {row.displayValue ? (
                          <Text
                            style={[styles.rowValueText, { color: tokens.text.secondary }]}
                            numberOfLines={1}
                          >
                            {row.displayValue}
                          </Text>
                        ) : null}
                        <SettingsVectorIcon
                          name="chevron-right"
                          color={tokens.text.muted}
                          size={18}
                        />
                      </View>
                    )}
                  </View>
                );

                return (
                  <View key={row.id}>
                    {onPressRow ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={onPressRow}
                        style={({ pressed }) => [{ opacity: pressed ? 0.72 : 1 }]}
                      >
                        {rowContent}
                      </Pressable>
                    ) : (
                      rowContent
                    )}
                    {!isLast ? (
                      <View
                        style={[
                          styles.divider,
                          {
                            backgroundColor: tokens.border.hairline,
                            height: surfaces.hairlineWidth,
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        ))}

        <Pressable
          accessibilityRole="button"
          disabled={isSignedOut && isDeleted}
          onPress={handleSignOut}
          style={({ pressed }) => [
            styles.signOutButton,
            {
              backgroundColor: surfaces.dangerPillBg,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <SettingsVectorIcon name="log-out" color={surfaces.dangerIcon} size={18} />
          <Text style={[styles.signOutText, { color: tokens.text.primary }]}>
            {copy.signOut}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="text"
          onPress={handleVersionTap}
          hitSlop={10}
          style={styles.versionFooter}
        >
          <Text style={[styles.versionText, { color: tokens.text.muted }]}>
            {formatVersionLabel(settings.locale)}
          </Text>
        </Pressable>
      </ScrollView>

      <Modal
        transparent
        animationType="fade"
        visible={activeModal !== "none"}
        onRequestClose={() => setActiveModal("none")}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: tokens.bg.surface,
                borderColor: tokens.border.hairline,
                borderWidth: surfaces.hairlineWidth,
              },
            ]}
          >
            {activeModal === "edit_profile" ? (
              <View>
                <Text style={[styles.modalTitle, { color: tokens.text.primary }]}>
                  {copy.editProfile}
                </Text>
                <Text style={[styles.fieldLabel, { color: tokens.text.secondary }]}>
                  {copy.displayNameLabel}
                </Text>
                <TextInput
                  value={draftName}
                  onChangeText={setDraftName}
                  style={[
                    styles.textInput,
                    {
                      borderColor: tokens.border.input,
                      color: tokens.text.primary,
                      backgroundColor: tokens.bg.sunken,
                    },
                  ]}
                  placeholder={copy.displayNameLabel}
                  placeholderTextColor={tokens.text.muted}
                />
                <Text style={[styles.fieldLabel, { color: tokens.text.secondary }]}>
                  {copy.handleLabel}
                </Text>
                <TextInput
                  value={draftHandle}
                  onChangeText={setDraftHandle}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.textInput,
                    {
                      borderColor: tokens.border.input,
                      color: tokens.text.primary,
                      backgroundColor: tokens.bg.sunken,
                    },
                  ]}
                  placeholder="tag"
                  placeholderTextColor={tokens.text.muted}
                />
                {profileError ? (
                  <Text style={[styles.errorText, { color: tokens.status.negative }]}>
                    {copy.profileValidationError}
                  </Text>
                ) : null}
                <View style={styles.modalActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setActiveModal("none")}
                    style={[styles.secondaryModalBtn, { backgroundColor: tokens.bg.sunken }]}
                  >
                    <Text style={[styles.secondaryModalBtnText, { color: tokens.text.primary }]}>
                      {copy.cancel}
                    </Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={handleSaveProfile}>
                    <LinearGradient
                      colors={[tokens.brand.orchidStart, tokens.brand.orchidEnd]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.primaryModalBtn}
                    >
                      <Text style={[styles.primaryModalBtnText, { color: surfaces.onDarkInk }]}>
                        {copy.saveProfile}
                      </Text>
                    </LinearGradient>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {activeModal === "language" ? (
              <View>
                <Text style={[styles.modalTitle, { color: tokens.text.primary }]}>
                  {copy.languagePickerTitle}
                </Text>
                {(["ro", "en"] as const).map((localeOption) => {
                  const active = settings.locale === localeOption;
                  return (
                    <Pressable
                      key={localeOption}
                      accessibilityRole="button"
                      onPress={() => handleSelectLocale(localeOption)}
                      style={[
                        styles.optionItem,
                        {
                          backgroundColor: active ? tokens.brand.orchidSoft : tokens.bg.sunken,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.optionItemText,
                          {
                            color: active ? tokens.brand.orchidText : tokens.text.primary,
                          },
                        ]}
                      >
                        {copy.languageNames[localeOption]}
                      </Text>
                      {active ? (
                        <SettingsVectorIcon
                          name="check"
                          color={tokens.brand.orchidText}
                          size={18}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setActiveModal("none")}
                  style={[styles.secondaryModalBtn, { backgroundColor: tokens.bg.sunken, marginTop: 8 }]}
                >
                  <Text style={[styles.secondaryModalBtnText, { color: tokens.text.primary }]}>
                    {copy.cancel}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {activeModal === "theme" ? (
              <View>
                <Text style={[styles.modalTitle, { color: tokens.text.primary }]}>
                  {copy.themePickerTitle}
                </Text>
                {(["light_plum", "night_oled", "sunlight_hbm"] as const).map((modeOption) => {
                  const active = settings.theme_mode === modeOption;
                  return (
                    <Pressable
                      key={modeOption}
                      accessibilityRole="button"
                      onPress={() => handleSelectTheme(modeOption)}
                      style={[
                        styles.optionItem,
                        {
                          backgroundColor: active ? tokens.brand.orchidSoft : tokens.bg.sunken,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.optionItemText,
                          {
                            color: active ? tokens.brand.orchidText : tokens.text.primary,
                          },
                        ]}
                      >
                        {copy.themeNames[modeOption]}
                      </Text>
                      {active ? (
                        <SettingsVectorIcon
                          name="check"
                          color={tokens.brand.orchidText}
                          size={18}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setActiveModal("none")}
                  style={[styles.secondaryModalBtn, { backgroundColor: tokens.bg.sunken, marginTop: 8 }]}
                >
                  <Text style={[styles.secondaryModalBtnText, { color: tokens.text.primary }]}>
                    {copy.cancel}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {activeModal === "help" ? (
              <View>
                <Text style={[styles.modalTitle, { color: tokens.text.primary }]}>
                  {copy.helpTitle}
                </Text>
                <Text style={[styles.modalBodyText, { color: tokens.text.secondary }]}>
                  {copy.helpBody}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setActiveModal("none")}
                  style={[styles.secondaryModalBtn, { backgroundColor: tokens.brand.orchidSoft }]}
                >
                  <Text style={[styles.secondaryModalBtnText, { color: tokens.brand.orchidText }]}>
                    OK
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {activeModal === "privacy" ? (
              <View>
                <Text style={[styles.modalTitle, { color: tokens.text.primary }]}>
                  {copy.privacyTitle}
                </Text>
                <Text style={[styles.modalBodyText, { color: tokens.text.secondary }]}>
                  {copy.privacyBody}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setActiveModal("delete_confirm")}
                  style={[
                    styles.dangerModalBtn,
                    { backgroundColor: surfaces.dangerPillBg },
                  ]}
                >
                  <Text style={[styles.dangerModalBtnText, { color: tokens.text.primary }]}>
                    {copy.deleteAccountButton}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setActiveModal("none")}
                  style={[styles.secondaryModalBtn, { backgroundColor: tokens.bg.sunken, marginTop: 10 }]}
                >
                  <Text style={[styles.secondaryModalBtnText, { color: tokens.text.primary }]}>
                    {copy.cancel}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {activeModal === "delete_confirm" ? (
              <View>
                <Text style={[styles.modalTitle, { color: tokens.text.primary }]}>
                  {copy.deleteAccountConfirmTitle}
                </Text>
                <Text style={[styles.modalBodyText, { color: tokens.text.secondary }]}>
                  {copy.deleteAccountConfirmBody}
                </Text>
                <View style={styles.modalActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setActiveModal("privacy")}
                    style={[styles.secondaryModalBtn, { backgroundColor: tokens.bg.sunken }]}
                  >
                    <Text style={[styles.secondaryModalBtnText, { color: tokens.text.primary }]}>
                      {copy.cancel}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handleConfirmDeleteAccount()}
                    style={[
                      styles.dangerConfirmBtn,
                      { backgroundColor: tokens.status.negative },
                    ]}
                  >
                    <Text style={[styles.primaryModalBtnText, { color: surfaces.onDarkInk }]}>
                      {copy.deleteAccountConfirmAction}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 30,
    lineHeight: 40,
    fontWeight: "700",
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
  profileCard: {
    borderRadius: 22,
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  avatarCircle: {
    width: 54,
    height: 54,
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitials: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    includeFontPadding: false,
  },
  profileInfo: {
    flex: 1,
    marginHorizontal: 14,
  },
  profileName: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: "700",
    includeFontPadding: false,
  },
  profileHandle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    marginTop: 2,
    includeFontPadding: false,
  },
  editPill: {
    borderRadius: 9999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: "center",
  },
  editPillText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    includeFontPadding: false,
  },
  statusBanner: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  statusBannerText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    includeFontPadding: false,
  },
  sectionBlock: {
    marginBottom: 20,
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
  sectionCard: {
    borderRadius: 20,
    overflow: "hidden",
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 13,
    minHeight: 58,
  },
  rowIconWell: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  rowLabel: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    paddingRight: 8,
    includeFontPadding: false,
  },
  rowTrailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  rowValueText: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "500",
    includeFontPadding: false,
  },
  divider: {
    marginLeft: 62,
  },
  signOutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderRadius: 16,
    minHeight: 50,
    paddingVertical: 14,
    marginTop: 4,
  },
  signOutText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    includeFontPadding: false,
  },
  versionFooter: {
    alignItems: "center",
    paddingVertical: 18,
  },
  versionText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  modalCard: {
    borderRadius: 22,
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    marginBottom: 12,
    includeFontPadding: false,
  },
  modalBodyText: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
    includeFontPadding: false,
  },
  fieldLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    marginBottom: 6,
    includeFontPadding: false,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    lineHeight: 20,
    marginBottom: 12,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 10,
    includeFontPadding: false,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 6,
  },
  primaryModalBtn: {
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 11,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryModalBtnText: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
    includeFontPadding: false,
  },
  secondaryModalBtn: {
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 11,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryModalBtnText: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "600",
    includeFontPadding: false,
  },
  optionItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 8,
    minHeight: 48,
  },
  optionItemText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    includeFontPadding: false,
  },
  dangerModalBtn: {
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 46,
  },
  dangerModalBtnText: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
    includeFontPadding: false,
  },
  dangerConfirmBtn: {
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 11,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
