# 00 — Master System & Product Architecture (`StageBuddy` — HACKSTAGE 2026)

> **STRICT HACKATHON COMPLIANCE NOTICE:** This document is a **zero-code System & Product Architecture Blueprint**. No executable application source code (`.ts`, `.tsx`, `.py`) is included. All implementation begins only after the official **HACKSTAGE 2026** 24-hour clock starts on **December 12, 2026** in Bucharest.

---

## 1. Product Identity, App Naming & Core Premise

### Final Locked App Name: **`StageBuddy`** (`stagebuddy://` deep-link scheme)
- **Why `StageBuddy` works:** Friendly, instant companion identity in both **Romanian and English** (`RO | EN` bilingual UI), positioning the app as the fan's trusted festival buddy across videos, live map exploration, stage lightshows, food pickup, and creator brand deals.
- *(Previously considered candidates during brainstorming: `STAGEPULSE`, `VIBECHECK`, `FRONTROW`, `DROPMAP`, `ENCORE` — superseded by `StageBuddy`.)*

### Target Ecosystem & Grounded Problem Fit
Built specifically for the **Global Records Group, NIBIRU Resort, Beach, Please! Festival, Selly Media Network, and WBT** ecosystem (210,000 sqm Costinești venue at `43.952°N, 28.638°E`, 50,000–150,000 concurrent attendees, severe main-stage cellular congestion, ANSVSA/ANPC food-safety & queue bottlenecks, and manual WBT creator/UGC workflows).

---

## 2. Official HACKSTAGE 2026 Rules & 1-by-1 Client-Value Tiered Build Roadmap

### A. Official HACKSTAGE 2026 Competition Rules & Zero-Violation Guardrails
| Official Rule | Exact Competition Constraint | StageBuddy Safeguard & Orchestrator Watchdog (`Laptop 4`) |
| :--- | :--- | :--- |
| **Rule 1: `"One team, one challenge, one idea"`** | Must pitch **one cohesive product** in **one chosen track** (no multi-app frankenstein bundles scoring `5.60/10`). | Registered under **Content & Production (Official Jackpot)**. Unfinished lower tiers are **100% hidden (`ENABLED_TIERS`)**—every unlocked tier operates cleanly inside one ticketed festival fan loop. |
| **Rule 2: Zero Pre-Written Code (`24h` On-Site Only)** | Ideas, research, architecture `.md`, designs, and skills allowed pre-event; **ALL source code written strictly during the 24h Dec 12–13 sprint**. | `0` `.ts/.tsx/.py/.js/.jsx/.sql` files allowed in `d:\Hackstage` before Dec 12 kickoff. Laptop 4 creates a fresh timestamped commit log at Minute 0. |
| **Rule 3: AI as Core Prototype Pillar** | Prototype must demonstrate real, meaningful AI execution (not static forms). | Satisfied immediately at **Tier 1 alone**: `Agent 1` (6h `.md` Trend Playbook) + `Agent 2` (`Gemini 3 Flash` + `TransNetV2` + `beat_this`/`ACRCloud` + `GCC-PHAT`). |
| **Rule 4: Team Eligibility (`2–6` Devs, `16+`)** | `2–6` members aged `16+` (parental consent if `< 18`). | 4-member (`3 Builders + 1 Orchestrator`) roster verified at HALO Events check-in. |
| **Rule 5: Working Prototype & Live Stage Demo** | Downloadable, working demo on real hardware (no Figma-only decks). | Signed Android `.apk` QR (`1–2 min` install) + physical demo phones on a dedicated 5G hotspot (never HALO venue Wi-Fi alone). |
| **Rule 6: IP, Clean Licensing & 12-Month Window** | Team keeps `100%` code IP; Global Records Group holds a **12-month priority partnership window**. | Use strictly MIT/Apache-2.0 libs & rights-cleared stems/B-roll; zero CapCut TOS scraping, zero pirated tracks. |
| **Rule 7: Hard Clock & Submission Freeze** | Strict 24h finish (`Dec 12–13`); verify acceptance email timestamp for exact freeze cutoff. | **Hour-20 Feature Freeze:** Lock `ENABLED_TIERS` to verified `> 7.0/10` tiers only; upload repo + APK + backup screen-recording **60 min early (`T-60m`)**. |

### B. Client-Value Tier List (`Tier 1 -> Tier 6` Strict 1-by-1 Sequence + Hide Unfinished Tabs)
Instead of building 6 half-finished screens in parallel, the **3 Builder Laptops swarm one Tier at a time** in the exact client-value order below. **Rule:** A tier unlocks in `ENABLED_TIERS` **ONLY** after passing Orchestrator Laptop 4's fresh-reset `1–10` Critic + 3-Judge Gate (`> 7.0/10`). **Unfinished tiers are hidden completely from UI & navigation (`0` `"Coming Soon"` stubs).**

