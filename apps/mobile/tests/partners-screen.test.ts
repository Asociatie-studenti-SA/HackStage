import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  ENABLED_TIERS,
  getRouteGuardRedirect,
  resolveCampaignId,
  THEMES,
} from "../../../packages/shared/src/index.ts";
import {
  formatCompactFollowers,
  formatEurAmount,
  formatEurFromCents,
  getPartnersCopy,
  PARTNER_PLATFORM_FILTERS,
} from "../src/features/partners/i18n.ts";
import {
  buildClaimCreateDeepLink,
  buildPartnersFlashListRows,
  computeNetPayoutPreview,
  filterVisibleCampaignsForAgeTier,
  rankPartnerCampaign,
  resolveAuthoritativeAgeTier,
  validateDeliverableSubmission,
} from "../src/features/partners/partnersLogic.ts";
import {
  CAMP_COCA_COLA_ID,
  CAMP_FANTA_ID,
  CAMP_MICRO_PERK_ID,
  CAMP_URSUS_ID,
  PartnersApiError,
  PartnersSandboxStore,
} from "../src/features/partners/sandboxApi.ts";
import {
  computeContrastRatio,
  getPartnersBottomClearance,
  getPartnerSemanticPalette,
  PARTNER_SPRINGS,
  PARTNERS_GEOMETRY,
} from "../src/features/partners/tokensAdapter.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PARTNERS_FEATURE_DIR = path.resolve(__dirname, "../src/features/partners");
const PARTNERS_SCREEN = path.resolve(__dirname, "../app/(tabs)/partners.tsx");
const HASH = String.fromCharCode(35);
const DEPRECATED_AV_PKG = `expo-${"av"}`;

function collectPartnerSourceFiles(): string[] {
  const files: string[] = [];
  if (fs.existsSync(PARTNERS_FEATURE_DIR)) {
    for (const entry of fs.readdirSync(PARTNERS_FEATURE_DIR, { withFileTypes: true })) {
      if (entry.isFile() && /\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        files.push(path.join(PARTNERS_FEATURE_DIR, entry.name));
      }
    }
  }
  if (fs.existsSync(PARTNERS_SCREEN)) {
    files.push(PARTNERS_SCREEN);
  }
  return files;
}

test("ENABLED_TIERS unlocks [1..6] and /partners route guard redirects until Tier 6 unlocks", () => {
  assert.deepEqual([...ENABLED_TIERS], [1, 2, 3, 4, 5, 6]);
  assert.equal(getRouteGuardRedirect("/partners", [1]), "/");
  assert.equal(getRouteGuardRedirect("/(tabs)/partners", [1, 2, 3, 4, 5]), "/");
  assert.equal(getRouteGuardRedirect("/partners", [1, 2, 3, 4, 5, 6]), null);
  assert.equal(resolveCampaignId(CAMP_COCA_COLA_ID, [1]), null);
  assert.equal(resolveCampaignId(CAMP_COCA_COLA_ID, [1, 6]), CAMP_COCA_COLA_ID);
});

