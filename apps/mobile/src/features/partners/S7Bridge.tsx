import { useMemo } from "react";
import {
  ENABLED_TIERS,
  type AppNotification,
  type TicketJwtClaims,
} from "../../../../../packages/shared/src/index.ts";
import {
  useAppState,
  type AppStateContextValue,
} from "../../state/AppStateContext";
import type { Locale, PartnerTicketClaims, ThemeMode } from "./contracts.ts";

export interface PartnersAppBridge {
  readonly enabledTiers: readonly number[];
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly userId: string;
  readonly userHandle: string;
  readonly ticketClaims: PartnerTicketClaims;
  readonly addNotification: (notification: AppNotification) => void;
  readonly openJitTicketSheet: (actionContext?: string | null) => void;
  readonly requireLinkedTicket: (
    onAuthorized: (claims: TicketJwtClaims) => void,
    actionContext?: string | null,
  ) => boolean;
}

function useOptionalAppState(): AppStateContextValue | null {
  try {
    return useAppState();
  } catch {
    return null;
  }
}

export function usePartnersAppBridge(): PartnersAppBridge {
  const s7 = useOptionalAppState();

  return useMemo<PartnersAppBridge>(() => {
    if (s7) {
      return {
        enabledTiers: s7.enabledTiers,
        locale: s7.locale,
        themeMode: s7.themeMode,
        userId: s7.userProfile.user_id,
        userHandle: s7.userProfile.handle.startsWith("@")
          ? s7.userProfile.handle
          : `@${s7.userProfile.handle}`,
        ticketClaims: {
          ticket_id: s7.ticketClaims.ticket_id,
          is_adult_18_plus: s7.ticketClaims.is_adult_18_plus,
          age_tier: s7.ticketClaims.age_tier,
        },
        addNotification: s7.addNotification,
        openJitTicketSheet: s7.openJitTicketSheet,
        requireLinkedTicket: s7.requireLinkedTicket,
      };
    }

    return {
      enabledTiers: ENABLED_TIERS,
      locale: "ro",
      themeMode: "light_plum",
      userId: "usr_stagebuddy_guest",
      userHandle: "@ioana.festival",
      ticketClaims: {
        ticket_id: null,
        is_adult_18_plus: false,
        age_tier: "MINOR_OR_UNVERIFIED",
      },
      addNotification: () => {},
      openJitTicketSheet: () => {},
      requireLinkedTicket: () => false,
    };
  }, [s7]);
}