| Tier | Tab / Feature (Exact Priority Order) | Target Window | Shippable Cut-Line (`> 7.0/10` Definition of Done) | Backward-Only Dependency & Hidden-Tab Behavior |
| :---: | :--- | :---: | :--- | :--- |
| **Tier 1** *(Core Must-Ship)* | **Tab `Acasă`: Official Jackpot Feature + Global Modals (`Setări`, `Notificări`)** *(Page 8 `Feed`, Page 9 `Creează clip` / `Template-uri`, 6h `.md` Playbook, `3s` Hook Loop, Sequential Multi-Post, WBT Swipe Deck, Page 10 `Setări`, Page 11 `Notificări`)* | **H0–H10** | Single EAS Cloud Dev Build compiled at **H2** (bundling all native SDKs incl. `expo-linear-gradient` & `expo-image-picker`); `Feed` + `Template-uri` (`Generează clip` / `Încarcă clip`) -> Modal NVENC/`Shotstack` edit (`< 25s`) -> `3s` preview & `Switch Vibe` -> In-App Feed (`Likes/Comments/Saves`) + TikTok/IG/FB share + WBT Swipe + `Setări`/`Notificări`. | **Zero forward dependencies:** `campaign_id` defaults `null` when Tier 6 is hidden; when `N = 1`, **bottom nav bar hides completely**; `Setări` & `Notificări` hide toggles/chips whose `required_tier` is not in `ENABLED_TIERS`. |
| **Tier 2** | **Tab `Hartă`: Bump Live Map, Friend Pins, Walking `Traseu` & Fog of War** *(Pages 5–7: Friends modal `app/friends.tsx`, light Costinești `.pmtiles`, `2048×1536` WebP, `420×320` Skia Mist, Z-5 Safety Pins Above Fog, `AM`/`IO` pins, dotted `Traseu`, Bump Edge-Zoom + Terra Draw Studio + Indoor Demo Walk Simulator)* | **H10–H13.5** | Terra Draw polygon published -> mobile MapLibre `TextureView` renders fogged Costinești + Medical/WC/Apă/Exit Z-5 pins + accepted `AM`/`IO` friend pins + offline `venue_walk_edges` Dijkstra dotted `Traseu` (`350 m · 4 min`) + **Indoor Walk Simulator** (5-tap `Versiunea 1.0.0` in `Setări`) & Share Card. | Depends on **Core Only (`Auth/PostGIS`)**; Friend pins enforce `user_settings.share_location_on_map === true` + accepted friendship RLS. Unlocks 2-tab floating pill dock (`Hartă \| Acasă`). |
| **Tier 3** | **Tab `Scenă` (`Pe scenă`): Artist Hero, Top Songs, `Transmisiune live` & Lightshow** *(Page 2: `#4A2552` `LIVE ACUM` hero, `Trap`/`Română`/`Light show`/`Clear 20°C` chips, numberless bar, `Cele mai ascultate piese`, `2 camere` live stream, `Urmează:`, `CANCELED` Relief, `< 50 ms` Sync)* | **H13.5–H16.5** | Offline `3.54 MB` catalog + `ALARO-4` weather strip, ticket-locked Redis Lua numberless bar (`>= 25` quorum + `PRIVATE_FOH_PULSE`), `2 camere` (`Camera scenă` / `Camera public`) `expo-video` HLS/MP4 + Realtime viewers, standalone `CANCELED` relief (`ticket_refund_requests`), and `4+` phone `<= 2.5 Hz` sync. | Points strictly backward: `CANCELED` relief routes to **Tier 2 `Hartă`** (`ENABLED_TIERS.includes(2)`) & logs standalone refund RPC without needing Tier 5 (`checks ENABLED_TIERS.includes(5)` before wallet credit). Unlocks 3-tab dock (`Hartă \| Acasă \| Scenă`). |
| **Tier 4** | **Tab `Clasament`: Multi-Platform Top-3 Cards + 10-Board Drill-Down** *(Page 3: `Azi \| Săptămâna \| Total` switcher, `#4A2552` Top-3 Platform Cards for `Instagram`, `TikTok`, `YouTube`, `StageBuddy`, `Facebook`, `Exploratori Hartă`, `Vizualizări \| Aprecieri` drill-down)* | **H16.5–H18** | `Azi \| Săptămâna \| Total` + `#4A2552` stacked Top-3 cards (Gold/Silver/Bronze circles) -> `>` expands `FlashList v2` `27×48 pt` full board + sticky `Top X%` footer, seeded snapshots + live Tier 1/YT Data API v3 updates + Top-3 milestone alerts -> `Notificări`. | Points strictly backward: Clip thumbs launch **Tier 1 `Acasă`**; Explorer board reflects **Tier 2 `Hartă`**. Unlocks 4-tab dock (`Clasament \| Hartă \| Acasă \| Scenă`). |
| **Tier 5** | **Tab `Mâncare`: Promo Food Grid, `< 1s` QR Pickup & Safety** *(Page 1: Search, `% Oferte \| Chinezesc \| Tradițional \| Vegan`, `Oferte în festival`, vendor headers, 2-col `#4A2552` `-15%` SKU cards + `+` quick-add; Core MVP `H18–H19.5`: `1 order = 1 vendor`, Card/Wristband, `18+` Alcohol+Energy Lock, `118 B` QR, `vendor-scan.tsx`; `+10s` QStash/Outbreak if `H19.5` clears)* | **H18–H20** | Page 1 `#4A2552` promo SKU grid + sticky `1 order = 1 vendor` cart + Stripe Test/QR Wristband + `Legea 42/2024` minor lock + `< 1s` offline Ed25519 QR scan + KDS Amber `18+` gate (`+1h`/`+6h` Safety AI activates only if verified `< H20`). | Points strictly backward: Stage 3 Medical CTA jumps to **Tier 2 `Hartă`**. Unlocks 5-tab dock (`Clasament \| Hartă \| Acasă \| Mâncare \| Scenă`). |
| **Tier 6** | **Tab `Colaborări`: Creator Deals, Bio-Code & Ad-Law Escrow** *(Page 4: `Toate \| TikTok \| Instagram \| YouTube`, white offer cards `până la 20 € / 10K vizualizări`, `CERINȚE`, `Salvează` / `Vezi detalii`, `306 px` `Aplică și filmează →`, `< 500 ms` YT Bio-Code, 3-Tier Ranker, DSA `18+` RLS)* | **H20 Stretch** *(Only if T5 `> 7.0` early)* | Coca-Cola/Fanta/BT/eMAG/Lidl/Ursus 3-tier cards, persistent `saved_brand_campaigns`, `< 500 ms` YT `forHandle` Bio-Code, DSA `age_tier` + RLS alcohol hide, `stagebuddy://create?campaign_id=...` pre-locking `#publicitate`. | Points strictly backward: `"Aplică și filmează →"` opens **Tier 1 `Acasă`**. Unlocks full **6-tab floating dock** (`Colaborări \| Clasament \| Hartă \| Acasă \| Mâncare \| Scenă`). |

