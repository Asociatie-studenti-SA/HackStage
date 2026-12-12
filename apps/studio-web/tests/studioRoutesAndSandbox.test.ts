import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

import { THEMES as SHARED_THEMES } from "../../../packages/shared/src/theme/tokens.ts";
import { GET as getHealth } from "../app/api/health/route.ts";
import { GET as getStudioQueue } from "../app/api/studio/queue/route.ts";
import { POST as postStudioSwipe } from "../app/api/studio/swipe/route.ts";
import { GET as getDemoFeed } from "../app/api/demo/feed/route.ts";
import { POST as postRecutVibe } from "../app/api/v1/recut-vibe/route.ts";
import { POST as postDirectRecutVibe } from "../app/v1/recut-vibe/route.ts";
import {
  STUDIO_COPY,
  containsTurkishCedilla,
  formatCompactCount,
  toCommaBelow,
} from "../src/lib/i18n.ts";
import { buildQrMatrix, buildQrSvgMarkup } from "../src/lib/qrSvg.ts";
import { resetSandboxStore } from "../src/lib/sandboxStore.ts";
import { invokeRecutVibe, resolveRuntimeEnvConfig } from "../src/lib/studioApi.ts";
import { QR_WHITE_ISLAND, THEMES as WEB_THEMES, themeTokensToCssVars } from "../src/lib/tokens.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const STUDIO_ROOT = resolve(__dirname, "..");

