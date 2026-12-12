---
name: 03-bump-fog-of-war-map
description: Governs StageBuddy Tab Harta (Pages 5-7 light Costinesti pastel .pmtiles + friend pins AM/IO + offline footpath Traseu + 2048x1536 WebP TextureView, 8-layer Z-Order pinning Medical/WC/Exit/Info above feathered Skia 5m Fog-of-War mist, 15m grid 95%=100%, Bump edge-zoom + stepper, Ops Storm Mode, Indoor Walk Simulator, and 9:16 Share Map Card).
compatibility: Expo SDK 58 (RN 0.88), MapLibre RN v11 (dev-client only), @shopify/react-native-skia, Reanimated 4
metadata:
  owner: stagebuddy-hackstage-2026
  version: "2.0"
  master-dependency: 00-master-ui-tokens-and-anti-slop
---

# Skill 03 — Tab `Hartă` (`Traseu`, Friend Pins, Skia Fog-of-War & Ops Storm Mode)

> Inherit base Plum Editorial Light + Night/Sunlight tokens, typography, springs, and Anti-Slop rules from `.agents/skills/00-master-ui-tokens-and-anti-slop/SKILL.md`. Requires `expo-dev-client` (NEVER Expo Go). Zero `.ts`/`.tsx`/`.py` source code before **Dec 12, 2026**.

---

## Block 1: Locked `Hartă` Tokens (Pages 5–7 Editorial Light + Optional Night/Sun) & 8-Layer Z-Order

| Map Layer Token | Plum Editorial Light (DEFAULT) | Night OLED / Sunlight HBM | Visual Separation & Z-Order Placement |
| :--- | :--- | :--- | :--- |
| `map.ground` / `park` (Z-0) | `#EFEFE7` / `#C7E5A9` | `#182130` / `#223026` | Pastel Costinești basemap (`androidView="texture"`, `pitch=0°`, `bearing=0°` locked; `2048×1536` WebP `12 MB` RGBA). |
| `map.water` / `path` (Z-0) | `#8ECAE6` / `#FFFFFF` | `#050C18` / `#3B4D66` | Coastal canal/shoreline (`2 pt` rim visible through fog so orientation never vanishes). |
| `map.zoneHighlight` (Z-1) | `rgba(148,40,170,0.16)` / Food `rgba(230,126,34,0.18)` | `#FB7185`/`#FBBF24` `45% α` hatch | Active tapped POI highlight OR GPU SDF `45°` VIP/Backstage hatch + padlock centroid. |
| `map.routeLine` (Z-2) | Dotted `#9428AA` (`6 pt` pitch) | Dotted `#C084FC` / `#67E8F9` | Offline Dijkstra/A* footpath route over bundled `venue_walk_edges` (`< 2 ms`, `350 m · 4 min pe jos`). |
| `map.fog.tint` (Z-3) | `#2D1438` (`52% α` / `28%` Storm) | `#070A10` (`72% α` / `35%`) | Cached offscreen `420×320` feathered `SkImage` (`<= 0.53 MB` RGBA / `131 KB` Alpha8; `.dispose()` on replace). |
| `ops.shelter` / `ops.exit` (Z-4) | `#FCD34D` / `#22D3EE` (`5 pt` dark-cased) | Same (`6 pt` in Sun) | Ops Storm Shelter & staggered Costinești Train/DN39 exit corridors in Storm/Evacuation Mode. |
| `pin.medical` (Z-5 **ABOVE FOG**) | `#FFFFFF` on `#E11D48` (`36 pt`) | Same + `2 pt` halo | **Strictly Z-5 > Z-3** so fog NEVER obscures aid (`Medical` accessible both on map & filter strip!). |
| `pin.stage`/`food`/`wc`/`info` (Z-5) | Stage `#9428AA`/`#6366F1` • Food `#E67E22` • WC `#0D9488` • Info `#2563EB` (`36×36 r=10` + pill label) | Same + `2 pt #090B0E` halo | Exact Page 5–7 color squircles + accessible shadow tree; never buried under Skia fog. |
| `beacon.user` & `friends` (Z-6) | User `#2563EB` `16 pt` (`#FFF` + light-blue aura); Friends `AM` `#9428AA` / `IO` `#DF2349` circles | Same (`+ 2 px #FFF` ring) | Strict **GDPR RLS**: friend pins render ONLY for `accepted` friendships where target `share_location_on_map === true`. |

