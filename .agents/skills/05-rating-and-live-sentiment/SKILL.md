---
name: 05-rating-and-live-sentiment
description: Enforces StageBuddy dual live-trust surfaces: Tab Pe scena (Page 2 #4A2552 LIVE ACUM hero w/ artist cutout, 2x2 Trap/Romana/Lightshow/Weather pills, numberless 2px-notch split bar, Cele mai ascultate piese, Transmisiune live 2-camera switcher, Urmeaza carousel, CANCELED Fan Relief, <=2.5Hz PSE-safe sync) and Tab Mancare (+1h 3-stage rating sheet w/ unchecked GDPR Art. 9 + Zero-Consent Medical CTA + +6h silent card).
compatibility: Expo SDK 58 (RN 0.88), FlashList v2, expo-video, Reanimated 4, react-native-torch-nitro, expo-brightness, expo-image-manipulator
metadata:
  owner: stagebuddy-hackstage-2026
  version: "2.0"
  master-dependency: 00-master-ui-tokens-and-anti-slop
---

# Skill 05 — Tab `Pe scenă` (Hero, `2 camere` Live & Lightshow) + Tab `Mâncare` `+1h`/`+6h` Safety

> Inherit Plum Editorial Light + Night/Sunlight tokens, fonts, haptics, and PSE limits from `.agents/skills/00-master-ui-tokens-and-anti-slop/SKILL.md`. Zero `.ts`/`.tsx`/`.py` code before **Dec 12, 2026**.

---

## Block 1: Locked `Pe scenă` Tokens, Mosaic Chromaticity Guard & `GDPR Art. 9` Rules

| Token / Rule | Plum Editorial Light (DEFAULT) | Night OLED / Sunlight HBM | Optical, Artist-Empathy & Legal Basis |
| :--- | :--- | :--- | :--- |
| `stage.hero` / `cam1` | `#4A2552` (`r=24`, `#FFF` ink) | `#2D1438` / `#12161D` | Page 2 `LIVE ACUM` artist hero card & `Camera scenă` multi-cam card. |
| `stage.cam2` | `#252A4A` (`r=20`, `#FFF` ink) | `#171C33` / `#14192E` | `Camera public` contrasting navy card beside `Camera scenă` (`2 camere`). |
| `stage.chip` / `progress` | `rgba(255,255,255,0.14)` (`1 px rgba(255,255,255,0.22)`) / `#C22DA6` | Same / `#38BDF8` | `Trap`, `Română`, `✦ Light show`, `Clear 20°C` 2×2 pill chips + set timeline bar. |
| `sentiment.left` / `right` | `#22C55E` / `#EF4444` (w/ `1 px rgba(255,255,255,0.22)` frame on `#4A2552`) | `#4ADE80` / `#F87171` | Optional CVD mode (`#4ADE80` Mint / `#9F1239` Ruby). **ZERO numbers or `%` anywhere!** |
| `sentiment.notch` | `#FFFFFF` (`2 px` vertical center tick) | `#FFFFFF` (`2 px`) | **Mandatory** (Deuteranopia collapses green vs red to `1.31:1` without notch + flanking 👍/👎). |
| `sentiment.frozen` (`409`) | `#4D7C5F` / `#994D4D` + lock | `#649978` / `#B36262` | `ENDED` state desaturated bar + lock icon; `±4 px` shake on tap. |
| **Lightshow Mosaic Safe Palette** | `#FF6B6B` Coral, `#F59E0B` Amber, `#38BDF8` Cyan, `#A855F7` Violet, `#22C55E` Emerald | Same at `1.0` brightness | **STRICT BAN on full-screen `#FF0000`, `#DC2626`, `#EF4444`** (seizure zone). Clamp `<= 2.5 Hz` (`<= 0.5 Hz` **Lumină Blândă / Gentle Glow**). |
| `alert.cancelBg` | `#FDF2F4` + `1.5 px #DF2349` | `#2A1215` + `#F87171` | `SET ANULAT / SET CANCELED` Fan Relief Banner jumping to LIVE stages, `Hartă` water, or Refund. |
| `wellness.emerald` | `#16A34A` / `#ECFDF5` | `#34D399` | `+6h / 10:00 AM` Silent In-App Wellness Card (`0` OS push slots; catches `4h–11h` illness peaks). |

---

## Block 2: ASCII Screen Anatomy — Page 2 (`Pe scenă`) + 88% Modal + Tab `Mâncare` `+1h`/`+6h` Safety

```text
PAGE 2: PE SCENĂ (#FFFFFF)                88% ARTIST MODAL (Spotify Encore Style)
+-----------------------------------+     +----------------------------------------+
| Pe scenă                  [⚙][🔔●]|     | [======= 180pt Hero Photo ======== [X]]|
| +-------------------------------+ |     | ALBERT NBN  [Trap]  [Română] 20°C  [🔔]|
| | MAIN STAGE · 21:30–22:30 ●LIVE| |     | Bio RO/EN (3 lines max + Citește mai..)|
| | ALBERT         [Transparent]  | |     | TOP 5 PIESE (56pt rows -> Play / Links)|
| | NBN            [  Cutout   ]  | |     +----------------------------------------+
| | [🎵 Trap]      [🌐 Română]    | |
| | [✦ Light show] [🌙 Clear 20°C]| |     TAB 5 +1h SAFETY SHEET (Plum / #FFF)
| | [=========>--------] 21:30–22 | |     +----------------------------------------+
| | [👍========||=======👎]       | |     |               [ ====== ]               | <- STAGE 1 (276pt)
| +-------------------------------+ |     | (🍔) McDonald's [#408] Ridicată acum 1h|
| Cele mai ascultate piese   Toate> |     | Cum a fost comanda ta?                 |
| [Top 1 ▶]  [Top 2 ▶]  [Top 3 ▶]   |     | [   👍 Bun/Great  ] [  👎 Problemă   ] | <- 👍 -> <850ms close
| Transmisiune live        2 camere |     | --- STAGE 2: ONLY ON 👎 (430pt) ------ |
| +--------------+ +--------------+ |     | [✚ Dureri stomac/greață*][Așteptare]   | <- Zero free-text!
| |●LIVE   👁2,4K| |●LIVE   👁1,1K| |     | [Mâncare rece][Servire][Igienă]        |
| |     (▶)      | |     (▶)      | |     | --- STAGE 3: ONLY IF HEALTH CHIP* ---- |
| |Camera scenă  | |Camera public | |     | [🏥 Cel mai apropiat Punct Medical]    | <- ZERO CONSENT!
| +--------------+ +--------------+ |     | [Greață][Crampe] Debut:<3h [📷<300KB]  |
| Urmează:                          |     | [ ] Consimțământ explicit Art. 9 RGPD  | <- UNCHECKED!
| [ALEX VELEA 22:45][ALEX 23:30][MGK|     | [       Trimite feedback (48pt)        ] |
+-----------------------------------+     +----------------------------------------+
 | [ (🤝)(📊)(📍)(🏠)(🍴)[(🎙)] ] |        *(+6h Wellness Card lives in-app = 0 push slots!)*
```

---

## Block 3: Exhaustive 6-State Matrix (`Pe scenă` + `+1h`/`+6h` Safety)

| State | Visual Geometry & Hardware Rule | Motion / Haptic | Bilingual Copy (`RO` / `EN`) |
| :--- | :--- | :--- | :--- |
| **(a) `Pe scenă` Pre-Quorum (`< 25`)** | Subtle track (`rgba(255,255,255,0.22)`) hiding early troll skew (`>= 25` pre-seeded for live demo). | Static track if Reduced Motion. | `Pulsul live se încălzește...` / `Live pulse warming up...` |
| **(b) `PUBLIC_BAR` (`>= 25`)** | Clamped `8%–92%` `#22C55E` vs `#EF4444` + `2 px #FFFFFF` notch; expands on tap (`5s` cooldown). | Width spring `350 ms`; `Confirm`. | `Pulsul publicului LIVE` *(0 cifre)* / `LIVE Crowd Pulse` |
| **(c) `PRIVATE_FOH_PULSE` + `Light show`** | `✦ Light show` launches `< 50 ms` `<= 2.5 Hz` sync; private FOH mode shows positive Hype Meter. | Headless Torch -> Screen Mosaic fallback. | `✦ Light show` · `Fără roșu saturat ≤ 2,5 Hz` |
| **(d) `Transmisiune live` (`2 camere`) & `ENDED`** | Tapping `Camera scenă` / `Camera public` opens `expo-video` + Presence viewer count (or `"Transmisiune indisponibilă"` when artist rights lock `is_live = false`); ended sets show lock (`HTTP 409`). | `±4 px` shake (`200 ms`) on `ENDED` bar tap. | `Camera scenă` / `Camera public` · `Set încheiat` |
| **(e) `SET ANULAT` & Torch Mutex** | `SET ANULAT` surfaces standalone `ticket_refund_requests` + `Hartă` water CTA; camera recording auto-yields Torch -> Mosaic. | Cached float brightness restore on exit. | `SET ANULAT — Revendică ramburs / Apă` |
| **(f) Guest Vote / Tab 5 Art. 9 Gate** | Unlinked vote opens `240 pt` JIT Ticket Sheet; Tab 5 Stage 3 keeps **Nearest Medical Point (`Hartă`)** free of consent; `+1h` uses `8`-slot FIFO cap. | Unchecked Art. 9 box (`30d` purge); EXIF stripped. | `Asociază biletul` / `Cel mai apropiat Punct Medical` |

---

## Block 4: Binary `DO / DO NOT` Expo SDK 58 Guardrails

| DO (Mandatory Standard) | DO NOT (Hard Rejection) |
| :--- | :--- |
| **DO** match Page 2's 4 editorial bands (`#4A2552` `LIVE ACUM` hero, `Cele mai ascultate piese`, `Transmisiune live` `2 camere` via `expo-video`, and **`Urmează:`** carousel) with **ZERO numbers/percentages** on the sentiment bar. | **DO NOT** ship the mockup typo **`Urmeaza:`**, show numeric `%` (Polymarket flaw), lock votes forever (YouTube flaw), or let Torch fail silently during active Tab `Acasă` filming. |
| **DO** clamp Lightshow Mosaic `<= 2.5 Hz` (`<= 0.5 Hz` Gentle Glow), use safe hues (`#FF6B6B`, `#F59E0B`, `#38BDF8`, `#A855F7`, `#22C55E`), and restore cached numeric brightness explicitly on exit. | **DO NOT** strobe saturated `#FF0000`/`#DC2626`/`#EF4444` full-screen (seizure hazard) or rely solely on Android `restoreSystemBrightnessAsync`. |
| **DO** keep Tab `Mâncare` `+1h` warm (`👍` closes `< 850 ms`; `👎` opens 5 structured pills), keep **Nearest Medical Point (`Hartă`)** usable without consent, strip photo EXIF (`< 300 KB`), and leave `+6h` wellness in-app (`0` pushes). | **DO NOT** pre-tick the GDPR Art. 9 checkbox, add free-text boxes inviting defamation/PII, burn a second iOS push slot at `+6h`, or block fans on missing wallets during `SET ANULAT`. |

---

## Block 5: External Verification Gate ("Definition of Done")
1. Inspect Page 2 on `360 dp` Android & iOS (`RO`/`EN`): confirm proper **`Urmează:`** diacritics, `Camera scenă` & `Camera public` toggle seamlessly via `expo-video`, Deuteranopia check distinguishes the `2 px #FFFFFF` notched bar with `0` numbers, and multi-phone Lightshow stays `<= 2.5 Hz` with safe mosaic fallback.
2. Walk Tab `Mâncare` `+1h` (`👍` auto-close `< 1s`, `👎 -> Dureri de stomac`) confirming `Cel mai apropiat Punct Medical` routes to `Hartă` with Art. 9 unchecked, Art. 9 blocks clinical submit until ticked, EXIF strips cleanly, and `+6h` uses `0` push slots.
