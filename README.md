# StageBuddy (`stagebuddy://`)

HACKSTAGE 2026 Content & Production unified AI festival companion for **Beach, Please! 2026 (Costinești)**. A fan films a clip, Agent 1's trend scan tells them what to shoot, Agent 2 auto-edits it in under 25 seconds, and the clip flows into a social feed and a role-gated WBT Artist Swipe Deck.

The app was built sequentially in strict client-value tiers (`Tier 1 → Tier 6`), and all 6 tiers are now unlocked via `ENABLED_TIERS = [1, 2, 3, 4, 5, 6]`, enabling the full 6-tab floating pill dock in mockup display order (`[6: Colaborări, 4: Clasament, 2: Hartă, 1: Acasă, 5: Mâncare, 3: Scenă]`).

Authoritative contract: [`docs/SPEC.md`](docs/SPEC.md). Architecture and design constitution: [`docs/STAGEBUDDY_CONSTITUTION.md`](docs/STAGEBUDDY_CONSTITUTION.md) and [`docs/architecture/`](docs/architecture/).

## Architecture

StageBuddy is a polyglot monorepo with zero-overlap workspace ownership. Every component runs offline in a deterministic sandbox, so the test suites need no cloud credentials.

| Component | Path | Stack | Role across Tiers 1–6 |
|---|---|---|---|
| Mobile app | `apps/mobile` | React Native 0.88 · Expo SDK 58 · expo-router | 6 tabs (`Acasă`, `Hartă`, `Pe scenă`, `Clasament`, `Mâncare`, `Colaborări`) + 4 modals (`Setări`, `Notificări`, `Prieteni`, `Vendor KDS`), adaptive floating dock, JIT ticket sheet, Skia fog, White Island 118 B QR, 3s export stepper. |
| WBT Studio & Ops | `apps/studio-web` | Next.js 16 · React 19 | `/studio` role-gated Artist Swipe Deck, `/demo` read-only live judge mirror, and `/ops` Venue Bundle + 3-Signal Food Safety Halt + Brand Escrow audit console. |
| Shared package | `packages/shared` | TypeScript | Unified 9-module barrel (`theme`, `tiers`, `i18n`, `contracts`, `map`, `stage`, `ranks`, `food`, `partners`), `ENABLED_TIERS = [1, 2, 3, 4, 5, 6]`, RO/EN copy, legal/optical math & schemas. |
| Edge Functions | `supabase/functions` | TypeScript (Deno-style handlers) | 25 Edge Functions covering Tiers 1–6 (social/video, map/friends, stage/lightshow, leaderboards, food/QR/safety, brand-partners/escrow) plus deterministic offline sandbox stores. |
| Database | `supabase/migrations`, `supabase/seed.sql` | PostgreSQL 15 + PostGIS | 13 SQL migrations across Tiers 1–6 with GDPR/DSA/alcohol/minor RLS policies, server-signed JWT claims (`custom_access_token_hook`), and the Costinești seed. |
| AI worker | `services/ai-worker` | Python ≥ 3.10 · FastAPI / Modal | `agent1` 6h trend scanner, `agent2` `<25s` Hybrid Auto-Editor, `stage_worker` (vote drainer, 15m weather poller, Hot/Warm/Cold sync), `safety_escrow_worker` (Binomial/CUSUM/Fisher outbreak + Vision/Escrow auditor). |
| Invariant checker | `scripts/check-invariants.mjs` | Node (zero deps) | Static gate for the 6 non-negotiable UI/legal invariants in `docs/SPEC.md` §3.1 and §3.3. |

### Tier 1 pipeline (one clip, end to end)

```
Agent 1 trend scan ──▶ video_templates (Page 9 catalog, 5 categories)
        │
        ▼
Fan films clip ──▶ pre-flight gates (pocket-black / blur) ──▶ Agent 2 /v1/edit-video
        │                                                            │
        │                                    ┌───────────────────────┤
        ▼                                    ▼                       ▼
   RETAKE_REQUIRED                     BLOCKED_SAFETY            READY (70/30 authenticity,
   (pocket black / blur)              (PR safety flag)          safe box 823×960, -14 LUFS)
                                                                     │
        ┌────────────────────────────────────────────────────────────┘
        ▼
link-ticket (age + <16 parental consent) ──▶ publish ──▶ feed / engage / user-settings
        │
        ▼
WBT Studio swipeEngine (score ≥ 78 & opt-in & PR-clean)
   Right → APPROVED_ARTIST_QUEUE (@fan credit)
   Up    → RECUT_REQUESTED → Agent 2 /v1/recut-vibe
   Left  → ARCHIVED
```

### Error gates enforced across Tier 1