test("Static source invariants: StyleSheet.create + shared tokens, FlashList v2, zero banned patterns", () => {
  const files = collectPartnerSourceFiles();
  assert.ok(files.length >= 10, "Expected all S29 partners modules and route screen");

  const rawHex = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?!\w)/i;
  const cedillas = /[\u015E\u015F\u0162\u0163]/;
  let styleSheetCount = 0;

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    assert.ok(!rawHex.test(content), `${file} contains forbidden raw hex literal`);
    assert.ok(!cedillas.test(content), `${file} contains forbidden Turkish cedilla`);
    assert.ok(!/\bclassName\s*=/.test(content), `${file} contains forbidden className=`);
    assert.ok(!content.includes(DEPRECATED_AV_PKG), `${file} contains forbidden expo-av`);
    assert.ok(!content.includes("EXPO_PUBLIC_"), `${file} must never reference EXPO_PUBLIC_ secrets`);
    assert.ok(!content.includes("estimatedItemSize"), `${file} must omit FlashList v1 estimatedItemSize`);
    assert.ok(!content.includes(`Urmeaz${"a"}:`), `${file} contains diacritic-less typo`);
    assert.ok(!content.includes("Am 18 ani"), `${file} must never contain self-declared 18+ checkbox copy`);
    if (content.includes("StyleSheet.create")) {
      styleSheetCount += 1;
    }
    if (content.includes("SafeAreaView")) {
      assert.ok(
        content.includes("react-native-safe-area-context"),
        `${file} must import SafeAreaView from react-native-safe-area-context`,
      );
    }
  }
  assert.ok(styleSheetCount >= 5, "UI components must use StyleSheet.create");

  const routeSource = fs.readFileSync(PARTNERS_SCREEN, "utf8");
  assert.ok(routeSource.includes("evaluateDeepLinkGuard"));

  const screenSource = fs.readFileSync(path.join(PARTNERS_FEATURE_DIR, "PartnersScreen.tsx"), "utf8");
  assert.ok(screenSource.includes("@shopify/flash-list"));
  assert.ok(screenSource.includes("getItemType"));

  const escrowSource = fs.readFileSync(path.join(PARTNERS_FEATURE_DIR, "EscrowDrawer.tsx"), "utf8");
  assert.ok(escrowSource.includes("useLayoutState"));

  const offerCardSource = fs.readFileSync(path.join(PARTNERS_FEATURE_DIR, "PartnerOfferCard.tsx"), "utf8");
  assert.ok(offerCardSource.includes("useLayoutState"));
  assert.ok(offerCardSource.includes("expo-image"));
  assert.ok(offerCardSource.includes("recyclingKey"));

  const detailSource = fs.readFileSync(path.join(PARTNERS_FEATURE_DIR, "PartnerDetailSheet.tsx"), "utf8");
  assert.ok(!detailSource.includes("Switch"), "Detail sheet must have zero self-declared 18+ checkboxes");
});

test("Page 4 tokens, WCAG contrast across all 3 themes, 306px CTA & 136px Escrow geometry", () => {
  assert.equal(PARTNERS_GEOMETRY.ctaClaimWidthPt, 306);
  assert.equal(PARTNERS_GEOMETRY.ctaClaimHeightPt, 52);
  assert.equal(PARTNERS_GEOMETRY.escrowDrawerHeightPt, 136);
  assert.equal(PARTNERS_GEOMETRY.sponsorPlateSize, 44);
  assert.equal(PARTNERS_GEOMETRY.sponsorPlateRadius, 12);
  assert.equal(PARTNERS_GEOMETRY.cerinteWellRadius, 14);
  assert.equal(PARTNERS_GEOMETRY.cardRadius, 20);
  assert.equal(PARTNERS_GEOMETRY.ytSoftTargetMs, 500);
  assert.equal(PARTNER_SPRINGS.cardPress.stiffness, 500);

  for (const mode of ["light_plum", "night_oled", "sunlight_hbm"] as const) {
    const palette = getPartnerSemanticPalette(mode);
    assert.ok(
      computeContrastRatio(palette.rateHighlightInk, palette.cardBg) >= 4.5,
      `${mode} rate highlight contrast below 4.5:1`,
    );
    assert.ok(
      computeContrastRatio(palette.ctaSaveInk, palette.ctaSaveBg) >= 4.5,
      `${mode} Salvează pill contrast below 4.5:1`,
    );
    assert.ok(
      computeContrastRatio(palette.ctaDetailsInk, palette.ctaDetailsGradient[0]) >= 4.5,
      `${mode} Vezi detalii contrast below 4.5:1`,
    );
    assert.ok(
      computeContrastRatio(palette.ctaClaimInk, palette.ctaClaimGradient[0]) >= 4.5,
      `${mode} Aplică și filmează CTA contrast below 4.5:1`,
    );
  }

  const lightPalette = getPartnerSemanticPalette("light_plum");
  assert.equal(lightPalette.cardBg, THEMES.light_plum.bg.canvas);
  assert.equal(lightPalette.cerinteWellBg, THEMES.light_plum.bg.sunken);
  assert.equal(lightPalette.rateHighlightInk, `${HASH}8C2398`);
  assert.equal(lightPalette.ctaSaveBg, `${HASH}F4E6F8`);
  assert.ok(getPartnersBottomClearance([1, 6], 16) > getPartnersBottomClearance([1], 0));
});

