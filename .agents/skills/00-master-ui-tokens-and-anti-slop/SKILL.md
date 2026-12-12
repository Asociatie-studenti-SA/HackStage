---
name: 00-master-ui-tokens-and-anti-slop
description: Global StageBuddy Plum Editorial Light (default) + optional Night OLED / Beach-Sunlight HBM tokens, Page 10 Setari & Page 11 Notificari chrome, Romanian comma-below typography, Reanimated 4 springs, expo-haptics, ITU-R BT.1702-3 epilepsy caps, 11 Anti-Slop rules, and 16 GB RAM Expo SDK 58 guardrails. Always enforce across every screen.
compatibility: Expo SDK 58 (RN 0.88, React 19.3, New Architecture), Reanimated 4, expo-linear-gradient, expo-haptics, RO/EN UI
metadata:
  owner: stagebuddy-hackstage-2026
  version: "2.0"
---

# Skill 00 — Master Plum Editorial UI Tokens, Global Modals & Anti-AI-Slop Constitution

> **ZERO-CODE HACKATHON GUARDRAIL:** No `.ts`, `.tsx`, `.py`, `.js`, `.jsx`, or `.sql` source files may be written before **December 12, 2026** kickoff. **Priority Order:** `(1) Law & Safety -> (2) HACKSTAGE Rules -> (3) 11-Page Plum Editorial Visuals -> (4) Deep Engineering`.

---

## Block 1: Closed Master Color System (`Light Plum` Default + `Night OLED` / `Sunlight HBM` Modes)

StageBuddy defaults to the **11-Page Plum Editorial Light System** (`#FFFFFF` clean editorial canvas paired with `#4A2552` Deep Plum hero/media cards, `#252A4A` Deep Navy contrast cards, `#9428AA -> #A82291` floating pill dock + `#9428AA -> #C22DA6` primary CTAs, and `#DF2349` coral live/promo tags). Inside `Setări -> GENERAL` (`user_settings.theme_mode`), attendees may switch to **Night OLED (`#090B0E`/`#12161D`)** at 3 AM or **Low-APL Beach-Sunlight HBM (`#000000`/`#0D1117`, `1,200–1,800 nits`)** under `> 20,000 lux` solar glare (`5 s` enter / `15 s` exit hysteresis on Android; manual pill on iOS).

