# ORCHESTRATOR_README

Written and kept up to date by the orchestrator (Laptop 1 / `krookzho`).
The orchestrator re-reads this file at the start of every cycle to track progress. Workers do not edit it.

## 1. What This Repo Is

Target project: **StageBuddy (`stagebuddy://`) — HACKSTAGE 2026 Content & Production (Official Jackpot) unified AI festival companion app (React Native 0.88 / Expo SDK 58 + Next.js Studio + Supabase + Upstash + Modal AI Worker + Cloudflare R2), shipped sequentially in strict client-value tiers (`Tier 1 -> Tier 6`) with unfinished tabs hidden via `ENABLED_TIERS`.**
Shared contract: [docs/SPEC.md](docs/SPEC.md)
Master constitution & architecture: [docs/STAGEBUDDY_CONSTITUTION.md](docs/STAGEBUDDY_CONSTITUTION.md) and [docs/architecture/00_MASTER_SYSTEM_ARCHITECTURE.md](docs/architecture/00_MASTER_SYSTEM_ARCHITECTURE.md)
Built by a multi-laptop AI swarm coordinated through `hackathon-swarm-mcp`.

## 2. Machines

| Laptop | OS | Role | Agent ID | AI CLI / Dispatch Rule | Live Capacity & Caps |
|---|---|---|---|---|---|
| Laptop 1 (`krookzho`) | Ubuntu Linux | orchestrator | `orchestrator-krookzho` | Antigravity / Swarm CLI | Hub host (`10.192.183.51:8787`), merge & integration QA |
| Worker 1 (`robert`) | Ubuntu Linux | worker (`frontend` slot pool) | `frontend-robert` | `kiro-cli` (`default` / Claude) | 11/16 dynamic slots (~8.2 GB free RAM, 1536 MB floor); **cap `<= 4–5` concurrent builds; max 1 remote 5-judge panel at a time** |
| Worker 2 (`desktop-nepnl4e` / Alex) | Windows | worker (`cfo` slot pool) | `cfo-desktop-nepnl4e` | Antigravity native (**ALWAYS dispatch `default`**) | 6 max slots (~7.2 GB free RAM, 1536 MB floor) |
| Worker 3 (`laptopbrm` / Vlad) | Windows | worker (`pitch` slot pool) | `pitch-laptopbrm` | `kiro-cli` (`default` / Claude) | ~13–15 dynamic slots (~6.3–7.0 GB free RAM, 1024 MB floor) |

Actual machine capabilities, free RAM, and slot counts come from `node orchestrator/runners.mjs`.

## 3. How Work Flows

1. The orchestrator clarifies the task and writes `docs/SPEC.md` + shared project config before fanning out subtasks.
2. Subtasks (`orchestrator/plan.json`) become hub tasks (`create_task`) and signed `RUN_PROMPT` jobs (`orchestrator/dispatch.mjs`) routed via `--agent auto` (`node orchestrator/plan.mjs dispatch <S#> default`).
3. Each runner (`tools/swarm-runner.mjs`) scales parallel jobs across available RAM/CPUs while keeping the configured RAM floor free, giving every job an isolated worktree and sub-agent id (`<agent>--sN`), so hub locks keep parallel jobs isolated.
4. Worker AI loop: `register_agent({})` -> `claim_task` -> branch -> build -> test -> `validate_changes` -> push -> `github_create_pr` -> `submit_deliverable`.
5. Questions go through `ask_decision`; workers poll until answered. Orchestrator keeps `orchestrator/wait-event.mjs --max 120` active in background during live runs (~30 s checks).
6. Judging & Verification: Every PR undergoes strict local or remote judging against `docs/SPEC.md`, scope lock, and `node scripts/check-invariants.mjs` (`> 7.0/10` strict gate, target `>= 8.0/10`). Never saturate a worker laptop with concurrent 5-judge panels.
7. After milestone merges, update this ledger via an `orchestrator/*` PR and sync hub state (`sync_main_state` + `set_fact`).

## 4. Model Choice

Difficulty 1 to 5. Default cross-platform dispatch command:
`node orchestrator/plan.mjs dispatch <S#> default`

- **`default`** is mandatory when targeting or auto-routing across mixed CLIs (Antigravity native on `cfo-desktop-nepnl4e` rejects Claude model IDs).
- Explicit Claude model IDs (`claude-opus-5.5`, `claude-sonnet-5.5`, `claude-haiku-5.5`) are reserved only for pinned `kiro-cli` machines (`frontend-robert`, `pitch-laptopbrm`) when specifically needed.

## 5. Budget

- Coordinator credit cap: `100 credits`. Workers spend their own credits.
- Keep judging lightweight/local or 1 panel at a time on idle workers.