test("Page 4 RO/EN copy, filter strip (Toate | TikTok | Instagram | YouTube), CERINȚE & 306px CTA label", () => {
  assert.deepEqual([...PARTNER_PLATFORM_FILTERS], ["all", "tiktok", "instagram", "youtube"]);

  const ro = getPartnersCopy("ro");
  assert.equal(ro.title, "Colaborări");
  assert.equal(ro.filters.all, "Toate");
  assert.equal(ro.filters.tiktok, "TikTok");
  assert.equal(ro.filters.instagram, "Instagram");
  assert.equal(ro.filters.youtube, "YouTube");
  assert.equal(ro.card.cerinteLabel, "CERINȚE");
  assert.equal(ro.card.disclosureTag, "#publicitate");
  assert.equal(ro.card.saveCta, "Salvează");
  assert.equal(ro.card.detailsCta, "Vezi detalii");
  assert.equal(ro.detailSheet.applyAndFilmCta, "Aplică și filmează →");
  assert.equal(ro.sections.tier2Title, "Aproape deblocat");
  assert.equal(ro.sections.tier3Title, "Micro-Misiuni Festival (<1k & <18)");

  assert.equal(formatEurFromCents(2000, "ro"), "până la 20 € / 10K vizualizări");
  assert.equal(formatEurFromCents(1500, "en"), "up to €15 / 10K views");
  assert.equal(formatCompactFollowers(100_000), "100K");
  assert.equal(formatEurAmount(1800, "ro"), "18 €");

  const en = getPartnersCopy("en");
  assert.equal(en.title, "Collabs");
  assert.equal(en.card.cerinteLabel, "REQUIREMENTS");
  assert.equal(en.detailSheet.applyAndFilmCta, "Apply & film →");
});

test("EU DSA Art. 28 & Legea 148/2000: <18 and unverified callers receive ZERO Ursus alcohol offers", () => {
  const store = new PartnersSandboxStore();

  // Unlinked guest -> MINOR_OR_UNVERIFIED
  assert.equal(resolveAuthoritativeAgeTier(null), "MINOR_OR_UNVERIFIED");
  assert.equal(
    resolveAuthoritativeAgeTier({
      ticket_id: null,
      is_adult_18_plus: true,
      age_tier: "18_PLUS_VERIFIED",
    }),
    "MINOR_OR_UNVERIFIED",
  );

  // Minor ticket -> ZERO alcohol campaigns in payload
  const minorFeed = store.listCampaigns({
    userId: "usr_minor",
    ticketClaims: {
      ticket_id: "tk-minor-16",
      is_adult_18_plus: false,
      age_tier: "MINOR_OR_UNVERIFIED",
    },
  });
  assert.equal(minorFeed.age_tier, "MINOR_OR_UNVERIFIED");
  assert.equal(minorFeed.alcohol_excluded, true);
  assert.equal(minorFeed.campaigns.some((c) => c.is_alcohol || c.id === CAMP_URSUS_ID), false);
  assert.ok(minorFeed.tiers.micro_perks.some((c) => c.id === CAMP_MICRO_PERK_ID));

  // Direct filter guard check
  assert.equal(
    filterVisibleCampaignsForAgeTier(minorFeed.campaigns, "MINOR_OR_UNVERIFIED").some((c) => c.is_alcohol),
    false,
  );

  // Verified 18+ adult receives Ursus WITH Romanian alcohol health warning
  const adultFeed = store.listCampaigns({
    userId: "usr_adult_creator",
    ticketClaims: {
      ticket_id: "tk-adult-01",
      is_adult_18_plus: true,
      age_tier: "18_PLUS_VERIFIED",
    },
  });
  assert.equal(adultFeed.age_tier, "18_PLUS_VERIFIED");
  assert.equal(adultFeed.alcohol_excluded, false);
  const ursus = adultFeed.campaigns.find((c) => c.id === CAMP_URSUS_ID);
  assert.ok(ursus, "Adult verified creator should receive Ursus offer");
  assert.ok(ursus.alcohol_warning_i18n?.ro.includes("Interzis persoanelor sub 18 ani"));

  // Claiming paid/alcohol deal as <18 throws AGE_18_VERIFIED_REQUIRED
  assert.throws(
    () =>
      store.claimCampaign({
        userId: "usr_minor",
        ticketClaims: {
          ticket_id: "tk-minor-16",
          is_adult_18_plus: false,
          age_tier: "MINOR_OR_UNVERIFIED",
        },
        campaignId: CAMP_URSUS_ID,
        audioChoice: "TIER_A_BRAND_AD",
      }),
    (err: unknown) => err instanceof PartnersApiError && err.code === "AGE_18_VERIFIED_REQUIRED",
  );
});

