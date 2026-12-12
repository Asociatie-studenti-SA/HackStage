---
name: 06-brand-partner-offer-cards
description: Governs StageBuddy Tab Colaborari Offer Cards (Page 4 Coca-Cola/Fanta/BT/eMAG/Lidl/Ursus cards with pana la X EUR/10K vizualizari, CERINTE box, Salveaza + Vezi detalii, plus Detail/Escrow sheet with 306px Aplică și filmează CTA, 3-tier ranker, <500ms YT Bio-Code, EU DSA Art. 28 age_tier lock, and Legea 148/2000 + 363/2007 compliance).
compatibility: Expo SDK 58 (RN 0.88), @shopify/flash-list v2, expo-image, expo-linear-gradient, Reanimated 4, expo-haptics
metadata:
  owner: stagebuddy-hackstage-2026
  version: "2.0"
  master-dependency: 00-master-ui-tokens-and-anti-slop
---

# Skill 06 — Tab `Colaborări` Brand Offer Cards, Bio-Code & Compliance

> Inherit base Plum Editorial Light + Night/Sunlight tokens, typography, springs, and Anti-Slop rules from `.agents/skills/00-master-ui-tokens-and-anti-slop/SKILL.md`. Zero `.ts`/`.tsx`/`.sql` code before **Dec 12, 2026**.

---

## Block 1: Locked `Colaborări` Page-4 Tokens, Sponsor Plates & Compliance Gates

| Token / Asset | Plum Editorial Light (DEFAULT) | Night OLED / Sunlight HBM | Strict Visual & Legal Basis |
| :--- | :--- | :--- | :--- |
| `deal.card` / `tier2` | `#FFFFFF` (`1 px #E6E7EE`, `r=20`) / `#FAFAFC` | `#12161D` / `#0D1117` (`1.5 px`) | Tier 1 immediately claimable (`100–200`); Tier 2 Almost Unlocked (`10–99` below divider). |
| `deal.cerinteWell` | `#F6F5FA` (`r=14`, `12 pt` pad) | `#181E27` (`1 px #283242`) | Page 4 **`CERINȚE`** well: Audience age, Min followers, Deliverable brief + upfront **`#publicitate`**. |
| `deal.rateHighlight` | `#8C2398` (`24 pt` bold `tnum`) | `#E879F9` / `#FBBF24` | Top-right payout rate (**`până la 20 € / 10K vizualizări`**, backed by `payout_rate_eur_cents`). |
| `deal.ctaSave` / `details` | `#F4E6F8` (`#8C2398` ink `6.45:1`) / Gradient `#9428AA -> #C22DA6` (`#FFF`) | `#2D1736` / `#9428AA -> #C22DA6` | Page 4 equal-height dual row: **`Salvează`** (`saved_brand_campaigns`) + **`Vezi detalii`**. |
| `deal.ctaClaimFull` | Gradient `#9428AA -> #C22DA6` (`306 px` `52 pt`) | `#FBBF24` (`#090B0E` ink) | Stacked full-width CTA inside Detail/Escrow sheet (**`Aplică și filmează →`**) absorbing `+66.7%` RO expansion. |
| `plate.sponsor` | Crisp `44×44 r=12` brand plate (`#FFF`/`#F4F7FA` Coca-Cola/BT/eMAG, `#F8F5EE` Ursus, `#0050AA` Lidl) | Same + `1 px border` | Guarantees brand-logo contrast in BOTH Plum Editorial Light and Night/Sunlight modes. |
| `age.dsaToken` & `Legea 148/2000` | `age_tier` (`18_PLUS_VERIFIED` \| `MINOR_OR_UNVERIFIED`) | Server-side **RLS** hides alcohol | **EU DSA Art. 28** bans self-declared `"Am 18 ani"` checkboxes. Ursus offers NEVER reach `< 18` payloads; adult view includes Romanian alcohol health warning. |

---

## Block 2: ASCII Screen Anatomy — Page 4 (`Colaborări` List) + Detail/Escrow Sheet + YT Bio-Code

```text
PAGE 4: COLABORĂRI LIST (#FFFFFF, 360dp)  DETAIL / ESCROW SHEET (Tap `Vezi detalii`)
+-----------------------------------+     +----------------------------------------+
| Colaborări                [⚙][🔔●]|     |               [ ====== ]               |
| Oferte de la branduri pentru creat|     | Coca-Cola · TikTok    20 € / 10K   [X] |
| [*Toate*] [TikTok][Instagram][YT] |     |----------------------------------------|
| +-------------------------------+ |     | +------------------------------------+ |
| |[LOGO] Coca-Cola      până la  | |     | | Reel 15–30s [Piesă Licențiată/Voce]| | <- TIER_A_BRAND_AD
| |       🎵 TikTok        20 €   | |     | | @cocacolaro · #publicitate #NIBIRU | |    + Legea 363/2007
| |                   / 10K viz.  | |     | +------------------------------------+ |
| | +---------------------------+ | |     | ( ● 98% Potrivire · 14 locuri · 24h )  |
| | | CERINȚE        (#F6F5FA)  | | |     | [!] Escrow: BLOCAT -> T24 -> T72h +    | <- FlashList v2
| | | 🎯 Public țintă: 23–35 ani| | |     |     Vision (Fără logo-uri rivale!)     |    useLayoutState
| | | 👥 Minimum 100K urmăritori| | |     | +====================================+ |
| | | 🎥 Clip creativ Coca-Cola | | |     | |     Aplică și filmează  -> (306px) | | <- 52pt -> Acasă
| | +---------------------------+ | |     | +====================================+ |    w/ #publicitate!
| | [  Salvează  ] [ Vezi detalii]| |     +----------------------------------------+
| +-------------------------------+ |
| +-------------------------------+ |     <500ms YOUTUBE BIO-CODE SHEET (60% Detent):
| |[Fanta] Fanta    până la 15 €  | |     +----------------------------------------+
| +-------------------------------+ |     | Conectează YouTube (@handle)       [X] |
+-----------------------------------+     | Pas 1: Copiază în bio: [SB-7F4K (Copy)]|
 | [(🤝)] [(📊)(📍)(🏠)(🍴)(🎙)] |        | Pas 2: Handle: [@andrei... ] [Verifică]| <- 0 client API keys!
                                          +----------------------------------------+
```

