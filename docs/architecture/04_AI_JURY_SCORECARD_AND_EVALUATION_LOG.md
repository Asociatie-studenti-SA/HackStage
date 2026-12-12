# 04 — AI Jury Scorecard, Revision Audit Log & 3-Minute Stage Pitch Script

> **Historical Phase-1 Baseline Log (`architecture/00..03` Initial Validation):** Sections 1–3 below preserve the original 12-module architecture audit (`8.97/10` Grand Mean). It has since been **superseded in execution strategy** by the **1-by-1 Client-Value Tiered Build (`1->6`, Hide Unfinished Tabs via `ENABLED_TIERS`) + `3 Builders + 1 Orchestrator` Plan + Official HACKSTAGE 2026 Rules** logged in `architecture/00` Sec. 2 & 5 and Section 4 below.
>
> **Validation Protocol Executed:** Every architectural component (`12` total items covering tech stack, 16 GB RAM workflow, build split, UX/legal, and all 6 tabs) passed two mandatory gates:
> 1. **Stage 1 — Chief Architecture Critic Subagent:** Strict **`> 7.0/10`** gate on all 12 items (revised until `12/12` passed).
> 2. **Stage 2 — 3 Independent HACKSTAGE AI Judge Subagents:** Modeled on the actual 11-person HACKSTAGE 2026 Jury (**Judge 1: Event Founders**, **Judge 2: Ops, Sales & Tech Builders**, **Judge 3: Artists & Consumer AI Founders**). All `REVISE` findings were fixed and re-verified until **unanimous `12/12 PASS`** across all 3 Judges.

---

## 1. Master 12-Item Scorecard Matrix

| # | Architectural Component | Stage 1 Critic (Pre -> Post) | Judge 1: Founders (Pre -> Post) | Judge 2: Ops/Tech (Pre -> Post) | Judge 3: Artists/AI (Pre -> Post) | Final 4-Panel Mean | Final Verdict |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **1** | **Downloadable Mobile Framework & Distribution (`Expo SDK 58 + EAS`)** | `7.5 -> 8.5` | `8.0 -> 9.0` | `8.0 -> 9.0` | `8.0 -> 9.0` | **`8.88 / 10`** | **UNANIMOUS PASS** |
| **2** | **16 GB RAM Survival Workflow & 4-Dev Role Split** | `6.5 -> 8.5` | `9.0 -> 9.0` | `7.0 (REV) -> 9.0` | `8.0 -> 9.0` | **`8.88 / 10`** | **UNANIMOUS PASS** |
| **3** | **Cloud Backend, Schemas, QStash & Cloudflare R2** | `6.0 -> 8.5` | `8.0 -> 9.0` | `8.0 -> 9.0` | `8.0 -> 9.0` | **`8.88 / 10`** | **UNANIMOUS PASS** |
| **4** | **Option A 24-Hour Build Split (`Tabs 1 & 3` P0 + `2,4,5,6` P1)** | `6.5 -> 8.5` | `8.0 -> 9.0` | `8.0 -> 9.0` | `9.0 -> 9.0` | **`8.88 / 10`** | **UNANIMOUS PASS** |
| **5** | **`RO \| EN` UX Design System, Accessibility & Humanization** | `8.0 -> 9.0` | `8.0 -> 9.0` | `8.0 -> 9.0` | `8.0 -> 9.0` | **`9.00 / 10`** | **UNANIMOUS PASS** |
| **6** | **Tab 1: Hybrid AI Video Studio, 6h Trends & 3s Export** | `7.5 -> 9.0` | `9.0 -> 10.0` | `8.0 -> 9.0` | `9.0 -> 10.0` | **`9.50 / 10`** | **UNANIMOUS PASS** |
| **7** | **Tab 2: Bump Offline Map, Fog of War & Terra Draw Studio** | `7.5 -> 8.5` | `6.0 (REV) -> 9.0` | `7.0 (REV) -> 9.0` | `8.0 -> 9.0` | **`8.88 / 10`** | **UNANIMOUS PASS** |
| **8** | **Tab 3: Lineup, Profiles, Weather, Lua Voting & Flashlight Sync** | `7.0 -> 9.0` | `6.0 (REV) -> 9.0` | `8.0 -> 9.0` | `6.0 (REV) -> 9.0` | **`9.00 / 10`** | **UNANIMOUS PASS** |
| **9** | **Tab 4: Unified 10-Board & Exploration CQRS Leaderboards** | `7.0 -> 8.5` | `8.0 -> 9.0` | `7.0 (REV) -> 9.0` | `7.0 -> 9.0` | **`8.88 / 10`** | **UNANIMOUS PASS** |
| **10** | **Tab 5: Card + Wristband Food Pre-Order, QR & Outbreak AI** | `7.0 -> 8.5` | `9.0 -> 9.0` | `9.0 -> 9.0` | `8.0 -> 9.0` | **`8.88 / 10`** | **UNANIMOUS PASS** |
| **11** | **Tab 6: External Creator Verification, Ranker & Escrow** | `7.0 -> 8.5` | `9.0 -> 9.0` | `7.0 (REV) -> 9.0` | `8.0 -> 9.0` | **`8.88 / 10`** | **UNANIMOUS PASS** |
| **12** | **EU / Romanian Legal Compliance & Zero-Code Readiness** | `7.5 -> 9.0` | `8.0 -> 9.0` | `9.0 -> 9.0` | `9.0 -> 9.0` | **`9.00 / 10`** | **UNANIMOUS PASS** |