| Item | Credits |
|---|---|
| `S4` PR #2 Remote 5-Judge Panel (`r-s4-1` on `frontend-robert`) | Tracked on worker runner |
| Tier 1 PRs #3–#11 | Local detached-worktree verification by orchestrator (0 extra worker credits) |

## 6. Decision Log

| When | Decision | Why |
|---|---|---|
| Minute 0 | Bootstrap zero-code baseline (`ORCHESTRATOR_README.md`, `.gitignore`, `docs/`, `.agents/skills/`) | Satisfies HACKSTAGE 2026 zero-pre-code rule. |
| Wave 1 Start | Lock `docs/SPEC.md` (`S1..S11`) + root `package.json` + `tsconfig.base.json` (`PR #1`) | Enables parallel non-overlapping Tier 1 build across workers. |
| Wave 1 Mid | Offload Robert, verify PRs #3–#11 locally, route `S3/S6/S8/S9/S10` to Alex (`default`) | Prevented worker OOM/freeze from simultaneous 5-judge panels (`DEC` backlog cleared). |
| Wave 1 End -> Tier 2 | Merge all 10 Tier 1 implementation PRs (`S1..S10`, `9ef864c`), lock `docs/SPEC.md` Section 7 (`Hartă`, `S12..S15`), keep `ENABLED_TIERS=[1]` until Tier 1 (`S11`) + Tier 2 QA pass | Unblocks parallel Tier 2 build on idle workers while preserving zero overlap (`apps/studio-web` untouched; `S15` gated on `S12`). |
| Waves 2–6 -> `S33` Ship | Lock `docs/SPEC.md` Sections 8–11 (`PR #14`, `PR #25`), verify & merge `S11`–`S32` (`32/32` subtasks), then integrate `@stagebuddy/shared` & promote `ENABLED_TIERS = [1, 2, 3, 4, 5, 6]` in `S33` | Ensures zero overlapping edits across parallel waves while delivering all 6 StageBuddy tiers cleanly on `main`. |

## 7. Subtasks

