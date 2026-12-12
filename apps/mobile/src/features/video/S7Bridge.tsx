import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import {
  ENABLED_TIERS,
  type AppNotification
} from "../../../../../packages/shared/src/index.ts";
import {
  useAppState,
  type AppStateContextValue
} from "../../state/AppStateContext";
import type { Locale, ThemeMode, TicketJwtClaims } from "./contracts";
import { VIDEO_COPY } from "./i18n";
import { VIDEO_UI_GEOMETRY } from "./motion";
import {
  resolveBorderWidth,
  resolveSemanticInks,
  resolveThemeTokens
} from "./themeAdapter";

export interface AcasaBridgeState {
  readonly enabledTiers: readonly number[];
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly unreadNotifications: number;
  readonly isPublicAccount: boolean;
  readonly creatorHandle: string;
  readonly userId: string;
  readonly ticketClaims: TicketJwtClaims | null;
  readonly hasS7Provider: boolean;
  readonly isJitSheetVisible: boolean;
  readonly openJitTicketSheet: (actionContext?: string | null) => void;
  readonly addNotification: (notification: AppNotification) => void;
  readonly linkTicketWithCode: (params: {
    readonly ticketCode: string;
    readonly dob: string;
    readonly parentalConsentToken?: string;
  }) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly incrementUnreadNotifications: () => void;
}

const DEFAULT_ENABLED_TIERS: readonly number[] = ENABLED_TIERS;

const AcasaBridgeContext = createContext<AcasaBridgeState | null>(null);

function useOptionalS7State(): AppStateContextValue | null {
  try {
    return useAppState();
  } catch {
    return null;
  }
}

export interface AcasaBridgeProviderProps {
  readonly children: React.ReactNode;
  readonly initialEnabledTiers?: readonly number[];
  readonly initialLocale?: Locale;
  readonly initialThemeMode?: ThemeMode;
  readonly initialUnreadNotifications?: number;
  readonly initialIsPublicAccount?: boolean;
  readonly initialCreatorHandle?: string;
  readonly initialTicketClaims?: TicketJwtClaims | null;
}

function isAdultFromDob(dob: string): { readonly isAdult: boolean; readonly age: number } {
  const parsed = Date.parse(dob);
  if (Number.isNaN(parsed)) {
    return { isAdult: false, age: 0 };
  }
  const birth = new Date(parsed);
  const now = new Date("2026-12-12T00:00:00Z");
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < birth.getUTCDate())) {
    age -= 1;
  }
  return { isAdult: age >= 18, age };
}

export function AcasaBridgeProvider({
  children,
  initialEnabledTiers = DEFAULT_ENABLED_TIERS,
  initialLocale = "ro",
  initialThemeMode = "light_plum",
  initialUnreadNotifications = 1,
  initialIsPublicAccount = false,
  initialCreatorHandle = "@ioana.dance",
  initialTicketClaims = null
}: AcasaBridgeProviderProps) {
  const [unreadNotifications, setUnreadNotifications] = useState(
    initialUnreadNotifications
  );
  const [ticketClaims, setTicketClaims] = useState<TicketJwtClaims | null>(
    initialTicketClaims
  );

  const linkTicketWithCode = useCallback(
    async (params: {
      readonly ticketCode: string;
      readonly dob: string;
      readonly parentalConsentToken?: string;
    }): Promise<{ readonly ok: boolean; readonly error?: string }> => {
      const code = params.ticketCode.trim().toUpperCase();
      if (!code || code.length < 4) {
        return { ok: false, error: "TICKET_NOT_FOUND" };
      }
      const { isAdult, age } = isAdultFromDob(params.dob.trim());
      if (age < 16 && !params.parentalConsentToken) {
        return { ok: false, error: "PARENTAL_CONSENT_REQUIRED" };
      }
      const claims: TicketJwtClaims = {
        ticket_id: `tkt_${code}`,
        ticket_tier: code.includes("VIP") ? "VIP" : "GA",
        is_adult_18_plus: isAdult,
        age_tier: isAdult ? "18_PLUS_VERIFIED" : "MINOR_OR_UNVERIFIED",
        parental_consent_ok: age >= 16 || Boolean(params.parentalConsentToken),
        app_role: "attendee"
      };
      setTicketClaims(claims);
      return { ok: true };
    },
    []
  );

  const incrementUnreadNotifications = useCallback(() => {
    setUnreadNotifications((prev) => prev + 1);
  }, []);

  const addNotification = useCallback((_notification: AppNotification) => {
    setUnreadNotifications((prev) => prev + 1);
  }, []);

  const openJitTicketSheet = useCallback((_actionContext?: string | null) => {}, []);

  const value = useMemo<AcasaBridgeState>(
    () => ({
      enabledTiers: initialEnabledTiers,
      locale: initialLocale,
      themeMode: initialThemeMode,
      unreadNotifications,
      isPublicAccount: initialIsPublicAccount,
      creatorHandle: initialCreatorHandle,
      userId: "usr_stagebuddy_guest",
      ticketClaims,
      hasS7Provider: false,
      isJitSheetVisible: false,
      openJitTicketSheet,
      addNotification,
      linkTicketWithCode,
      incrementUnreadNotifications
    }),
    [
      initialEnabledTiers,
      initialLocale,
      initialThemeMode,
      unreadNotifications,
      initialIsPublicAccount,
      initialCreatorHandle,
      ticketClaims,
      openJitTicketSheet,
      addNotification,
      linkTicketWithCode,
      incrementUnreadNotifications
    ]
  );

  return (
    <AcasaBridgeContext.Provider value={value}>
      {children}
    </AcasaBridgeContext.Provider>
  );
}

