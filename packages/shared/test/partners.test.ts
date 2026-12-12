import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ANTI_FAKE_BASELINES,
  ART_114_WITHHOLDING_RATE,
  BIO_CODE_PREFIX,
  BIO_CODE_SUFFIX_LENGTH,
  BRAND_PARTNERS,
  CNA_NOTICE_REACH_THRESHOLD,
  REQUIRED_DISCLOSURE_TAGS,
  TIER_BANDS,
  computePayoutTax,
  evaluateAgeGate,
  evaluateAntiFakeBaselines,
  evaluateCompetitorExclusion,
  evaluateDisclosureCompliance,
  generateBioCode,
  isValidBioCode,
  normalizeYouTubeHandle,
  rankCampaignForCreator,
  requiresCnaBroadcastNotice,
  sortRankedCampaigns,
  verifyBioCodePresence,
  type CreatorStats,
  type RankInput,
} from "../src/partners/index.ts";

const QUALIFIED_STATS: CreatorStats = {
  followers: 120_000,
  medianViews: 5_000,
  engagementRatePct: 6.2,
  postsLast90Days: 20,
};

const adultTier1: RankInput = {
  stats: QUALIFIED_STATS,
  requirements: { minFollowers: 100_000, requiresAdult18Plus: true },
  viewerAgeTier: "18_PLUS_VERIFIED",
};

describe("3-Tier Lexicographic Continuous Ranker", () => {
  it("places a fully qualified adult creator in Tier 1 band [100, 200]", () => {
    const result = rankCampaignForCreator(adultTier1);
    assert.equal(result.tier, "TIER_1_QUALIFIED");
    assert.ok(result.score >= TIER_BANDS.TIER_1_QUALIFIED.min);
    assert.ok(result.score <= TIER_BANDS.TIER_1_QUALIFIED.max);
    assert.equal(result.claimable, true);
    assert.equal(result.unlockDeltaFollowers, 0);
  });

  it("places a below-minimum (but anti-fake-clean) creator in Tier 2 stretch band [10, 100)", () => {
    const result = rankCampaignForCreator({
      stats: { followers: 40_000, medianViews: 2_000, engagementRatePct: 4, postsLast90Days: 10 },
      requirements: { minFollowers: 100_000, requiresAdult18Plus: false },
      viewerAgeTier: "18_PLUS_VERIFIED",
    });
    assert.equal(result.tier, "TIER_2_STRETCH");
    assert.ok(result.score >= TIER_BANDS.TIER_2_STRETCH.min);
    assert.ok(result.score < TIER_BANDS.TIER_1_QUALIFIED.min);
    assert.equal(result.claimable, false);
    assert.equal(result.unlockDeltaFollowers, 60_000);
  });

  it("places an anti-fake failure in Tier 3 locked band [0, 10)", () => {
    const result = rankCampaignForCreator({
      stats: { followers: 500, medianViews: 50, engagementRatePct: 1, postsLast90Days: 1 },
      requirements: { minFollowers: 10_000, requiresAdult18Plus: false },
      viewerAgeTier: "18_PLUS_VERIFIED",
    });
    assert.equal(result.tier, "TIER_3_LOCKED");
    assert.ok(result.score >= TIER_BANDS.TIER_3_LOCKED.min);
    assert.ok(result.score < TIER_BANDS.TIER_2_STRETCH.min);
    assert.equal(result.claimable, false);
  });

  it("strictly orders Tier 1 above every Tier 2 and Tier 2 above every Tier 3", () => {
    const worstTier1 = rankCampaignForCreator({
      stats: { followers: 10_000, medianViews: 300, engagementRatePct: 3, postsLast90Days: 3 },
      requirements: { minFollowers: 10_000, requiresAdult18Plus: false },
      viewerAgeTier: "18_PLUS_VERIFIED",
    });
    const bestTier2 = rankCampaignForCreator({
      stats: { followers: 99_999, medianViews: 9_000, engagementRatePct: 9, postsLast90Days: 90 },
      requirements: { minFollowers: 100_000, requiresAdult18Plus: false },
      viewerAgeTier: "18_PLUS_VERIFIED",
    });
    const bestTier3 = rankCampaignForCreator({
      stats: { followers: 999, medianViews: 299, engagementRatePct: 2.9, postsLast90Days: 2 },
      requirements: { minFollowers: 5_000, requiresAdult18Plus: false },
      viewerAgeTier: "18_PLUS_VERIFIED",
    });
    assert.equal(worstTier1.tier, "TIER_1_QUALIFIED");
    assert.equal(bestTier2.tier, "TIER_2_STRETCH");
    assert.equal(bestTier3.tier, "TIER_3_LOCKED");
    assert.ok(worstTier1.score > bestTier2.score);
    assert.ok(bestTier2.score > bestTier3.score);
  });

  it("sorts a mixed list strictly by continuous score descending", () => {
    const campaigns = [
      { id: "stretch", rank: rankCampaignForCreator({ stats: { followers: 40_000, medianViews: 2_000, engagementRatePct: 4, postsLast90Days: 10 }, requirements: { minFollowers: 100_000, requiresAdult18Plus: false }, viewerAgeTier: "18_PLUS_VERIFIED" as const }) },
      { id: "qualified", rank: rankCampaignForCreator(adultTier1) },
      { id: "locked", rank: rankCampaignForCreator({ stats: { followers: 10, medianViews: 1, engagementRatePct: 0.1, postsLast90Days: 0 }, requirements: { minFollowers: 10_000, requiresAdult18Plus: false }, viewerAgeTier: "18_PLUS_VERIFIED" as const }) },
    ].map((entry) => ({ campaign: entry.id, rank: entry.rank }));
    const sorted = sortRankedCampaigns(campaigns);
    assert.deepEqual(sorted.map((s) => s.campaign), ["qualified", "stretch", "locked"]);
  });

  it("forces minors into Tier 3 micro-perks regardless of strong stats (DSA Art. 28)", () => {
    const result = rankCampaignForCreator({
      ...adultTier1,
      viewerAgeTier: "MINOR_OR_UNVERIFIED",
    });
    assert.equal(result.tier, "TIER_3_LOCKED");
    assert.equal(result.microPerksOnly, true);
    assert.equal(result.claimable, false);
  });
});

