# ORCHESTRATOR_README

Written and kept up to date by the orchestrator (Laptop 1 / `krookzho`).
The orchestrator re-reads this file at the start of every cycle to track progress. Workers do not edit it.

## 1. What This Repo Is

Target project: **StageBuddy (`stagebuddy://`) — HACKSTAGE 2026 Content & Production (Official Jackpot) unified AI festival companion app (React Native 0.88 / Expo SDK 58 + Next.js Studio + Supabase + Upstash + Modal AI Worker + Cloudflare R2), shipped sequentially in strict client-value tiers (`Tier 1 -> Tier 6`) with unfinished tabs hidden via `ENABLED_TIERS`.**
Shared contract: [docs/SPEC.md](docs/SPEC.md)
Master constitution & architecture: [docs/STAGEBUDDY_CONSTITUTION.md](docs/STAGEBUDDY_CONSTITUTION.md) and [docs/architecture/00_MASTER_SYSTEM_ARCHITECTURE.md](docs/architecture/00_MASTER_SYSTEM_ARCHITECTURE.md)
Built by a multi-laptop AI swarm coordinated through `hackathon-swarm-mcp`.

## 2. Machines

| Laptop | OS | Role | Agent ID | AI CLI | Parallel Slots |
|---|---|---|---|---|---|
| Laptop 1 (`krookzho`) | Ubuntu Linux | orchestrator | `orchestrator-krookzho` | Antigravity / Swarm CLI | coordination + merge |
| Worker 1 (`robert`) | Ubuntu Linux | worker (`frontend` slot pool) | `frontend-robert` | `kiro-cli` | dynamic: 10/16 (7.6 GB free, 1.5 GB reserved) |
| Worker 2 (`desktop-nepnl4e`) | Windows | worker (`cfo` slot pool) | `cfo-desktop-nepnl4e` | `kiro-cli` | dynamic (unblocked via `DEC-1b683290`) |
| Worker 3 | Ubuntu | worker (pending join) | `<discovered via runners.mjs>` | `kiro-cli` | dynamic (1.5 GB RAM reserved) |

Actual machine capabilities, free RAM, and slot counts come from `node orchestrator/runners.mjs`.

## 3. How Work Flows

1. The orchestrator clarifies the task and writes `docs/SPEC.md` + shared project config before fanning out subtasks.
2. Subtasks (`orchestrator/plan.json`) become hub tasks (`create_task`) and signed `RUN_PROMPT` jobs (`orchestrator/dispatch.mjs`) routed to whichever machine has the most free slots (`--agent auto`).
3. Each runner (`tools/swarm-runner.mjs`) scales parallel jobs across available RAM/CPUs while keeping 1.5 GB (`1536 MB`) RAM free, giving every job an isolated worktree and sub-agent id (`<agent>--sN`), so hub locks keep parallel jobs isolated.
4. Worker AI loop: `register_agent({})` -> `claim_task` -> branch -> build -> test -> `validate_changes` -> push -> `github_create_pr` -> `submit_deliverable`.
5. Questions go through `ask_decision`; workers poll until answered. Orchestrator runs `orchestrator/wait-event.mjs` (30 s free watcher).
6. Judging: 5 read-only judges run on worker machines by default (`orchestrator/judge-remote.mjs` + `orchestrator/judge-collect.mjs`). Average >= 8.0 merges (strict floor > 7.0/10 per HACKSTAGE tier gate); under 8.0 auto-releases stale locks and dispatches a redo to the least-loaded worker. After 3 failed tries, ask the user.
7. After merges on large repos (50+ code files), refresh the code map (`graphify.exe update .` / graphify) and update this file.

## 4. Model Choice

Difficulty 1 to 5, rounded up when unsure.

| Difficulty | Typical work | Worker model tier | Judge model |
|---|---|---|---|
| 1-2 | config, copy, small static page | Haiku class (`claude-haiku-5.5`) | Sonnet class (`claude-sonnet-5.5`) |
| 3 | feature with tests | Sonnet class (`claude-sonnet-5.5`) | Sonnet class (`claude-sonnet-5.5`) |
| 4-5 | core logic, data, security, integration | Opus class (`claude-opus-5.5`) | Sonnet class, senior judge on Opus |