export function useAcasaAppState(): AcasaBridgeState {
  const ctx = useContext(AcasaBridgeContext);
  const s7 = useOptionalS7State();
  const [fallbackUnread, setFallbackUnread] = useState(1);
  const [fallbackClaims, setFallbackClaims] = useState<TicketJwtClaims | null>(null);

  const fallbackLink = useCallback(
    async (params: {
      readonly ticketCode: string;
      readonly dob: string;
      readonly parentalConsentToken?: string;
    }) => {
      const code = params.ticketCode.trim().toUpperCase();
      if (!code || code.length < 4) {
        return { ok: false, error: "TICKET_NOT_FOUND" };
      }
      const { isAdult, age } = isAdultFromDob(params.dob.trim());
      if (age < 16 && !params.parentalConsentToken) {
        return { ok: false, error: "PARENTAL_CONSENT_REQUIRED" };
      }
      setFallbackClaims({
        ticket_id: `tkt_${code}`,
        ticket_tier: code.includes("VIP") ? "VIP" : "GA",
        is_adult_18_plus: isAdult,
        age_tier: isAdult ? "18_PLUS_VERIFIED" : "MINOR_OR_UNVERIFIED",
        parental_consent_ok: age >= 16 || Boolean(params.parentalConsentToken),
        app_role: "attendee"
      });
      return { ok: true };
    },
    []
  );

  const s7Link = useCallback(
    async (params: {
      readonly ticketCode: string;
      readonly dob: string;
      readonly parentalConsentToken?: string;
    }): Promise<{ readonly ok: boolean; readonly error?: string }> => {
      if (!s7) {
        return fallbackLink(params);
      }
      const result = await s7.linkTicket({
        ticket_code: params.ticketCode,
        dob: params.dob,
        parental_consent_token: params.parentalConsentToken
      });
      if (result.ok) {
        return { ok: true };
      }
      return { ok: false, error: result.error };
    },
    [fallbackLink, s7]
  );

  const s7IncrementUnread = useCallback(() => {
    if (!s7) {
      setFallbackUnread((n) => n + 1);
      return;
    }
    s7.addNotification({
      id: `notif_video_milestone_${Date.now()}`,
      user_id: s7.userProfile.user_id,
      category: "video",
      title_i18n: {
        ro: "Clipul tău a trecut de 10K vizualizări",
        en: "Your clip passed 10K views"
      },
      body_i18n: {
        ro: "Felicitări! Continuă tot așa",
        en: "Congrats! Keep it going"
      },
      icon_type: "video",
      accent_token: "brand.orchidText",
      deep_link_path: "/",
      required_tier: 1,
      is_read: false,
      created_at: new Date().toISOString()
    });
  }, [s7]);

  const s7State = useMemo<AcasaBridgeState | null>(() => {
    if (!s7) {
      return null;
    }
    return {
      enabledTiers: s7.enabledTiers,
      locale: s7.locale,
      themeMode: s7.themeMode,
      unreadNotifications: s7.unreadNotificationCount,
      isPublicAccount: s7.userSettings.is_public_account,
      creatorHandle: s7.userProfile.handle,
      userId: s7.userProfile.user_id,
      ticketClaims: s7.isTicketLinked ? s7.ticketClaims : null,
      hasS7Provider: true,
      isJitSheetVisible: s7.jitSheetVisible,
      openJitTicketSheet: s7.openJitTicketSheet,
      addNotification: s7.addNotification,
      linkTicketWithCode: s7Link,
      incrementUnreadNotifications: s7IncrementUnread
    };
  }, [s7, s7IncrementUnread, s7Link]);

  if (ctx) {
    return ctx;
  }

  if (s7State) {
    return s7State;
  }

  return {
    enabledTiers: DEFAULT_ENABLED_TIERS,
    locale: "ro",
    themeMode: "light_plum",
    unreadNotifications: fallbackUnread,
    isPublicAccount: false,
    creatorHandle: "@ioana.dance",
    userId: "usr_stagebuddy_guest",
    ticketClaims: fallbackClaims,
    hasS7Provider: false,
    isJitSheetVisible: false,
    openJitTicketSheet: () => {},
    addNotification: () => setFallbackUnread((n) => n + 1),
    linkTicketWithCode: fallbackLink,
    incrementUnreadNotifications: () => setFallbackUnread((n) => n + 1)
  };
}

