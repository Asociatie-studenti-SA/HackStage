---
name: 04-gamified-leaderboards
description: Designs and validates StageBuddy Tab Clasament (Page 3 Azi/Saptamana/Total switcher, #4A2552 Top-3 Platform Cards for Instagram/TikTok/YouTube/StageBuddy/Facebook/Harta, Gold/Silver/Bronze badges, drill-down 10-board FlashList v2 rows, First-100 Verified Explorers cutoff, #publicitate/18+ badges, and sticky Locul tau footer).
compatibility: Expo SDK 58 (RN 0.88), @shopify/flash-list v2, expo-image, Reanimated 4, expo-haptics
metadata:
  owner: stagebuddy-hackstage-2026
  version: "2.0"
  master-dependency: 00-master-ui-tokens-and-anti-slop
---

# Skill 04 — Tab `Clasament` Platform Top-3 Overview & `10`-Board Drill-Down

> Inherit base Plum Editorial Light + Night/Sunlight tokens, fonts, springs, and Anti-Slop rules from `.agents/skills/00-master-ui-tokens-and-anti-slop/SKILL.md`. Zero `.ts`/`.tsx`/`.sql` source code before **Dec 12, 2026**.

---

## Block 1: Locked `Clasament` Tokens (Page 3 Overview + Full `10`-Board Drill-Down)

| Token / Slot | Plum Editorial Light (DEFAULT) | Night OLED / Sunlight HBM | Strict Component Binding |
| :--- | :--- | :--- | :--- |
| `rankCard.plum` | `#4A2552` (`r=24`, `#FFF` ink) | `#2D1438` / `#12161D` | Page 3 Platform Card container (`Instagram`, `TikTok`, `YouTube`, `StageBuddy`, `Facebook`, `Hartă`). |
| `rankCard.divider` | `rgba(255,255,255,0.14)` (`1 px`) | `rgba(255,255,255,0.12)` | Clean hairline separating Rank 1 -> 2 -> 3 inside `#4A2552` card. |
| `seg.container` / `active` | `#F4F3F8` / `#FFFFFF` (`1 px #E6E7EE`) | `#1A202B` / `#12161D` | Page 3 **`Azi \| Săptămâna \| Total`** capsule track (`r=14`, `44 pt` high). |
| `podium.gold` (#1) | `#F5C542` circle (`#111827` ink `9.8:1`) | `#FBBF24` | Rank #1 medal circle (`28×28 pt`) & drill-down top hairline. |
| `podium.silver` (#2) | `#A8B0BC` circle (`#111827` ink `8.4:1`) | `#CBD5E1` | Rank #2 medal circle & drill-down top hairline. |
| `podium.bronze` (#3) | `#CD853F` circle (`#111827` ink `5.5:1`) | `#F59E6C` | Rank #3 medal circle (`#FFFFFF` fails WCAG AA on bronze—ALWAYS dark `#111827`/`#090B0E` ink!). |
| `badge.platform` | IG `#E1306C`, TT `#090B0E`, YT `#DF2349`, SB `#9428AA`, FB `#1877F2` | Same (`44×44 r=14` squircle) | Platform badge inside `#4A2552` header (`Top vizualizări · azi` / `aprecieri`). |
| `badge.first100` | `#38BDF8` (`#090B0E` ink) | `#38BDF8` (`#090B0E` ink) | `Primii 100 Verificați` shield + `#100` divider in Map Explorer drill-down. |
| `badge.publicitate` | `#FCD34D` (`#111827` ink) | `#FCD34D` (`14% α` amber) | **Legea 363/2007**: upfront `#publicitate` on sponsored leaderboard clips + `< 18` alcohol hide (**Legea 148/2000**). |

### Clutter-Free Page 3 Entry -> `10`-Board Drill-Down Flow
- **Entry Screen (Page 3):** Subtitle *"Cei mai vizualizați creatori de la festival"*, 3-tab window pill (**`Azi` \| `Săptămâna` \| `Total`**), and vertically scrolling `#4A2552` Top-3 Cards (**`Instagram`**, **`TikTok`**, **`YouTube`**, **`StageBuddy`**, **`Facebook`**, **`Exploratori Hartă`**).
- **Drill-Down View (Tap `>` Chevron on Any Platform Card):** Opens the `84 pt` 2-level board header (`Top Clipuri / Explorator Sigur` + `[Vizualizări | Aprecieri]`), scroll-away asymmetric Podium, `FlashList v2` `60 pt` rows with `27×48 pt` exact `9:16` thumbs launching `Acasă` in `< 150 ms`, and non-punitive sticky **`Locul tău · Top X%`** footer.

---

## Block 2: ASCII Screen Anatomy — Page 3 Platform Overview & Drill-Down View

```text
PAGE 3: CLASAMENT OVERVIEW (#FFFFFF)      DRILL-DOWN VIEW (On Tap `>` -> 10 Boards)
+-----------------------------------+     +----------------------------------------+
| Clasament                 [⚙][🔔●]|     | <- Clasament · TikTok     [Reset 05:00]|
| Cei mai vizualizați creatori...   |     | [● Top Clipuri]   [ Explorator Sigur ] |
| +-------------------------------+ |     | [● Vizualizări | Aprecieri] [Azi v]    |
| | [*Azi*] | Săptămâna | Total   | |     |----------------------------------------|
| +-------------------------------+ |     |        +---------------+               |
| +-------------------------------+ |     | +----+ |=== #F5C542 ===| +-----------+ |
| | [📷] Instagram              > | |     | | #2 | | #1 · 120K 👁  | | #3 · 64K  | |
| |      Top vizualizări · azi    | |     | +----+ | (@ioana.danc) | +-----------+ |
| | (1)(AN) @ana.vibes       90K  | |     |----------------------------------------|
| |-------------------------------| |     | #04 +----+ (@vlad_cost)      58,4K 👁  |
| | (2)(MI) @mihai.fest      80K  | |     | ▲2  |9:16| Main Stage · [Primii 100 🛡]|
| |-------------------------------| |     |-----+----+-----------------------------|
| | (3)(DJ) @dj_rares        70K  | |     | #05 +----+ (@elena_vibe) [#publicitate]|
| +-------------------------------+ |     | --- [🛡 PRIMII 100 VERIFICAȚI — #100] -|
| +-------------------------------+ |     |========================================|
| | [🎵] TikTok                 > | |     | Tu · #412 [Top 18%] | 1,4K 👁 [Film ▶] | <- 56pt Sticky
| | (1) @ioana.dance        120K  | |     +----------------------------------------+    Footer (72pt pad!)
| | (2) @vlad.vlogs          95K  | |
| | (3) @bianca.m            64K  | |
| +-------------------------------+ |
| +-------------------------------+ |
| | [▶] YouTube  (@festcrew  48K)>| |
| +-------------------------------+ |
+-----------------------------------+
 | [ (🤝)[(📊)](📍)(🏠)(🍴)(🎙) ] |
```

---

## Block 3: Exhaustive 6-State Matrix

| State | Visual & Data Behavior | Motion / Haptic | Bilingual Copy (`RO` / `EN`) |
| :--- | :--- | :--- | :--- |
| **1. Overview Loaded (Page 3)** | `Azi \| Săptămâna \| Total`, stacked `#4A2552` Top-3 cards (`Instagram`, `TikTok`, `YouTube`, `StageBuddy`, `FB`, `Hartă`). | `selectionAsync` / `Segment_Tick` on window switch. | `Cei mai vizualizați creatori de la festival` |
| **2. Drill-Down 10-Board Active** | `#1/#2/#3` 2px top metallic podium, `FlashList v2` `27×48` 9:16 thumbs, sticky `Top X%` footer (`72 pt` clearance). | Tap thumb -> opens clip in `Acasă` (`< 150 ms`). | `Top vizualizări · azi` / `Locul tău · #412 · Top 18%` |
| **3. Loading Skeleton** | Rounded `#F4F3F8` platform placeholders (`1,400 ms` sheen) matching `#4A2552` heights. | Zero layout shift on hydration. | *(Silent skeleton)* |
| **4. Empty / Offline Snapshot** | Serves last MMKV/SQLite snapshot cleanly; shows `"Demo + Snapshot"` pill cleanly for pending external APIs. | Retains cached local self-rank delta. | `Mod offline · Clasament salvat` / `Offline · Saved ranks` |
| **5. Creator Pro Guide (`IG/FB`)** | Drill-down shows Creator Pro rows + optional 1-tap Pro/Page setup guide (never blocks In-App/TikTok/YT). | `impactAsync(Light)` opens 20s guide. | `Cont Creator Pro necesar pe IG/FB` |
| **6. Minor `<18` / `QUARANTINED_REVIEW`** | `<18` hides `18+` clips server-side; anomalous spikes show calm `QUARANTINED_REVIEW` badge (no shaming!). | Zero Duolingo/Strava paywall popups. | `Verificare automată în curs` / `Under review` |

---

## Block 4: Binary `DO / DO NOT` Expo SDK 58 Guardrails

| DO (Mandatory Standard) | DO NOT (Hard Rejection) |
| :--- | :--- |
| **DO** pair Page 3's clean `#4A2552` Top-3 Platform Cards (`Azi \| Săptămâna \| Total`) with a drill-down `10`-board `@shopify/flash-list` v2 (**omit `estimatedItemSize`**) + `expo-image` (`27×48 pt` `9:16`, `recyclingKey`). | **DO NOT** cram 5-column desktop tables onto mobile, obscure bronze/gold contrast with white text on `#CD853F` / `#F5C542`, use `.map()` inside `ScrollView`, or crop 9:16 thumbs into squares. |
| **DO** use non-punitive `"Top X%"` sticky footers (`72 pt` list bottom padding), YouTube Data API v3 (`1` unit/call) for `YouTube` board metrics, and `TMK+PDQF` lineage for prize entries. | **DO NOT** paywall ranks past Top 10 (Strava flaw), show broken-trophy repair popups (Duolingo flaw), use Twitch `#9146FF`, or overlap rows under sticky footers. |
| **DO** display `#publicitate` (`#FCD34D`) & `18+` badges upfront on sponsored clips and suppress `< 18` alcohol entries server-side via RLS. | **DO NOT** ship un-prefixed `#ad` on Romanian partner entries, expose alcohol promos to minors, or push unverified external claims before review. |

---

## Block 5: External Verification Gate ("Definition of Done")
1. Switch cleanly across `Azi | Săptămâna | Total` and drill down via `>` into `Instagram`, `TikTok`, `YouTube`, `StageBuddy`, `FB`, and `Exploratori Hartă` at `60 FPS` on `360 dp` Android (`27×48 pt` 9:16 ratios, zero footer overlap, zero flicker).
2. Confirm Gold/Silver/Bronze contrast (`>= 4.5:1`), zero cedillas (`\u015E\u015F\u0162\u0163`), Top-3 milestone triggers write to Page 11 `Notificări`, and `< 18` tickets receive zero alcohol clip rows.