| Token Key | Plum Editorial Light (DEFAULT) | Night OLED (Optional) | Beach-Sunlight HBM | Strict Usage & On-Fill WCAG AA/AAA Ink Rule |
| :--- | :--- | :--- | :--- | :--- |
| `bg.canvas` | `#FFFFFF` | `#090B0E` | `#000000` | Primary screen canvas (`Acasă Template-uri`, `Mâncare`, `Pe scenă`, `Clasament`, `Colaborări`, `Setări`, `Notificări`). |
| `bg.feedCanvas` | `#3B1945` -> `#260F2E` | `#090B0E` | `#000000` | Full-bleed Page 8 `Feed` vertical video backdrop (`#FFFFFF` HUD ink `> 12:1`). |
| `bg.surface` | `#FFFFFF` (`1 px #E6E7EE`) | `#12161D` | `#0D1117` (`1.5 px`) | Elevated editorial vendor/deal/settings group cards (`r=20–24`). |
| `bg.sunken` | `#F4F3F8` | `#1A202B` | `#1E2633` | Search bars, inactive pills, `42×42` header icon wells, `CERINȚE`/`DETALII` wells, segment tracks. |
| `brand.plum` | `#4A2552` | `#2D1438` | `#240F2D` | `LIVE ACUM` hero, Leaderboard Top-3 cards, discounted Food SKU tiles, `Camera scenă` (`#FFF` ink `11.8:1` AAA). |
| `brand.navy` | `#252A4A` | `#171C33` | `#14192E` | Alternating `#2` Trend preview cards, `Camera public` card (`#FFF` ink `13.4:1` AAA). |
| `brand.orchidStart/End` | `#9428AA` -> `#C22DA6` | `#8C2398` -> `#B02596` | `#8C2398` -> `#B02596` | Primary CTAs (`Generează clip` / `Vezi detalii` / `Traseu`: `100% #FFF` ink `4.98–6.19:1` AA+). |
| `brand.dockEnd` | `#9428AA` -> `#A82291` | `#8C2398` -> `#9E1F86` | `#8C2398` -> `#9E1F86` | Floating dock pill (`#FFFFFF 92%–100%` `10 pt` labels hold `5.58:1` AA across full pill!). |
| `brand.orchidSoft` | `#F4E6F8` | `#2D1736` | `#361C42` | Secondary pills (`Salvează`, `Încarcă clip`, `Gestionează notificările`): `#8C2398` ink (`6.45:1`) in Light / `#F0ABFC` in Dark. |
| `brand.orchidText` | `#8C2398` | `#E879F9` | `#F0ABFC` | `Meniu >`, `Vezi toate`, `Marchează citite`, active icons on white (`6.45:1` on `#FFFFFF`). |
| `border.hairline` | `#E6E7EE` (`1 px`) | `rgba(255,255,255,0.08)` | `#64748B` (`1.5 px`) | Group card frames & row dividers; crisp border priority over muddy heavy shadows. |
| `border.input` | `#CBD5E1` (`1 px`) | `rgba(255,255,255,0.34)` | `#94A3B8` (`1.5 px`) | Toggle off-tracks, inputs, outline pills. |
| `text.primary` | `#111827` (`17.7:1`) | `#F8FAFC` (`17.3:1`) | `#FFFFFF` (`19.7:1`) | Screen titles, merchant/brand names, active values (`tabular-nums`). |
| `text.secondary` | `#525B6B` (`6.88:1` AA) | `#A3B1C6` (`8.34:1`) | `#DCE3EC` (`13.2:1`) | Descriptions, subtitles, section headers (`NOTIFICĂRI`, `GENERAL`, `SUPORT`). **Ban `#9CA3AF` for body.** |
| `text.muted` | `#636C7C` (`5.21:1` AA) | `#8A99AF` (`6.26:1`) | `#B8C4D4` (`>= 9.8:1`) | Timestamps (`acum`, `Ieri`), inactive dock labels (`#FFFFFF @ 92%–100%` over deepened dock `#9428AA -> #A82291` `>= 4.5:1`), minor dims. |
| `accent.coral` | `#DF2349` fill | `#E11D48` fill | `#E11D48` | `-15%`, `#1 în trend`, `● LIVE ACUM`, unread notification dot (`#FFFFFF` ink `4.65:1` AA). |
| `accent.gold` / `silver` / `bronze` | `#F5C542` / `#A8B0BC` / `#CD853F` | `#FBBF24` / `#CBD5E1` / `#F59E6C` | `#FDE047` / `#F1F5F9` / `#FDBA74` | `#1/#2/#3` Leaderboard badges (`#111827` dark ink on Gold/Silver `>= 8.0:1`). |
| `status.positive` / `negative` | `#22C55E` / `#EF4444` | `#22C55E` / `#EF4444` | `#4ADE80` / `#F87171` | Tab `Pe scenă` numberless vote bar (`2 px #FFFFFF` center notch) + QR valid green. |
| `surface.whiteIsland` | `#FFFFFF` + `#000000` | `#FFFFFF` + `#000000` | `#FFFFFF` + `#000000` | **EXCLUSIVELY Tab `Mâncare` QR Pickup Pass** (`21.0:1`, never inverted in any mode). |