test("3-Tier Lexicographic Ranker: Tier 1 (100-200) > Tier 2 Stretch (10-99) > Tier 3 (0-9.99) & FlashList rows", () => {
  const store = new PartnersSandboxStore();
  const stretchFeed = store.listCampaigns({
    userId: "usr_stretch_creator",
    ticketClaims: {
      ticket_id: "tk-adult-02",
      is_adult_18_plus: true,
      age_tier: "18_PLUS_VERIFIED",
    },
  });

  // 72K creator qualifies for Fanta/BT/eMAG/Lidl/Ursus (Tier 1) and is Tier 2 Stretch for 100K Coca-Cola
  const cocaCola = stretchFeed.campaigns.find((c) => c.id === CAMP_COCA_COLA_ID)!;
  const fanta = stretchFeed.campaigns.find((c) => c.id === CAMP_FANTA_ID)!;
  const microPerk = stretchFeed.campaigns.find((c) => c.id === CAMP_MICRO_PERK_ID)!;

  assert.equal(fanta.tier, 1);
  assert.ok(fanta.rank_score >= 100 && fanta.rank_score <= 200);
  assert.equal(cocaCola.tier, 2);
  assert.ok(cocaCola.rank_score >= 10 && cocaCola.rank_score < 100);
  assert.equal(cocaCola.unlock_deltas.find((d) => d.metric === "followers")?.delta, 28_000);
  assert.equal(microPerk.tier, 3);
  assert.ok(microPerk.rank_score >= 0 && microPerk.rank_score < 10);

  // Strict lexicographic ordering
  assert.ok(fanta.rank_score > cocaCola.rank_score);
  assert.ok(cocaCola.rank_score > microPerk.rank_score);

  const rows = buildPartnersFlashListRows({
    campaigns: stretchFeed.campaigns,
    platformFilter: "all",
    savedOnly: false,
    ageTier: "18_PLUS_VERIFIED",
  });
  const sectionStretchIdx = rows.findIndex(
    (r) => r.kind === "section_header" && r.section === "tier2_stretch",
  );
  const sectionMicroIdx = rows.findIndex(
    (r) => r.kind === "section_header" && r.section === "tier3_micro",
  );
  assert.ok(sectionStretchIdx > 0, "Aproape deblocat divider must appear after Tier 1 cards");
  assert.ok(sectionMicroIdx > sectionStretchIdx, "Tier 3 Micro-Perks must appear after Tier 2");

  // Direct rankPartnerCampaign check for anti-fake failure -> Tier 3
  const botRanked = rankPartnerCampaign({
    campaign: cocaCola,
    ageTier: "18_PLUS_VERIFIED",
    creator: {
      user_id: "bot",
      verified_platforms: ["tiktok"],
      youtube_handle: null,
      followers: 50_000,
      median_views_10: 50,
      engagement_rate: 0.4,
      posts_last_90d: 1,
      completion_rate_eb: 0.2,
      niche_tags: ["festival"],
    },
    saved: false,
  });
  assert.equal(botRanked.tier, 3);
  assert.equal(botRanked.can_claim, false);
  assert.equal(botRanked.anti_fake_passed, false);
});

