---
name: 01-social-video-and-bottom-nav
description: Designs and validates StageBuddy Tab Acasa (Page 8 dark-plum Feed + Foloseste template-ul, Page 9 Creeaza clip Template-uri w/ Genereaza & Incarca clip, 3s looping hook export bottom sheet, sequential TikTok/IG/FB Multi-Post) and the floating orchid-magenta gradient 6-tab pill bottom dock filtered by ENABLED_TIERS.
compatibility: Expo SDK 58 (RN 0.88), VisionCamera v5, expo-video, expo-image-picker, expo-linear-gradient, Reanimated 4, RO/EN UI
metadata:
  owner: stagebuddy-hackstage-2026
  version: "2.0"
  master-dependency: 00-master-ui-tokens-and-anti-slop
---

# Skill 01 — Tab `Acasă` (`Feed` & `Template-uri`), Sequential Multi-Post & Floating Gradient Dock

> Inherit base Plum Editorial Light + Night/Sunlight tokens, springs, `Setări`/`Notificări` chrome, and 11 Anti-Slop rules from `.agents/skills/00-master-ui-tokens-and-anti-slop/SKILL.md`. Zero `.ts`/`.tsx`/`.py` code before **Dec 12, 2026**.

---

## Block 1: Locked `Acasă` Screen Tokens, 9:16 Safe Box & Floating Gradient Dock Specs

| Element / Role | Exact Geometry & Value | Color & WCAG AA/AAA Ink | Strict Placement & Compliance Rule |
| :--- | :--- | :--- | :--- |
| **Top Segment + Global Chrome** | Left tabs `Feed \| Creează clip` (`20 pt` bold, `28×3 pt` bottom bar); right `[⚙][🔔●]` (`42×42 pt r=14`) | Page 8 (`Feed`): `#FFFFFF` active / `#BFA9C9` inactive on `#3B1945`; Page 9: `#111827` active / `#636C7C` inactive on `#FFFFFF` | Switching segments preserves state via shallow URL/tab state without losing draft progress. |
| **Universal 9:16 Organic Safe Box** | `823 × 960 px` on `1080 × 1920` (`x: 65–888`, `y: 288–1248`) | Keeps faces clear of right rail & bottom caption | Spark/Brand ad framing tightens inside `x: 120–780` below `y: 840` (`Colaborări` deep-links). |
| **Laser-Proof Bottom Scrim** | `240 pt` above floating dock (`0% -> 55% -> 88%`) | `#260F2E` (Plum Feed Night/Default) / `#090B0E` | Holds `#FFFFFF` caption, `#hashtags`, `♪ Sunet original` & white `Folosește template-ul` pill (`>= 10:1`). |
| **Right Rail & Follow Avatar** | `48×48 pt` hitboxes (`48 pt` circle avatar w/ `#DF2349` `+` badge; ♥ `12,4K`, 💬 `342`, 🔖 `1,2K`, ↗ `Trimite`) | `#FFFFFF` `2 pt` crisp icons + `tnum` counts | Maps directly to `user_follows`, `video_likes`, `video_comments`, `video_saves` + sequential share. |
| **Page 9 `Template-uri` Card** | `#FFFFFF` card (`1 px #E6E7EE`, `r=22`); Left `124×212 pt` 9:16 looping player (`r=16`); Right `DETALII` (`#F4F3F8`) + dual CTAs | Left preview alternates `#4A2552` (`#1`) & `#252A4A` (`#2`); `#DF2349` `#1 în trend` pill | **`Generează clip`** (`LinearGradient #9428AA -> #C22DA6`, `#FFF` ink `5.32:1`) + **`Încarcă clip`** (`#F4E6F8`, `#8C2398` ink `6.45:1`, `expo-image-picker`). |
| **Floating Gradient Pill Dock (`N=2..6`)** | Floating pill (`12 pt` side margin, `height: 68 pt`, `r=28`, bottom `bottomInset + 8 pt`); `N=1`: **Hidden** | `LinearGradient(#9428AA -> #A82291, 135°)`; active item inside `#FFFFFF` rounded square (`44×44 r=14` w/ `#8C2398` icon + bold `#FFF` label); inactive `#FFF @ 92%–100%` (`>= 4.5:1` AA even on right stop!) | Exact visual display order: **`[Colaborări | Clasament | Hartă | Acasă | Mâncare | Scenă]`** filtered strictly via `ENABLED_TIERS.includes(k)` (`N=6` on `360 dp`: `336 / 6 = 56 dp/slot`, `10 pt` single-line labels, `numberOfLines={1}`, `maxFontSizeMultiplier={1.15}`). Default initial route = **`Acasă` (`index.tsx`)**. |

