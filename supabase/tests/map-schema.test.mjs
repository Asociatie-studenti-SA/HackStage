// Static schema & GDPR-RLS tests for the StageBuddy Tier 2 Harta migration.
// Runs fully offline via `node --test supabase/tests/map-schema.test.mjs`: no
// Docker, no Postgres. Expectations come straight from docs/SPEC.md Section 7
// so the migration and the Costinesti seed cannot drift from the shared
// contract or from packages/shared/src/map/venueData.ts.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";

const SUPABASE_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = join(SUPABASE_DIR, "..");
const MIGRATION = join(SUPABASE_DIR, "migrations", "20261212200000_tier2_map_and_friends.sql");

const sql = readFileSync(MIGRATION, "utf8");

// Strips line and block comments so patterns match real SQL only.
const stripComments = (text) =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "");

const code = stripComments(sql);

// Returns the parenthesised body of `create table public.<name> ( ... )`.
function tableBody(name) {
  const marker = new RegExp(`create table\\s+public\\.${name}\\s*\\(`, "i");
  const match = marker.exec(code);
  assert.ok(match, `migration is missing create table public.${name}`);
  let depth = 0;
  const open = match.index + match[0].length - 1;
  for (let i = open; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0) return code.slice(open + 1, i);
    }
  }
  throw new Error(`unbalanced parentheses in table ${name}`);
}

const REQUIRED_TABLES = [
  "venue_zones",
  "venue_pois",
  "venue_walk_edges",
  "friendships",
  "user_live_locations",
  "user_fog_cells",
  "map_first_100_finishers",
];

describe("Tier 2 schema — all 7 tables exist (SPEC 7.4)", () => {
  for (const name of REQUIRED_TABLES) {
    test(`public.${name} is created`, () => {
      assert.doesNotThrow(() => tableBody(name));
    });
  }
});

describe("venue_zones & venue_pois columns and constraints", () => {
  test("venue_zones has slug/name/zone_type/polygon/center columns", () => {
    const body = tableBody("venue_zones");
    for (const col of ["slug", "name", "zone_type", "polygon_geojson", "center_lat", "center_lng"]) {
      assert.match(body, new RegExp(`\\b${col}\\b`), `venue_zones missing ${col}`);
    }
    assert.match(body, /slug\s+text\s+unique\s+not null/i);
  });

  test("venue_pois carries is_safety_pin defaulting to false", () => {
    const body = tableBody("venue_pois");
    assert.match(body, /is_safety_pin\s+boolean\s+not null\s+default\s+false/i);
    assert.match(body, /walk_node_id\s+text\s+not null/i);
  });

  test("venue_pois.category CHECK lists exactly the six SPEC categories", () => {
    const body = tableBody("venue_pois");
    const check = /category[\s\S]*?check\s*\(\s*category\s+in\s*\(([^)]*)\)/i.exec(body);
    assert.ok(check, "venue_pois.category CHECK missing");
    const values = [...check[1].matchAll(/'([^']*)'/g)].map((m) => m[1]).sort();
    assert.deepEqual(values, ["entrance", "food", "partner", "safety", "stage", "utility"]);
  });

  test("venue_walk_edges stores weighted accessible edges", () => {
    const body = tableBody("venue_walk_edges");
    assert.match(body, /distance_m\s+double precision\s+not null/i);
    assert.match(body, /is_accessible\s+boolean\s+not null\s+default\s+true/i);
    assert.match(body, /unique\s*\(\s*from_node_id\s*,\s*to_node_id\s*\)/i);
    assert.match(code, /check\s*\(\s*distance_m\s*>=\s*0\s*\)/i);
    assert.match(code, /check\s*\(\s*from_node_id\s*<>\s*to_node_id\s*\)/i);
  });
});