describe("4 anti-fake baselines", () => {
  it("exposes the exact SPEC thresholds", () => {
    assert.equal(ANTI_FAKE_BASELINES.minFollowers, 1_000);
    assert.equal(ANTI_FAKE_BASELINES.minMedianViews, 300);
    assert.equal(ANTI_FAKE_BASELINES.minEngagementRatePct, 3.0);
    assert.equal(ANTI_FAKE_BASELINES.minPostsPer90Days, 3);
  });

  it("passes a creator who clears all four baselines exactly at the boundary", () => {
    const result = evaluateAntiFakeBaselines({
      followers: 1_000,
      medianViews: 300,
      engagementRatePct: 3.0,
      postsLast90Days: 3,
    });
    assert.equal(result.passed, true);
    assert.equal(result.reasons.length, 0);
  });

  it("reports each failing baseline distinctly", () => {
    const result = evaluateAntiFakeBaselines({
      followers: 999,
      medianViews: 299,
      engagementRatePct: 2.99,
      postsLast90Days: 2,
    });
    assert.equal(result.passed, false);
    assert.deepEqual([...result.reasons].sort(), [
      "engagement_rate_below_3pct",
      "followers_below_1000",
      "median_views_below_300",
      "posts_below_3_per_90d",
    ]);
  });

  it("rejects negative inputs", () => {
    assert.throws(() => evaluateAntiFakeBaselines({ followers: -1, medianViews: 0, engagementRatePct: 0, postsLast90Days: 0 }), RangeError);
  });
});

