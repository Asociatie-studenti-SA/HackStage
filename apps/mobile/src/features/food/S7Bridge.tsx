import { useMemo } from "react";
import {
  ENABLED_TIERS,
  type TicketJwtClaims,
} from "../../../../../packages/shared/src/index.ts";
import {
  useAppState,
  type AppStateContextValue,
} from "../../state/AppStateContext";
import type { FoodTicketClaims, Locale, ThemeMode } from "./contracts.ts";

export interface FoodAppBridge {
  readonly enabledTiers: readonly number[];
  readonly locale: Locale;
  readonly themeMode: ThemeMode;
  readonly userId: string;
  readonly firstName: string;
  readonly ticketClaims: FoodTicketClaims;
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

export function useFoodAppBridge(): FoodAppBridge {
  const s7 = useOptionalAppState();

  return useMemo<FoodAppBridge>(() => {
    if (s7) {
      const firstName =
        s7.userProfile.display_name.trim().split(/\s+/)[0]?.toUpperCase() || "IOANA";
      return {
        enabledTiers: s7.enabledTiers,
        locale: s7.locale,
        themeMode: s7.themeMode,
        userId: s7.userProfile.user_id,
        firstName,
        ticketClaims: {
          ticket_id: s7.ticketClaims.ticket_id,
          is_adult_18_plus: s7.ticketClaims.is_adult_18_plus,
          age_tier: s7.ticketClaims.age_tier,
        },
        openJitTicketSheet: s7.openJitTicketSheet,
        requireLinkedTicket: s7.requireLinkedTicket,
      };
    }

    return {
      enabledTiers: ENABLED_TIERS,
      locale: "ro",
      themeMode: "light_plum",
      userId: "usr_stagebuddy_guest",
      firstName: "IOANA",
      ticketClaims: {
        ticket_id: null,
        is_adult_18_plus: false,
        age_tier: "MINOR_OR_UNVERIFIED",
      },
      openJitTicketSheet: () => {},
      requireLinkedTicket: () => false,
    };
  }, [s7]);
}