describe("friendships constraints (SPEC 7.4 #4)", () => {
  const body = () => tableBody("friendships");

  test("status CHECK is pending/accepted/blocked", () => {
    const check = /status[\s\S]*?check\s*\(\s*status\s+in\s*\(([^)]*)\)/i.exec(body());
    assert.ok(check, "friendships.status CHECK missing");
    const values = [...check[1].matchAll(/'([^']*)'/g)].map((m) => m[1]).sort();
    assert.deepEqual(values, ["accepted", "blocked", "pending"]);
  });

  test("UNIQUE(requester_id, addressee_id) and self-friend CHECK", () => {
    assert.match(body(), /unique\s*\(\s*requester_id\s*,\s*addressee_id\s*\)/i);
    assert.match(code, /check\s*\(\s*requester_id\s*<>\s*addressee_id\s*\)/i);
  });

  test("both user columns cascade-delete for GDPR Art. 17 erasure", () => {
    assert.match(body(), /requester_id\s+uuid\s+not null\s+references\s+auth\.users\s*\(\s*id\s*\)\s+on delete cascade/i);
    assert.match(body(), /addressee_id\s+uuid\s+not null\s+references\s+auth\.users\s*\(\s*id\s*\)\s+on delete cascade/i);
  });
});

describe("user_live_locations & user_fog_cells (SPEC 7.4 #5,#6)", () => {
  test("user_live_locations is keyed by user_id with the live-pin columns", () => {
    const body = tableBody("user_live_locations");
    assert.match(body, /user_id\s+uuid\s+primary key/i);
    for (const col of ["lat", "lng", "accuracy_m", "heading_deg", "speed_mps", "updated_at"]) {
      assert.match(body, new RegExp(`\\b${col}\\b`), `missing ${col}`);
    }
  });

  test("user_fog_cells is a composite (user_id, cell_x, cell_y) primary key", () => {
    const body = tableBody("user_fog_cells");
    assert.match(body, /primary key\s*\(\s*user_id\s*,\s*cell_x\s*,\s*cell_y\s*\)/i);
    // Scoring grid is 35x27, so cell bounds must match (SPEC 7.2).
    assert.match(code, /check\s*\(\s*cell_x\s*>=\s*0\s+and\s+cell_x\s*<\s*35\s*\)/i);
    assert.match(code, /check\s*\(\s*cell_y\s*>=\s*0\s+and\s+cell_y\s*<\s*27\s*\)/i);
  });
});

describe("map_first_100_finishers + ACID claim RPC (SPEC 7.4 #7)", () => {
  test("rank is a UNIQUE 1..100 bounded integer", () => {
    const body = tableBody("map_first_100_finishers");
    assert.match(body, /rank\s+integer\s+unique\s+not null/i);
    assert.match(code, /check\s*\(\s*rank\s+between\s+1\s+and\s+100\s*\)/i);
    assert.match(body, /explored_pct\s+numeric\s*\(\s*5\s*,\s*2\s*\)\s+not null/i);
    assert.match(code, /check\s*\(\s*explored_pct\s*>=\s*0\s+and\s+explored_pct\s*<=\s*100\s*\)/i);
    assert.match(body, /user_id\s+uuid\s+primary key/i);
  });

  test("claim_map_finisher exists as a security-definer plpgsql function", () => {
    assert.match(code, /create or replace function\s+public\.claim_map_finisher\s*\(/i);
    const fn = /create or replace function\s+public\.claim_map_finisher[\s\S]*?\$\$;/i.exec(code);
    assert.ok(fn, "claim_map_finisher body not found");
    assert.match(fn[0], /language plpgsql/i);
    assert.match(fn[0], /security definer/i);
    assert.match(fn[0], /set search_path\s*=\s*''/i);
  });

  test("the RPC serializes concurrent claims and bounds ranks to 100", () => {
    const fn = /create or replace function\s+public\.claim_map_finisher[\s\S]*?\$\$;/i.exec(code)[0];
    // Atomicity: an advisory xact lock (released at commit) serializes claimers.
    assert.match(fn, /pg_advisory_xact_lock\s*\(/i);
    // Next rank is max(rank)+1, capped at 100 so only the first 100 win a badge.
    assert.match(fn, /max\s*\(\s*rank\s*\)/i);
    assert.match(fn, /\)\s*\+\s*1\s+into\s+next_rank/i);
    assert.match(fn, />\s*100/);
    // Idempotent re-claim: returns the caller's existing row when present.
    assert.match(fn, /if found then[\s\S]*?return existing;/i);
  });

  test("claim_map_finisher is not grantable to anon/authenticated clients", () => {
    assert.match(code, /revoke all on function\s+public\.claim_map_finisher\([^)]*\)\s+from\s+public,\s*anon,\s*authenticated/i);
  });
});

