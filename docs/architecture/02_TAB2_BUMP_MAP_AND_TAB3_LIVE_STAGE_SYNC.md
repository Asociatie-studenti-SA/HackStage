# 02 — Tab `Hartă` (Tier 2: Bump Live Map, Friends & `Traseu`) + Tab `Pe scenă` (`Scenă`, Tier 3)

> **1-by-1 Tier Allocation:** **Tab `Hartă`** = **Tier 2 (`H10–H13.5`)** built immediately after Tier 1 passes `> 7.0/10` (Pages 5–7 + **Indoor HALO Demo Walk Simulator** via 5-tap `Versiunea 1.0.0` in `Setări`). **Tab `Pe scenă` / `Scenă`** = **Tier 3 (`H13.5–H16.5`)**, built only after Tier 2 passes (Page 2 hero, top tracks, `Transmisiune live` 2 cameras, `Urmează:`, lightshow). Both stay **100% hidden from UI/nav** until Orchestrator Laptop 4 promotes them into `ENABLED_TIERS`.

---

## 1. Tab `Hartă` (Pages 5–7): Offline Costinești Venue Map, Friend Pins, Walking `Traseu` & Fog of War

### A. Visual & UX Architecture (210,000 sqm Costinești Venue: `43.952°N, 28.638°E`)
- **Map Engine:** **`@maplibre/maplibre-react-native` v11.5.1** (`MIT`, `USD 0` MAU cost—saving `USD 480/mo` vs. Mapbox at 150k attendees; compiled in `expo-dev-client`, setting **`androidView="texture"`** on Android so Skia mist composites cleanly). Pre-downloads a **~4.98 MB offline venue pack** (`venue_bundle_v{seq}.json` + `.pmtiles` + footpath graph `venue_walk_edges` `~15 KB`) before entering dead-signal gates:
  - `1.8 MB` Costinești coastal vector `.pmtiles` styled in **Light Editorial Basemap** (`#EFEFE7` ground, `#C7E5A9` festival greens, `#8ECAE6` canal/shoreline, `#FFFFFF` footpaths — plus automatic `Night OLED` / `Sunlight HBM` swap when toggled in `Setări`)
  - `0.7 MB` locally bundled `.pbf` font glyphs + icon sprites (crucial fix: offline MapLibre loses labels if `style.json` points to remote fonts)
  - `2.4 MB` -> **Downscaled `2048×1536` (`~0.9 MB` disk, `~12.6 MB` GPU RGBA)** 4-corner georeferenced illustrated festival WebP blueprint (`ImageSource`)
  - `~0.08 MB` GeoJSON POIs (`Scene`, `Mâncare`, `WC`, `Info`, `Medical`), restricted zones, per-tier reachability bitmasks, and offline footpath edges (`venue_walk_edges`).