test("Salvează bookmark toggle, Claim deep-link (stagebuddy://create?campaign_id=), Escrow & Art. 114 tax", () => {
  const store = new PartnersSandboxStore();
  const adultClaims = {
    ticket_id: "tk-adult-01",
    is_adult_18_plus: true,
    age_tier: "18_PLUS_VERIFIED" as const,
  };

  // Bookmark toggle persistence
  const saved1 = store.toggleBookmark({
    userId: "usr_adult_creator",
    ticketClaims: adultClaims,
    campaignId: CAMP_COCA_COLA_ID,
  });
  assert.equal(saved1.saved, true);
  assert.deepEqual(saved1.saved_campaign_ids, [CAMP_COCA_COLA_ID]);

  const savedFeed = store.listCampaigns({
    userId: "usr_adult_creator",
    ticketClaims: adultClaims,
    savedOnly: true,
  });
  assert.equal(savedFeed.campaigns.length, 1);
  assert.equal(savedFeed.campaigns[0].id, CAMP_COCA_COLA_ID);

  // Claim decrements slots_remaining, locks #publicitate #ad + audio choice, and returns deep link
  const beforeSlots = store
    .listCampaigns({ userId: "usr_adult_creator", ticketClaims: adultClaims })
    .campaigns.find((c) => c.id === CAMP_COCA_COLA_ID)!.slots_remaining;

  const claim = store.claimCampaign({
    userId: "usr_adult_creator",
    ticketClaims: adultClaims,
    campaignId: CAMP_COCA_COLA_ID,
    audioChoice: "TIER_A_BRAND_AD",
  });
  assert.equal(claim.campaign_slots_remaining, beforeSlots - 1);
  assert.equal(claim.ttl_hours, 24);
  assert.equal(claim.disclosure_locked, true);
  assert.equal(claim.burn_into_video, false);
  assert.ok(claim.mandatory_hashtags.includes("#publicitate"));
  assert.ok(claim.mandatory_hashtags.includes("#ad"));
  assert.equal(claim.audio_tier, "TIER_A_BRAND_AD");
  assert.equal(claim.deep_link, `stagebuddy://create?campaign_id=${CAMP_COCA_COLA_ID}`);
  assert.equal(claim.cna_116_2026_notice_required, true);

  const voiceDeepLink = buildClaimCreateDeepLink(
    { id: CAMP_FANTA_ID, brand_handle: "@fantaro", required_hashtag: "#FantaCostinesti" },
    "ORIGINAL_MIC_VOICE_ONLY",
  );
  assert.equal(voiceDeepLink.deepLink, `stagebuddy://create?campaign_id=${CAMP_FANTA_ID}`);
  assert.equal(voiceDeepLink.params.audio_tier, "TIER_B_ORGANIC");

  // Competitor Vision check + OUG 18/2026 + T24/T72h -> ELIBERAT + Art. 114 10% vs PFA/SRL
  const cocaCola = store.listCampaigns({
    userId: "usr_adult_creator",
    ticketClaims: adultClaims,
  }).campaigns.find((c) => c.id === CAMP_COCA_COLA_ID)!;

  const greenCheck = validateDeliverableSubmission({
    campaign: cocaCola,
    caption: "100% eco-friendly beach #publicitate #ad #NIBIRU",
    hashtags: ["#publicitate", "#ad", "#NIBIRU"],
    detectedBrands: [],
  });
  assert.equal(greenCheck.readyForEscrow, false);
  assert.ok(greenCheck.disclosure.reasons.includes("unsubstantiated_green_claim"));

  const blockedEscrow = store.evaluateDeliverableEscrow({
    claimId: claim.claim_id,
    caption: "@cocacolaro #publicitate #ad #NIBIRU",
    hashtags: ["#publicitate", "#ad", "#NIBIRU"],
    detectedBrands: ["Pepsi"],
  });
  assert.equal(blockedEscrow.status, "BLOCKED_COMPETITOR");
  assert.deepEqual(blockedEscrow.detected_competitors, ["Pepsi"]);

  const cleanEscrow = store.evaluateDeliverableEscrow({
    claimId: claim.claim_id,
    caption: "@cocacolaro #publicitate #ad #NIBIRU",
    hashtags: ["#publicitate", "#ad", "#NIBIRU"],
    detectedBrands: ["Coca-Cola"],
  });
  assert.equal(cleanEscrow.status, "BLOCAT");
  assert.equal(cleanEscrow.vision_competitor_clear, true);

  store.advanceEscrowCheckpoint({ claimId: claim.claim_id, checkpoint: "T24", tagStillPresent: true });
  store.advanceEscrowCheckpoint({ claimId: claim.claim_id, checkpoint: "T48", tagStillPresent: true });
  store.advanceEscrowCheckpoint({ claimId: claim.claim_id, checkpoint: "T72", tagStillPresent: true });
  const settled = store.settleEscrow({
    claimId: claim.claim_id,
    payoutRail: "iban",
    taxRegime: "individual",
  });
  assert.equal(settled.status, "ELIBERAT");
  assert.equal(settled.tax_withheld_bani, Math.round(settled.gross_amount_bani * 0.1));

  const individualTax = computeNetPayoutPreview({ grossEurCents: 2000, entityType: "INDIVIDUAL" });
  const pfaTax = computeNetPayoutPreview({ grossEurCents: 2000, entityType: "PFA" });
  assert.equal(individualTax.withheldEurCents, 200);
  assert.equal(individualTax.netEurCents, 1800);
  assert.equal(pfaTax.withheldEurCents, 0);
  assert.equal(pfaTax.netEurCents, 2000);
});