---

## Block 2: ASCII Screen Anatomy — Pages 5–7 (`Traseu` + All POIs) & Ops Storm / Share Card

```text
PAGES 5-7: HARTĂ (#FFFFFF / Pastel Map)   2B: OPS STORM OVERLAY & FLOOR STATS CARD
+-----------------------------------+     +----------------------------------------+
| Hartă                [👥●][⚙][🔔●]|     | [! ALERTĂ FURTUNĂ: Mergi spre adăpost!]|
| [ 🔍 Caută scenă, WC, restaurant ]|     |----------------------------------------|
| [*Scene*] [Mâncare] [WC] [Info][+]|     | Ceața 28% α -> [=====> ADĂPOST BERĂRIA]|
| +-------------------------------+ |     |             -> [-----> IEȘIRE TREN 3m] |
| |               +--------+  [+ ]| |     +----------------------------------------+
| |  [WC]         |((🎙))  |  [- ]| |
| |           [i] |Main Stg| (AM) | |     PAGE 5-6 BOTTOM POI CARD (Selected):
| |~~~~~~~~~~~~~~~~+---•----+~~~~~| |     +----------------------------------------+
| |      [🍽 Food]     •          | |     | [ 🎙 ] Main Stage         [↗ Traseu] |
| |        (IO)       •           | |     |        350 m · 4 min pe jos (#9428AA->)|
| |         (●) • • •             | |     +----------------------------------------+
| +-------------------------------+ |
| [ 🎙 Main Stage · 350 m · 4 min ] |     2C: 9:16 SHARE MAP CARD (1080x1920):
+-----------------------------------+     | TOP 250px CLEAR -> HARTĂ CURĂȚATĂ 68%  |
 | [ (🤝)(📊)[(📍)](🏠)(🍴)(🎙) ] |        | 4.2 km · 6/8 Zone -> BOTTOM 250px CLEAR|
```

### Bump Physicality, Offline Footpath Routing & Safe Scoring Math
- **Right-Edge Vertical Edge-Zoom + Page 5–7 `[+ / −]` Stepper:** Keep `[+ / −]` card top-right (`44×88 pt`, `#FFF`) paired with invisible `32 pt` right-edge Gaussian drag (`14` discrete haptic ticks, `>= 55 ms` debounce, `z = 15.5–19.0`; never left edge to protect iOS back-swipe).
- **Offline `< 2 ms` `Traseu` Engine:** Uses `venue_walk_edges` footpath graph bundled in `venue_bundle_v{seq}.json` (`~15 KB`) so dotted purple routing (`350 m · 4 min pe jos`) works completely offline at Main Stage.
- **Two-Grid Fog Math + Indoor Simulator:** Visual mist = `5 m` `105×80` `8.20 KB` Alpha8 (`420×320` Skia `SkImage`); canonical Tab `Clasament` scoring = `15 m` `35×27` (`945` cells, **`95%` reachable = `100%`**, wide-plaza checkpoints only—zero Medical sprint checkpoints!). Tapping **`Versiunea 1.0.0`** `5×` in `Setări` toggles **Indoor HALO Demo Walk Simulator** cleanly without polluting production `map_first_100_finishers`.

---

## Block 3: Exhaustive 6-State Matrix