### Typography, Comma-Below Diacritics, Radii & Reach Map
- **Font Pair:** **Plus Jakarta Sans** (`700`/`600` `.ttf` via `expo-font`) for editorial titles (`30–32 pt`, e.g. `Mâncare`, `Pe scenă`, `Clasament`, `Colaborări`, `Hartă`, `Template-uri`, `Setări`, `Notificări`) + **Inter** (`400`/`500`/`600`/`700` with `fontVariant: ['tabular-nums']` on lei/€, counts, timestamps, ranks, `#408`). Lock `lineHeight >= 1.33x` and Android `includeFontPadding: false` so Romanian diacritics never clip (`10 pt` Tab `13 pt` LH -> `12 pt` caption `16 pt` LH -> `14–15 pt` body `20–22 pt` LH -> `18 pt` H2 `24 pt` LH -> `28–32 pt` H1 `36–38 pt` LH).
- **Mandatory Comma-Below Unicode:** Use ONLY `Ș` (`U+0218`), `ș` (`U+0219`), `Ț` (`U+021A`), `ț` (`U+021B`), `ă`, `â`, `î` (always **`Urmează:`**, never `Urmeaza:`). Legacy Turkish cedillas (`U+015E`, `U+015F`, `U+0162`, `U+0163`) are **banned**.
- **Shape Grammar:** `9999 pt` full circles strictly for human avatars (`@handle`, `IO`/`AM`), search/filter pills, `#` rank circles, and floating action pills; `16–24 pt` rounded cards (`r=24` `#4A2552` hero tiles & `r=28` floating bottom dock pill); `10–14 pt` squircles for POI pins, brand plates, and menu thumbs.
- **Hoober Reach & Hitboxes:** Bottom `0–35%` = Floating Gradient Dock (`68 pt` above `bottomInset`) & primary card CTAs; Top `65–100%` = Editorial Title + `42×42 pt` `Setări` & `Notificări` rounded-square buttons (`#F4F3F8`, `48×48` hitSlop).

---

## Block 2: Global Header Chrome, Page 10 `Setări`, Page 11 `Notificări`, Springs & Epilepsy Limits

```text
GLOBAL HEADER ROW (Pages 1-7, 9)        PAGE 10: SETĂRI MODAL (app/settings.tsx)
+-----------------------------------+   +----------------------------------------+
| [Page Title 30pt Bold]  [⚙] [🔔●]|   | Setări                             [X] |
+-----------------------------------+   | +------------------------------------+ |
                                        | | (IO) Nume utilizator      [Editează] | | <- #4A2552 Hero Card
PAGE 11: NOTIFICĂRI (notifications.tsx) | |      @tag                            | |
+-----------------------------------+   | +------------------------------------+ |
| Notificări                    [X] |   | NOTIFICĂRI                             |
| [Toate] [Scene] [Colaborări][Mânc]|   |  [🎙] Program scene și concerte   (●) | | <- Filtered by
| AZI               Marchează citite|   |  [🤝] Colaborări noi              (●) | |    ENABLED_TIERS!
| +-------------------------------+ |   |  [🍴] Oferte mâncare              (○) | |
| | [🎙] Urmează ALBERT NBN   acum|●|   | GENERAL                                |
| |      Main Stage · 15m         | |   |  [🌐] Limbă                 Română >  | | <- + Temă: Luminos/
| | [🤝] Colaborare Coca-Cola   1h|●|   |  [📍] Locația mea pe hartă        (●) | |    Nocturn/Soare
| | [📊] Locul 3 TikTok         2h| |   |  [🔓] Cont public                 (○) | | <- Privacy/GDPR!
| +-------------------------------+ |   | SUPORT                                 |
| MAI DEVREME                       |   |  [?] Ajutor și suport             >   | |
| | [🍴] McDonald's -15%      Ieri| |   |  [🛡] Termeni și confidențialitate>   | |
| | [🎥] Clip >10K viz.       Ieri| |   | [      [->] Deconectare            ] | | <- Soft #FEE2E2 pill
| +-------------------------------+ |   |          Versiunea 1.0.0               | | <- 5-tap Demo Walk
| [⚙ Gestionează notificările   > ] |   +----------------------------------------+    Simulator trigger!
+-----------------------------------+
```
*(In **Page 10 `Setări`**, `Locația mea pe hartă` defaults **OFF** per GDPR Art. 25 until opted in, and turning it OFF revokes RLS `user_live_locations` visibility from friends on `Hartă` immediately; **GDPR Art. 17** account deletion (`DELETE /functions/v1/delete-account`) sits clearly inside `Termeni și confidențialitate / Datele mele` alongside `Deconectare`. Unfinished tiers are hidden from both `Setări` toggles and `Notificări` filter chips via `ENABLED_TIERS`, and `Notificări` auto-hides its category chip strip whenever `ENABLED_TIERS` leaves `<= 1` category at `N = 1`.)*