> **Adaptive Navigation & Single-Binary Rule (`Hour 2` vs `Hour 20`):** Lock ALL native libraries + pre-agreed pure-JS helpers in the **single Hour-2 EAS Cloud Dev Build** (`USD 19` EAS Starter priority queue strongly advised so zero retry delays slip past H3): `expo-dev-client`, `expo-updates`, `expo-router`, `expo-font`, `expo-image`, `expo-video`, `expo-audio`, `expo-image-manipulator`, `expo-image-picker`, `expo-linear-gradient`, `expo-sharing`, `expo-file-system`, `expo-clipboard`, `expo-sqlite`, `expo-secure-store`, `expo-location`, `expo-task-manager`, `expo-notifications`, `expo-brightness`, `expo-haptics`, `react-native-safe-area-context`, `react-native-reanimated`, `react-native-gesture-handler`, `@shopify/flash-list`, `@shopify/react-native-skia`, `react-native-vision-camera`, `react-native-compressor`, `react-native-torch-nitro`, `@maplibre/maplibre-react-native`, `react-native-mmkv`, `@stripe/stripe-react-native`, `react-native-svg`, `react-native-view-shot`, plus JS libs (`base45`, `@noble/ed25519`, `@turf/boolean-point-in-polygon`, `tus-js-client`). Pre-wire all 6 tab slots in `app/(tabs)/_layout.tsx` at H0–H2 in exact **Mockup Visual Display Order** `[6: Colaborări, 4: Clasament, 2: Hartă, 1: Acasă, 5: Mâncare, 3: Scenă]` filtered via `href: ENABLED_TIERS.includes(k) ? undefined : null` (`ENABLED_TIERS: readonly number[]`), defaulting initial route to **`app/(tabs)/index.tsx` (`Acasă`)**, plus route/deep-link entry guards (`href: null` alone doesn't block deep-links). Similarly, global modals **`app/settings.tsx`** and **`app/notifications.tsx`** filter sections, category pills, and deep-links strictly against `ENABLED_TIERS`. At **Hour 20 (`Feature Freeze`)**, any tier without a `> 7.0/10` Orchestrator PASS stays **excluded from `ENABLED_TIERS`** and **Laptop 4 triggers the final standalone `eas build --profile preview` `.apk`**.

---

## 3. End-to-End System Architecture (C4 Container View)

```mermaid
flowchart TB
    subgraph Phone["Attendee & Vendor Downloadable App (Expo SDK 58 / RN 0.88)"]
        UI["Plum Editorial Light + Adaptive ENABLED_TIERS Dock (RO / EN)"]
        HW["Native Stack: VisionCamera v5, Compressor, Torch-Nitro, MapLibre v11, Skia, Reanimated 4, LinearGradient, ImagePicker"]
        Local["Offline Vault: expo-sqlite (Drizzle) + MMKV v4.3.2 + SecureStore"]
        UI --- HW
        UI --- Local
    end

    subgraph WebStudio["Organizer & Ops Web App (Next.js 16.5 on Vercel Hobby)"]
        MapStudio["MapLibre GL JS v6.20 + Terra Draw Studio"]
        OpsConsole["Artist Swipe Deck + Food Safety Red-Alert Console"]
    end

    subgraph EdgeData["Cloudflare Edge & Zero-Egress Storage"]
        R2["Cloudflare R2 (Edited MP4s, Human B-Roll Vault, PMTiles, Artist WebP Pack)"]
        CDN["Cloudflare CDN (s-maxage=2 Vote Poll, Weather JSON, Venue Bundles)"]
    end

    subgraph CoreBackend["Supabase Unified Backend (Postgres 15 + PostGIS)"]
        Auth["Supabase Auth + Ticket/DOB JWT Claims"]
        DB["Postgres + PostGIS (GiST Zones, Orders, Double-Entry Ledger, First-100 ACID)"]
        Storage["Supabase Storage (6 MB TUS Resumable Raw Video Uploads)"]
        Cron["pg_cron + pg_net (6h Trend Trigger & 15m Weather Trigger)"]
    end

    subgraph FastLayer["Upstash Serverless Layer"]
        Redis["Upstash Redis (Lua Live Vote Toggles + 10 ZSET Leaderboards)"]
        QStash["Upstash QStash (Exact +60m Food Safety Delayed Webhook)"]
    end

    subgraph AIWorker["Modal Serverless Python / L4 GPU Worker"]
        Agent1["Agent 1: 6h Top-1000 Scanner (YT v3 + Bright Data/Apify) -> trends_playbook.md"]
        Agent2["Agent 2: Sightengine + Gemini 3 Flash + ACRCloud/beat_this + FFmpeg NVENC / Shotstack"]
    end

    Phone -->|"TUS 6 MB chunks"| Storage
    Phone <-->|"SQL / RPC / Realtime"| CoreBackend
    Phone <-->|"Atomic Votes / Ranks"| Redis
    Phone <-->|"Offline Bundles / MP4s"| EdgeData
    WebStudio -->|"GeoJSON & Live Overrides"| CoreBackend
    CoreBackend -->|"pg_net 0 */6 * * *"| Agent1
    Storage -->|"Raw Clip Webhook"| Agent2
    Agent2 -->|"Clean 9:16 MP4 + Sidecar"| R2
    CoreBackend -->|"Redeemed QR +3600s"| QStash
    QStash -->|"Expo Push Service"| Phone
```

---

## 4. Tech Stack Selection & Plain-English Guide (`3 Builders + 1 Orchestrator` on 16 GB RAM)

Every single choice below reflects late-2026 platform realities (including **Expo Go's** SDK 53+ Android push removal and Sept 2026 iOS login lock, **FFmpegKit's** Jan 2025 retirement, **Notifee's** April 2026 read-only archival, **Firebase Spark's** Feb 2026 Cloud Storage removal, and **Trigger.dev's** Nov 2026 credential incident).

| Layer | Chosen Technology (2026 Version) | Plain-English Reason ("Why This One?") | Top Risk & Instant Fallback |
| :--- | :--- | :--- | :--- |
| **Downloadable Mobile App** | **React Native + Expo SDK 58** (`RN 0.88.1`, `React 19.3.0`, Expo Router) | Builds one TypeScript app that downloads straight onto Android (`.apk` QR link in 1–2 min—**primary live judge download path**) and pre-enrolled iPhones (TestFlight Internal / Ad-Hoc UDIDs registered 4+ days early). Shares TypeScript with Next.js & Edge Functions. | **EAS Free queue wait (1–3h):** Use `USD 19` EAS Starter priority queue, or 1 dev runs single-ABI local release build with Gradle `-Xmx2048m`. **iOS judge demo:** External TestFlight needs 24–48h review, so distribute live judge installs via Android `.apk` QR + pre-enrolled team iPhones. |
| **UI Styling & Lists** | **Typed `StyleSheet.create` + `packages/shared/theme/tokens`** + **Shopify FlashList v2** (`getItemType`, `useLayoutState`) + **expo-image** | Strictly locked single styling engine: zero Metro CSS RC crash risk on Expo SDK 58 / RN 0.88 (where NativeWind v5 stays RC) + synchronous New Arch list recycling (`0` `estimatedItemSize` props). | **Zero Mixed Styling:** Never mix `className`, raw inline hex, and `StyleSheet` (`AGENTS.md` hard lock). |
| **Offline Local Storage** | **expo-sqlite** (Drizzle) + **react-native-mmkv v4.3.2** + **expo-secure-store** | `MMKV` reads/writes hot Fog-of-War & UI state ~20x faster than AsyncStorage; `SQLite` holds offline artist profiles, queued GPS breadcrumbs & orders; `SecureStore` protects auth tokens & TOTP/signing keys. | **MMKV requires EAS Dev Build:** Compile 1 shared EAS Dev Build at Hour 2 (`expo-sqlite` works in both). |
| **Hardware Capture, QR & Torch** | **react-native-vision-camera v5.2.5** + **react-native-compressor v2.0.6** + **react-native-torch-nitro** | VisionCamera bundles offline ML Kit QR scanning into the APK (serving Tab 1, ticket linking, and Tab 5 **QR wristband tags** without needing native NFC plugins in the 24h build; `react-native-nfc-manager` deferred to Phase 2). `compressor` shrinks 4K clips on silicon; `torch-nitro` pulses the rear LED headlessly with camera closed. | **OEM Torch HAL lag / heat:** Auto-cap strobe at `<= 2.5 Hz` (`<= 3 Hz` statutory) and gracefully fall back to full-screen safe-hue synchronized mosaic via `expo-brightness`. |
| **Maps (Mobile + Web)** | **MapLibre RN v11.5.1** + **MapLibre GL JS v6.20** + **Terra Draw** + **PMTiles** | Zero per-user map fees (saves `USD 480/mo` vs. Mapbox at 150k attendees), identical styling between Web Studio & mobile app, and loads offline Costinești `.pmtiles` + local `.pbf` glyphs/sprites. | **MapLibre native link glitch in EAS:** Test in Hour-2 Dev Build; fallback is a georeferenced `React Native Skia` illustrated canvas (`2.45 MB`). |
| **Core Backend & DB** | **Supabase** (Postgres 15 + PostGIS, Auth, Storage TUS, `pg_cron`) | One cloud dashboard replaces 5 servers, wires in 1 CLI command (`eas integrations:supabase:connect`), checks VIP polygons natively with PostGIS, and resumes 6 MB video chunks over shaky festival 4G. | **Free tier 50 MB file / 200 Realtime limits:** Compress clips to `7.5–12.5 MB`, use `USD 25` Supabase Pro (`500 GB` files), and cap Demo WS at `<= 200` phones (CDN 2s poll in Prod). |
| **Fast State & Delayed Push** | **Upstash Redis** + **Upstash QStash** + **Expo Push Service** (`expo-notifications` SDK 58) | Redis handles 60k+ atomic vote toggles/sec & all 10 leaderboards in `10.31 MB` RAM; QStash triggers **exact `+60m` (`3600s`) food-safety HTTP pushes** (`+6h` wellness digest stays an in-app silent card so zero push/slot quota is wasted); Expo Push routes to FCM/APNs cleanly. | **Expo Push 600/s ceiling or QStash miss:** Local device `expo-notifications` timer fires offline at `+60m` (within `8`-slot FIFO Tab 5 iOS budget) with SQLite `notified_orders` deduplication. |
| **Cloud AI & Video Worker** | **Modal** (`Python 3.11` + `FastAPI` + `Linux FFmpeg NVENC`, `keep_warm=1` during demo) / **Shotstack PAYG** fallback | Runs `Gemini 3 Flash`, `ACRCloud`/`beat_this`, and `FFmpeg` off-device so 16 GB laptops never freeze. Modal Starter gives `USD 30/mo` free credits; keeping 1 container warm (`~USD 0.024/hr`) prevents 5–15s cold starts from breaking the `< 25s` SLA. | **Modal 3-seat limit / FFmpeg time crunch:** Only Builder Laptop 2 deploys to Modal (others call HTTPS); keep **Shotstack (`USD 10` PAYG)** as a 2-hour JSON rendering fallback. |
| **Media CDN & Web Host** | **Cloudflare R2 + CDN** (`USD 0` egress) & **Vercel Hobby** (`USD 0`) | R2 serves edited reels, B-roll, and offline map tiles with zero bandwidth fees forever; Vercel deploys Next.js Map Studio automatically on every `main` push. | **R2 CORS setup delay:** If R2 CORS stalls past Hour 6, demo clips (`<= 30` clips / `< 400 MB`, well within Free `5 GB` egress) serve cleanly from Supabase Storage for the 24h pitch. |

### Weekend Budget Summary
- **Strict `USD 0` Hackathon Tier:** Expo Free + Supabase Free (`50 MB` limit, `<= 12 MB` compressed clips) + Modal Starter (`USD 30` credit) + Upstash Free + Cloudflare R2 Free + Bright Data Free (`5k` records) + YouTube API v3 (`USD 0`) + Open-Meteo (`USD 0`) + Stripe Test Mode (`USD 0`). *(Requires Apple Developer account only if distributing to iOS; Android APK QR is 100% free.)*
- **Stress-Free `USD 44` Tier (Recommended):** Adds **Expo EAS Starter (`USD 19`)** for high-priority cloud build queues + **Supabase Pro (`USD 25`)** for `500 GB` uploads and `500–10k` Realtime headroom, plus optional **`USD 10` Shotstack PAYG** safety net.

---

## 5. 16 GB RAM Laptop Survival Rules & `3 Builders + 1 Orchestrator` Execution Plan

### Peak Memory Budget Per Laptop (`8.35–8.55 GB` Safe vs. `20.3–21.0 GB` OOM Crash)
Running Android Studio (`3 GB`) + Pixel Emulator (`4.5 GB`) + Gradle (`2.2 GB`) + Docker Desktop (`5 GB`) + Chrome (`1.8 GB`) + IDE (`3.8 GB`) hits **20.3–21.0 GB** and freezes 16 GB laptops. Enforcing our 5 rules keeps peak RAM at **8.35–8.55 GB**:
1. **Physical Phones Only (Zero Emulators):** Test exclusively on real Android (`adb reverse tcp:8081 tcp:8081`) and iPhone (`EXPO_UNSTABLE_TUNNEL_V2=1`) devices over USB/Wi-Fi. Never open Android Studio or Xcode.
2. **Cloud Compilation Once at Hour 2:** Lock **every native & JS package** listed in Section 2B (incl. `expo-linear-gradient` for floating dock/CTAs, `expo-image-picker` for Page 9 `Încarcă clip`, `expo-sharing` + `expo-file-system` for native local file shares, `expo-image-manipulator` for T5 photos, `expo-clipboard` for T1 Meta export, `expo-video`, `expo-image`, `expo-sqlite`, `expo-secure-store`, `reanimated`, `gesture-handler`, `safe-area-context`, `react-native-svg`, `react-native-view-shot`) by **Hour 2**, run `npx expo config` / prebuild check, trigger **one shared EAS Dev Build**, install via **Expo Orbit v2.9.0** / QR, then iterate purely in JS via Metro & `EAS Update`, finishing with a standalone `eas build --profile preview` `.apk` at **Hour-20 Freeze** (**zero Metro needed for judges**; `/demo` on Vercel hosts QR + mirror for un-enrolled iOS judges). Any mid-sprint `package.json`/`pnpm-lock.yaml` edit goes exclusively through Builder 3 + Laptop 4.
3. **IDE & TypeScript Memory Cap (`tsserver <= 2048 MB`):** Set `typescript.tsserver.maxTsServerMemory: 2048`, run **CLI-first + max 2 remote HTTP MCPs** (Supabase docs/db + Context7 — zero local stdio Node leaks), and compact agent threads at completed component boundaries.

### 3 Builders + 1 Dedicated Orchestrator Laptop Topology (Anti-Bottleneck Sequential Swarm)
Because tiers ship **1-by-1** (`Tier 1 -> 2 -> 3 -> 4 -> 5 -> 6`), **3 Working Builder Laptops** own clean horizontal layers on the active tier (**with isolated mobile sub-routes shifting to Builder 2 in Tiers 4–6 so Builder 1 is never a single-person bottleneck**), while **Laptop 4 acts exclusively as Orchestrator, Gatekeeper & Fresh-Reset `1–10` Jury Host** (zero direct feature coding):

| Laptop Role | Exclusive Workspace Paths | Active Responsibility Per Tier (`1 -> 6` Sequential Swarm) | Mandatory Gates & Safeguards |
| :--- | :--- | :--- | :--- |
| **Builder Laptop 1 (Primary Mobile UI & Hardware)** | `apps/mobile/app/(tabs)/index|map|stage|food.tsx`, `app/settings.tsx`, `app/notifications.tsx`, `app/friends.tsx`, `features/video/`, `features/map/`, `features/stage/`, `features/food/`, `components/ui/` | **H0–H2:** `(tabs)/_layout.tsx` (`ENABLED_TIERS` gradient dock + deep-link guard), `tokens` (`StyleSheet`), `Setări` & `Notificări` modals. **T1:** `Acasă` (`Feed` + `Creează clip`) -> **T2:** `Hartă` (`MapLibre`/`Skia` + `Traseu` + Friends) -> **T3:** `Scenă` (`LIVE ACUM`, `2 camere`, bar) -> **T4:** T1–T3 physical QA polish -> **T5:** `Mâncare` (`#4A2552` promos, Cart & `118 B` QR) -> **T6:** `Acasă` `campaign_id` pre-fill polish & `Mod Soare`. | Opens PR per completed tier component; tests locally via USB phone before Laptop 4 audit. |
| **Builder Laptop 2 (Cloud AI, Web Ops & Overflow UI Routes)** | `services/ai-worker/` + `apps/studio-web/` + isolated mobile routes **`app/(tabs)/ranks.tsx`, `features/ranks/`, `app/vendor-scan.tsx`, `app/(tabs)/partners.tsx`, `features/partners/`** | **H0–H2:** Modal shell + Next.js `/studio` + `/demo` judge route. **T1:** `Agent 1` (populates `video_templates`) + `Agent 2` + WBT Swipe -> **T2:** Terra Draw Studio + offline `venue_walk_edges` graph + **Indoor Walk Simulator** -> **T3:** Offline artist/track pack + `stage_livestreams` seed + weather + `5s` `votes:stream` + `< 50 ms` sync controller -> **T4:** builds `app/(tabs)/ranks.tsx` (`Instagram`/`TikTok`/`YouTube` Top-3 + 10-board drill-down) -> **T5:** builds `app/vendor-scan.tsx` + outbreak triage -> **T6:** builds `app/(tabs)/partners.tsx` (`Colaborări`) + YT Bio-Code. | Only Laptop 2 deploys to Modal; isolated route folders prevent Git conflicts with Builder 1. |
| **Builder Laptop 3 (Core DB, Realtime & Shared Types)** | `supabase/` + `packages/shared/` | **H0–H2:** Auth/JWT, `profiles`/`user_settings`/`notifications`, PostGIS, TUS, Redis, `packages/shared` contracts & `eas.json` (`expo-linear-gradient`, `expo-image-picker` included) -> **T1:** `video_templates`, `videos`, `video_likes|comments|saves`, `user_follows` + R2 -> **T2:** `15 m` bitmask, `venue_pois`, `friendships`, `user_live_locations` RLS -> **T3:** `artist_top_tracks`, `stage_livestreams`, Redis Lua + SNTP + `ticket_refund_requests` -> **T4:** Multi-window Redis `ZSET`s (`Azi|Săptămâna|Total` + `youtube`) + First-100 ACID -> **T5:** vendor logos/discounts, `bani` ledger + `118 B` QR + QStash -> **T6:** `saved_brand_campaigns`, RLS `age_tier` + Escrow. | Freezes `packages/shared/` & `app.json` after H2 except planned tier schema migrations. |
| **Orchestrator Laptop 4 (Reviewer, QA & `1–10` Jury Host)** | Repo `main` & `preview` merges, `ENABLED_TIERS` config, physical phone bench (**zero feature coding**) | **(1) Fresh-Reset `1–10` Gate:** Runs fresh AI Critic + 3-Judge prompts on every completed PR/tier (`<= 7.0` rejected & rebuilt; **agent context MUST reset after each evaluation**). **(2) QA & Rules Watchdog:** Verifies APK on physical Android + iPhone (Night, Sunlight, `RO|EN`, airplane-mode) and enforces HACKSTAGE Rules (`0` pre-code proof, `H20` freeze, `T-60m` upload). **(3) Blocker Unstick:** While Builders work H0–H8, sets up physical QA checklist & runs static audits; if a builder stalls `> 30 min`, runs read-only diagnostics + writes exact fix spec. | Promotes `ENABLED_TIERS` flag **ONLY** after a tier scores `> 7.0/10` end-to-end on physical hardware. |

- **Git & EAS Channel Rules:** Builders push short feature branches (`feat/l1-t1`, `feat/l2-t1`, `feat/l3-t1`, advancing `t1..t6` per tier) to Orchestrator Laptop 4; only Laptop 4 merges to `main`, publishes `eas update --channel preview`, and triggers/promotes the **Hour-2** single EAS Dev Build prepared by Builder 3 (`eas build --profile preview` for final `.apk` QR).

---

## 6. Unified Bilingual (`RO | EN`) UX System, Visual Authority & AI Coding Skills

### Authority Hierarchy & Canonical 11-Page Plum Editorial Visual System
Reconciled strictly in order: **`(1) Romanian/EU Law & Safety -> (2) HACKSTAGE 2026 Rules -> (3) User's 11-Page Visual Mockups -> (4) Deep Festival Engineering`**:
1. **Global Plum Editorial Light Canvas + Optional Festival Modes:** Primary daytime/mockup surface pairs clean **`#FFFFFF`** canvas + **`#F4F3F8`** sunken wells + **`#E6E7EE`** `1 px` card borders with rich **Deep Plum `#4A2552`** & **Deep Navy `#252A4A`** feature/media containers (`LIVE ACUM`, Leaderboard Top-3 cards, discounted Food SKU cards, `#2` Trend cards), crisp **`#111827`** ink (`#525B6B` secondary), **`#F4E6F8`** soft-lavender secondary buttons (`#8C2398` text `6.45:1`), and **`#DF2349`** WCAG-AA coral accent (`4.65:1` with `#FFFFFF`) for discounts, `#1 în trend`, `● LIVE`, and unread dots. Inside `Setări -> GENERAL`, users can also toggle optional **Night OLED (`#090B0E`/`#12161D`)** and **Low-APL Beach Sunlight HBM (`#000000`/`#0D1117`, `1,200–1,800 nits`)** without overriding the primary 11-page visual identity.
2. **Global Header Chrome & Floating Gradient Pill Dock:** Top-right `42×42 pt` soft-grey icon buttons (`#F4F3F8`) launch global **`Setări` (Page 10)** & **`Notificări` (Page 11, live unread dot)** (plus **Friends `AM`/`IO`** trigger on `Hartă`). Bottom navigation uses a floating **`#9428AA -> #A82291`** WCAG-AA deepened orchid-magenta gradient pill (`height: 68 pt`, `borderRadius: 28`, `12 pt` side inset, rounded `#FFFFFF` active icon pill; `#FFFFFF` `92%–100%` inactive text preserving `>= 4.5:1` AA across all `10 pt` labels) ordering **`[Colaborări | Clasament | Hartă | Acasă | Mâncare | Scenă]`** filtered strictly by `ENABLED_TIERS` (`N=1` hides dock; `N=2..6` shows `N` equal slots; initial route = `Acasă`).
3. **11-Page Screen Harmony Across Tiers `1 -> 6`:** **`Acasă`** (`Feed` full-bleed `#3B1945 -> #260F2E` 9:16 player + `Folosește template-ul`, `Creează clip` `Template-uri` w/ `Generează clip` & `Încarcă clip`), **`Hartă`** (pastel Costinești basemap + `AM`/`IO` friend pins + dotted purple `Traseu` + Z-5 safety pins above Skia fog), **`Pe scenă`** (`#4A2552` `LIVE ACUM` hero, `Cele mai ascultate piese`, `Transmisiune live` 2 cameras, `Urmează:` — fixing mockup's `Urmeaza:` to proper Romanian), **`Clasament`** (`Azi | Săptămâna | Total`, stacked `#4A2552` `Instagram | TikTok | YouTube` Top-3 cards + drill-down), **`Mâncare`** (search, filters, `Oferte în festival` 2-col `#4A2552` SKU grid + sticky cart/QR), and **`Colaborări`** (white brand offer cards + `CERINȚE` + `Salvează` / `Vezi detalii` -> `Aplică și filmează →`).

### Just-In-Time Onboarding, Outdoor Festival & Legal Compliance Mandates
- **Just-In-Time Ticket & Age Gate (Zero Day-1 Drop-Off):** Fans open straight into **`Acasă` (`Feed` / `Creează clip`) & `Pe scenă` Lineup in Guest Mode** without a forced ticket wall; Ticket + DOB verification triggers **Just-In-Time** only when tapping *Publică*, *Vote Live*, *Plătește / Mâncare*, or *Aplică la Colaborări*.
- **Sunlight & Night Readability (Manual/Auto Modes in `Setări`):** Default UI renders **Plum Editorial Light (`#FFFFFF` + `#4A2552`)** cleanly on stage; toggling **Low-APL Beach Sunlight HBM (`#000000` canvas, `#0D1117` cards, `1.5 px #64748B` borders, `0%` blur)** prevents `200–500 nit` OLED ABL throttling under `50k–107k lux`, and **Night OLED (`#090B0E`/`#12161D`)** prevents eye strain at 3 AM.
- **Romanian Diacritics & Bilingual Server Copy (`RO | EN`):** Verify Romanian comma-below glyphs (**`ș`, `ț`, `ă`, `â`, `î`**) in bundled `Plus Jakarta Sans` + `Inter` and MapLibre `.pbf` font stacks at **Hour 2** (`lineHeight >= 1.33x`; never use legacy cedillas `U+015E`/`U+015F`/`U+0162`/`U+0163`). Store backend copy as `{ "ro": "...", "en": "..." }` JSONB pairs.
- **Color-Blind Safe Tab 3 Sentiment Bar:** Numberless bar (`#22C55E` OLED green left vs. `#EF4444` OLED red right, `>= 4.5:1` on `#090B0E`/`#12161D`; optional `#4ADE80` Mint / `#9F1239` Ruby CVD mode) anchored with **tiny thumbs-up/down micro-icons** and a **2 px `#FFFFFF` center notch** (mandatory because Deuteranopia collapses green vs red to `1.31:1`).
- **Photosensitive Epilepsy Guard (`ITU-R BT.1702-3` / `WCAG 2.2`):** Hard operational clamp at **`<= 2.5 Hz`** (`<= 2.0 Hz` smooth fades; `<= 0.5 Hz` **"Lumină Blândă / Gentle Glow"**) and strict ban on full-screen saturated red (`#FF0000`, `#DC2626`, `#EF4444`) inside Lightshow Mosaics.
- **GDPR Art. 8, Art. 9, EU DSA Art. 28 & Multi-Tenant Isolation:** Ticket check-in enforces **Romanian Law 190/2018 / GDPR Art. 8 (< 16yo parental check)**; Tab 6 paid deals require privacy-preserving double-blind **`age_tier` (`>= 18`) tokens per EU DSA Art. 28** (banning self-declared checkboxes) + **server RLS** hiding alcohol deliverables (`Legea 148/2000` & `504/2002`); Tab 5 Stage 3 separates Zero-Consent `"Nearest Medical Point (Tab 2)"` from unchecked **GDPR Art. 9(2)(a)** clinical reporting; raw clips & GPS crumbs purge at **30 days**.

### Anti-AI "Humanization" Rules (App Copy & Tab 1 Videos)
- **Copywriting (`RO | EN`):** Natural, concise festival voice (*"Ridicare Ghișeul A · #408"*, *"Montajul e gata. Drop-ul e pe beat."*)—ban corporate AI filler and decorative emojis in UI headers.
- **Video Feel (Tab 1):** Never generate synthetic artist faces; keep `70%+` real user footage; enforce **wave-shaped cut lengths**, **`1–2 frame` (`33–67 ms`) beat-anticipation cuts**, and **`130 Hz` high-pass crowd J-cuts (`15%–25%`)** under studio audio (`-14 LUFS`, light 35mm grain).

### Portable Multi-IDE Agent Skills & 3-Minute Stage Demo Synergy
- **Single-Source Dual-IDE Skill Pack (Zero Symlinks on Windows):** Root `AGENTS.md` + `CLAUDE.md` + 7 SSOT skills in `.agents/skills/00..06/SKILL.md` (`< 24 KB` each) wired to `.kiro/steering/*.md` (`inclusion: always` / `fileMatch` + `#[[file:...]]`) and `.cursor/rules/*.mdc`. Pair with Hour-0 community skills (`expo/skills`, `supabase/agent-skills`, `callstackincubator/agent-skills`, `kajisho5/ffmpeg-skill`).
- **Tier-Adaptive 3-Minute HALO Events Stage Flow (Zero Dead Tabs Ever Shown):**
  - *If stopped at Tier 1 (`N = 1`, zero floating dock):* Full 3-min deep dive on Official Jackpot (**`Acasă`** `Feed` -> `Folosește template-ul` -> `Creează clip` `Template-uri` -> `< 25s` NVENC cut -> `3s` loop + `Schimbă Vibe` -> Sequential Multi-Post + WBT Swipe + `Setări`/`Notificări` -> `.apk` QR).
  - *If stopped at Tier 2 (`N = 2`):* `1:45` on **`Acasă`** + `1:00` on **`Hartă`** (Terra Draw VIP polygon sync + offline `Traseu` + Friend pins + **Indoor HALO Demo Walk Simulator** via 5-tap `Versiunea 1.0.0` in `Setări` + `9:16` Share Card).
  - *If stopped at Tier 3 (`N = 3`):* `1:20` on **`Acasă`** + `0:40` on **`Hartă`** + `0:50` on **`Pe scenă`** (`LIVE ACUM` hero, Top-5 covers, `Transmisiune live` `2 camere`, numberless bar, `<= 2.5 Hz` multi-phone `< 50 ms` Lightshow).
  - *If Tiers 4–6 unlock (`N = 4..6`):* Keep `1:30` spotlight on **Tier 1 `Acasă` Jackpot** + rapid live highlights across whichever Tiers `2..N` passed `> 7.0/10` (`Clasament` Top-3 cards, `Mâncare` `-15%` promos + `118 B` QR, `Colaborări` `< 500 ms` YT Bio-Code -> `Acasă` `#publicitate`, live theme toggle in `Setări` + Android `.apk` QR).

---

## 7. Master Entity-Relationship Blueprint (PostgreSQL + PostGIS)

```mermaid
erDiagram
    USERS ||--o| PROFILES : has
    USERS ||--o| USER_SETTINGS : configures
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ FRIENDSHIPS : requests
    USERS ||--o| USER_LIVE_LOCATIONS : shares_if_enabled
    USERS ||--o{ TICKETS : links
    USERS ||--o| WRISTBAND_WALLETS : owns
    VIDEO_TEMPLATES ||--o{ VIDEOS : inspires
    USERS ||--o{ VIDEOS : creates
    VIDEOS ||--o{ VIDEO_LIKES : receives
    VIDEOS ||--o{ VIDEO_COMMENTS : receives
    VIDEOS ||--o{ VIDEO_SAVES : receives
    USERS ||--o{ CREATOR_PROFILES : connects_external
    TICKETS ||--o{ ARTIST_VOTES : casts_live_only
    TICKETS ||--o| MAP_FIRST_100_FINISHERS : earns
    ARTISTS ||--o{ PERFORMANCES : schedules
    ARTISTS ||--o{ ARTIST_TOP_TRACKS : showcases
    PERFORMANCES ||--o{ STAGE_LIVESTREAMS : streams_2_cams
    PERFORMANCES ||--o{ ARTIST_VOTES : receives
    VENUE_POIS ||--o{ VENUE_WALK_EDGES : connects_traseu
    FOOD_VENDORS ||--o{ FOOD_SKUS : sells_with_promos
    FOOD_VENDORS ||--o{ FOOD_ORDERS : fulfills
    FOOD_VENDORS ||--o{ SAFETY_ALERTS : triggers
    FOOD_ORDERS ||--o| FOOD_FEEDBACK_REPORTS : collects_at_60m
    WRISTBAND_WALLETS ||--o{ WALLET_LEDGER_ENTRIES : records
    BRAND_CAMPAIGNS ||--o{ SAVED_BRAND_CAMPAIGNS : bookmarked_by
    BRAND_CAMPAIGNS ||--o{ CAMPAIGN_DELIVERABLES : escrows
    CREATOR_PROFILES ||--o{ CAMPAIGN_DELIVERABLES : fulfills
    CAMPAIGN_DELIVERABLES ||--o| CAMPAIGN_ESCROW_LEDGER : settles
```

---

## 8. Concrete Backend Schema, JWT Claims, Redis Keys & API Contract Blueprint

*(Architecture-only specification for Builder Laptop 3's Hour-2 schema push; no executable `.sql` files generated pre-hackathon.)*

### A. Server-Signed Ticket & Age JWT Claims (`custom_access_token_hook`)
1. User signs in via Supabase Auth and scans/enters their official festival `ticket_code` + DOB verification.
2. Edge Function validates the ticket against `tickets`, links `user_id`, and derives `ticket_id`, `ticket_tier` (`GA | PROMENADE | VIP | BACKSTAGE`), `is_adult_18_plus` (`boolean`), `age_tier` (`'18_PLUS_VERIFIED' | 'MINOR_OR_UNVERIFIED'` — double-blind EU DSA Art. 28 token derived strictly from DOB + server ticket check), and `parental_consent_ok` (`boolean` for `< 16`).
3. Supabase Auth's **`custom_access_token_hook`** injects `{ ticket_id, ticket_tier, is_adult_18_plus, age_tier, parental_consent_ok, app_role }` into `app_metadata` inside the signed JWT so client apps can never spoof VIP access, `18+` food/alcohol/energy eligibility, or `Colaborări` commercial contracts.

### B. Core PostgreSQL 15 + PostGIS (`SRID 4326`) Tables & RLS Summary (Reverse-Engineered From All 11 Pages)
- **Global Profile, Settings & Notification Center (`T1 Core`, Pages 10–11):**
  - **`profiles`**: `user_id (uuid PK FK -> auth.users)`, `display_name (text)`, `handle (text UNIQUE)`, `avatar_url (text NULL)`, `initials (text)`, `avatar_color (text)`, `updated_at (timestamptz)`.
  - **`user_settings`**: `user_id (uuid PK)`, `notif_stages_concerts (bool DEFAULT true)`, `notif_brand_collabs (bool DEFAULT true)`, `notif_food_offers (bool DEFAULT false)`, `locale (enum: 'ro'|'en' DEFAULT 'ro')`, `share_location_on_map (bool DEFAULT false)` *(GDPR Art. 25 Privacy-by-Default; explicit 1-tap opt-in prompt on first `Hartă` Friends view)*, `is_public_account (bool DEFAULT false)`, `theme_mode (enum: 'light_plum'|'night_oled'|'sunlight_hbm' DEFAULT 'light_plum')`, `expo_push_token (text NULL)`, `updated_at`.
  - **`notifications`**: `id (uuid PK)`, `user_id (uuid FK)`, `category (enum: 'stage'|'collab'|'food'|'leaderboard'|'video'|'safety')`, `title_i18n (jsonb)`, `body_i18n (jsonb)`, `icon_type (text)`, `accent_token (text)`, `deep_link_path (text)`, `required_tier (smallint)`, `is_read (bool DEFAULT false)`, `created_at`. *RLS: user reads & marks own rows read; UI filters out rows whose `required_tier` is absent from `ENABLED_TIERS`; `safety` (Storm / Food Outbreak / CANCELED) bypasses opt-out switches.*
- **`tickets`**: `id (uuid PK)`, `organizer_tenant_id (uuid)`, `ticket_code (text UNIQUE)`, `ticket_status (enum: VALID | REFUND_REQUESTED | CANCELED | TRANSFERRED)`, `user_id (uuid FK -> users)`, `ticket_tier (enum)`, `dob (date)`, `is_adult_18_plus (bool)`, `parental_consent_ok (bool)`, `wristband_qr_uid (text UNIQUE)`. *RLS: user reads own row only; writes via service-role Edge Function; sensitive RPCs re-check `ticket_status === VALID` in DB so revoked/transferred tickets never hide behind a 1h JWT.*
- **Tab `Hartă` (`T2`, Pages 5–7) — Offline Basemap, POIs, Walking Graph & Friend Locations:**
  - **`venue_bundles` & `venue_zones`**: `id`, `organizer_tenant_id`, `venue_id`, `bundle_version (int)`, `geom (geometry(Geometry, 4326))` with **`GiST` index**, `feature_kind (poi | zone)`, `category`, `allowed_tiers (text[])`, `is_shelter_overlay (bool)`, `reachable_cells_b64 (jsonb)`, `walk_graph_json (jsonb)` (`venue_walk_edges` footpath graph `~15 KB` bundled in `venue_bundle_v{seq}.json` for `< 2 ms` offline Dijkstra/A* `Traseu`: distance meters, walking minutes, dotted purple polyline).
  - **`venue_pois`**: `id (uuid PK)`, `organizer_tenant_id`, `name_i18n (jsonb)`, `category (enum: stage | food | wc | info | medical | exit | water)`, `icon_type`, `pin_color_hex`, `geom_point (geometry(Point, 4326))`, `zone_polygon (geometry(Polygon, 4326) NULL)`, `linked_entity_id (uuid NULL)`, `searchable_text (text)`.
  - **`friendships` & `user_live_locations`**: `friendships(id uuid PK, requester_id uuid, addressee_id uuid, status enum(pending|accepted|blocked), created_at)`; `user_live_locations(user_id uuid PK, lat double precision, lng double precision, accuracy_m real, updated_at timestamptz)`. *Strict GDPR RLS: another user's live pin `AM`/`IO` is readable ONLY when an `accepted` friendship exists AND target `user_settings.share_location_on_map === true` (`updated_at > now() - interval '10 minutes'`).*
  - **`map_explorations` & `map_first_100_finishers`**: `map_explorations(user_id PK, cleared_cells_b64 text, pct_explored numeric(5,2), points int)`; `map_first_100_finishers(finish_rank int PRIMARY KEY CHECK (finish_rank BETWEEN 1 AND 100), user_id uuid UNIQUE, ticket_id uuid UNIQUE, completed_at timestamptz)`. *ACID serializable transaction prevents >100 winners.*
- **Tab `Acasă` (`T1`, Pages 8–9) — Feed Engagement, Templates & Hybrid AI Clips:**
  - **`video_templates`**: `id (uuid PK)`, `trend_id (text UNIQUE)`, `trend_rank (smallint)`, `category (enum: prietenie | dans | mancare | noapte | general)`, `title_i18n (jsonb)`, `target_age_range (text)`, `theme_i18n (jsonb)`, `duration_sec (int)`, `preview_video_url (text)`, `preview_card_theme (enum: plum | navy)`, `usage_count (int DEFAULT 0)`, `recipe_yaml (jsonb)`, `is_active (bool)`, `updated_at`. *(Populated automatically every 6h by Agent 1's `trends_playbook.md` sync.)*
  - **`videos`, `artist_broll_packs`, `trend_playbooks` & Engagement:** `videos(id uuid PK, organizer_tenant_id uuid, user_id uuid, template_id uuid NULL FK -> video_templates, performance_id uuid NULL, matched_isrc text, play_offset_ms int, audio_tier enum(TIER_A_GLOBAL|TIER_A_BRAND_AD|TIER_B_ORGANIC), audio_label text, artist_id uuid NULL, caption text, hashtags text[], raw_storage_path text, r2_mp4_url text, likes_count int DEFAULT 0, comments_count int DEFAULT 0, saves_count int DEFAULT 0, shares_count int DEFAULT 0, views_count int DEFAULT 0, is_public bool DEFAULT false, status enum, trend_id text, usability_score int, perceptual_hash text, sidecar_json jsonb, artist_pool_opt_in bool, swipe_status enum, created_at timestamptz)` *(publish RPC/RLS derives `is_public` strictly from `user_settings.is_public_account && parental_consent_ok` and maintains `*_count` via atomic DB triggers/RPCs)*; `video_likes(...)`
- **Tab `Pe scenă` (`T3`, Page 2) — Hero Lineup, Top Tracks & 2-Camera `Transmisiune live`:**
  - **`artists`, `artist_top_tracks`, `performances`, `stage_livestreams` & `artist_votes`**: `artists(id PK, name, genre_i18n jsonb, language_i18n jsonb, bio_i18n jsonb, cutout_image_url text, hero_image_url text)`; `artist_top_tracks(id PK, artist_id FK, rank_position smallint CHECK (rank_position BETWEEN 1 AND 5), title text, cover_webp_url text, preview_audio_url text, external_links_json jsonb)`; `performances(id PK, organizer_tenant_id uuid, artist_id uuid, stage_id text, stage_rank int, scheduled_start_utc timestamptz, effective_start_utc timestamptz, effective_end_utc timestamptz, override_status enum, voting_visibility enum(PUBLIC_BAR|PRIVATE_FOH_PULSE), schedule_version int)`; `stage_livestreams(id PK, stage_id text, performance_id uuid NULL FK, camera_type enum('stage'|'crowd'), label_i18n jsonb, card_theme enum('plum'|'navy'), hls_stream_url text, poster_url text, is_live bool, viewer_count int, updated_at)` *(24h Hackathon serves pre-staged R2 `.mp4`/HLS via `expo-video` + Realtime Presence counts; Production connects FOH RTMP via Cloudflare Stream/Mux)*; `artist_votes(...)` + standalone `ticket_refund_requests`.
- **Tab `Mâncare` (`T5`, Page 1) — Festival Promos, Dual VAT, Ledger & Safety:**
  - **`food_vendors`, `food_skus`, `food_orders` (`1 Order = 1 Vendor`), `wristband_wallets`, `wallet_ledger_entries`, `food_feedback_reports`, `safety_alerts`**: `food_vendors` includes `organizer_tenant_id (uuid)`, `logo_url`, `logo_bg_hex`, `rating_avg numeric(2,1)`, `prep_time_min int`, `prep_time_max int`, `zone_label text`, `cuisine_tags text[]`, `map_poi_id uuid NULL`; `food_skus` adds `original_price_bani bigint NULL`, `discount_percent smallint NULL`, `discount_expires_at timestamptz NULL`, `cutout_image_url text`, `dietary_tags text[]`, `is_featured_offer bool DEFAULT false`, alongside integer **`bani` (`bigint`)**, `vat_rate_bps (1100 | 2100)`, and `is_age_restricted_18_plus (bool)` (locking BOTH alcohol & energy drinks per `Legea 42/2024`).
- **Tab `Colaborări` (`T6`, Page 4) — Brand Deals, Saved Deals, `age_tier` & Escrow:**
  - **`brand_campaigns`, `saved_brand_campaigns`, `creator_profiles`, `campaign_deliverables`, `campaign_escrow_ledger`**: `brand_campaigns` includes `organizer_tenant_id (uuid)`, `platform enum('tiktok'|'instagram_reels'|'youtube_shorts')`, `payout_rate_eur_cents int`, `payout_per_views int DEFAULT 10000`, `target_audience_age text`, `min_followers int`, `brief_summary_i18n jsonb`, `logo_url`, `logo_plate_bg`, `requires_publicitate_tag bool DEFAULT true`, plus `sponsor_cui_vat`, `is_age_restricted_18_plus (bool)` (RLS-hidden for `< 18`), `total_budget_bani`, `slots_remaining`, `claim_ttl_hours`, `competitor_exclusions`; `saved_brand_campaigns(user_id, campaign_id, created_at, PK(user_id, campaign_id))`.

### C. Upstash Redis Keyspace Contracts
- `artist:{id}:status` -> String (`UPCOMING | LIVE | ENDED`)
- `votes:{artist_id}` -> Hash (`ticket_id -> "1|-1|<epoch_sec>"`, enforces 5s toggle cooldown)
- `tally:{artist_id}` -> Hash (`likes`, `dislikes` updated atomically by Lua)
- `votes:stream` -> Stream (`XADD` flushed every 5s by a lightweight CPU-only script/worker — never burning a Modal GPU container — into `artist_votes` in Postgres)
- `lb:video:{inapp|tiktok|instagram|youtube|facebook}:{likes|views}:{today|week|all}` -> `ZSET` (`score = metric + (1 - (created_epoch_sec % 10000000) / 1e7)`) — `:today` (`Reset 05:00`) & `:week` rotate dated keys / prune expired entries so expired clips roll off cleanly, backing Page 3 & the drill-down boards
- `lb:map:exploration:{today|week|all}` -> `ZSET` (`exploration_points`)
- `lb:map:first100` -> `ZSET` (mirrored from ACID Postgres `map_first_100_finishers`)

### D. Core Edge & Worker API Surface
- `GET /functions/v1/feed?cursor=...` & `GET /functions/v1/templates?category=...` + `POST /functions/v1/videos/{id}/engage` (`like | comment | save | share` + `POST /functions/v1/users/{id}/follow`)
- `PATCH /functions/v1/user-settings` + `POST /functions/v1/mark-notifications-read` + `DELETE /functions/v1/delete-account` (`GDPR Art. 17` cascade)
- `POST /functions/v1/friends/request|accept`, `POST /functions/v1/location-heartbeat` (gated strictly by `share_location_on_map`) & `GET https://cdn.stagebuddy.ro/bundles/venue_bundle_v{seq}.json` (offline Costinești `.pmtiles` refs + `venue_walk_edges` footpath graph for `< 2 ms` Dijkstra `Traseu`)
- `POST /functions/v1/link-ticket` (ticket + DOB + under-16 parental check -> refreshes JWT claims)
- `POST https://<modal-app>.modal.run/v1/edit-video` (raw TUS path + `trend_id` -> Sightengine + Gemini 3 Flash + ACRCloud/`beat_this` + NVENC render -> R2 URL + sidecar JSON)
- `POST /functions/v1/cast-live-vote` (JWT check -> Redis Lua -> `200 {likePct, dislikePct}` or `409 Conflict`) & `POST /functions/v1/request-set-refund` (`ticket_refund_requests` / `tickets.ticket_status` standalone `CANCELED` relief decoupled from Tier 5)
- `POST /functions/v1/food-checkout` & `POST /functions/v1/food-redeem-qr` (`1 order = 1 vendor`, 18+ lock, Stripe Manual Capture or Wristband `HOLD` -> QStash `+3600s` + Outbreak evaluator)
- `POST /functions/v1/verify-creator-biocode`, `POST /functions/v1/brand-campaigns/{id}/save` & `POST /functions/v1/claim-brand-offer` (YouTube `< 500 ms` sync check / OAuth -> `stagebuddy://create?campaign_id=...` pre-fill)