describe("EU DSA Art. 28 double-blind age gate", () => {
  it("hides alcohol from an unverified minor with no self-declared checkbox", () => {
    const result = evaluateAgeGate({
      viewerAgeTier: "MINOR_OR_UNVERIFIED",
      campaignRequiresAdult: true,
      campaignIsAlcohol: true,
    });
    assert.equal(result.allowed, false);
    assert.ok(result.reasons.includes("alcohol_hidden_from_minor"));
    assert.ok(result.reasons.includes("age_verification_required"));
  });

  it("allows a verified adult to see an alcohol campaign", () => {
    const result = evaluateAgeGate({
      viewerAgeTier: "18_PLUS_VERIFIED",
      campaignRequiresAdult: true,
      campaignIsAlcohol: true,
    });
    assert.equal(result.allowed, true);
    assert.equal(result.reasons.length, 0);
  });

  it("allows an unverified viewer to see a non-alcohol, non-adult campaign", () => {
    const result = evaluateAgeGate({
      viewerAgeTier: "MINOR_OR_UNVERIFIED",
      campaignRequiresAdult: false,
      campaignIsAlcohol: false,
    });
    assert.equal(result.allowed, true);
  });

  it("marks Ursus as the alcohol brand and the others as non-alcohol", () => {
    assert.equal(BRAND_PARTNERS.ursus.isAlcohol, true);
    assert.equal(BRAND_PARTNERS["coca-cola"].isAlcohol, false);
    assert.equal(BRAND_PARTNERS.lidl.isAlcohol, false);
  });
});

describe("competitor-exclusion Vision guard", () => {
  it("passes when only the campaign's own brand appears", () => {
    const result = evaluateCompetitorExclusion({
      campaignBrand: "Coca-Cola",
      excludedBrands: ["Pepsi", "Fanta"],
      detectedBrands: ["coca-cola"],
    });
    assert.equal(result.passed, true);
    assert.equal(result.violations.length, 0);
  });

  it("flags a rival brand logo detected in the clip", () => {
    const result = evaluateCompetitorExclusion({
      campaignBrand: "Coca-Cola",
      excludedBrands: ["Pepsi"],
      detectedBrands: ["Coca-Cola", "Pepsi"],
    });
    assert.equal(result.passed, false);
    assert.deepEqual(result.violations, ["Pepsi"]);
  });
});

describe("Legea 363/2007 #publicitate + OUG 18/2026 anti-greenwashing", () => {
  it("requires #publicitate and #ad on a paid caption", () => {
    assert.deepEqual([...REQUIRED_DISCLOSURE_TAGS], ["#publicitate", "#ad"]);
    const result = evaluateDisclosureCompliance({
      caption: "Vara asta la festival!",
      isPaid: true,
    });
    assert.equal(result.compliant, false);
    assert.deepEqual(result.missingTags, ["#publicitate", "#ad"]);
    assert.ok(result.reasons.includes("missing_publicitate_disclosure"));
  });

  it("accepts a paid caption carrying both disclosure tags", () => {
    const result = evaluateDisclosureCompliance({
      caption: "Beau Coca-Cola la festival #publicitate #ad",
      isPaid: true,
    });
    assert.equal(result.compliant, true);
    assert.equal(result.missingTags.length, 0);
  });

  it("does not require disclosure on an unpaid organic post", () => {
    const result = evaluateDisclosureCompliance({
      caption: "Ce weekend tare!",
      isPaid: false,
    });
    assert.equal(result.compliant, true);
  });

  it("flags an unsubstantiated green claim (OUG 18/2026)", () => {
    const result = evaluateDisclosureCompliance({
      caption: "Produs 100% natural și eco-friendly #publicitate #ad",
      isPaid: true,
    });
    assert.equal(result.compliant, false);
    assert.ok(result.reasons.includes("unsubstantiated_green_claim"));
  });

  it("accepts a green claim backed by substantiated proof", () => {
    const result = evaluateDisclosureCompliance({
      caption: "Ambalaj 100% reciclabil certificat #publicitate #ad",
      isPaid: true,
      hasSubstantiatedGreenProof: true,
    });
    assert.equal(result.compliant, true);
  });
});