function collectTextFiles(dirPath: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTextFiles(full));
    } else if (/\.(ts|tsx|mjs|js|css|json)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("Offline sandbox API routes & Modal/Supabase fallback", () => {
  it("reports sandbox mode when Supabase and Modal env vars are unset", async () => {
    const emptyConfig = resolveRuntimeEnvConfig({});
    assert.equal(emptyConfig.mode, "sandbox");
    assert.equal(emptyConfig.hasSupabase, false);
    assert.equal(emptyConfig.hasModal, false);

    const healthRes = await getHealth();
    assert.equal(healthRes.status, 200);
    const body = (await healthRes.json()) as {
      ok: boolean;
      mode: string;
      enabledTiers: number[];
    };
    assert.equal(body.ok, true);
    assert.deepEqual(body.enabledTiers, [1, 2, 3, 4, 5, 6]);
  });

  it("enforces role gate on /api/studio/queue and /api/studio/swipe", async () => {
    resetSandboxStore();

    const deniedQueue = await getStudioQueue(
      new Request("http://localhost/api/studio/queue"),
    );
    assert.equal(deniedQueue.status, 403);

    const attendeeQueue = await getStudioQueue(
      new Request("http://localhost/api/studio/queue?role=attendee", {
        headers: { "x-stagebuddy-role": "attendee" },
      }),
    );
    assert.equal(attendeeQueue.status, 403);

    const wbtQueue = await getStudioQueue(
      new Request("http://localhost/api/studio/queue", {
        headers: { "x-stagebuddy-role": "wbt_ops" },
      }),
    );
    assert.equal(wbtQueue.status, 200);
    const queueJson = (await wbtQueue.json()) as {
      pendingDeck: Array<{ id: string; usability_score: number }>;
      approvedQueue: Array<{ id: string }>;
      excludedDiagnostics: Array<{ clip: { id: string } }>;
    };
    assert.equal(queueJson.pendingDeck.length, 4);
    assert.ok(queueJson.pendingDeck.every((c) => c.usability_score >= 78));
    assert.equal(queueJson.approvedQueue.length, 1);
    assert.equal(queueJson.excludedDiagnostics.length, 3);

    const deniedSwipe = await postStudioSwipe(
      new Request("http://localhost/api/studio/swipe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-stagebuddy-role": "attendee" },
        body: JSON.stringify({
          clipId: queueJson.pendingDeck[0]!.id,
          direction: "right",
        }),
      }),
    );
    assert.equal(deniedSwipe.status, 403);
  });

  it("executes Right/Up/Left swipes, /v1/recut-vibe, and /demo feed sync offline", async () => {
    resetSandboxStore();

    const queueRes = await getStudioQueue(
      new Request("http://localhost/api/studio/queue", {
        headers: { "x-stagebuddy-role": "artist_manager" },
      }),
    );
    const queueData = (await queueRes.json()) as {
      pendingDeck: Array<{ id: string; author_handle: string }>;
    };
    const firstClip = queueData.pendingDeck[0]!;
    const secondClip = queueData.pendingDeck[1]!;

    // Swipe Right -> APPROVED_ARTIST_QUEUE with @fan credit
    const approveRes = await postStudioSwipe(
      new Request("http://localhost/api/studio/swipe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-stagebuddy-role": "artist_manager",
        },
        body: JSON.stringify({
          clipId: firstClip.id,
          direction: "right",
        }),
      }),
    );
    assert.equal(approveRes.status, 200);
    const approveJson = (await approveRes.json()) as {
      nextStatus: string;
      fanCreditHandle: string;
      snapshot: { approvedQueue: Array<{ id: string }> };
    };
    assert.equal(approveJson.nextStatus, "APPROVED_ARTIST_QUEUE");
    assert.equal(approveJson.fanCreditHandle, `@${firstClip.author_handle}`);
    assert.equal(approveJson.snapshot.approvedQueue.length, 2);

    // Swipe Up -> RECUT_REQUESTED via /v1/recut-vibe
    const recutSwipeRes = await postStudioSwipe(
      new Request("http://localhost/api/studio/swipe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-stagebuddy-role": "wbt_ops",
        },
        body: JSON.stringify({
          clipId: secondClip.id,
          direction: "up",
          targetTrendId: "trend-night-04",
        }),
      }),
    );
    assert.equal(recutSwipeRes.status, 200);
    const recutJson = (await recutSwipeRes.json()) as {
      nextStatus: string;
      clip: { recut_target_trend_id: string; last_edit_response: { status: string } };
    };
    assert.equal(recutJson.nextStatus, "RECUT_REQUESTED");
    assert.equal(recutJson.clip.recut_target_trend_id, "trend-night-04");
    assert.equal(recutJson.clip.last_edit_response.status, "READY");

    // Direct /api/v1/recut-vibe and /v1/recut-vibe routes work offline
    for (const handler of [postRecutVibe, postDirectRecutVibe]) {
      const directRecut = await handler(
        new Request("http://localhost/v1/recut-vibe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            raw_storage_path: "raw/demo/clip-01.mp4",
            target_trend_id: "trend-dance-02",
            campaign_id: "cmp_blocked_until_t6",
          }),
        }),
      );
      assert.equal(directRecut.status, 200);
      const editResp = (await directRecut.json()) as {
        status: string;
        sidecar_json: { disclosure_locked: boolean; burn_into_video: boolean };
      };
      assert.equal(editResp.status, "READY");
      assert.equal(editResp.sidecar_json.disclosure_locked, true);
      assert.equal(editResp.sidecar_json.burn_into_video, false);
    }

    // Read-only /api/demo/feed reflects studio approvals and Tier 1 flow
    const demoRes = await getDemoFeed();
    assert.equal(demoRes.status, 200);
    const demoJson = (await demoRes.json()) as {
      apk: { downloadUrl: string; profile: string };
      flowSteps: Array<{ stepNumber: number }>;
      feedItems: Array<{ id: string }>;
      stats: { approvedArtistClips: number };
    };
    assert.equal(demoJson.apk.profile, "preview");
    assert.equal(demoJson.flowSteps.length, 5);
    assert.ok(demoJson.feedItems.length >= 4);
    assert.equal(demoJson.stats.approvedArtistClips, 2);
  });

  it("falls back gracefully if Modal worker URL rejects or errors", async () => {
    const res = await invokeRecutVibe(
      { raw_storage_path: "raw/demo/clip-02.mp4", target_trend_id: "trend-squad-01" },
      {
        env: { MODAL_AI_WORKER_URL: "https://modal.invalid" },
        fetchImpl: async () => {
          throw new Error("Offline test");
        },
      },
    );
    assert.equal(res.mode, "sandbox");
    assert.equal(res.result.status, "READY");
    assert.equal(res.result.preview_3s_window.end_sec - res.result.preview_3s_window.start_sec, 3);
  });
});