| ID | Title | Owner | Difficulty | Model | Tries | Score / Proof | PR | Status |
|---|---|---|---|---|---|---|---|---|
| S1 | Shared theme tokens, Tier gate, RO/EN copy, and Tier 1 Zod/TS contracts | backend | 4 | claude-opus-5.5 | 4 | `73/73` pass, `check-invariants: OK` | #4 (`62aa7ce`) | `MERGED` |
| S2 | Supabase Tier 1 Postgres/PostGIS migrations, RLS, auth hook, and seed | backend | 4 | claude-opus-5.5 | 3 | `63/63` pass, `check-invariants: OK` | #5 (`39e8e15`) | `MERGED` |
| S3 | Supabase Tier 1 Edge Functions and deterministic sandbox store | backend | 4 | default | 4 | `13/13` pass, `check-invariants: OK` | #10 (`70562a7`) | `MERGED` |
| S4 | Hour-2 EAS Dev Build manifest lock and static invariant checker | backend | 3 | claude-sonnet-5.5 | 4 | `8.60/10` (5 judges), `check-invariants: OK` | #2 (`539c999`) | `MERGED` |
| S5 | Modal Agent 1 6h trend scanner and trends_playbook.md synthesizer | ai-worker | 4 | claude-opus-5.5 | 3 | `37/37` unittest pass, `check-invariants: OK` | #3 (`f4091dd`) | `MERGED` |
| S6 | Modal Agent 2 <25s Hybrid Auto-Editor FastAPI service and NVENC pipeline | ai-worker | 5 | default | 3 | `55` unittest (`54` pass, `1` skipped: OpenCV not installed), `check-invariants: OK` | #9 (`3fa8aaf`) | `MERGED` |
| S7 | Mobile root layout, adaptive FloatingPillDock, and JIT ticket sheet | frontend | 4 | default | 2 | `6/6` pass, `check-invariants: OK` | #6 (`812e245`) | `MERGED` |
| S8 | Mobile global modals Setări (Page 10) and Notificări (Page 11) | frontend | 4 | default | 4 | `9/9` pass, `check-invariants: OK` | #7 (`9869185`) | `MERGED` |
| S9 | Mobile Tab Acasă (Feed Page 8, Template-uri Page 9, 3s Export & Stepper) | frontend | 5 | default | 3 | `10/10` pass, `check-invariants: OK` | #8 (`a52d7b4`) | `MERGED` |
| S10 | Next.js /studio WBT Artist Swipe Deck and /demo live judge mirror | frontend | 3 | default | 5 | `16/16` pass, `check-invariants: OK` | #11 (`9ef864c`) | `MERGED` |
| S11 | End-to-end Tier 1 pipeline integration suite and root README.md | integrator | 3 | default | 1 | `20/20` e2e pass, `check-invariants: OK` | #13 (`a161bc1`) | `MERGED` |
| S12 | Tier 2 PostGIS map/friends migrations, Dijkstra Traseu, and Fog Engine (`packages/shared/src/map`) | backend | 4 | default | 1 | `34/34` map-schema + `34/34` map.test + `63/63` schema | #20 (`916d25f`) | `MERGED` |
| S13 | Mobile Tab Hartă (Pages 5–7 MapLibre texture, Z-5>Z-3 safety pins, Skia fog, Storm, Share 9:16) | frontend | 4 | default | 1 | `28/28` map-screen pass, `63/63` mobile | #16 (`29a3282`) | `MERGED` |
| S14 | Mobile Friends modal (AM/IO badges, pending/accepted/blocked, GDPR opt-in, <10m pin filter) | frontend | 3 | default | 1 | `10/10` friends pass, `check-invariants: OK` | #15 (`0421473`) | `MERGED` |
| S15 | Supabase Tier 2 Edge Functions (venue-bundle, friends, location-heartbeat) & sandbox store | backend | 3 | default | 3 | `12/12` map-functions pass, `check-invariants: OK` | #33 (`e4962ed`) | `MERGED` |
| S16 | Studio & Demo Dashboard live progress bar (review queue & demo flow progress) | frontend | 2 | default | 1 | `34/34` studio-web pass, `check-invariants: OK` | #17 (`b73efc2`) | `MERGED` |
| S17 | Tier 3 Pe scenă PostGIS/SQL schema, weather cache, sentiment rules, and <=2.5 Hz lightshow | backend | 4 | default | 1 | `23/23` stage-schema + `24/24` stage.test + `63/63` schema | #23 (`ed598ed`) | `MERGED` |
| S18 | Mobile Tab Pe scenă (Page 2 LIVE ACUM hero, 2 camere, numberless split bar, Urmează:, Lightshow) | frontend | 4 | default | 1 | `22/22` stage-screen pass, `check-invariants: OK` | #26 (`72f040e`) | `MERGED` |
| S19 | Supabase Tier 3 Edge Functions (stage-schedule, stage-vote, lightshow-cue, stage-weather) | backend | 3 | default | 1 | `23/23` stage-functions pass, `check-invariants: OK` | #24 (`85d2dc4`) | `MERGED` |
| S20 | Tier 4 Clasament schema (<18 RLS), IEEE-754 scoring, 10-board model, and 5-layer anti-fraud | backend | 4 | default | 1 | `11/11` ranks-schema + `16/16` ranks.test + `63/63` schema | #19 (`f07f0ab`) | `MERGED` |
| S21 | Mobile Tab Clasament (Page 3 Azi/Săptămâna/Total, Gold/Silver/Bronze, 10-board FlashList v2) | frontend | 4 | default | 1 | `8/8` ranks-screen pass, `check-invariants: OK` | #22 (`7b93553`) | `MERGED` |
| S22 | Supabase Tier 4 Edge Functions (leaderboards, creator-sync) & offline sandbox store | backend | 3 | default | 1 | `15/15` ranks-functions pass, `check-invariants: OK` | #27 (`361020b`) | `MERGED` |
| S23 | Python Stage & Leaderboard worker (5s vote drainer, 15m weather poller, Hot/Warm/Cold sync) | ai-worker | 3 | default | 1 | `15/15` unittest pass, `check-invariants: OK` | #21 (`6965412`) | `MERGED` |
| S24 | Tier 5 Mâncare schema (11%/21% VAT, 18+ lock, wallets/ledger, safety/outbreak) & QR engine | backend | 4 | default | 2 | `15/15` food-schema + `13/13` food.test + `91/91` schema | #34 (`e0582f7`) | `MERGED` |
| S25 | Mobile Tab Mâncare (Page 1, 1-vendor cart, Dual Pay, 118B White Island QR, +1h/+6h Safety) | frontend | 5 | default | 2 | `8/8` food-screen pass, `check-invariants: OK` | #35 (`a8784b9`) | `MERGED` |
| S26 | Supabase Tier 5 Edge Functions (food-menu, food-order, food-qr-redeem, food-safety-report) | backend | 3 | default | 1 | `30/30` food-functions pass, `check-invariants: OK` | #32 (`e174d31`) | `MERGED` |
| S27 | Mobile Vendor KDS Scanner (`app/vendor-scan.tsx`, VisionCamera QR, 18+ Amber non-dismissible) | frontend | 4 | claude-sonnet-5.5 | 3 | `15/15` vendor-scan pass, `check-invariants: OK` | #37 (`b95ff51`) | `MERGED` |
| S28 | Tier 6 Colaborări schema (DSA Art. 28, <18 alcohol RLS, escrow) & 3-tier ranker | backend | 4 | default | 1 | `18/18` partners-schema + `35/35` partners.test + `63/63` schema | #31 (`06e0366`) | `MERGED` |
| S29 | Mobile Tab Colaborări (Page 4 cards, CERINȚE, 306px CTA -> Acasă, <500ms YT Bio-Code) | frontend | 4 | default | 3 | `8/8` partners-screen pass, `check-invariants: OK` | #36 (`5b7f0b7`) | `MERGED` |
| S30 | Supabase Tier 6 Edge Functions (brand-campaigns, youtube-verify, campaign-claim, campaign-escrow) | backend | 3 | default | 1 | `20/20` partners-functions pass, `check-invariants: OK` | #30 (`873bcdc`) | `MERGED` |
| S31 | Python Outbreak Detector (Binomial/CUSUM/Fisher + Brief) & Escrow/Vision Auditor | ai-worker | 4 | default | 1 | `12/12` unittest pass, `check-invariants: OK` | #28 (`1c7b89d`) | `MERGED` |
| S32 | Ops Web Console (`/ops` Venue Bundle preview, Food Safety Stall Halt/Clearance, Escrow audit) | frontend | 3 | default | 1 | `43/43` studio-web pass, `check-invariants: OK` | #29 (`1bc8d13`) | `MERGED` |
| S33 | Final All-Tiers Integration (`@stagebuddy/shared` 9-module barrel, `ENABLED_TIERS=[1..6]`, `/ops` nav, all-tiers E2E) | orchestrator | 3 | direct | 1 | `665/665` Node + `82` Python (`1` skip: OpenCV) + `check-invariants: OK` | Pending PR | `IN_PROGRESS` |