Exact model IDs come from each runner's `RUNNER_ONLINE` / `RUNNER_MODELS` reports.

## 5. Budget

- Coordinator credit cap: `100 credits`. Workers spend their own credits.
- Offload 5-judge panels to worker runners by default; warn at 70% coordinator budget.

| Item | Credits |
|---|---|
| (ledger starts when the task starts) | 0 |

## 6. Decision Log

| When | Decision | Why |
|---|---|---|
| Minute 0 | Bootstrap zero-code baseline (`ORCHESTRATOR_README.md`, `.gitignore`, `docs/`, `.agents/skills/`) | Satisfies HACKSTAGE 2026 zero-pre-code rule. |
| Wave 1 Start | Lock `docs/SPEC.md` + `package.json` + `tsconfig.base.json` before worker dispatch; split Tier 1 into Wave 1A (`S1..S6, S10`) + Wave 1B (`S7..S9`) + Wave 1C (`S11`) | Allows all 7 Wave 1A subtasks to build in parallel against one contract while keeping `S7..S9` blocked only on `S1`/`S4` merges. |

## 7. Subtasks

| ID | Title | Owner | Difficulty | Model | Tries | Score | PR | Status |
|---|---|---|---|---|---|---|---|---|
| S1 | Shared theme tokens, Tier gate, RO/EN copy, and Tier 1 Zod/TS contracts | backend | 4 | claude-opus-5.5 | 0 | - | - | queued |
| S2 | Supabase Tier 1 Postgres/PostGIS migrations, RLS, auth hook, and seed | backend | 4 | claude-opus-5.5 | 0 | - | - | queued |
| S3 | Supabase Tier 1 Edge Functions and deterministic sandbox store | backend | 4 | claude-opus-5.5 | 0 | - | - | queued |
| S4 | Hour-2 EAS Dev Build manifest lock and static invariant checker | backend | 3 | claude-sonnet-5.5 | 0 | - | - | queued |
| S5 | Modal Agent 1 6h trend scanner and trends_playbook.md synthesizer | ai-worker | 4 | claude-opus-5.5 | 0 | - | - | queued |
| S6 | Modal Agent 2 <25s Hybrid Auto-Editor FastAPI service and NVENC pipeline | ai-worker | 5 | claude-opus-5.5 | 0 | - | - | queued |
| S7 | Mobile root layout, adaptive FloatingPillDock, and JIT ticket sheet | frontend | 4 | claude-opus-5.5 | 0 | - | - | blocked (S1,S4) |
| S8 | Mobile global modals Setări (Page 10) and Notificări (Page 11) | frontend | 4 | claude-opus-5.5 | 0 | - | - | blocked (S1,S4,S7) |
| S9 | Mobile Tab Acasă (Feed Page 8, Template-uri Page 9, 3s Export & Stepper) | frontend | 5 | claude-opus-5.5 | 0 | - | - | blocked (S1,S4,S7) |
| S10 | Next.js /studio WBT Artist Swipe Deck and /demo live judge mirror | frontend | 3 | claude-sonnet-5.5 | 0 | - | - | queued |
| S11 | End-to-end Tier 1 pipeline integration suite and root README.md | integrator | 3 | claude-sonnet-5.5 | 0 | - | - | blocked (S1..S10) |

## 8. Judge Scores

(one block per judging round: 5 judges, score, deductions with reasons and fixes)

## 9. Timeline

- 2026-12-12 10:22 EET (Minute 0): Bootstrapped `Asociatie-studenti-SA/HackStage` on `main` with zero pre-written code, extracted architecture blueprints, UI mockups, and 7 StageBuddy design skills.
- 2026-12-12 10:36 EET: Unblocked Windows worker `cfo-desktop-nepnl4e` (`DEC-1b683290`) and authored `docs/SPEC.md` + root workspace config (`orchestrator/spec-tier1`).
