# 05 — Design Skills Jury Scorecard & Evaluation Log (`StageBuddy`)

> **Historical Phase-2 Baseline (`v1.0` Skills) + Active `v2.0` Update:** Sections 1–3 preserve the initial `9.15/10` dark-theme design-skill audit. These specs were upgraded cleanly to **`v2.0` (11-Page Plum Editorial Light + Night/Sunlight Modes)** in Section 4 below and scored **`9.33 / 10` (`24/24 PASS`)** under Fresh-Reset Critic + 3-Judge verification.

---

## 1. Benchmark Patterns Rejected (`<= 7.0/10`) & Upgraded Before Skill Authoring

| Tab / Domain | Discarded Pattern (`<= 7.0/10`) | Audited Score | Upgraded `StageBuddy` Replacement (`> 7.0/10`) |
| :--- | :--- | :---: | :--- |
| **Global Theme / Optics** | Full-white outdoor inversion (`100%` APL triggers `200–500 nit` OLED ABL throttling) & BT Pay Nov 2026 `#000000` night smear + `#004B87` text on dark (`2.03:1` FAIL) | `4.8–6.5 / 10` | `#090B0E -> #12161D -> #161B24 -> #1A202B` Night OLED + Low-APL `#000000` Beach-Sunlight HBM (`1,200–1,800 nits`, `1.5 px` borders, `0%` blur); `#004B87` CTA fill only + `#52A8FF` dark text (`7.26:1`). |
| **Tab 1 & Bottom Nav** | Meta Reels caption prefill (`3.5`), native iOS `UITabBar` hiding Tab 6 (`5.2`), TikTok 4-line `53%`-height ad template (`5.4`), static thumbnail preview (`6.3`) | `3.5–6.3 / 10` | Sequential `1/3 -> 2/3 -> 3/3` stepper + 1-tap clipboard toast; custom `56 pt` 6-tab bar (`Mâncare 43.40 pt` on `360 dp`); `823×960` safe box + `78%` scrim; `3s` Spotify-Canvas loop + wave pacing + `33–67 ms` beat anticipation + `130 Hz` crowd J-cut. |
| **Tab 5 Food & QR** | BT Pay Nov 2026 button-above-card & slow 3D checkmarks (`3.5–4.5`), checkout-only `18+` gate (`6.5`), Uber Eats consumer light/promo clutter (`4.0–5.5`) | `3.5–6.5 / 10` | Top-to-bottom BT Pay / Wristband sheet (`0,00 RON Taxă`, `Legea 317/2024` receipt OFF); menu-level `18+` lock on BOTH alcohol & energy (`Legea 42/2024`); `118 B` (`64 B` Ed25519 + `54 B`) `#FFFFFF` White Island QR + cached-float brightness restore. |
| **Tab 2 Map & Fog** | Bump `24 MB/pin` video cutouts (`4.5`), Zenly opaque rainbow fog (`6.0`), Snap Map crowd/ad clutter (`5.5`), Citymapper missing dark mode (`4.0`) | `4.0–6.0 / 10` | `< 0.5 MB` SDF pins strictly `Z-5 > Z-3` above `420×320` cached `.dispose()` Skia mist (`2 pt` Costinești shoreline rim preserved); Bump right-edge `14-detent` Gaussian zoom; `9:16` Strava `250 px` Story Share Card. |
| **Tab 4 Leaderboards** | Duolingo punitive repair paywall (`5.5`), Strava paywall beyond Top 10 & Bronze `#B87333` (`4.5`), Twitch hidden arrows & `#9146FF` (`5.0`), WHOOP bar overlap (`4.0`) | `4.0–5.5 / 10` | Clutter-free `84 pt` 2-level header (`10` boards); non-punitive `"Top X%"` `56 pt` sticky footer (`72 pt` list padding); `2 px` metallic podium (`#FBBF24`, `#CBD5E1`, `#F59E6C`); `FlashList v2` `27×48 pt` `9:16` rows + `#publicitate`/`18+`. |
| **Tab 3 & Tab 5 Ratings** | Polymarket visible `%` + low-contrast `#CB3131` (`5.2`), YouTube single-lock poll & floating hearts (`4.8`), saturated `#EF4444`/`#DC2626` full-screen strobe | `3.8–5.8 / 10` | Numberless `#22C55E` vs `#EF4444` bar (`2 px #FFFFFF` CVD notch + thumbs); `<= 2.5 Hz` PSE-safe mosaic banning saturated red; `+1h` warm 3-stage sheet w/ Zero-Consent Medical CTA + unchecked GDPR Art. 9 + `0`-push `+6h` wellness. |
| **Tab 6 & Portability** | Casino comparison dark patterns (`4.54`), Cash App neon glare (`6.48`), Amex flat 100-list (`6.68`), Windows Git symlinks (`kirodotdev/Kiro#2921`) | `4.5–7.0 / 10` | `36×36 pt` Sponsor Plates; `306 px` stacked RO-safe CTA; `useLayoutState` Escrow/Vision drawer; `< 500 ms` YT Bio-Code; EU DSA Art. 28 double-blind `age_tier` + RLS; zero-symlink `.agents/skills/` (`8.9–13.6 KB`) + thin `.kiro`/`.cursor` pointers. |