## 8. Judge Scores & Verification Log

- **`S4` (PR #2) Remote 5-Judge Panel (`r-s4-1`):** `8.5, 8.0, 9.0, 9.0, 8.5` -> avg **`8.60/10`** (`PASS`).
- **All-Tiers Integration Verification (`integrator/s33-all-tiers-unlock`, `32/32 + S33`):**
  - `node scripts/check-invariants.mjs`: `OK (6 invariants)`
  - `node --test packages/shared/test/*.test.*`: `195/195 pass`
  - `node --test apps/mobile/tests/*.test.*`: `124/124 pass`
  - `node --test apps/studio-web/tests/*.test.*`: `43/43 pass`
  - `node --test supabase/tests/*.test.*`: `277/277 pass`
  - `node --test tests/e2e/*.test.*`: `26/26 pass` (`tier1-pipeline` 20 + `all-tiers-pipeline` 6)
  - `python3 -m unittest discover -s services/ai-worker/tests -p 'test_*.py'`: `Ran 82 tests, OK (skipped=1: OpenCV not installed)`

## 9. Timeline

- **2026-12-12 10:22 EET:** Bootstrapped `Asociatie-studenti-SA/HackStage` on `main` with zero pre-written code, extracted architecture docs & 7 StageBuddy design skills.
- **2026-12-12 10:36 EET:** Locked Tier 1 `docs/SPEC.md` + root workspace (`PR #1`).
- **2026-12-12 14:26 EET:** Merged `S4` (#2), `S5` (#3), `S1` (#4), `S2` (#5), `S7` (#6) onto `main` (`812e245`).
- **2026-12-12 14:44 EET:** Restarted Swarm Hub (`10.192.183.51:8787`); all 3 workers (`frontend-robert`, `cfo-desktop-nepnl4e`, `pitch-laptopbrm`) online.
- **2026-12-12 14:46 EET:** Verified & squash-merged `S8` (#7), `S9` (#8), `S6` (#9), `S3` (#10), `S10` (#11) -> Tier 1 core merged on `main` (`9ef864c`).
- **2026-12-12 14:48 EET:** Saved checkpoint & locked `docs/SPEC.md` Section 7 (Tier 2 `Hartă`, `PR #12`).
- **2026-12-12 15:05–15:39 EET:** Completed Tier 1 E2E (`S11` #13), locked Tiers 3–6 specs (`PR #14`, `PR #25`), and verified/merged Tiers 2–4 (`S12` #20, `S13` #16, `S14` #15, `S15` #33, `S16` #17, `S17` #23, `S18` #26, `S19` #24, `S20` #19, `S21` #22, `S22` #27, `S23` #21) plus `S26` (#32), `S28` (#31), `S30` (#30), `S31` (#28), `S32` (#29).
- **2026-12-12 15:41–16:25 EET:** Verified & merged final Wave 6 subtasks (`S24` #34, `S25` #35, `S29` #36, `S27` #37 -> **`32/32` subtasks COMPLETE** at `b95ff51`), unified `@stagebuddy/shared` 9-module barrel, unlocked `ENABLED_TIERS = [1, 2, 3, 4, 5, 6]`, and added `tests/e2e/all-tiers-pipeline.test.mjs` (`S33`).