describe("CNA 116/2026 broadcast notice trigger", () => {
  it("triggers at and above the 100k reach threshold", () => {
    assert.equal(CNA_NOTICE_REACH_THRESHOLD, 100_000);
    assert.equal(requiresCnaBroadcastNotice(100_000), true);
    assert.equal(requiresCnaBroadcastNotice(250_000), true);
  });

  it("does not trigger below the threshold", () => {
    assert.equal(requiresCnaBroadcastNotice(99_999), false);
  });

  it("rejects an invalid reach value", () => {
    assert.throws(() => requiresCnaBroadcastNotice(-5), RangeError);
  });
});

describe("Art. 114 10% withholding vs PFA/SRL B2B calculator", () => {
  it("uses the 10% statutory rate", () => {
    assert.equal(ART_114_WITHHOLDING_RATE, 0.1);
  });

  it("withholds 10% at source for an individual", () => {
    const result = computePayoutTax({ grossEurCents: 20_000, entityType: "INDIVIDUAL" });
    assert.equal(result.withheldEurCents, 2_000);
    assert.equal(result.netEurCents, 18_000);
    assert.equal(result.isB2bSelfInvoiced, false);
  });

  it("withholds nothing for a PFA (B2B self-invoiced)", () => {
    const result = computePayoutTax({ grossEurCents: 20_000, entityType: "PFA" });
    assert.equal(result.withheldEurCents, 0);
    assert.equal(result.netEurCents, 20_000);
    assert.equal(result.isB2bSelfInvoiced, true);
  });

  it("withholds nothing for an SRL (B2B self-invoiced)", () => {
    const result = computePayoutTax({ grossEurCents: 150_000, entityType: "SRL" });
    assert.equal(result.withheldEurCents, 0);
    assert.equal(result.netEurCents, 150_000);
    assert.equal(result.isB2bSelfInvoiced, true);
  });

  it("rejects a non-integer or negative gross", () => {
    assert.throws(() => computePayoutTax({ grossEurCents: 12.5, entityType: "INDIVIDUAL" }), RangeError);
    assert.throws(() => computePayoutTax({ grossEurCents: -100, entityType: "SRL" }), RangeError);
  });
});

describe("YouTube Bio-Code (SB-XXXX)", () => {
  it("generates a code matching SB- + 4 chars from the approved alphabet", () => {
    let seedIndex = 0;
    const seeds = [0, 0.25, 0.5, 0.99];
    const code = generateBioCode(() => seeds[seedIndex++ % seeds.length] ?? 0);
    assert.ok(code.startsWith(BIO_CODE_PREFIX));
    assert.equal(code.length, BIO_CODE_PREFIX.length + BIO_CODE_SUFFIX_LENGTH);
    assert.equal(isValidBioCode(code), true);
  });

  it("rejects malformed codes", () => {
    assert.equal(isValidBioCode("sb-abcd"), false);
    assert.equal(isValidBioCode("SB-AB1"), false);
    assert.equal(isValidBioCode("SB-AB0O"), false);
  });

  it("normalizes YouTube handles from raw input and URLs", () => {
    assert.equal(normalizeYouTubeHandle("  @Andrei "), "@Andrei");
    assert.equal(normalizeYouTubeHandle("andrei"), "@andrei");
    assert.equal(normalizeYouTubeHandle("https://youtube.com/@creator.ro"), "@creator.ro");
    assert.throws(() => normalizeYouTubeHandle("   "), RangeError);
  });

  it("verifies a code present in the bio within the <500ms soft target", () => {
    const result = verifyBioCodePresence({
      expectedCode: "SB-7F4K",
      channelBio: "Creator · contact: me@mail.com · SB-7F4K",
      elapsedMs: 320,
    });
    assert.equal(result.verified, true);
    assert.equal(result.withinSoftTarget, true);
  });

  it("fails verification when the code is absent and flags slow responses", () => {
    const result = verifyBioCodePresence({
      expectedCode: "SB-7F4K",
      channelBio: "No code here",
      elapsedMs: 2_100,
    });
    assert.equal(result.verified, false);
    assert.equal(result.withinSoftTarget, false);
  });

  it("rejects verifying against an invalid expected code", () => {
    assert.throws(() => verifyBioCodePresence({ expectedCode: "nope", channelBio: "", elapsedMs: 10 }), RangeError);
  });
});