- **Pocket-black / blur retake** — `evaluatePreFlightFrames` and Agent 2 return `RETAKE_REQUIRED`; the clip never reaches the WBT deck.
- **PR / safety block** — Agent 2 returns `BLOCKED_SAFETY` with `pr_safety_flag = true`; `swipeEngine` holds it out as `PR_SAFETY_FLAGGED`.
- **Under-16 parental consent** — `link-ticket` returns `403 PARENTAL_CONSENT_REQUIRED` without a consent token (GDPR Art. 8); a minor without consent can never publish a public clip.

## Prerequisites

- **Node.js ≥ 22** (the suites use native TypeScript type stripping; CI and local dev verified on Node 26). Node loads `.ts` sources directly, so `node --test` runs without a build step.
- **Python ≥ 3.10** for the AI worker suite. Agent 1 and the offline tests use the standard library only; no installs are required to run `python -m unittest`.
- **npm** for the per-workspace dependency installs (only needed to run the Expo app, Next.js dev server, or OpenCV-backed Agent 2 render path).

## Environment variables

Every runtime falls back to a deterministic offline sandbox when its credentials are unset, so all tests pass with an empty environment. Set these only for live cloud mode.

| Variable | Used by | Purpose |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions | Switch the backend from `sandbox` to live `supabase` mode. Both must be set; the service-role key is server-only and never bundled. |
| `SUPABASE_ANON_KEY` | Edge Functions | Anonymous client key for optional-auth routes. |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` | `apps/mobile` | Public (bundled) Supabase endpoint and anon key. `EXPO_PUBLIC_*` values ship inside the app, so they must never hold a secret — the invariant checker enforces this. |
| `NEXT_PUBLIC_SUPABASE_URL` | `apps/studio-web` | Public Supabase endpoint for the Studio web client. |
| `NEXT_PUBLIC_ANDROID_APK_URL` | `apps/studio-web` | Download URL shown on the `/demo` judge mirror APK card. |
| `R2_PUBLIC_BASE_URL` | `services/ai-worker` | Cloudflare R2 public base for rendered `r2_mp4_url` outputs. |
| `AGENT1_PLAYBOOK_DIR` | `services/ai-worker` | Output directory for the generated `trends_playbook_v<ts>.md`. |

## Setup and run

Install dependencies per workspace (only required for the live apps, not for the test suites):

```bash
npm install --prefix apps/mobile
npm install --prefix apps/studio-web
```

Run each component:

```bash
# Mobile app (Expo dev client)
npm start --prefix apps/mobile

# WBT Studio + live judge mirror (Next.js on :3000)
npm run dev --prefix apps/studio-web

# AI worker HTTP API (FastAPI; falls back to a stdlib server if FastAPI is absent)
python services/ai-worker/app.py
```

## Testing

All commands run from the repository root.

```bash
# Root npm scripts
npm run check:invariants        # node scripts/check-invariants.mjs
npm run test:shared             # packages/shared contract + token + i18n + tier tests
npm run test:supabase           # Edge Function + schema tests
npm run test:worker             # Agent 1 + Agent 2 Python unittest suite

# End-to-end Tier 1 & All-Tiers pipeline suites
node --test tests/e2e/tier1-pipeline.test.mjs tests/e2e/all-tiers-pipeline.test.mjs