test("<500ms YouTube Bio-Code Sheet challenge & verification without EXPO_PUBLIC_ keys", async () => {
  const store = new PartnersSandboxStore();

  const challenge = await store.issueYouTubeChallenge({
    userId: "usr_stagebuddy_guest",
    handle: "https://youtube.com/@andrei.vibe",
  });
  assert.equal(challenge.handle, "@andrei.vibe");
  assert.equal(challenge.bio_code, "SB-7F4K");

  const verified = await store.verifyYouTubeBioCode({
    userId: "usr_stagebuddy_guest",
    handle: "@andrei.vibe",
    bioCode: challenge.bio_code,
    challengeId: challenge.challenge_id,
  });
  assert.equal(verified.verified, true);
  assert.equal(verified.within_soft_target, true);
  assert.ok(verified.latency_ms < 500);
  assert.equal(verified.anti_fake_passed, true);

  // Missing Bio-Code throws BIO_CODE_NOT_FOUND
  const missingChallenge = await store.issueYouTubeChallenge({
    userId: "usr_stagebuddy_guest",
    handle: "@nomatch.channel",
  });
  await assert.rejects(
    () =>
      store.verifyYouTubeBioCode({
        userId: "usr_stagebuddy_guest",
        handle: "@nomatch.channel",
        bioCode: missingChallenge.bio_code,
        challengeId: missingChallenge.challenge_id,
      }),
    (err: unknown) => err instanceof PartnersApiError && err.code === "BIO_CODE_NOT_FOUND",
  );
});
