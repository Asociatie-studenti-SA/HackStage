# StageBuddy (`stagebuddy://`)

HACKSTAGE 2026 Content & Production unified AI festival companion for **Beach, Please! 2026 (Costinești)**. A fan films a clip, Agent 1's trend scan tells them what to shoot, Agent 2 auto-edits it in under 25 seconds, and the clip flows into a social feed and a role-gated WBT Artist Swipe Deck.

The app ships sequentially in strict client-value tiers (`Tier 1 → Tier 6`). Only enabled tiers are visible; unfinished tabs stay hidden behind `ENABLED_TIERS`, which is currently `[1]`. This repository is the **Tier 1 Core Must-Ship** slice.

Authoritative contract: [`docs/SPEC.md`](docs/SPEC.md). Architecture and design constitution: [`docs/STAGEBUDDY_CONSTITUTION.md`](docs/STAGEBUDDY_CONSTITUTION.md) and [`docs/architecture/`](docs/architecture/).

## Architecture

StageBuddy is a polyglot monorepo with zero-overlap workspace ownership. Every component runs offline in a deterministic sandbox, so the test suites need no cloud credentials.

| Component | Path | Stack | Role in Tier 1 |
|---|---|---|---|
| Mobile app | `apps/mobile` | React Native 0.88 · Expo SDK 58 · expo-router | Tabs Acasă (Feed Page 8, Template-uri Page 9), global Setări (Page 10) & Notificări (Page 11), adaptive floating dock, JIT ticket sheet, 3s export stepper. |
| WBT Studio | `apps/studio-web` | Next.js 16 · React 19 | `/studio` role-gated Artist Swipe Deck and `/demo` read-only live judge mirror. Hosts the pure `swipeEngine`. |
| Shared package | `packages/shared` | TypeScript | Theme tokens, `ENABLED_TIERS` tier gate, RO/EN copy, and the Zod-style contract schemas every workspace validates against. |
| Edge Functions | `supabase/functions` | TypeScript (Deno-style handlers) | 8 Tier 1 Edge Functions (`feed`, `templates`, `engage`, `follow`, `user-settings`, `mark-notifications-read`, `delete-account`, `link-ticket`) plus a deterministic offline sandbox store. |
| Database | `supabase/migrations`, `supabase/seed.sql` | PostgreSQL 15 + PostGIS | Tier 1 schema, RLS, server-signed JWT claims (`custom_access_token_hook`), and the Costinești seed. |
| AI worker | `services/ai-worker` | Python ≥ 3.10 · FastAPI / Modal | Agent 1 6-hourly trend scanner → `trends_playbook.md` → `video_templates`; Agent 2 `<25s` Hybrid Auto-Editor (`/v1/edit-video`, `/v1/recut-vibe`). |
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

# End-to-end Tier 1 pipeline suite (this subtask)
node --test tests/e2e/tier1-pipeline.test.mjs

# Full Node regression across every workspace
node --test packages/shared/test/*.test.* \
  supabase/tests/*.test.mjs \
  apps/mobile/tests/*.test.ts \
  apps/studio-web/tests/*.test.* \
  tests/e2e/tier1-pipeline.test.mjs

# Python AI worker suite
python3 -m unittest discover -s services/ai-worker/tests -p "test_*.py"
```

`tests/e2e/tier1-pipeline.test.mjs` exercises the full vertical slice — Agent 1 templates → Agent 2 edit/recut → Edge Functions (link-ticket, templates, feed, engage, user-settings) → WBT `swipeEngine` eligibility → `scripts/check-invariants.mjs` — and asserts every happy path plus the three error gates above. It imports the repository's own TypeScript sources and depends only on Node built-ins.

### Verified test counts (HEAD on `main`)

| Suite | Command | Result |
|---|---|---|
| Invariants | `node scripts/check-invariants.mjs` | `OK (6 invariants)` |
| Tier 1 e2e | `node --test tests/e2e/tier1-pipeline.test.mjs` | `20/20 pass` |
| Node regression | `node --test packages/shared/... supabase/... apps/...` | `190/190 pass` |
| Python worker | `python3 -m unittest discover -s services/ai-worker/tests` | `55 tests, OK (1 skipped: OpenCV not installed)` |

## Tier 1 demo flow

The `/demo` live judge mirror (`apps/studio-web`) walks the five Tier 1 surfaces in order (`TIER1_DEMO_FLOW_STEPS`):

1. **Acasă · Feed (Page 8)** — full-bleed 9:16 guest-accessible player; Follow/Like/Comment/Save backed by atomic Postgres triggers; `ENABLED_TIERS = [1]` hides the bottom dock.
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
│   │   ├── app/                    # expo-router routes (tabs, settings, notifications)
│   │   ├── src/                    # components, features (video, settings), state
│   │   ├── tests/                  # nav-and-dock, settings-notifications, video-flow
│   │   ├── app.json · eas.json · babel.config.js · package.json · tsconfig.json
│   └── studio-web/                 # Next.js 16 WBT Studio + /demo mirror
│       ├── app/                    # /studio, /demo, and /api + /v1 routes
│       ├── src/                    # components, lib (swipeEngine, sandboxStore, types)
│       ├── tests/                  # swipeEngine, studioRoutesAndSandbox
│       └── next.config.mjs · package.json · tsconfig.json
├── docs/
│   ├── SPEC.md                     # authoritative Tier 1 + Tier 2 contract
│   ├── STAGEBUDDY_CONSTITUTION.md
│   └── architecture/               # 00–05 system + jury scorecard docs
├── packages/
│   └── shared/                     # theme tokens, tier gate, RO/EN copy, contracts
│       ├── src/ (contracts, i18n, theme, tiers)
│       └── test/ (contracts, i18n, schema, tiers, tokens)
├── scripts/
│   └── check-invariants.mjs        # zero-dependency static invariant checker
├── services/
│   └── ai-worker/                  # Python Modal worker
│       ├── agent1/                 # 6h trend scanner + playbook synthesizer
│       ├── agent2/                 # <25s Hybrid Auto-Editor
│       ├── app.py · modal_app.py · pyproject.toml
│       └── tests/ (test_agent1, test_agent2)
├── supabase/
│   ├── config.toml · seed.sql
│   ├── functions/                  # 8 Tier 1 Edge Functions + _shared sandbox store
│   ├── migrations/                 # Postgres 15 + PostGIS Tier 1 schema, RLS, JWT hook
│   └── tests/ (functions, schema)
└── tests/
    └── e2e/
        └── tier1-pipeline.test.mjs # end-to-end Tier 1 vertical slice suite
```

## License and attribution

Built for HACKSTAGE 2026 by a multi-laptop AI swarm coordinated through `hackathon-swarm-mcp`. See `ORCHESTRATOR_README.md` for the build ledger and subtask ownership.
