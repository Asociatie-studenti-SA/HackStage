---
name: 02-festival-food-and-qr-pickup
description: Enforces StageBuddy Tab Mancare (Page 1 search, cuisine pills, Oferte in festival vendor containers, 2-col #4A2552 -15% promo SKU cards + sticky 1-order=1-vendor checkout, Legea 61/1991 & 42/2024 18+ alcohol/energy lock, Legea 317/2024 dual-pay checkout, White Island 45x45 Ed25519 QR, and vendor-scan KDS).
compatibility: Expo SDK 58 (RN 0.88), react-native-vision-camera v5, expo-brightness, FlashList v2, Stripe Test / Wristband Ledger
metadata:
  owner: stagebuddy-hackstage-2026
  version: "2.0"
  master-dependency: 00-master-ui-tokens-and-anti-slop
---

# Skill 02 — Tab `Mâncare` Promo Grid, `18+` Lock, Dual Pay & `< 1s` White Island QR

> Inherit Plum Editorial Light + Night/Sunlight surfaces, typography, springs, and Anti-Slop rules from `.agents/skills/00-master-ui-tokens-and-anti-slop/SKILL.md`. Pair with `05-rating-and-live-sentiment` for `+1h`/`+6h` food safety UX. Zero `.ts`/`.tsx`/`.sql` source code before **Dec 12, 2026**.

---

## Block 1: Locked `Mâncare` Page-1 Tokens, Dual-Pay Sheet & Optical QR Math

| Token / Parameter | Plum Editorial Light (DEFAULT) | Beach-Sunlight HBM / Night OLED | Strict Component Binding & Regulatory Basis |
| :--- | :--- | :--- | :--- |
| `food.skuTile` | `#4A2552` (`r=18`, `#FFF` ink) | `#240F2D` / `#12161D` (`1.5 px`) | Page 1 2-column dish promo card inside `#FFFFFF` (`border #E6E7EE`) vendor block. |
| `food.discountPill` | `#DF2349` (`#FFFFFF` ink `4.65:1`) | `#E11D48` (`4.70:1`) | `-15%` / `-10%` top-left promo pill (`<= 1` discount pill on tile). |
| `food.addBtn` | `#C22DA6` -> `#9428AA` circle (`38 pt`, `44×44` hit) | Same gradient (`#FFF` `+`) | Quick-add SKU button (`1 order = 1 vendor` check on tap). |
| `legal.lock18` | `#FDF2F4` pill + `55%` dimmed tile, `#BE123C` badge | `#FDA4AF` on `#330E16` | **Legea 61/1991 & 42/2024**: pre-locks **BOTH alcohol AND energy drinks** (plus combos) for `< 18` & unverified Guests at menu render; **Legea 141/2025** transmits `11%` vs `21%` VAT per SKU. |
| `status.surge` (`35m+`) | `#DF2349` pill on `#FFF` vendor meta | `#FDA4AF` on `#330E16` | Reveals 3-stall `< 8m` Load-Shedding strip cleanly above stalled vendors (`max 2` pills on card). |
| `qr.whiteIsland` | `#000000` vector QR on `#FFFFFF` (`21.0:1`) | **Locked `#000` on `#FFF`** | Uninverted `45×45` QR Version 7 (**ECC M `15%` = `118 B`: `64 B` Ed25519 + `54 B` payload**), `>= 24 pt` & `>= 4.0` mod quiet zone, `0.5 pt`-snapped modules. |
| `qr.windowBadge` | `#090B0E` on `#FACC15` (`12.87:1`) | `#090B0E` on `#FACC15` | Deterministic `lane_id` badge (`Ridicare Ghișeul A` / `Pickup at Window A`). |

### `expo-brightness` & Device Optical Sizing Rules
- On White Island QR Pass mount: **read and cache numeric brightness -> `setBrightnessAsync(1.0)`**; on close/blur, **explicitly pass cached numeric float back** (never depend solely on Android's buggy `restoreSystemBrightnessAsync`).
- `sw - 32 pt` White Island guarantees `>= 270×270 pt` (`6.0–7.5 pt` snapped modules, `42–56 cm` scan range), `10 pt` Hour Color Bar, `48 pt tnum` **`#408`**, `15s` offline TOTP ring, and uppercase First Name.

---

## Block 2: ASCII Screen Anatomy — Page 1 Promo Grid, Dual-Pay Sheet, White Island QR & Vendor KDS

```text
PAGE 1: MÂNCARE DISCOVERY (#FFFFFF)       5B: CHECKOUT SHEET (Plum Editorial / #FFF)
+-----------------------------------+     +----------------------------------------+
| Mâncare                   [⚙][🔔●]|     |               [ ====== ]               |
| [ 🔍 Caută restaurant sau prep.  ]|     | Finalizare · Nibiru / McDonald's   [X] |
| [% Oferte][Chinezesc][Trad.][Veg.]|     | 1 stand · Zona A · Ridicare 21:55–22:05|
| Oferte în festival        Vezi >  |     | [ Card bancar | *Brățară Cashless* ]   |
| +-------------------------------+ |     | +------------------------------------+ |
| |[LOGO] McDonald's       Meniu >| |     | | Sold: 245,50 RON  [Taxă 0,00 RON]  | |
| |       ★ 4,6 · 20–25m · Zona A | |     | +------------------------------------+ |
| | +------------+ +------------+ | |     | (i) Blocare temporară · Anulare auto   |
| | |[-15%]      | |[-15%]      | | |     |     0 RON dacă standul refuză în 180s  |
| | |   [🍔]     | |   [🍔]     | | |     | Tipărește bon fiscal       [ OFF ]    | <- Legea 317/2024
| | | Big Mac    | | Cheeseburg.| | |     | [ PLĂTEȘTE 65,00 RON (#9428AA->#C22)] |
| | |35 lei 41(+) | |30 lei 35(+)| | |     +----------------------------------------+
| | +------------+ +------------+ | |
| +-------------------------------+ |     5D: VENDOR KDS (app/vendor-scan.tsx)
| (Minor <18 sees🔒 on Alc/Energy!) |     +----------------------------------------+
| [  (2) McDonald's · 65 lei   >  ] |     | [Lanternă 56pt]         [Manual #408]  |
+-----------------------------------+     | GREEN (#4ADE80): #408 ANDREI · GHIȘEU A|
 | [ (🤝)(📊)(📍)(🏠)[(🍴)](🎙) ] |        | AMBER (#FBBF24): /!\ VERIFICĂ BRĂȚARA |
                                          | 18+ /!\ (BLOCKS AUTO-DISMISS!)         |
5C: WHITE ISLAND QR PASS (< 1s)           | RED (#DC2626 static): RIDICAT DEJA     |
+-----------------------------------+     +----------------------------------------+
| [Luminozitate: 100%]          [X] |
| +===============================+ |
| |=== ANIMATED HOUR COLOR BAR ===| |     SURGE LOAD SHEDDING (Shows ONLY if >=35m):
| |  #408     [Ridicare Ghișeul A]| |     +--------------+ +---------------+
| |  [### 45x45 Base45 Ed25519 #] | |     | [<8m] [60m]  | | [<8m] [95m]   | -> Manual peek
| |  (o) Refresh 12s · Offline OK | |     | Nibiru Tacos | | Sea Gyros   > |    carousel
| |  ANDREI · Big Mac, Cheeseburg.| |     +--------------+ +---------------+
| +===============================+ |
+-----------------------------------+
```

---

## Block 3: Exhaustive 6-State Matrix

| State | Visual & Hardware Trigger | Motion / Haptic | Bilingual Copy (`RO` / `EN`) |
| :--- | :--- | :--- | :--- |
| **1. Discovery / Promos (Page 1)** | White vendor blocks + `#4A2552` 2-col `-15%` SKU grid (`% Oferte`, `Chinezesc`, `Tradițional`, `Vegan`). | `card.press` on `+` (`0.94 -> 1.0`, `140 ms`). | `Oferte în festival` / `Festival deals` |
| **2. Checkout Hold (`180s`)** | Summary -> `[Card | Brățară]` (`Taxă 0,00 RON`) -> `180s` Kitchen Countdown. | `sheet.present` -> `220 ms` 2D ring check (`Success`). | `Aștept confirmarea · 02:45` / `Waiting for kitchen · 02:45` |
| **3. Empty / Auto-Void (`180s`)** | Timeout/reject releases hold cleanly (`0,00 RON`) + shows 3 `< 8m` Load-Shedding stalls. | `notificationAsync(Warning)`. | `Blocare anulată · 0,00 RON` / `Hold released · 0,00 RON` |
| **4. White Island QR Active** | Pure `#FFFFFF` island, cached brightness -> `1.0`, `15s` offline TOTP ring. | `impactAsync(Medium)`; cached float restore on close. | `Ridicare Ghișeul A · #408` / `Pickup at Window A · #408` |
| **5. Multi-Vendor Block / Offline** | Tapping `+` at `Wok Express` while `McDonald's` is in cart asks cleanly to switch; QR verifies offline. | `selectionAsync` (`180 ms`). | `Începi comandă nouă la Wok Express?` / `Start new order at Wok Express?` |
| **6. Minor `<18` / KDS Amber-Red** | `<18` & unverified Guests lock Alcohol + Energy drinks at menu; KDS Amber `18+` blocks auto-dismiss. | `Error` (`±4 pt` shake) / Vendor dual beep + static flood. | `VERIFICĂ BRĂȚARA 18+` / `CHECK 18+ WRISTBAND` |

---

## Block 4: Binary `DO / DO NOT` Expo SDK 58 Guardrails

| DO (Mandatory Standard) | DO NOT (Hard Rejection) |
| :--- | :--- |
| **DO** render Page 1 (`Caută`, filter chips, vendor meta `★ · min · Zona`, 2-col `#4A2552` `-15%` SKU grid + sticky `1 order = 1 vendor` cart bar) and surface `< 8m` Load Shedding under `>= 35m` stalls. | **DO NOT** merge carts across vendors, clutter dish tiles with multiple badges/stars, or auto-advance Load Shedding carousels. |
| **DO** lock **BOTH alcohol AND energy drinks** (`is_alcohol`, `is_energy_drink`, combos) for `< 18` & Guest profiles at menu render (**Legea 61/1991 & 42/2024** + `11%/21%` dual VAT). | **DO NOT** defer `< 18` locking until checkout or omit energy drinks from minor restrictions. |
| **DO** keep Checkout Sheet top-to-bottom (`Summary -> Rail -> Sold + 0 RON -> 180s notice -> Legea 317/2024 toggle OFF -> Single CTA`). | **DO NOT** invert buttons above card graphics, hide wristband balance behind extra taps, or play slow 3D checkmarks. |
| **DO** lock `vendor-scan.tsx` to `VisionCamera` `['qr-code']` only, `'preview'` res, focus `isActive`, `1,200 ms` lock, `56 pt` torch, manual `#408`, and static non-strobing KDS floods. | **DO NOT** pass `['all-formats']`, use ECC H, invert `#FFFFFF` QR island, skip cached brightness restore, or auto-dismiss Amber `18+`. |

---

## Block 5: External Verification Gate ("Definition of Done")
1. Confirm `360 dp` renders Page 1 2-col `#4A2552` promo cards (`35 lei` / `41 lei`, `15–20 min`), Checkout Rail Switcher, and all 3 KDS states cleanly with `0` cedillas (`\u015E\u015F\u0162\u0163`).
2. Test White Island QR on physical iPhone + Android outdoors: verify `>= 24 pt` & `>= 4.0`-mod quiet zone, `1.0` brightness jump & float restore, offline Ed25519 `< 1s` scan, and non-dismissible Amber `18+` vendor gate.
