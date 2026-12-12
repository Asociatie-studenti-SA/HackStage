import type {
  LinkTicketErrorCode,
  LinkTicketRequest,
  TicketJwtClaims,
} from "./sharedFallback.mjs";

export type TicketLinkClientErrorCode =
  | LinkTicketErrorCode
  | "INVALID_INPUT"
  | "NETWORK_ERROR";

export type LinkTicketResult =
  | {
      readonly status: number;
      readonly ok: true;
      readonly linked: true;
      readonly claims: TicketJwtClaims;
    }
  | {
      readonly status: number;
      readonly ok: false;
      readonly error: TicketLinkClientErrorCode;
    };

export interface LinkTicketTransportOptions {
  readonly endpointUrl?: string;
  readonly accessToken?: string;
  readonly fetchImpl?: typeof fetch;
  readonly referenceDate?: Date;
}

export declare function parseIsoDate(
  dobIso: string,
): { readonly year: number; readonly month: number; readonly day: number } | null;
export declare function computeAgeYears(dobIso: string, referenceDate?: Date): number | null;
export declare function isMinorUnder16(dobIso: string, referenceDate?: Date): boolean;
export declare function linkTicketSandbox(
  request: LinkTicketRequest,
  referenceDate?: Date,
): LinkTicketResult;
export declare function linkTicketWithTransport(
  request: LinkTicketRequest,
  options?: LinkTicketTransportOptions,
): Promise<LinkTicketResult>;
