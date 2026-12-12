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
  readonly ticketClaims: TicketJwtClaims | null;
  readonly linkTicketWithCode: (params: {
    readonly ticketCode: string;
    readonly dob: string;
    readonly parentalConsentToken?: string;
  }) => Promise<{ readonly ok: boolean; readonly error?: string }>;
  readonly incrementUnreadNotifications: () => void;
}

const DEFAULT_ENABLED_TIERS: readonly number[] = [1];

const AcasaBridgeContext = createContext<AcasaBridgeState | null>(null);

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

  const value = useMemo<AcasaBridgeState>(
    () => ({
      enabledTiers: initialEnabledTiers,
      locale: initialLocale,
      themeMode: initialThemeMode,
      unreadNotifications,
      isPublicAccount: initialIsPublicAccount,
      creatorHandle: initialCreatorHandle,
      ticketClaims,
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

  if (ctx) {
    return ctx;
  }

  return {
    enabledTiers: DEFAULT_ENABLED_TIERS,
    locale: "ro",
    themeMode: "light_plum",
    unreadNotifications: fallbackUnread,
    isPublicAccount: false,
    creatorHandle: "@ioana.dance",
    ticketClaims: fallbackClaims,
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