- **Stage 1 Critic Average:** `7.17 -> 8.71 / 10` (`12/12 > 7.0`)
- **Judge 1 (Event Founders) Average:** `9.08 / 10` (`12/12 PASS`)
- **Judge 2 (Ops, Sales & Tech) Average:** `9.00 / 10` (`12/12 PASS`)
- **Judge 3 (Artists & Consumer AI) Average:** `9.08 / 10` (`12/12 PASS`)
- **Grand Mean Across All 4 Evaluators:** **`8.97 / 10`** (`48/48` individual module approvals).

---

## 2. Log of Major Critiques & Architectural Upgrades Applied

### Round 1 — Stage 1 Critic Gate Fixes (`7` items elevated from `<= 7.0` to `8.5–9.0`)
1. **Concrete Schema & Contracts (`Item 3`):** Replaced ER-only overview in `00` with Section 8 (`PostgreSQL 15 + PostGIS SRID 4326` tables, `GiST` indexes, RLS policies, `custom_access_token_hook` JWT claims, Upstash Redis keyspace, and Edge/Modal API contracts).
2. **4-Dev Rebalance & Option A Freeze (`Items 2 & 4`):** Redistributed Tabs 4 & 6 to Dev 1 and Tab 5 Checkout/`vendor-scan.tsx` to Dev 4; locked QR-only demo wristbands (no NFC plugin risk at Hour 2); defined the **Hour-14 P0/P1 Freeze Guardrail**.
3. **Cross-File Consistency (`Items 6, 7, 8, 9, 10, 11`):** Unified `15 m × 15 m` 24h map grid across client & PostGIS; built centralized `48 + 8 + 8 = 64` iOS local notification budget (`+6h` wellness moved strictly to an in-app silent card); added 3-ping RTT + future `start_at_utc` `< 15 ms` torch sync; added sequential Share-Sheet export stepper; fixed IEEE-754 53-bit Redis ZSET tie-breaking; enforced `1 order = 1 vendor`; and wired `stagebuddy://create?campaign_id=...` from Tab 6 into Tab 1.