describe("Plum Editorial tokens parity, RO/EN diacritics, QR & static invariants", () => {
  it("matches packages/shared canonical tokens across all 3 theme modes", () => {
    assert.deepEqual(WEB_THEMES, SHARED_THEMES);
    const vars = themeTokensToCssVars("light_plum");
    assert.equal(vars["--bg-canvas"], "#FFFFFF");
    assert.equal(vars["--brand-plum"], "#4A2552");
    assert.equal(vars["--brand-navy"], "#252A4A");
    assert.equal(vars["--bg-feed-start"], "#3B1945");
    assert.equal(vars["--bg-feed-end"], "#260F2E");
    assert.equal(QR_WHITE_ISLAND.background, "#FFFFFF");
    assert.equal(QR_WHITE_ISLAND.foreground, "#000000");
  });

  it("keeps RO/EN dictionaries balanced with zero Turkish cedillas", () => {
    const roKeys = Object.keys(STUDIO_COPY.ro).sort();
    const enKeys = Object.keys(STUDIO_COPY.en).sort();
    assert.deepEqual(roKeys, enKeys);

    for (const locale of ["ro", "en"] as const) {
      for (const [key, value] of Object.entries(STUDIO_COPY[locale])) {
        assert.ok(value.trim().length > 0, `Empty copy for ${locale}.${key}`);
        assert.equal(containsTurkishCedilla(value), false, `Cedilla found in ${locale}.${key}`);
      }
    }

    assert.equal(STUDIO_COPY.ro.nextUpLabel, "Urmează:");
    assert.equal(formatCompactCount(12480, "ro"), "12,4K");
    assert.equal(formatCompactCount(12480, "en"), "12.4K");
    assert.equal(toCommaBelow("\u015E\u015F\u0162\u0163"), "ȘșȚț");
  });

  it("generates deterministic SVG QR matrix with corner finders", () => {
    const matrix = buildQrMatrix("https://expo.dev/artifacts/eas/stagebuddy-tier1-preview.apk");
    assert.equal(matrix.length, 25);
    assert.equal(matrix[0]?.[0], true);
    assert.equal(matrix[0]?.[24], true);
    assert.equal(matrix[24]?.[0], true);

    const svg = buildQrSvgMarkup("https://expo.dev/artifacts/eas/stagebuddy-tier1-preview.apk");
    assert.match(svg, /^<svg /);
    assert.match(svg, /fill="#FFFFFF"/);
    assert.match(svg, /fill="#000000"/);
  });

  it("has zero Turkish cedillas, Urmeaza typos, or secret leaks across all apps/studio-web files", () => {
    const files = collectTextFiles(STUDIO_ROOT);
    assert.ok(files.length >= 15);
    const cedillaRe = /[\u015E\u015F\u0162\u0163]/;
    const missingDiacriticRe = new RegExp("Urmeaz" + "a:");
    const expoSecretRe = /EXPO_PUBLIC_[A-Z0-9_]*(?:SECRET|PRIVATE|SERVICE_ROLE|PASSWORD|TOKEN|SIGNING|CREDENTIAL)/;

    for (const filePath of files) {
      const content = readFileSync(filePath, "utf8");
      const rel = filePath.replace(STUDIO_ROOT, "apps/studio-web").replaceAll("\\", "/");
      assert.equal(cedillaRe.test(content), false, `Turkish cedilla found in ${rel}`);
      assert.equal(missingDiacriticRe.test(content), false, `Missing diacritic in ${rel}`);
      assert.equal(expoSecretRe.test(content), false, `Secret EXPO_PUBLIC_* found in ${rel}`);
    }

    const demoSource = readFileSync(
      join(STUDIO_ROOT, "src", "components", "DemoJudgeMirror.tsx"),
      "utf8",
    );
    assert.match(demoSource, /qr-white-island/);
    assert.match(demoSource, /demo-live-feed-frame/);

    const studioPageSource = readFileSync(join(STUDIO_ROOT, "app", "page.tsx"), "utf8");
    assert.match(studioPageSource, /canAccessStudio\(initialRole\)/);
  });
});
