# ORCHESTRATOR_README

Written and kept up to date by the orchestrator (Laptop 1 / `krookzho`).
The orchestrator re-reads this file at the start of every cycle to track progress. Workers do not edit it.

## 1. What This Repo Is

Target project: **StageBuddy (`stagebuddy://`) — HACKSTAGE 2026 Content & Production (Official Jackpot) unified AI festival companion app (React Native 0.88 / Expo SDK 58 + Next.js Studio + Supabase + Upstash + Modal AI Worker + Cloudflare R2), shipped sequentially in strict client-value tiers (`Tier 1 -> Tier 6`) with unfinished tabs hidden via `ENABLED_TIERS`.**
Shared contract: [docs/SPEC.md](docs/SPEC.md) *(to be created and merged before Wave 1 dispatch)*
Master constitution & architecture: [docs/STAGEBUDDY_CONSTITUTION.md](docs/STAGEBUDDY_CONSTITUTION.md) and [docs/architecture/00_MASTER_SYSTEM_ARCHITECTURE.md](docs/architecture/00_MASTER_SYSTEM_ARCHITECTURE.md)
Built by a multi-laptop AI swarm coordinated through `hackathon-swarm-mcp`.

## 2. Machines

| Laptop | OS | Role | Agent ID | AI CLI | Parallel Slots |
|---|---|---|---|---|---|
| Laptop 1 (`krookzho`) | Ubuntu Linux | orchestrator | `orchestrator-krookzho` | Antigravity / Swarm CLI | coordination + merge |
| Worker 1 | Ubuntu | dynamic (`auto`) | `<discovered via runners.mjs>` | `kiro-cli` | dynamic (1.5 GB RAM reserved) |
| Worker 2 | Ubuntu | dynamic (`auto`) | `<discovered via runners.mjs>` | `kiro-cli` | dynamic (1.5 GB RAM reserved) |
| Worker 3 | Ubuntu | dynamic (`auto`) | `<discovered via runners.mjs>` | `kiro-cli` | dynamic (1.5 GB RAM reserved) |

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
| 1-2 | config, copy, small static page | Haiku class | Sonnet class |
| 3 | feature with tests | Sonnet class | Sonnet class |
| 4-5 | core logic, data, security, integration | Opus class | Sonnet class, senior judge on Opus |

Exact model IDs come from each runner's `RUNNER_ONLINE` / `RUNNER_MODELS` reports.

## 5. Budget

- Coordinator credit cap: `~100 credits` (confirm with user). Workers spend their own credits.
- Offload 5-judge panels to worker runners by default; warn at 70% coordinator budget.

| Item | Credits |
|---|---|
| (ledger starts when the task starts) | 0 |

## 6. Decision Log

| When | Decision | Why |
|---|---|---|
| (start) | Bootstrap zero-code Minute-0 baseline (`ORCHESTRATOR_README.md`, `.gitignore`, `docs/`, `.agents/skills/`) | Satisfies HACKSTAGE 2026 zero-pre-code rule; next step merges `docs/SPEC.md` + shared project config before Wave 1 dispatch. |

## 7. Subtasks

| ID | Title | Owner | Difficulty | Model | Tries | Score | PR | Status |
|---|---|---|---|---|---|---|---|---|
| (none yet) | | | | | | | | |

## 8. Judge Scores

(one block per judging round: 5 judges, score, deductions with reasons and fixes)

## 9. Timeline

- 2026-12-12 10:22 EET (Minute 0): Bootstrapped `Asociatie-studenti-SA/HackStage` on `main` with zero pre-written code, extracted architecture blueprints, UI mockups, and 7 StageBuddy design skills.