### Verified Reanimated v4 `withSpring` Presets (Bind `ReduceMotion.System`)
| Preset | `mass` | `stiffness` | `damping` | Overshoot / Settle | Bound Interaction |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `sheet.present` | `1` | `380` | `31.2` | `1.51%` / `322 ms` | Export, Menu/Deal Details, `Setări`, `Notificări` modals |
| `sheet.dismiss` | `1` | `450` | `38.0` | `0.18%` / `240 ms` | Crisp sheet dismissal |
| `card.press` | `1` | `500` | `35.0` | `1.93%` / `287 ms` | `#4A2552` SKU cards, Deal CTAs, Filter pills (`1.0 -> 0.97 -> 1.0`) |
| `tab.indicator` | `1` | `420` | `32.0` | `1.97%` / `314 ms` | Floating white icon pill glide across dock |
| `shutter.capture` | `1` | `520` | `36.0` | `1.76%` / `279 ms` | Record ring -> `28×28` Stop square morph |
| `effects.default` | `1` | `800` | `56.6` | `0.00%` / `236 ms` | Color fills, notification dot clear, vote bar glide |

### Cross-Platform `expo-haptics` & Photosensitive Epilepsy Limits (`ITU-R BT.1702-3`)
- Fire on `onPressIn` (`selectionAsync`/`Impact` iOS, `performAndroidHapticsAsync` Android; remember iOS mutes haptics while VisionCamera records — always pair with visual HUD state).
- **Hard Flash Clamp:** Never exceed **`2.5 Hz`** (`<= 0.5 Hz` in **Lumină Blândă / Gentle Glow**); full-screen lightshow mosaics MUST NEVER flash saturated reds (`#FF0000`, `#DC2626`, `#EF4444`); skeletons pulse gently (`#F4F3F8 -> #ECEAF2`, `1,400 ms`).

---

## Block 3: Exhaustive Global State Matrix

| Global State | Visual Surface Treatment | Connectivity / OS Fallback | Bilingual Copy (`RO` / `EN`) |
| :--- | :--- | :--- | :--- |
| **Plum Editorial Light (Default)** | `#FFFFFF` canvas, `#4A2552` hero cards, `#9428AA -> #A82291` floating dock. | Default across Pages 1–11. | `Temă: Plum Editorial` / `Plum Editorial Light` |
| **Night OLED / Beach Sunlight** | Switchable in `Setări -> GENERAL`: `#090B0E` Night OR `#000000` Low-APL HBM (`1,200–1,800 nits`). | Android solar hysteresis + iOS manual pill. | `Mod Nocturn` / `Mod Soare` |
| **Loading (Hydration)** | Exact card-matched muted rectangles (`#F4F3F8` Light / `#12161D` Night, `1,400 ms`). | Instant SQLite/MMKV snapshot mount. | *(Silent skeleton — zero spinner lockups)* |
| **Empty / Offline** | Crisp centered `#FFFFFF`/`#F4F3F8` card + vector icon + 1-tap retry CTA. | Offline SQLite catalog, QR pass, map `.pmtiles`, & `5m` queued votes. | `Semnal slab — salvat local.` / `Weak signal — saved offline.` |
| **Hidden Tiers (`ENABLED_TIERS`)** | Floating dock, `Setări` toggles & `Notificări` pills suppress disabled tiers cleanly. | Deep-link entry guard redirects cleanly. | *(Zero `"În curând / Coming Soon"` stubs)* |
| **Guest / JIT Unlinked** | Full Guest browsing of `Acasă` & `Pe scenă`; action opens `240 pt` JIT Ticket/DOB Sheet. | Never blocks app launch behind ticket login wall. | `Asociază biletul acum` / `Link ticket to continue` |

---

## Block 4: Eleven Anti-AI-Slop & Expo SDK 58 Guardrails (`DO / DO NOT`)

