/**
 * Shared Tier 6 backend contract implemented by both the offline sandbox store
 * and the Supabase REST adapter (docs/SPEC.md Section 11.2).
 */

import type {
  AudioChoice,
  BookmarkAction,
  BookmarkToggleResponse,
  BrandCampaignsResponse,
  CampaignClaimResponse,
  CampaignPlatformFilter,
  EscrowLedgerResponse,
  PartnerAuthContext,
  YouTubeChallengeResponse,
  YouTubeVerifyResponse,
} from "./types.ts";
import type { ValidatedEscrowAction } from "./validation.ts";

export interface PartnersBackend {
  readonly mode: "sandbox" | "supabase";
  resolveAuth(request: Request, options: { required: boolean }): Promise<PartnerAuthContext | null>;
  listBrandCampaigns(params: {
    auth: PartnerAuthContext | null;
    platform: CampaignPlatformFilter;
    savedOnly: boolean;
  }): Promise<BrandCampaignsResponse>;
  toggleBookmark(params: {
    auth: PartnerAuthContext;
    campaignId: string;
    action: BookmarkAction;
  }): Promise<BookmarkToggleResponse>;
  handleYouTubeVerify(params: {
    auth: PartnerAuthContext;
    action: "challenge" | "verify";
    handle: string;
    bioCode?: string;
    challengeId?: string;
  }): Promise<YouTubeChallengeResponse | YouTubeVerifyResponse>;
  claimCampaign(params: {
    auth: PartnerAuthContext;
    campaignId: string;
    audioChoice: AudioChoice;
    videoId?: string;
  }): Promise<CampaignClaimResponse>;
  getEscrowLedger(params: {
    auth: PartnerAuthContext;
    claimId?: string;
  }): Promise<EscrowLedgerResponse>;
  transitionEscrow(params: {
    auth: PartnerAuthContext;
    input: ValidatedEscrowAction;
  }): Promise<Record<string, unknown>>;
}

export interface PartnersDependencies {
  backend?: PartnersBackend;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
}