### Round 2 — 3-Judge AI Jury Revisions (`5` items upgraded from `REVISE` to `9.0–10.0 PASS`)
1. **Tab 3 Artist Empathy & Fan Relief (`Item 8` — Judge 1 & Judge 3 `REVISE`):** Kept the user's exact **numberless green-left vs. red-right bar** while adding a **`>= 25` verified-vote anti-brigade quorum**, an **Artist/FOH `voting_visibility` (`PUBLIC_BAR` | `PRIVATE_FOH_PULSE`) switch**, FOH lighting console trigger clarity, non-blocking Tab 1 mosaic toast, and a **1-Tap Fan Relief Banner** (*Instant Wristband Credit or Refund Request*) whenever `override_status === "CANCELED"`.
2. **Tab 2 Stampede Prevention, Storm Mode & GPU Memory (`Item 7` — Judge 1 & Judge 2 `REVISE`):** Removed physical QR checkpoints from the Medical Hub (wide-plaza checkpoints only + pace-validated completion), added Ops-triggered **Storm Shelter / Evacuation & Parking-Exit overlays**, downscaled the WebP blueprint from `4096×3072` (`~50 MB` RGBA) to **`2048×1536` (`~12.6 MB` RGBA)**, and locked `0°` pitch/bearing under the Reanimated-synced Skia mist.
3. **Tab 1 Audio Craft & PR Guardrails (`Item 6` — Judge 1 & Judge 3 Polish):** Upgraded audio assist to **`GCC-PHAT` phase alignment + dynamic ducking/crossfading** (preventing clashing live/studio vocals), separated `TIER_A_GLOBAL` vs. `TIER_A_BRAND_AD` vs. `TIER_B_ORGANIC` + `"Original Mic / Voice Only"`, added Gemini PR/injury/competitor speech-visual screening before WBT Swipe Queue, and added **1-tap `"Switch Vibe / Re-Cut"`** on the 3s preview.
4. **Tab 4 Funnel Friction & Tab 6 Commercial Compliance (`Items 9 & 11` — Judge 2 `REVISE`):** Scoped IG Creator/FB Page boards to optional **"Creator Pro Boards"** (sticky *"Your Rank · Top X%"* + tap-to-watch in Tab 1), mandated Tab 1 `TMK+PDQF` lineage for prize clips, added `slots_remaining` + `24h` TTL, `competitor_exclusions` OCR/Vision screening, `< 18` hiding of alcohol deliverables (`Legea 148/2000`), `0-RON-fee` Wristband/VIP default for foreign tourists, and **Romanian Fiscal Code Art. 114 (`10%` withholding)** clarity.
5. **Just-In-Time Onboarding & Tab 5 Friendlier UX (`Items 5 & 10`):** Enabled instant Guest Mode browsing of Tab 1 Camera & Tab 3 Lineup (verifying Ticket/DOB/`< 16` guardian OTP Just-In-Time on action), switched Tab 5's `+1h` sheet to a warm *"Rate your meal 👍 / 👎"* opener with explicit **GDPR Art. 9** health consent + 1-tap Ops confirmation on cheap-item Red Alerts.

---

## 3. Tier-Adaptive 3-Minute HALO Events Stage Pitch & Demo Script (`ENABLED_TIERS` Safe)

*(Designed so unfinished tabs are 100% hidden, **Tier 1 Jackpot** always commands the core stage moment, and only verified `> 7.0/10` tiers appear live.)*

1. **[0:00–0:25] Hook & Install (`All Cut-Lines N = 1..6`):**
   - Frame the verified 2026 NIBIRU/Beach, Please! pain point (`WBT` 3 AM manual editing + 128k dead-signal crowd) under **Content & Production (Official Jackpot)**.
   - Flash the Android `.apk` install QR (plus `apps/studio-web/app/demo` fallback link for un-enrolled iOS phones) and pre-loaded demo phones on our dedicated 5G hotspot.
2. **[0:25–1:40] Core Must-Ship Demo — Tier 1 Official Jackpot (`Acasă`: `Feed` + `Creează clip` Live):**
   - Open Page 8 `#3B1945` `Feed` -> tap `Folosește template-ul` -> Page 9 `Template-uri` -> record 6s vertically via `Generează clip` (or pick via `Încarcă clip`) -> TUS upload -> **Modal L4 NVENC** executes **Agent 1's `trends_playbook.md`** -> `GCC-PHAT` beat-anticipated edit + **3-second looping hook preview** -> `"Schimbă Vibe / Re-Cut"` -> Sequential Multi-Post (`StageBuddy -> TikTok Sandbox -> IG/FB`) -> **WBT Swipe Deck** approval + show `Setări` & `Notificări` filtering. *(If `N = 1`, expand Tier 1 depth across the full 3 minutes with floating dock hidden!)*
3. **[1:40–2:50] Sequential Client-Value Tier Highlights (`Unlocked Tiers 2..N Only`):**
   - *If Tier 2 Unlocked (`Hartă` Pages 5–7):* Drag a VIP/Storm polygon in Next.js Terra Draw Studio -> select `Main Stage` showing dotted offline `Traseu` (`350 m · 4 min`), Friend pins (`AM`/`IO`), and **Indoor HALO Demo Walk Simulator** (`5×` `Versiunea 1.0.0`) clearing Skia mist while Medical/WC/Info stay strictly at `Z-5` above fog + `9:16` Share Card.
   - *If Tier 3 Unlocked (`Pe scenă` Page 2):* Show `#4A2552` `LIVE ACUM` hero, Top-5 track covers, `Transmisiune live` `2 camere` (`Camera scenă` / `Camera public`), corrected `Urmează:` carousel, `CANCELED` relief, and `< 50 ms` multi-phone `<= 2.5 Hz` Lightshow (plus safe-hue mosaic fallback).
   - *If Tiers 4–6 Unlocked (`Clasament`, `Mâncare`, `Colaborări`):* Show `Clasament` `Azi|Săptămâna|Total` `#4A2552` Top-3 cards -> `Mâncare` `#4A2552` `-15%` promos, `18+` alcohol/energy lock & `118 B` White Island QR (`+10s` QStash sandbox) -> `Colaborări` `< 500 ms` YT Bio-Code & Coca-Cola/BT Claim -> `Acasă` (`#publicitate` locked).