---

## Block 3: Exhaustive 6-State Matrix

| State | Visual & Backend Behavior | Motion / Haptic | Bilingual Copy (`RO` / `EN`) |
| :--- | :--- | :--- | :--- |
| **1. Tier 1 Ready (Page 4)** | White card, `CERINȚE` box (`#publicitate`), `Salvează` (bookmarks in Postgres) + `Vezi detalii` -> `Aplică și filmează →` (`stagebuddy://create?campaign_id=...`). | `notificationAsync(Success)` on bookmark/claim. | `până la 20 € / 10K vizualizări` · `Salvează` / `Vezi detalii` |
| **2. Tier 2 Stretch (`10–99`)** | Below *"Aproape deblocat"* divider; blue delta pill (`+420 abonați / urmăritori pt. deblocare`) replaces active claim. | Outlined `44 pt` *"Reverifică statistici"*. | `Aproape deblocat · +420 pentru țintă` |
| **3. Loading / YT `< 500 ms` Check** | `#F4F3F8` skeletons (`1,400 ms`); Bio-Code runs `channels.list?forHandle` via Edge Function (`300 ms -> 2.5s` retry). | `impactAsync(Light)` on `SB-7F4K` copy. | `Verificat — poți șterge SB-7F4K din bio.` |
| **4. Empty / Tier 3 Micro-Perks** | For `< 1k` or `< 18` users, Tier 3 auto-expands showing non-commercial festival micro-perks alongside saved list. | `useLayoutState` smooth drawer (`240 ms`). | `Micro-Misiuni Festival (<1k & <18)` |
| **5. Claimed / Vision Error** | Detail sheet shows `24h TTL` countdown + `T+24/48/72h` Escrow + Vision check; wrong Bio-Code shakes. | `±6 px` horizontal shake + `Error`. | `Escrow: BLOCAT -> T24_OK -> ELIBERAT` |
| **6. `< 18` / Unverified Gate** | **Server RLS drops alcohol (Ursus) completely**; paid commercial deals require double-blind `age_tier` (`>= 18`). | Zero self-declared checkboxes; DSA Paragraph 48 link shown. | `Necesită verificare 18+ (DSA Art. 28)` |

---

## Block 4: Binary `DO / DO NOT` Expo SDK 58 Guardrails

| DO (Mandatory Standard) | DO NOT (Hard Rejection) |
| :--- | :--- |
| **DO** render Page 4's clean white cards (`Logo + Platform`, right-aligned `până la X € / 10K vizualizări`, `#F6F5FA` `CERINȚE`, `Salvează` + `Vezi detalii`), and place `Aplică și filmează →` full-width `306 px` inside Detail/Escrow sheet (**`useLayoutState`**). | **DO NOT** ship casino neon glows, fake ticking clocks, Cash App Volt glare, un-annotated `#publicitate`-free commercial briefs, or side-by-side 2-word Romanian claim CTAs that truncate at `1.15x`. |
| **DO** deep-link `stagebuddy://create?campaign_id={id}` to `Acasă` -> `Creează clip` pre-locking `@brand`, `#publicitate` (**Legea 363/2007**), and **`TIER_A_BRAND_AD` or Voice Only** audio. | **DO NOT** make `#publicitate` optional/deletable on paid deals, inject `TIER_A_GLOBAL`/`TIER_B` copyrighted songs into ads, or make unproven green claims (`OUG 18/2026`). |
| **DO** isolate YT Bio-Code (`forHandle`, 1 quota unit) server-side, drop alcohol via **server RLS** (`Legea 148/2000` & `504/2002`), and enforce double-blind `age_tier` tokens (**EU DSA Art. 28**). | **DO NOT** put YouTube keys in `EXPO_PUBLIC_*`, use self-declared `"Am 18 ani"` checkboxes, hide Ursus only on client UI, or omit CNA 116/2026 prompts for `100k+`. |

---

## Block 5: External Verification Gate ("Definition of Done")
1. Inspect Page 4 filter strip (`Toate | TikTok | Instagram | YouTube`), `Salvează` toggle persistence, Detail Sheet + `136 px` Escrow drawer, and `Aplică și filmează →` (`306 px` zero truncation) at `1.15x` font scale in Plum Light, Night OLED, Sunlight, `RO`, and `EN`.
2. Verify Bio-Code checks `"@..."` via Edge Function (`< 500 ms` target), test `< 18` JWT confirming server RLS returns **0** Ursus offers, and confirm Claim deep-links cleanly to `Acasă` with `#publicitate` locked.