---

## Block 2: ASCII Wireframes — Page 8 (`Feed`), Page 9 (`Creează clip`), 6-Zone Export & Floating Dock

```text
PAGE 8: ACASĂ -> FEED (#3B1945->#260F2E)  PAGE 9: ACASĂ -> CREEAZĂ CLIP (#FFFFFF)
+----------------------------------+     +----------------------------------+
| Feed     Creează clip   [⚙] [🔔●]|     | Feed  Creează clip      [⚙] [🔔●]|
| ----                             |     |       ----                       |
|                                  |     | Template-uri                     |
|                                  |     | Alege un template și generează...|
|                           ( IO ) |     | [Toate][Prietenie][Dans][Mâncare]|
|              ▶            ( +  ) |     | +------------------------------+ |
|                           ( ♥  ) |     | | +--------+ Squad la festival | |
|                           12,4K  |     | | |#1 trend| Folosit 12,4K ori | |
|                           ( 💬 ) |     | | |   ▶    | DETALII (#F4F3F8) | |
|                            342   |     | | |        | Target: 20-34 ani | |
| @ioana.dance              ( 🔖 ) |     | | | 0:15   | Durată: 15 sec    | |
| Squad-ul complet! #fest    1,2K  |     | | +--------+ [✨ Generează clip]| |
| ♪ Sunet original · Albert ( ↗  ) |     | |            [↑ Încarcă clip ] | |
| [✨ Folosește template-ul] Trim. |     | +------------------------------+ |
+----------------------------------+     +----------------------------------+
 | (🤝)   (📊)   (📍)  [(🏠)]  (🍴)  (🎙) | <- 68pt Floating #9428AA->#A82291 Pill
 | Col.   Clas.  Hartă Acasă  Mânc.  Scenă|    (Hidden when N=1; N=2..6 equal width)
 +----------------------------------------+

POST-RENDER 6-ZONE EXPORT SHEET (88% detent, #FFFFFF / #12161D in Night, r=24 top):
+------------------------------------------+
|                 [ ==== ]                 |
| Exportă Clipul / Export Clip         (X) |
|         +--------------------+           |
|  ZONE 1 |  132x234pt 3.0s    | (🔊/🔇)   | <- Seamless 3s looping hook (Spotify Canvas feel)
|         |  9:16 Hook Loop    |           |    2pt #DF2349 inner progress; 0 burned logos
|         +--------------------+           |
| ZONE 2: [Schimbă Vibe / Re-Cut] [Tier-A] | <- Re-runs Modal Agent 2 in <12s
| ZONE 3: [@artist #fest (editable, <=5#)] | <- Auto-locks #publicitate @brand if Colaborări deal
| ZONE 4: [✓] Feed StageBuddy                |
|         [ ] Trimite și în WBT Artist Pool| <- Explicit unchecked Artist opt-in!
|         [✓] TikTok  [✓] IG  [ ] FB       |
| ZONE 5: Privacy [Select...] + TikTok TOS | <- NO pre-selected default! Unchecked toggles
| ZONE 6: [ Publică Pasul 1/3 (#9428AA)  ] | <- Sequential Stepper (52pt gradient CTA)
+------------------------------------------+
```

### Humanized AI Video Editing Contract (`trends_playbook.md` -> Agent 2)
1. **Wave-Shaped Pacing:** `1.2–1.8 s` kinetic hook -> `0.5–0.9 s` beat drops -> `2.5–3.5 s` crowd breather.
2. **1–2 Frame Beat Anticipation:** Cuts land **`33–67 ms` ahead** of kick/snare transients.
3. **`130 Hz` High-Pass Crowd J-Cut + `GCC-PHAT` Vocal Ducking:** Preserves **`15%–25%` crowd ambience** cleanly under `-14 LUFS` stems (`TIER_A_GLOBAL` vs. `TIER_A_BRAND_AD` vs. `TIER_B_ORGANIC` live mic), 35mm grain, zero burned watermarks, zero robotic TTS, plus 3-step micro-progress (*Analiză beat -> B-roll -> Render*) on `< 12s` Re-Cut.

---

## Block 3: Exhaustive 6-State Matrix