describe("Row Level Security is enabled on every Tier 2 table", () => {
  for (const name of REQUIRED_TABLES) {
    test(`${name} has RLS enabled`, () => {
      assert.match(code, new RegExp(`alter table\\s+public\\.${name}\\s+enable row level security`, "i"));
    });
  }
});

describe("Strict GDPR 10-minute opt-in RLS on user_live_locations (SPEC 7.4 #5)", () => {
  const policy = () => {
    const match = /create policy\s+\w+\s+on\s+public\.user_live_locations\s+for select[\s\S]*?using\s*\(([\s\S]*?)\)\s*;/i.exec(code);
    assert.ok(match, "user_live_locations SELECT policy missing");
    return match[1];
  };

  test("owner can always read their own pin", () => {
    assert.match(policy(), /user_id\s*=\s*\(\s*select auth\.uid\(\)\s*\)/i);
  });

  test("friend pins require an ACCEPTED friendship between the two users", () => {
    const body = policy();
    assert.match(body, /from\s+public\.friendships/i);
    assert.match(body, /f\.status\s*=\s*'accepted'/i);
    assert.match(body, /f\.requester_id\s*=\s*\(\s*select auth\.uid\(\)\s*\)\s+and\s+f\.addressee_id\s*=\s*user_live_locations\.user_id/i);
    assert.match(body, /f\.addressee_id\s*=\s*\(\s*select auth\.uid\(\)\s*\)\s+and\s+f\.requester_id\s*=\s*user_live_locations\.user_id/i);
  });

  test("friend pins require the owner's share_location_on_map opt-in", () => {
    const body = policy();
    assert.match(body, /from\s+public\.user_settings/i);
    assert.match(body, /share_location_on_map\s*=\s*true/i);
  });

  test("friend pins are hidden once the fix is older than 10 minutes", () => {
    assert.match(policy(), /updated_at\s*>=\s*now\(\)\s*-\s*interval\s*'10 minutes'/i);
  });
});

describe("Client write lockdown (service_role owns map writes)", () => {
  test("live locations, fog cells and finishers are read-only for clients", () => {
    assert.match(code, /revoke insert, update, delete on public\.user_live_locations from authenticated/i);
    assert.match(code, /revoke insert, update, delete on public\.user_fog_cells from authenticated/i);
    assert.match(code, /revoke insert, update, delete on public\.map_first_100_finishers from anon, authenticated/i);
    assert.match(code, /revoke insert, update, delete on public\.friendships from authenticated/i);
  });
});

describe("Costinesti seed mirrors packages/shared/src/map/venueData.ts", () => {
  test("seeds exactly the shared walk edges with matching distances", async () => {
    const venue = await import(pathToFileURL(join(REPO_ROOT, "packages/shared/src/map/venueData.ts")).href);
    const seeded = new Map();
    const insertBlock = /insert into public\.venue_walk_edges[\s\S]*?;/i.exec(code)[0];
    const rowPattern = /\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*([\d.]+)\s*,\s*(true|false)\s*\)/gi;
    for (const row of insertBlock.matchAll(rowPattern)) {
      seeded.set(`${row[1]}->${row[2]}`, { distance: Number(row[3]), accessible: row[4] === "true" });
    }
    assert.equal(seeded.size, venue.WALK_EDGES.length, "edge count drift between seed and bundle");
    for (const edge of venue.WALK_EDGES) {
      const key = `${edge.fromNodeId}->${edge.toNodeId}`;
      const seed = seeded.get(key);
      assert.ok(seed, `seed missing edge ${key}`);
      assert.ok(Math.abs(seed.distance - edge.distanceM) < 0.01, `distance drift on ${key}`);
      assert.equal(seed.accessible, edge.isAccessible, `accessibility drift on ${key}`);
    }
  });

  test("seeds the five safety/utility POIs with is_safety_pin true", async () => {
    const venue = await import(pathToFileURL(join(REPO_ROOT, "packages/shared/src/map/venueData.ts")).href);
    const poiBlock = /insert into public\.venue_pois[\s\S]*?;/i.exec(code)[0];
    const safetySlugs = venue.VENUE_POIS.filter((p) => p.isSafetyPin).map((p) => p.slug);
    for (const slug of safetySlugs) {
      const row = new RegExp(`'${slug}'[^)]*,\\s*true\\s*,`, "i");
      assert.match(poiBlock, row, `seed row for ${slug} must set is_safety_pin true`);
    }
  });
});