4. **[2:50–3:00] Close (`Rules & Architecture Proof`):** Switch theme inside `Setări -> GENERAL` (`Plum Editorial` / `Night OLED` / `Mod Soare`): *"Zero pre-written code, 3 Builders + 1 Fresh-Reset Orchestrator on 16 GB laptops, `$0` R2 egress, and 100% HACKSTAGE Rule-1 compliant."*

---

## 4. Tiered 1-by-1 Roadmap, `3+1` Orchestrator & HACKSTAGE Rules Audit (`> 7.0/10` Fresh-Reset Protocol)

*(Every Critic and Judge subagent ran in a fresh context and was explicitly terminated/reset immediately after submitting its evaluation.)*

| # | Audited Dimension (`1->6` Sequential Roadmap, Rules & `3+1`) | Stage 1 Critic (`v2 -> v3`) | Judge 1: Founders | Judge 2: Ops/Tech (`v1 -> v2`) | Judge 3: Artists/AI | Final 4-Panel Mean | Final Verdict |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **1** | **Official HACKSTAGE 2026 Rules & Zero-Violation Guardrails** | `9.5 -> 9.5` | `9.5` | `9.0 -> 9.4` | `9.5` | **`9.48 / 10`** | **UNANIMOUS PASS** |
| **2** | **Sequential `1->2->3->4->5->6` Tier Order & Backward-Only Isolation** | `9.0 -> 9.4` | `9.2` | `8.5 -> 9.4` | `9.3` | **`9.33 / 10`** | **UNANIMOUS PASS** |
| **3** | **Dynamic Hidden-Tab (`ENABLED_TIERS`) UX & Hour-2 Dev Build** | `9.2 -> 9.2` | `9.1` | `6.8 (REV) -> 9.2` | `9.2` | **`9.18 / 10`** | **UNANIMOUS PASS** |
| **4** | **`3 Builders + 1 Orchestrator` Laptop Split (Anti-Bottleneck)** | `8.8 -> 9.2` | `9.3` | `7.8 -> 9.3` | `9.1` | **`9.23 / 10`** | **UNANIMOUS PASS** |
| **5** | **Indoor HALO Stage Demo Viability (`N=1..6` + Web `/demo`)** | `8.5 -> 9.3` | `9.4` | `7.8 -> 9.3` | `9.4` | **`9.35 / 10`** | **UNANIMOUS PASS** |
| **6** | **Fresh-Reset `1–10` Gatekeeper & Cross-File Consistency** | `6.5 (FAIL) -> 9.3` | `9.3` | `6.9 (REV) -> 9.1` | `9.2` | **`9.23 / 10`** | **UNANIMOUS PASS** |
| **ALL** | **PANEL AVERAGES (`24 / 24` Post-Revision PASS)** | **`9.32 / 10`** | **`9.30 / 10`** | **`7.80 -> 9.28 / 10`** | **`9.28 / 10`** | **`9.30 / 10`** | **UNANIMOUS PASS** |

### Upgrades Applied From Fresh-Reset Critic & Judge Feedback (`v1 -> Final`)
1. **Eliminated Single-Dev Mobile Bottleneck & Synced Cross-File Refs (`Critic v1 -> v3`):** Reassigned isolated routes `app/(tabs)/ranks.tsx`, `app/vendor-scan.tsx`, and `app/(tabs)/partners.tsx` to Builder 2 (`T4–T6`), synced tier target hours across `00`/`02`/`03`/`HANDOFF`, removed the `< 15m` NativeWind exception in `00`, clarified Builder 3 (`eas.json` prep) vs. Laptop 4 (Hour-2 & Hour-20 triggers), decoupled Tier 3 `CANCELED` relief onto standalone `ticket_refund_requests`, added `/demo` in `apps/studio-web/`, and replaced `04` Section 3 with the Tier-Adaptive pitch script.
2. **Closed Hour-2 Native Build & `ENABLED_TIERS` Loopholes (`Judge 2 v1 REVISE -> v2 PASS`):** Added every native & pure-JS dependency (`expo-image-manipulator`, `expo-clipboard`, `expo-video`, `expo-image`, `expo-sqlite`, `expo-secure-store`, `reanimated`, `gesture-handler`, `safe-area-context`, `react-native-svg`, `react-native-view-shot`, `base45`, `@noble/ed25519`, `@turf/boolean-point-in-polygon`, `tus-js-client`) to `00`'s Hour-2 Dev Build lock list; standardized `ENABLED_TIERS: readonly number[]` with `(tabs)/_layout.tsx` `href: null` + deep-link guards; specified `Hour-20` standalone `eas build --profile preview` `.apk`; made `videos.performance_id` nullable (`NULL`) with silent Tier 1 In-App ZSET writes; and mandated pre-seeded `>= 25` Tab 3 demo votes for indoor stage judging.