| State | Visual & Hardware Behavior | Motion / Haptic | Bilingual Copy (`RO` / `EN`) |
| :--- | :--- | :--- | :--- |
| **1. `Feed` Active (Page 8)** | Full-bleed dark-plum `#3B1945` `expo-video`, right rail (`12,4K`, `342`, `1,2K`, `Trimite`), white `Folosește template-ul`. | `card.press` on Like/Save + `useLayoutState` comment sheet. | `Folosește template-ul` / `Use this template` |
| **2. `Template-uri` (Page 9)** | `#FFFFFF` list filtered by `Toate \| Prietenie \| Dans \| Mâncare \| Noapte`; `#1/#2 în trend` coral pills; dual buttons. | Smooth 3s muted preview loop; `impactAsync(Light)` on pick. | `Generează clip` / `Încarcă clip` (`Generate` / `Upload clip`) |
| **3. Capture / Library Upload** | `Generează clip` opens `VisionCamera v5` (`REC 00:14` visual clock); `Încarcă clip` opens `expo-image-picker`. | `shutter.capture` (`279 ms`); visual bar mandatory on iOS. | `Se analizează beat-ul...` / `Syncing to beat...` |
| **4. 6-Zone Export Ready** | Top **3s loop**, editable <=5 `#tag` box, platform checks, TikTok explicit visibility dropdown, Sequential Stepper. | `sheet.present` (`322 ms`); sequential toast on copy. | `Montajul e gata. Drop-ul e pe beat.` / `Cut ready. Drop synced.` |
| **5. Weak Signal / Offline** | Rejects pocket black frames locally (`Y < 15`); queues raw `.mp4` in TUS background draft; serves cached `Template-uri`. | Drafts badge tint (`#DF2349`); `Success` on auto-resume. | `Semnal slab — clipul rămâne în Ciorne.` / `Weak signal — saved to Drafts.` |
| **6. Guest / `< 18` / Deal Lock** | Guest browses `Feed` & `Template-uri` freely; `Publish` opens JIT Ticket/DOB Sheet; `#publicitate` locked on `Colaborări` deep-links. | `Error` haptic on TikTok `SELF_ONLY + Commercial` clash. | `Asociază biletul pentru a posta` / `Link ticket to publish` |

---

## Block 4: Binary `DO / DO NOT` Expo SDK 58 Guardrails

| DO (Mandatory Standard) | DO NOT (Hard Rejection) |
| :--- | :--- |
| **DO** run `expo-video` inside `@shopify/flash-list` v2 (`getItemType`) for Page 8 `Feed` & Page 9 `3s` loops, plus `expo-image-picker` on **`Încarcă clip`** -> TUS Modal pipeline. | **DO NOT** import removed `expo-av`, burn captions/logos onto `.mp4` frames, or let `Încarcă clip` bypass Sightengine safety & AI beat-sync. |
| **DO** execute sequential OS share (`StageBuddy -> TikTok Direct/Share Kit -> IG/FB Reels`) via `expo-sharing` + `expo-file-system` for local `.mp4`/PNG files, copying caption to clipboard with `#22C55E` toast before launching IG/FB Reels. | **DO NOT** open simultaneous iOS/Android share sheets, prefill Meta Reels captions, or pre-select TikTok visibility / interaction toggles. |
| **DO** build the **Floating `#9428AA -> #A82291` Gradient Pill Dock** (`>= 4.5:1` AA on `#FFFFFF 92%–100%` labels) in display order `[Colaborări, Clasament, Hartă, Acasă, Mâncare, Scenă]` filtered by `ENABLED_TIERS` (`N=1` hidden; `N=2..6` equal `336/N dp`, single-line labels) + `Acasă` initial route. | **DO NOT** show `"În curând"` stubs, use native iOS `UITabBar` (collapses Tab 6 into *"More"*), clip Romanian diacritics (`Hartă`, `Mâncare`, `Scenă`, `Colaborări`), or omit deep-link route guards. |
| **DO** wire `Folosește template-ul` straight to `Creează clip` with `template_id` locked and respect `Cont public` / `< 16` GDPR Art. 8 rules. | **DO NOT** hardcode bottom padding above Android gesture bars or mix inline/NativeWind styles into dock chrome. |

---

## Block 5: External Verification Gate ("Definition of Done")
1. Confirm on `360 dp` Android & `375/390 pt` iOS (`1.0x`/`1.15x`): when `ENABLED_TIERS = [1]` bottom dock hides completely; when `ENABLED_TIERS = [1..6]` all 6 labels (`Colaborări, Clasament, Hartă, Acasă, Mâncare, Scenă`) fit cleanly inside the floating gradient pill with zero clipping above Android 3-button (`48 dp`) and iOS home indicator insets.
2. Verify Page 8 `Feed` Like/Comment/Save/`Folosește template-ul` -> Page 9 `Template-uri` -> both `Generează clip` and `Încarcă clip` -> `3s` Export Loop -> Sequential Stepper end-to-end on physical devices.