export interface JitTicketSheetModalProps {
  readonly visible: boolean;
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly onClose: () => void;
  readonly onVerify: (params: {
    readonly ticketCode: string;
    readonly dob: string;
  }) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly onLinkedSuccess: () => void;
}

export function JitTicketSheetModal({
  visible,
  locale,
  themeMode,
  onClose,
  onVerify,
  onLinkedSuccess
}: JitTicketSheetModalProps) {
  const copy = VIDEO_COPY[locale].jitTicket;
  const tokens = resolveThemeTokens(themeMode);
  const inks = resolveSemanticInks(themeMode, tokens);
  const borderWidth = resolveBorderWidth(themeMode);
  const [ticketCode, setTicketCode] = useState("BP-2026-DEMO");
  const [dob, setDob] = useState("2003-05-14");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    const res = await onVerify({ ticketCode, dob });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(
        res.error === "PARENTAL_CONSENT_REQUIRED"
          ? copy.parentalRequired
          : copy.ticketNotFound
      );
      return;
    }
    onLinkedSuccess();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: inks.modalBackdrop }]}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: tokens.bg.surface,
              borderColor: tokens.border.hairline,
              borderWidth
            }
          ]}
        >
          <View
            style={[
              styles.handle,
              { backgroundColor: tokens.border.input }
            ]}
          />
          <Text style={[styles.title, { color: tokens.text.primary }]}>
            {copy.title}
          </Text>
          <Text style={[styles.subtitle, { color: tokens.text.secondary }]}>
            {copy.subtitle}
          </Text>

          <Text style={[styles.fieldLabel, { color: tokens.text.secondary }]}>
            {copy.ticketCodeLabel}
          </Text>
          <TextInput
            value={ticketCode}
            onChangeText={setTicketCode}
            autoCapitalize="characters"
            style={[
              styles.input,
              {
                color: tokens.text.primary,
                backgroundColor: tokens.bg.sunken,
                borderColor: tokens.border.input
              }
            ]}
          />

          <Text style={[styles.fieldLabel, { color: tokens.text.secondary }]}>
            {copy.dobLabel}
          </Text>
          <TextInput
            value={dob}
            onChangeText={setDob}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={tokens.text.muted}
            style={[
              styles.input,
              {
                color: tokens.text.primary,
                backgroundColor: tokens.bg.sunken,
                borderColor: tokens.border.input
              }
            ]}
          />

          {errorMsg ? (
            <Text style={[styles.errorText, { color: tokens.status.negative }]}>
              {errorMsg}
            </Text>
          ) : null}

          <View style={styles.actions}>
            <Pressable
              onPress={onClose}
              style={[
                styles.cancelButton,
                { backgroundColor: tokens.brand.orchidSoft }
              ]}
            >
              <Text style={[styles.cancelText, { color: tokens.brand.orchidText }]}>
                {copy.cancel}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleConfirm}
              disabled={submitting}
              style={styles.confirmWrapper}
            >
              <LinearGradient
                colors={[tokens.brand.orchidStart, tokens.brand.orchidEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.confirmGradient}
              >
                <Text style={[styles.confirmText, { color: inks.onBrandCta }]}>
                  {copy.submit}
                </Text>
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end"
  },
  sheet: {
    borderTopLeftRadius: VIDEO_UI_GEOMETRY.exportSheetTopRadius,
    borderTopRightRadius: VIDEO_UI_GEOMETRY.exportSheetTopRadius,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28
  },
  handle: {
    alignSelf: "center",
    width: 44,
    height: 4,
    borderRadius: 999,
    marginBottom: 14
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "700",
    marginBottom: 4
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16
  },
  fieldLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    marginBottom: 6
  },
  input: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    lineHeight: 20,
    fontVariant: ["tabular-nums"],
    marginBottom: 12
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    marginBottom: 10
  },
  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 6
  },
  cancelButton: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center"
  },
  cancelText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700"
  },
  confirmWrapper: {
    flex: 1.4
  },
  confirmGradient: {
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center"
  },
  confirmText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700"
  }
});