---

## 2. Final Stage 1 Critic & Stage 2 Parallel 3-Judge Scorecard (`32 / 32 PASS`)

| Audited Target | Stage 1 Critic | Judge 1 (Founders) | Judge 2 (Ops / Sales / Tech) | Judge 3 (Artists & AI UX) | Item Mean | Final Verdict |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`00-master-ui-tokens-and-anti-slop`** | `9.6` | `9.2` | `9.5` | `9.3` | **`9.40`** | **UNANIMOUS PASS** |
| **`01-social-video-and-bottom-nav`** | `9.5` | `8.8` | `9.1` | `9.0` | **`9.10`** | **UNANIMOUS PASS** |
| **`02-festival-food-and-qr-pickup`** | `9.4` | `9.0` | `9.5` | `8.9` | **`9.20`** | **UNANIMOUS PASS** |
| **`03-bump-fog-of-war-map`** | `9.5` | `9.1` | `9.3` | `8.9` | **`9.20`** | **UNANIMOUS PASS** |
| **`04-gamified-leaderboards`** | `9.5` | `8.9` | `9.2` | `8.8` | **`9.10`** | **UNANIMOUS PASS** |
| **`05-rating-and-live-sentiment`** | `9.5` | `9.1` | `9.4` | `9.4` | **`9.35`** | **UNANIMOUS PASS** |
| **`06-brand-partner-offer-cards`** | `9.4` | `8.9` | `9.3` | `9.0` | **`9.15`** | **UNANIMOUS PASS** |
| **`07 Portability (.agents/.kiro/.cursor)`** | `8.8` | `8.7` | `8.8` | `8.4` | **`8.68`** | **UNANIMOUS PASS** |
| **PANEL AVERAGES** | **`9.40 / 10`** | **`8.96 / 10`** | **`9.26 / 10`** | **`8.96 / 10`** | **`9.15 / 10`** | **32 / 32 PASS (`0` `REVISE`)** |

---

## 3. Consolidated Post-Critic & Post-Judge Polish Applied Before Sign-Off
1. **Multi-IDE Glob Precision:** Added `**/food/**`, `**/orders/**`, `**/map/**`, `**/ranks/**`, `**/stage/**`, `**/partners/**`, and `**/post-pickup*` across `.kiro/steering/` and `.cursor/rules/` (so Builders touching Tab 5 `food` / `post-pickup` files also receive Skill 05 `+1h`/`+6h` safety rules automatically).
2. **Optical, Diacritic & Regulatory Polish:** Added Android lux hysteresis (`> 20,000 lux 5 s` / `< 5,000 lux 15 s`) + iOS `UIScreen.brightness` fallback (`00`), fixed `CEATĂ -> CEAȚĂ` & added `Apă / Chill` Z-5 POI + `.pbf` glyph verification (`03`), escaped literal cedilla regex strings (`AGENTS.md`, `00`, `02`), split exact `#004B87` (`8.91:1`) vs `#005EB8` (`6.38:1`) contrast ratios (`00`), synced `<= 2.5 Hz` & `118 B` QR across `architecture/00..03.md` & `PROJECT_STATE_AND_KIRO_HANDOFF.txt`, added `GCC-PHAT` vocal ducking / `TIER_B_ORGANIC` honesty / WBT Pool toggle / Tab 6 `Commercial Content: ON` lock (`01`), locked `< 18` + Guest `18+` items & static `RED` KDS note + `11%/21%` dual VAT (`02`), added `Reset 05:00` + `QUARANTINED_REVIEW` (`04`), added Set-Time Weather + Bookmark + `[Ramburs]` inside Tab 3 modal (`05`), and replaced raw enum leaks with `Piesă Licențiată` + alcohol health warning footer (`06`).

---

## 4. `v2.0` 11-Page Visual Integration & Plum Editorial Upgrade (`9.33 / 10`, `24 / 24 PASS`)

All 7 SSOT skills (`.agents/skills/00..06/SKILL.md`, `8.5–15.5 KB`, `86–126 lines`) plus `.kiro/steering/*.md` & `.cursor/rules/*.mdc` were rewritten to match the user's 11-page mockups (`#FFFFFF` + `#4A2552` Deep Plum + `#252A4A` Navy + `#9428AA -> #A82291` floating gradient dock + `Setări` Night/Sunlight switches) under **Priority 1–4** governance. Fresh-Reset audit across Critic v2 (`9.30/10`), Judge 1 (`9.35/10`), Judge 2 (`9.27/10`), and Judge 3 (`9.40/10`) cleared **`24/24` dimensions (`9.33 / 10` Grand Mean)**, with full itemized dimension scores and Critic/Judge upgrades recorded in [04_AI_JURY_SCORECARD_AND_EVALUATION_LOG.md](file:///d:/Hackstage/architecture/04_AI_JURY_SCORECARD_AND_EVALUATION_LOG.md) Sec. 5.