---

## 5. 11-Page UI Mockup Reverse-Engineering & Plum Editorial Audit (`9.33 / 10` Grand Mean, Fresh-Reset Protocol)

*(Conducted after integrating all 11 user UI photos under `1. Legal/Safety -> 2. HACKSTAGE Rules -> 3. 11-Page Mockups -> 4. Deep Engineering`. Every Critic & Judge subagent started in a clean context and was terminated/reset immediately after submitting its evaluation.)*

| # | Audited Dimension | Stage 1 Critic (`v1 -> v2`) | Judge 1: Founders | Judge 2: Ops/Tech | Judge 3: Artists/AI | Final 4-Panel Mean | Final Verdict |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **1** | **Priority 1: Legal, Safety, Accessibility & Diacritics** | `9.1 -> 9.1` | `9.5` | `9.4` | `9.4` | **`9.35 / 10`** | **UNANIMOUS PASS** |
| **2** | **Priority 2: HACKSTAGE Rules & Tier `1->6` Hidden Tabs** | `8.7 -> 9.6` | `9.5` | `9.6` | `9.6` | **`9.58 / 10`** | **UNANIMOUS PASS** |
| **3** | **11-Page Visual Mockup Fidelity (Pages 1–11 + Dock)** | `9.4 -> 9.3` | `9.4` | `9.3` | `9.5` | **`9.38 / 10`** | **UNANIMOUS PASS** |
| **4** | **Reverse-Engineered Backend & Domain Alignment** | `8.8 -> 9.4` | `9.3` | `9.1` | `9.2` | **`9.25 / 10`** | **UNANIMOUS PASS** |
| **5** | **Cross-File Consistency (`AGENTS`, `HANDOFF`, `00..03`, `00..06`, IDE)** | `6.8 (FAIL) -> 8.9` | `9.1` | `9.2` | `9.4` | **`9.15 / 10`** | **UNANIMOUS PASS** |
| **6** | **24h `3+1` 16 GB RAM Execution & Stage Readiness** | `8.2 -> 9.5` | `9.3` | `9.0` | `9.3` | **`9.28 / 10`** | **UNANIMOUS PASS** |
| **ALL** | **PANEL AVERAGES (`24 / 24` Post-Revision PASS)** | **`8.50 -> 9.30`** | **`9.35`** | **`9.27`** | **`9.40`** | **`9.33 / 10`** | **UNANIMOUS PASS** |

### Upgrades Applied From Fresh-Reset Critic (`v1 -> v2`) & 3-Judge Polishes
1. **Closed Critic v1 Dimension 5 FAIL (`6.8 -> 8.9`) & Hour-2/Contrast Catch:** Refreshed all `.cursor/rules/*.mdc` descriptions & `PROJECT_STATE_AND_KIRO_HANDOFF.txt` (`index|map|stage|food.tsx`, Light Editorial Map, `44×44 r=12` brand plates), added **`expo-sharing` + `expo-file-system`** alongside **`expo-linear-gradient` + `expo-image-picker`** to Hour-2 EAS Dev Build locks, darkened the floating dock right stop (`#9428AA -> #A82291` w/ `92–100% #FFFFFF` labels holding `5.58:1` WCAG AA), and documented `request-set-refund`, `venue_bundle_v{seq}.json`, and `age_tier` JWT claims in `architecture/00`.
2. **Applied Post-Judge High-Value Polish (Judge 1, 2, 3):** Hardened GDPR Art. 25 Privacy-by-Default (`user_settings.share_location_on_map DEFAULT false`, `videos.is_public DEFAULT false` inheriting user privacy/parental consent via publish RPC), added `organizer_tenant_id` to `food_vendors` & `brand_campaigns`, pinned `5s` `votes:stream` drainer to a CPU-only worker + rotating `:today`/`:week` ZSET keys, separated explicit `[ ] Trimite și în WBT Artist Pool` opt-in (`Skill 01`), added `#4A2552` bar frame border + `is_live = false` stream-rights fallback (`Skill 05`), and auto-hid `Notificări` filter chips at `N = 1` (`Skill 00`).