# Full Node regression across every workspace
node --test packages/shared/test/*.test.* \
  supabase/tests/*.test.* \
  apps/mobile/tests/*.test.* \
  apps/studio-web/tests/*.test.* \
  tests/e2e/*.test.*

# Python AI worker suite
python3 -m unittest discover -s services/ai-worker/tests -p "test_*.py"
```

`tests/e2e/all-tiers-pipeline.test.mjs` verifies unified `@stagebuddy/shared` exports, all 10 mobile routes + 6-tab dock display order, Brand Partners → Video `campaign_id` → Studio health telemetry, Map safety pins + Stage lightshow/sentiment, and Leaderboards + Food VAT/`18+` + offline White Island QR → Vendor KDS scanning.

### Verified test counts (All-Tiers Integration `ENABLED_TIERS = [1..6]`)

| Suite | Command | Result |
|---|---|---|
| Invariants | `node scripts/check-invariants.mjs` | `OK (6 invariants)` |
| Full Node suite | `node --test packages/shared/test/*.test.* ... tests/e2e/*.test.*` | `665/665 pass` (`195` shared, `124` mobile, `43` studio-web, `277` supabase, `26` e2e) |
| Python workers | `python3 -m unittest discover -s services/ai-worker/tests` | `82 tests, OK (1 skipped: OpenCV not installed)` |

## Tier 1 demo flow

The `/demo` live judge mirror (`apps/studio-web`) walks the five Tier 1 surfaces in order (`TIER1_DEMO_FLOW_STEPS`):

1. **Acasă · Feed (Page 8)** — full-bleed 9:16 guest-accessible player; Follow/Like/Comment/Save backed by atomic Postgres triggers; `ENABLED_TIERS = [1, 2, 3, 4, 5, 6]` reveals all 6 tabs on the bottom dock (while `[1]` hides it with zero stubs).
2. **Acasă · Template-uri (Page 9)** — Agent 1 trends playbook catalog (`Toate · Prietenie · Dans · Mâncare · Noapte`) synced every 6h with immediate GDPR PII strip.
3. **Agent 2 · Hybrid Auto-Editor** — `<25s` cut with 60–80% real fan footage (B-roll ≤ 30%), `-14 LUFS`, 823×960 safe box, 3.0s hook loop, zero burned watermark.
4. **Sequential Export** — StageBuddy → TikTok → IG/FB with no share-sheet collisions, JIT ticket & DOB verification, max 5 hashtags, parental consent under 16.
5. **WBT Artist Swipe Deck (`/studio`)** — eligible clips (score ≥ 78, opt-in, PR-clean) enter the role-gated deck for @fan-credited approval (Right), `/v1/recut-vibe` (Up), or archive (Left).

## Repository layout

Verified against HEAD on `main`:

```
.
├── ORCHESTRATOR_README.md          # swarm coordination ledger (orchestrator-owned)
├── package.json                    # monorepo root: check:invariants, test:* scripts
├── tsconfig.base.json              # shared TS compiler base
├── .agents/skills/                 # 7 StageBuddy design skills
├── apps/
│   ├── mobile/                     # React Native 0.88 / Expo SDK 58 app
│   │   ├── app/                    # 6 tabs (index, map, stage, ranks, food, partners) + 4 modals (settings, notifications, friends, vendor-scan)
│   │   ├── src/                    # components, features (video, settings, map, friends, stage, ranks, food, vendor, partners), state
│   │   ├── tests/                  # 8 unit/invariant suites across all mobile routes & screens
│   │   ├── app.json · eas.json · babel.config.js · package.json · tsconfig.json
│   └── studio-web/                 # Next.js 16 WBT Studio + /demo + /ops console
│       ├── app/                    # /studio, /demo, /ops, and /api + /v1 routes
│       ├── src/                    # components (StudioChrome, OpsConsole, SwipeDeckWorkspace, DemoJudgeMirror), lib
│       ├── tests/                  # swipeEngine, studioRoutesAndSandbox, opsConsole
│       └── next.config.mjs · package.json · tsconfig.json
├── docs/
│   ├── SPEC.md                     # authoritative Tiers 1–6 contract
│   ├── STAGEBUDDY_CONSTITUTION.md
│   └── architecture/               # 00–05 system + jury scorecard docs
├── packages/
│   └── shared/                     # theme tokens, tier gate, RO/EN copy, contracts, map, stage, ranks, food, partners
│       ├── src/ (contracts, i18n, theme, tiers, map, stage, ranks, food, partners)
│       └── test/ (contracts, i18n, schema, tiers, tokens, map, stage, ranks, food, partners)
├── scripts/
│   └── check-invariants.mjs        # zero-dependency static invariant checker
├── services/
│   └── ai-worker/                  # Python Modal worker
│       ├── agent1/                 # 6h trend scanner + playbook synthesizer
│       ├── agent2/                 # <25s Hybrid Auto-Editor
│       ├── stage_worker/           # 5s vote drainer, 15m weather poller, Hot/Warm/Cold leaderboard sync
│       ├── safety_escrow_worker/   # Binomial/CUSUM/Fisher outbreak detector + Vision/Escrow auditor
│       ├── app.py · modal_app.py · pyproject.toml
│       └── tests/ (test_agent1, test_agent2, test_stage_worker, test_safety_escrow_worker)
├── supabase/
│   ├── config.toml · seed.sql
│   ├── functions/                  # 25 Edge Functions across Tiers 1–6 + _shared sandbox stores
│   ├── migrations/                 # 13 Postgres 15 + PostGIS migrations across Tiers 1–6
│   └── tests/ (functions, schema + tier2–6 schema/function suites)
└── tests/
    └── e2e/
        ├── tier1-pipeline.test.mjs      # Tier 1 vertical slice suite (20 tests)
        └── all-tiers-pipeline.test.mjs  # Cross-tier integration suite Tiers 1–6 (6 tests)
```

## License and attribution

Built for HACKSTAGE 2026 by a multi-laptop AI swarm coordinated through `hackathon-swarm-mcp`. See `ORCHESTRATOR_README.md` for the build ledger and subtask ownership.