| State | Visual & Hardware Behavior | Motion / Haptic | Bilingual Copy (`RO` / `EN`) |
| :--- | :--- | :--- | :--- |
| **1. Exploring / All POIs (Page 7)** | Pastel map + `AM`/`IO` friend circles + color squircle POIs (`WC`, `Info`, `Food`, `Stage`, `Medical`). | `impactAsync(Light)` only at `+5%` `15 m` milestones. | `68% Explorat · 6/8 Zone` / `68% Explored · 6/8 Zones` |
| **2. POI Selected + `Traseu` (Pages 5–6)** | Soft zone polygon + dotted purple `#9428AA` path + crisp bottom `350 m · 4 min pe jos` + `[Traseu]` pill. | Camera pans smoothly (`380 ms`) framing user + POI. | `350 m · 4 min pe jos · Traseu` / `350 m · 4 min walk · Route` |
| **3. Filter / Search / Edge-Zoom** | Single-tap category chips (`Scene`, `Mâncare`, `WC`, `Info`, `Medical`) isolate matching markers; `+ / −` & Edge-Zoom zoom cleanly. | `selectionAsync` / `Clock_Tick` at `14` detents. | `Caută scenă, WC, restaurant…` / `Search stage, WC, food…` |
| **4. Restricted Zone / VIP Check** | Hatched `45°` VIP/Backstage overlay + non-blocking `3.5 s` bottom toast above card (`0` blocking modals). | `impactAsync(Soft)` (`200 ms` in / `3.5 s` out). | `Necesită bilet VIP în această zonă` / `VIP Pass required here` |
| **5. Ops Storm / Evacuation Mode** | Fog drops (`28%–35%`), top `52 pt` amber banner + Amber shelter & Cyan train/DN39 corridors. | `notificationAsync(Warning)` + screen-reader alert. | `ALERTĂ FURTUNĂ: Spre adăpost!` / `STORM MODE: Head to shelter` |
| **6. Friend Privacy Off / 100% Share** | `Setări -> Locația mea pe hartă OFF` hides user beacon from friends instantaneously; `95%` unlocks `9:16` Share Card. | `notificationAsync(Success)` once on First-100 ACID. | `Locația ascunsă` / `Distribuie harta` |

---

## Block 4: Binary `DO / DO NOT` Expo SDK 58 Guardrails

| DO (Mandatory Standard) | DO NOT (Hard Rejection) |
| :--- | :--- |
| **DO** run `@maplibre/maplibre-react-native` v11 inside `expo-dev-client` with **`androidView="texture"`**, locked **`pitch=0°`/`bearing=0°`**, cached `420×320` `.dispose()` Skia mist, and offline `venue_walk_edges` Dijkstra dotted `Traseu`. | **DO NOT** run MapLibre in Expo Go, leave Android `GLSurfaceView` (breaks Skia), allocate full-screen 3× blurs, drive mist via `useState`, or depend on live Google Directions API at Costinești. |
| **DO** enforce Page 10 **`Locația mea pe hartă`** + `friendships(status='accepted')` RLS on all `AM`/`IO` friend markers, and show the Friends (`app/friends.tsx`) button top-right. | **DO NOT** expose user locations to unaccepted users, show Snap Map public heatmaps/ads, or leave friends' stale pins (`> 10 min`) lingering on map. |
| **DO** pin **Medical, WC, Exits, Info & Water strictly at Z-5 ABOVE Fog (Z-3)** (`2 pt` halo + accessible shadow tree) and expose **`Medical`** directly on the filter strip. | **DO NOT** bury Medical/WC markers below fog, put First-100 speed checkpoints near Medical tents, or render Bump `24 MB/pin` cutouts. |

---

## Block 5: External Verification Gate ("Definition of Done")
1. On mid-range physical Android (`TextureView`), test Page 5–7 search/filtering, dotted offline `Traseu` (`350 m · 4 min pe jos`), `14`-detent Edge-Zoom + `[+ / −]` buttons, Indoor Walk Simulator (`5×` `Versiunea 1.0.0`), and `.pbf` Romanian diacritics (`Hartă`, `Mâncare`, `Ieșire`, `Adăpost`).
2. Verify toggling Page 10 `Locația mea pe hartă` immediately hides `IO`/`AM` pins over Realtime, Ops Storm Mode renders Amber/Cyan evacuation corridors cleanly, and `Share Map Card` keeps `250 px` top/bottom Story clear zones.