| # | Mandatory `DO` | Hard `DO NOT` Rejection |
| :--- | :--- | :--- |
| **1** | **DO** use `#FFFFFF` / `#F4F3F8` editorial light surfaces paired with `#4A2552` plum / `#252A4A` navy containers & `#3B1945` Page 8 feed. | **DO NOT** paint flat grey unstyled boxes, rainbow gradients behind text, or drop dark-only readability regressions. |
| **2** | **DO** lock ONE styling system: typed **`StyleSheet.create` backed by `packages/shared/theme/tokens`** + `expo-linear-gradient`. | **DO NOT** hardcode raw hex strings in components or mix `NativeWind`, inline `style={{}}`, and `StyleSheet`. |
| **3** | **DO** pair `#FFFFFF` text on `#4A2552`/`#252A4A`/Orchid gradient/Coral `#DF2349`, and `#8C2398` (`6.45:1`) on `#FFFFFF`/`#F4E6F8`. | **DO NOT** render pale orchid (`#C22DA6`) text directly on white (`4.4:1` borderline) or put `#FFFFFF` text on Gold `#F5C542`. |
| **4** | **DO** dynamically gate `Setări` rows & `Notificări` category chips by `ENABLED_TIERS` and gate `user_live_locations` RLS by `Locația mea pe hartă`. | **DO NOT** render toggles/notifications linking to hidden tabs, fake `"Am 18 ani"` checkboxes, or leak live location to strangers. |
| **5** | **DO** pair `#111827` / `#525B6B` / `#636C7C` text hierarchy and `tnum` numeric columns. | **DO NOT** leave helper copy in `#9CA3AF` or `#CBD5E1` on light surfaces (`< 4.5:1` FAIL). |
| **6** | **DO** import `SafeAreaView`/`useSafeAreaInsets` from `react-native-safe-area-context` and routing from `expo-router`. | **DO NOT** use deprecated `react-native` `SafeAreaView`, `@react-navigation/*`, or hardcoded bottom insets behind floating pill dock. |
| **7** | **DO** use `@shopify/flash-list` v2 (`getItemType`, `useLayoutState`, omit `estimatedItemSize`) + `expo-image` (`recyclingKey`). | **DO NOT** use `.map()` inside `ScrollView`, `FlatList` for feeds/ranks, core `<Image>` in lists, or index keys. |
| **8** | **DO** use `Reanimated 4` UI worklets settling in `< 250 ms` (`ReduceMotion.System` bound). | **DO NOT** use removed Reanimated 3 APIs (`useAnimatedGestureHandler`) or slow blocking 3D spinners. |
| **9** | **DO** keep crisp monochrome vector icons (`20–22 pt`) + clean editorial headers. | **DO NOT** sprinkle decorative `🔥🚀✨` emojis inside titles/tabs or muddy translucent blurs behind scrolling copy. |
| **10** | **DO** write natural Romanian (`Ș/ș/Ț/ț`, **`Urmează:`**, comma-below!) & concise English matching active `RO | EN`. | **DO NOT** emit Turkish cedillas (`U+015E`..`U+0163`), `Urmeaza:` typo, robotic AI slop, or mixed-language UI. |
| **11** | **DO** lock `tsserver` to `2048 MB`, bundle `expo-linear-gradient` + `expo-image-picker` + `expo-sharing` + `expo-file-system` in H2 EAS Build, and test on physical phones. | **DO NOT** run Android Emulators/Docker on 16 GB laptops, put API keys in `EXPO_PUBLIC_*`, or write code pre-Dec 12. |

---

## Block 5: External Verification Gate ("Definition of Done")
1. Run `npx tsc --noEmit` (zero `any`), lint check for raw hex strings outside `tokens`, and Unicode check verifying **0** cedillas (`\u015E\u015F\u0162\u0163`) and **0** `EXPO_PUBLIC_.*KEY` leaks.
2. Verify Page 10 `Setări` & Page 11 `Notificări` on `360 dp` Android + `375/390 pt` iOS at `1.0x`/`1.15x` font scale in `Plum Editorial Light`, `Night OLED`, `Mod Soare`, `RO`, and `EN`, confirming disabled tiers never appear and `Locația mea pe hartă` toggles RLS immediately.