- **Top Search, Filter Strip & Friends Chrome (`Pages 5–7`):**
  - Top-right utility cluster displays **Friends icon (`app/friends.tsx` with unread indicator)** + `Setări` + `Notificări` (`#F4F3F8` `42×42 pt` rounded squares).
  - Full-width pill search (`Caută scenă, WC, restaurant…`) + horizontal filter pills (**`Scene` | `Mâncare` | `WC` | `Info` | `Medical`** — keeping `Medical` first-class alongside Page 7's 4 visible pills).
- **Selected POI Highlight, Offline Dotted `Traseu` & Friend Pins (`Pages 5–6`):**
  - Tapping any POI (`Main Stage`, `Food Court`) renders a semi-transparent tinted zone highlight around the venue, computes the shortest footpath locally in `< 2 ms` via **on-device Dijkstra/A*** over bundled `venue_walk_edges` (zero Google Maps API cost offline!), draws a **dotted purple route (`#9428AA`)** from the user beacon to the target, and pins a crisp white destination card below the map (**`350 m · 4 min pe jos`** + **`Traseu`** button).
  - Live **Friend Avatar Circles (`AM`, `IO`)** render on-map strictly governed by `friendships(status = 'accepted')` + target user's `user_settings.share_location_on_map === true` (Page 10 `Locația mea pe hartă` GDPR toggle).
- **Safety-First Layering (Strict Z-Order):**
  1. Base Costinești vector tiles + Illustrated WebP blueprint (`pitch 0°` & `bearing 0°` locked while Skia mist is active so mist never swims over MapLibre gestures).
  2. **Ticket-Restricted Zones & Organizer Emergency Shelter / Parking-Exit Overlay:** GPU SDF `45°` diagonal hatch sprites + padlock badge evaluate `ticket_tier` locally with a non-blocking `3.5 s` boundary toast. Ops **Storm/Evacuation Mode** drops fog to `28%`, pins a `52 pt` amber banner, and illuminates `#FCD34D` shelter routes + `#22D3EE` exit corridors.
  3. **Feathered Fog-of-War Mist (Exploration Overlay):** Offscreen `420×320` cached `SkImage` (`<= 0.53 MB` RGBA / `131 KB` Alpha8, `.dispose()` on replace, never `useState` frame redraws) in translucent `#2D1438 @ 52% α` (Light mode) / `#070A10 @ 72%` (Night) so streets, greenery, and Black Sea surf rim remain legible while inviting exploration (`Explorare ceață` toggle).
  4. **Highest Z-Layer (Z-5 Strictly Above Z-3 Mist + Accessibility Shadow Tree):** Color-coded squircle badges matching Pages 5–7 (**Stages `#9428AA`/`#6366F1`**, **Food Court `#E67E22`**, **WC `#0D9488`**, **Info `#2563EB`**, **Medical `#E11D48`**) with `2 pt` white halos (`#090B0E` in Night mode).
- **Bump Tactile Feel & Viral Map Share:** Right-edge vertical **Edge-Zoom** (paired visually with the Page 5–7 `+ / −` stepper card for effortless accessibility + single-finger thumb drag across **`14` discrete haptic ticks** + Skia Gaussian bulge) plus **1-tap `"Distribuie harta / Share Map Card"`** exporting a `1080×1920` `9:16` Story graphic.

### B. Dual-Layer Spatial Engine (60 FPS Visuals + Anti-Cheat Scoring)

| Layer | Data Structure | Costinești Footprint (`525 m × 400 m`) | Storage & Compute | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Visual Mist Mask (`5 m -> 420×320`)** | **`5 m × 5 m` Alpha8 Bitmask** (`8.20 KB`) | `105 × 80` (`8,400` cells) | `MMKV v4.3.2` + offscreen `420×320` feathered `SkImage` (`<= 0.53 MB` RGBA, `.dispose()` on replace; UI-thread Reanimated transform) | `60 FPS` GPU fog clearing (`~96%` less VRAM than full-screen `3×` blur; `0` React `useState` jitter). |
| **Canonical Scoring & Anti-Cheat** | **24h MVP:** Quantized **`15 m × 15 m` grid** (`35 × 27 = 945` cells, **identical on client & PostGIS**) | `945` cells (`35 × 27`) / `~684` H3 Res 12 (Prod) | `expo-sqlite` sync outbox (24h) / `react-native-nitro-h3` (Prod) | Eliminates client-vs-server `% explored` drift; matches `~10 m` consumer GPS accuracy. |

### C. Battery Efficiency, Anti-Cheat & Fair Ticket-Tier Normalization
- **Battery-Safe Active Walk Mode + Indoor HALO Demo Walk Simulator:** Foreground-first (`expo-location` `1–2 Hz` open, throttled `5–10s` in pocket, auto-paused when accelerometer shows standing still at a stage). Avoids `"Always Allow"` background App Store rejection and paid SDK licenses (`USD 500+/yr`). Breadcrumbs store offline in `expo-sqlite` (`~281 KB` for 10h) and batch-sync every `60–120s`. Because GPS drifts inside HALO Events during pitching, **Builder Laptop 2 ships an Admin/Demo-Gated "Simulate Costinești Walk" path replay toggle** so judges watch real-time 5m mist clearing & 15m scoring indoors without fake coordinates touching production `map_first_100_finishers`.
- **4-Layer Anti-Cheat for the "First 100 to 100% Map Exploration" Board:**
  1. *Kinematic Smoothing:* Reject fixes with accuracy `> 15–20 m`, apply 2D Kalman smoothing, and **never interpolate across `> 35 m` pocket-sleep gaps**.
  2. *Hardware Attestation + OS Flags:* Check Android `isMock()` / iOS `isSimulatedBySoftware`, backed on milestone claims by **Google Play Integrity / Apple App Attest** bound to single-use server nonces.
  3. *Server Replay:* Flag speeds `> 5–6 m/s`, teleports, zero-variance coordinates, or step-counter mismatches.
  4. *Physical Proof Checkpoints (Crush-Safe):* Rotating **Ed25519 QR plaques / BLE beacons** placed **strictly at wide, low-congestion public plazas** (Promenade Entry, Food Village, Amusement Park, Sunset Deck, Info Plaza—**NEVER at Medical Tents or narrow stage exits** to prevent sprint stampedes!) paired with pace-validated walking checks so "First 100 Verified Explorers" rewards safe exploration rather than dangerous sprinting.
- **Fair Reachability Normalization:** Organizer Studio pre-computes `reachable_h3_count[ticket_tier]` (subtracting Black Sea, stage decks, generator yards, and higher-tier VIP polygons). Reaching **`95%` of reachable cells** awards `100%` completion so perimeter fence slivers never strand fans at `99.4%`.

---

## 2. Organizer Click-and-Drag Map Studio (`Next.js 16.5` on Vercel)

- **Authoring Stack:** **MapLibre GL JS v6.20 + `maplibre-gl-terradraw`** (`MIT`, style-spec parity with mobile Tab 2).
- **Workflow:** Organizer uploads the illustrated festival PNG/WebP, drags 4 corner pins over Costinești coastal coordinates (`ImageSource.setCoordinates()`), clicks-and-drags typed POI pins (`medical`, `wc`, `exit`, `info`, `food`, `stage`), and sketches `Ticket-Restricted` polygons (`allowed_tiers: ["VIP", "BACKSTAGE"]`).
- **Publish Pipeline:** Strips transient Terra Draw `mode === "select"` handles from `draw.getSnapshot()`, validates closed polygon rings, runs server-side H3/bitmask reachability compilation + footpath `venue_walk_edges` graph extraction in PostGIS, and emits an immutable **`venue_bundle_v{seq}.json`** (`~27 KB` gzipped incl. offline `Traseu` edges) pushed via Cloudflare CDN.

---

## 3. Tab `Pe scenă` / `Scenă` (Page 2): `#4A2552` `LIVE ACUM` Hero, Top Tracks, `Transmisiune live` (`2 camere`) & `Urmează:`

### A. Offline-First Music Catalog (`3.54 MB` Pack) & Page 2 Screen Layout
- **Why Streaming APIs Fail:** Spotify's Feb–Jul 2026 rules require Premium owner accounts, cap Dev Mode at **5 allowlisted users**, and enforce a **250,000-MAU** commercial gate; Apple MusicKit License Sec `3.3.6 D` explicitly forbids standalone offline artist databases.
- **Chosen Solution:** First-party **Global Records / Festival Static Catalog JSON (`~120 KB`) + pre-resized WebP artist cutouts (`cutout_image_url`) & track covers (`3.42 MB` for 100 artists + 500 `artist_top_tracks`)**. Built at seed time via **Deezer (`50 req/5s`) + MusicBrainz**.
- **Page 2 Visible Architecture (Four Editorial Bands):**
  1. **Deep Plum `#4A2552` `LIVE ACUM` Hero Card (`borderRadius: 24`):** Top-left stage/slot (`MAIN STAGE · 21:30 – 22:30`), top-right **`● LIVE ACUM`** (`#DF2349` dot), oversized bold uppercase Artist Name (`ALBERT NBN`), right-pinned transparent artist cutout WebP, **2×2 pill chip grid (`Trap`, `Română`, interactive `✦ Light show` launcher, `Clear 20°C` live `ALARO-4` weather strip)**, live purple set progress bar (`Început 21:30` / `Final 22:30`), and a sleek bottom-edge **Numberless Live Crowd Bar** (`#22C55E` vs `#EF4444` + `2 px #FFFFFF` notch). Tapping the hero opens the 88% Artist Bio/Bookmark Modal.
  2. **`Cele mai ascultate piese` (`Toate >`):** Horizontal `118×118 pt` square track cover cards from **`artist_top_tracks`** (`Top 1..3`, centered white play button launching instant audio preview / outbound Spotify-Apple-YouTube links).
  3. **`Transmisiune live` (`2 camere` — Multi-Cam Switcher):** Side-by-side rounded feature cards (**`Camera scenă` `#4A2552`** & **`Camera public` `#252A4A`**), each wearing **`● LIVE`** coral pill, live **`👁 2,4K` / `👁 1,1K`** viewer count, and centered play trigger backed by **`stage_livestreams`** (`expo-video` fullscreen modal). *24h Hackathon Pragmatism:* plays pre-staged R2 looped concert `.mp4` / public test `.m3u8` streams paired with Supabase Realtime Presence viewer counters (`0` RTMP ingest ops overhead during 24h); Production wires FOH RTMP into Cloudflare Stream / Mux LL-HLS.
  4. **`Urmează:` Horizontal Lineup Carousel:** *(Corrected from mockup typo `Urmeaza:` -> **`Urmează:`** under Priority 1 comma-below diacritic rules!)* Compact `#4A2552` cards showing artist name (`ALEX VELEA`, `MGK`), `Început` / `Final` timestamps, right-side artist cutout, and bell-alert opt-in synced to **`Setări` (`Program scene și concerte`)** + Page 11 **`Notificări`** (`T-15m` & schedule change alerts).

### B. Dynamic LIVE Pinning, Canceled-Set Fan Relief & Rolling Local Bookmark Alerts
- **Dynamic LIVE Pinning, Canceled-Set Fan Relief & Rolling Local Bookmark Alerts:** Priority-ordered `LIVE ACUM` hero + `Urmează:` cards sync online schedule overrides (`effective_start_utc`) via sub-1 KB delta JSON and compute `LIVE · Scheduled` completely offline from calibrated clock windows. If Ops marks a headliner `CANCELED` or `DELAYED > 90m`, a high-contrast **`SET ANULAT` Fan Relief Banner** surfaces cleanly above the hero (*"Revendică ramburs / Mergi la apă pe Hartă"* — writing to standalone `ticket_refund_requests` / `tickets.ticket_status` RPC without needing Tier 5 wallets, or crediting `wristband_wallets` when `ENABLED_TIERS.includes(5)`).
- **Offline Bookmark Notifications (Centralized iOS 64-Slot Budget Manager):** Stored unlimited in `expo-sqlite`; a single **Local Alert Reconciler** allocates Apple's `64` local slots strictly as `8` Tier 5 `+1h` food-safety timers (`+6h` wellness stays an in-app card = `0` slots) + `48` chronological `T-15m` artist alerts + `8` safety headroom slots. Uses Android `SCHEDULE_EXACT_ALARM` prompt and deterministic `bm_{artist_id}` IDs.

### C. Costinești Set-Time Hyper-Local Weather (`23 KB` Server-Cached JSON)
- **Geographic Catch:** DWD `ICON-D2` stops west of Romania. Therefore, a single server cron polls:
  1. **Open-Meteo** (`DWD ICON-EU` 6.5 km + `ECMWF IFS` 9 km, every 15 min = `96 calls/day`, free keyless in hackathon / paid or self-hosted in prod; **OpenWeatherMap One Call 3.0** `1,000/day` commercial fallback).
  2. **Romanian ANM Open Data (`ALARO-4` 4 km CC BY 4.0) + MeteoAlarm CAP 1.2** (every 2–5 min) for authoritative **Constanța Yellow/Orange/Red coastal storm banners**.
- Phones cache `weather_costinesti.json` (`23 KB`, `s-maxage=300`) in MMKV/SQLite and map `[effective_start_utc, effective_end_utc]` completely offline onto each artist card (`27°C · 10% Rain · Gusts 24 km/h`).

---

## 4. Tab 3: High-Concurrency Numberless Voting Bar & Dead-Signal Flashlight Sync

### A. Live Ticket-Locked Like / Dislike Bar
- **Strict Rules & Artist-Safe Controls:** Restricted to **linked ticket holders** (server-minted JWT `ticket_id`), **1 vote per artist**, **active strictly while `artist.status === "LIVE"`** (plus a `5-second` network-flight grace buffer; `HTTP 409 Conflict` once `ENDED`—showing *"Live set ended — voting closed"* honestly if signal returns late), and **toggleable during LIVE with a 5-second per-ticket cooldown**.
- **Anti-Brigade & Artist Empathy Guards (Judge 1 & 3 Refinement):**
  - **UI Bar:** Renders the **numberless green-left vs. red-right bar** (`#22C55E` vs. `#EF4444` for `>= 4.5:1` dark-mode contrast, `2 px` center tick + thumb anchors) along the bottom of the LIVE card **only after a minimum quorum (`>= 25` verified ticket votes)** so 2 early trolls cannot flash an `80%` red bar *(Orchestrator Laptop 4's stage demo seed pre-populates `>= 25` verified demo votes on the showcase `LIVE` artist so live judge taps immediately move the bar on stage)*.
  - **Artist / FOH Mode Switch (`voting_visibility`):** Artists/Ops can set a stage to `PUBLIC_BAR` (default) or `PRIVATE_FOH_PULSE` (displays a positive **"Live Crowd Hype Meter"** publicly while routing any negative audio/vibe alerts privately to FOH Ops—protecting artist morale & festival PR).
- **Write & Fan-Out Scaling:**
  - *Write Path (750 TPS burst safe):* **Upstash Redis atomic Lua script** updates `votes:{artist_id}` & `tally:{artist_id}` (`0` Postgres row locks!) and appends to a Redis Stream drained **every 5 seconds by Builder Laptop 2's Modal/worker loop** into Postgres (`pg_cron` 1-min ceiling avoided).
  - *Read Path:* **24h Demo (`<= 200` phones):** Supabase Realtime Broadcast (`1–2s` aggregated ratio ticks). **50k–100k Festival Production:** **Cloudflare CDN edge-cached 2-second HTTP JSON polling** (`Cache-Control: public, s-maxage=2, stale-while-revalidate=5`)—eliminating `USD 6,750–13,500` in metered WebSocket fan-out fees and surviving cell blackouts via optimistic local animation (while LIVE).

### B. Dead-Signal Crowd Flashlight Sync (`< 50 ms` Skew, `<= 2.5 Hz` Epilepsy-Safe)

```mermaid
flowchart TD
    PreCache["Pre-Venue Sync: 95 KB Gzipped Light-Show Script (t_offset_ms, pattern, intensity)"] --> Clock["Local Monotonic Clock (elapsedRealtimeNanos / CACurrentMediaTime) via 3-Ping Min-RTT SNTP / Android GnssClock"]
    T1["Tier 1 (Prod): 1-Hop Directional BLE ADV_NONCONN_IND FOH Beacons"] --> Engine["Cue Dispatcher"]
    T2["Tier 2 (Offline Acoustic): 600ms Pre-Lead 16.5-18.2 kHz Chirp (Delay Towers + GPS Sound-Flight Offset)"] --> Engine
    T3["Tier 3 (Hackathon Demo / LTE): Future-Dated Supabase Cue (start_at_utc = now + 2000ms)"] --> Engine
    Clock --> Engine
    Engine -->|"Clamp <= 2.5 Hz (PSE-Safe) / <= 0.5 Hz Gentle"| Gate{"Camera Closed & Thermal OK?"}
    Gate -->|"Yes"| Torch["Headless react-native-torch-nitro (Zero AVCaptureSession)"]
    Gate -->|"Thermal Serious / Camera In Tab 1 / Gentle Glow"| Screen["Full-Screen Max-Brightness Safe Mosaic (#FF6B6B/#F59E0B/#38BDF8/#A855F7/#22C55E — NO Saturated Red!)"]
```

- **Why Pure 18–20 kHz Ultrasonic Fails Alone:** ISO 9613-1 humid coastal air strips `40.6–66.0 dB` at `150–200 m`, PA enclosures roll off above `18 kHz`, `110 dB` pit mic AGC clips ultrasonic tones, and `346.7 m/s` speed of sound creates `577 ms` crowd ripples. Production prioritizes **Tier 1 (FOH 1-hop directional BLE `ADV_NONCONN_IND` beacons)** controlled directly from the FOH/Artist lighting console, backed by **Tier 2 (delay-tower `16.5–18.2 kHz` spread-spectrum fallback)** + **SNTP/GNSS monotonic timeline**.
- **Live Stage Demo Guarantee (`< 50 ms` Skew):** On join, each demo phone runs a **3-ping minimum-RTT clock-offset handshake** against the server; hitting "Start Lightshow" broadcasts a **future-dated timestamp (`start_at_utc = server_now + 2000 ms`)** so all 4+ phones pre-schedule their local hardware timers simultaneously (`< 15 ms` visual skew despite `40–150 ms` WebSocket jitter), automatically degrading with a subtle non-blocking toast to **Full-Screen Color Mosaic** when filming in Tab 1 or in **Gentle Glow Mode**.
