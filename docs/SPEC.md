# StageBuddy (`stagebuddy://`) — Authoritative Tier 1 Shared Specification (`docs/SPEC.md`)

> **Single Source of Truth for all StageBuddy workers (`S1`–`S11`).**
> Read this file together with `.agents/skills/00-master-ui-tokens-and-anti-slop/SKILL.md` and `.agents/skills/01-social-video-and-bottom-nav/SKILL.md` before writing any code.
> **Strict Rule:** Stay inside your subtask's `FILES YOU OWN` paths. Never invent alternative endpoints, token names, or database column names.

---

## 1. Product Identity & Tier Gating Contract (`ENABLED_TIERS`)

- **App Name:** `StageBuddy`
- **Deep-Link Scheme:** `stagebuddy://`
- **Bilingual Support:** `RO | EN` (`locale: "ro" | "en"`, default `"ro"`)
- **Active Tier Flag:** `ENABLED_TIERS: readonly number[] = [1]` (Tier 1 Core Must-Ship).
- **Floating Pill Dock Display Order:** `[6, 4, 2, 1, 5, 3]` -> `[Colaborări, Clasament, Hartă, Acasă, Mâncare, Scenă]`, filtered strictly by `ENABLED_TIERS.includes(tier)`.
  - When `ENABLED_TIERS.length === 1`: **Bottom dock is completely hidden** (`0` `"Coming Soon"` / `"În curând"` stubs).
  - When `ENABLED_TIERS.length >= 2`: Renders `N` equal-width slots inside the `68 pt` floating gradient pill (`borderRadius: 28`, `12 pt` side inset, `bottomInset + 8 pt`).
  - **Initial Route:** `app/(tabs)/index.tsx` (`Acasă`).
  - **Deep-Link & Modal Guards:** Every disabled tier tab MUST set `href: null` in `app/(tabs)/_layout.tsx` **AND** enforce an explicit deep-link entry guard that redirects to `/`. Global modals `app/settings.tsx` (`Setări`) and `app/notifications.tsx` (`Notificări`) MUST filter sections, toggles, category chips, and notification rows strictly by `required_tier === 0 || ENABLED_TIERS.includes(required_tier)`.
  - `campaign_id` in `Acasă` defaults to `null` whenever `!ENABLED_TIERS.includes(6)`.

---

## 2. Monorepo Layout & Zero-Overlap Subtask Ownership

| Subtask | Role | Exclusive File Ownership (`paths`) |
| :--- | :--- | :--- |
| **S1** | `backend` | `packages/shared/**` |
| **S2** | `backend` | `supabase/config.toml`, `supabase/migrations/**`, `supabase/seed.sql`, `supabase/tests/schema.test.mjs` |
| **S3** | `backend` | `supabase/functions/**`, `supabase/tests/functions.test.mjs` |
| **S4** | `backend` | `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/mobile/eas.json`, `apps/mobile/tsconfig.json`, `apps/mobile/babel.config.js`, `scripts/check-invariants.mjs` |
| **S5** | `ai-worker` | `services/ai-worker/pyproject.toml`, `services/ai-worker/agent1/**`, `services/ai-worker/tests/test_agent1.py` |
| **S6** | `ai-worker` | `services/ai-worker/app.py`, `services/ai-worker/modal_app.py`, `services/ai-worker/agent2/**`, `services/ai-worker/tests/test_agent2.py` |
| **S7** | `frontend` | `apps/mobile/app/_layout.tsx`, `apps/mobile/app/(tabs)/_layout.tsx`, `apps/mobile/src/components/ui/**`, `apps/mobile/src/state/**`, `apps/mobile/tests/nav-and-dock.test.ts` |
| **S8** | `frontend` | `apps/mobile/app/settings.tsx`, `apps/mobile/app/notifications.tsx`, `apps/mobile/src/features/settings/**`, `apps/mobile/tests/settings-notifications.test.ts` |
| **S9** | `frontend` | `apps/mobile/app/(tabs)/index.tsx`, `apps/mobile/src/features/video/**`, `apps/mobile/tests/video-flow.test.ts` |
| **S10** | `frontend` | `apps/studio-web/**` |
| **S11** | `integrator` | `tests/e2e/**`, `README.md` |

---

## 3. Locked Design Tokens & Non-Negotiable UI / Legal Invariants

### 3.1 Single Styling Engine
- `apps/mobile` MUST use **typed `StyleSheet.create` backed ONLY by `packages/shared/src/theme/tokens.ts`** + `expo-linear-gradient`.
- **BANNED:** NativeWind (`className=`), raw `#RRGGBB` hex literals inside mobile components/screens outside `packages/shared/src/theme/tokens.ts`, deprecated `expo-av`, deprecated `react-native` `SafeAreaView` (import from `react-native-safe-area-context`), `FlatList` for feeds/lists (use `@shopify/flash-list` v2 without `estimatedItemSize`), core `<Image>` in lists (use `expo-image` with `recyclingKey`), `EXPO_PUBLIC_*` secret keys.

### 3.2 Canonical Theme Modes (`ThemeMode = "light_plum" | "night_oled" | "sunlight_hbm"`)
Default mode: `"light_plum"`. Exact token keys exported from `packages/shared/src/theme/tokens.ts`:

| Token Key | `light_plum` (DEFAULT) | `night_oled` | `sunlight_hbm` |
| :--- | :--- | :--- | :--- |
| `bg.canvas` | `#FFFFFF` | `#090B0E` | `#000000` |
| `bg.feedCanvasStart` | `#3B1945` | `#090B0E` | `#000000` |
| `bg.feedCanvasEnd` | `#260F2E` | `#090B0E` | `#000000` |
| `bg.surface` | `#FFFFFF` | `#12161D` | `#0D1117` |
| `bg.sunken` | `#F4F3F8` | `#1A202B` | `#1E2633` |
| `brand.plum` | `#4A2552` | `#2D1438` | `#240F2D` |
| `brand.navy` | `#252A4A` | `#171C33` | `#14192E` |
| `brand.orchidStart` | `#9428AA` | `#8C2398` | `#8C2398` |
| `brand.orchidEnd` | `#C22DA6` | `#B02596` | `#B02596` |
| `brand.dockEnd` | `#A82291` | `#9E1F86` | `#9E1F86` |
| `brand.orchidSoft` | `#F4E6F8` | `#2D1736` | `#361C42` |
| `brand.orchidText` | `#8C2398` | `#E879F9` | `#F0ABFC` |
| `border.hairline` | `#E6E7EE` | `rgba(255,255,255,0.08)` | `#64748B` |
| `border.input` | `#CBD5E1` | `rgba(255,255,255,0.34)` | `#94A3B8` |
| `text.primary` | `#111827` | `#F8FAFC` | `#FFFFFF` |
| `text.secondary` | `#525B6B` | `#A3B1C6` | `#DCE3EC` |
| `text.muted` | `#636C7C` | `#8A99AF` | `#B8C4D4` |
| `accent.coral` | `#DF2349` | `#E11D48` | `#E11D48` |
| `accent.gold` | `#F5C542` | `#FBBF24` | `#FDE047` |
| `accent.silver` | `#A8B0BC` | `#CBD5E1` | `#F1F5F9` |
| `accent.bronze` | `#CD853F` | `#F59E6C` | `#FDBA74` |
| `status.positive` | `#22C55E` | `#22C55E` | `#4ADE80` |
| `status.negative` | `#EF4444` | `#EF4444` | `#F87171` |
| `status.warning` | `#F59E0B` | `#F59E0B` | `#FBBF24` |

### 3.3 Typography, Romanian Diacritics, Safety & Privacy Mandates
- **Unicode Comma-Below ONLY:** `Ș/ș` (U+0218/U+0219), `Ț/ț` (U+021A/U+021B), `ă`, `â`, `î`. Always `Urmează:` (never `Urmeaza:`). **ZERO Turkish cedillas** (`\u015E`, `\u015F`, `\u0162`, `\u0163`).
- **Numeric Columns:** `fontVariant: ["tabular-nums"]`, `lineHeight >= 1.33x`.
- **Epilepsy & Safety:** Hard clamp any flash rate `<= 2.5 Hz` (`<= 0.5 Hz` Gentle Glow); ban full-screen saturated red (`#FF0000`, `#DC2626`, `#EF4444`).
- **GDPR Art. 25 Privacy-by-Default:** `user_settings.share_location_on_map DEFAULT false`, `user_settings.is_public_account DEFAULT false`, `videos.is_public DEFAULT false`.
- **TikTok Export Compliance (Page 8–9 Export Sheet):**
  - NO pre-selected privacy dropdown default (`privacy_level: null` until user chooses).
  - Unchecked interaction toggles (`allow_comment: false`, `allow_duet: false`, `allow_stitch: false`) and unchecked commercial disclosure toggles (`brand_content_toggle: false`).
  - Explicit Music Usage Confirmation notice shown before TikTok Direct Post / Share Kit.
  - Editable sidecar caption with **max 5 `#hashtags`**; `burn_into_video: false` always.
  - Sequential stepper (`1/3 StageBuddy -> 2/3 TikTok -> 3/3 Instagram/Facebook`) using `expo-sharing` + `expo-file-system` + `expo-clipboard` (never simultaneous OS share sheets).
- **70/30 Authenticity Lock (Agent 2):** User's own footage MUST remain `60%–80%` of edited clip duration (`broll_ratio <= 0.30`). Universal 9:16 safe box: `823x960` (`x: 65-888, y: 288-1248`). Target `-14 LUFS`, `130 Hz` high-pass crowd J-cuts (`15%–25%`), `1–2` frame (`33–67 ms`) beat anticipation.

---

## 4. PostgreSQL 15 + PostGIS Tier 1 Schema & JWT Claims

### 4.1 Server-Signed JWT Claims (`custom_access_token_hook`)
Injected into `app_metadata`:
```ts
export interface TicketJwtClaims {
  ticket_id: string | null;
  ticket_tier: "GA" | "PROMENADE" | "VIP" | "BACKSTAGE" | null;
  is_adult_18_plus: boolean;
  age_tier: "18_PLUS_VERIFIED" | "MINOR_OR_UNVERIFIED";
  parental_consent_ok: boolean;
  app_role: "attendee" | "artist_manager" | "wbt_ops" | "admin";
}
```

### 4.2 Core Tier 1 Tables (`supabase/migrations/`)
1. `profiles(user_id uuid PK FK auth.users, display_name text NOT NULL, handle text UNIQUE NOT NULL, avatar_url text NULL, initials text NOT NULL, avatar_color text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`
2. `user_settings(user_id uuid PK FK auth.users, notif_stages_concerts boolean NOT NULL DEFAULT true, notif_brand_collabs boolean NOT NULL DEFAULT true, notif_food_offers boolean NOT NULL DEFAULT false, locale text NOT NULL DEFAULT 'ro' CHECK (locale IN ('ro','en')), share_location_on_map boolean NOT NULL DEFAULT false, is_public_account boolean NOT NULL DEFAULT false, theme_mode text NOT NULL DEFAULT 'light_plum' CHECK (theme_mode IN ('light_plum','night_oled','sunlight_hbm')), expo_push_token text NULL, updated_at timestamptz NOT NULL DEFAULT now())`
3. `notifications(id uuid PK DEFAULT gen_random_uuid(), user_id uuid NOT NULL FK auth.users, category text NOT NULL CHECK (category IN ('stage','collab','food','leaderboard','video','safety')), title_i18n jsonb NOT NULL, body_i18n jsonb NOT NULL, icon_type text NOT NULL, accent_token text NOT NULL, deep_link_path text NOT NULL, required_tier smallint NOT NULL DEFAULT 1, is_read boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now())`
4. `tickets(id uuid PK DEFAULT gen_random_uuid(), organizer_tenant_id uuid NOT NULL, ticket_code text UNIQUE NOT NULL, ticket_status text NOT NULL DEFAULT 'VALID' CHECK (ticket_status IN ('VALID','REFUND_REQUESTED','CANCELED','TRANSFERRED')), user_id uuid NULL FK auth.users, ticket_tier text NOT NULL CHECK (ticket_tier IN ('GA','PROMENADE','VIP','BACKSTAGE')), dob date NULL, is_adult_18_plus boolean NOT NULL DEFAULT false, age_tier text NOT NULL DEFAULT 'MINOR_OR_UNVERIFIED' CHECK (age_tier IN ('18_PLUS_VERIFIED','MINOR_OR_UNVERIFIED')), parental_consent_ok boolean NOT NULL DEFAULT false, wristband_qr_uid text UNIQUE NOT NULL, linked_at timestamptz NULL)`
5. `video_templates(id uuid PK DEFAULT gen_random_uuid(), trend_id text UNIQUE NOT NULL, trend_rank smallint NOT NULL, category text NOT NULL CHECK (category IN ('prietenie','dans','mancare','noapte','general')), title_i18n jsonb NOT NULL, target_age_range text NOT NULL, theme_i18n jsonb NOT NULL, duration_sec int NOT NULL, preview_video_url text NOT NULL, preview_card_theme text NOT NULL DEFAULT 'plum' CHECK (preview_card_theme IN ('plum','navy')), usage_count int NOT NULL DEFAULT 0, recipe_yaml jsonb NOT NULL, is_active boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now())`
6. `trend_playbooks(id uuid PK DEFAULT gen_random_uuid(), playbook_version text UNIQUE NOT NULL, markdown_body text NOT NULL, candidates_scanned int NOT NULL DEFAULT 0, clusters_selected int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now())`
7. `artist_broll_packs(id uuid PK DEFAULT gen_random_uuid(), artist_id uuid NULL, artist_name text NOT NULL, lighting_tag text NOT NULL, camera_motion text NOT NULL, r2_clip_url text NOT NULL, duration_sec numeric(5,2) NOT NULL, is_rights_cleared boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now())`
8. `videos(id uuid PK DEFAULT gen_random_uuid(), organizer_tenant_id uuid NOT NULL, user_id uuid NOT NULL FK auth.users, template_id uuid NULL FK video_templates(id), performance_id uuid NULL, matched_isrc text NULL, play_offset_ms int NOT NULL DEFAULT 0, audio_tier text NOT NULL DEFAULT 'TIER_A_GLOBAL' CHECK (audio_tier IN ('TIER_A_GLOBAL','TIER_A_BRAND_AD','TIER_B_ORGANIC')), audio_label text NOT NULL, artist_id uuid NULL, caption text NOT NULL DEFAULT '', hashtags text[] NOT NULL DEFAULT '{}', raw_storage_path text NOT NULL, r2_mp4_url text NOT NULL, likes_count int NOT NULL DEFAULT 0, comments_count int NOT NULL DEFAULT 0, saves_count int NOT NULL DEFAULT 0, shares_count int NOT NULL DEFAULT 0, views_count int NOT NULL DEFAULT 0, is_public boolean NOT NULL DEFAULT false, status text NOT NULL DEFAULT 'READY' CHECK (status IN ('PROCESSING','READY','RETAKE_REQUIRED','BLOCKED_SAFETY','ARCHIVED')), trend_id text NOT NULL, usability_score int NOT NULL DEFAULT 0, pr_safety_flag boolean NOT NULL DEFAULT false, perceptual_hash text NULL, sidecar_json jsonb NOT NULL DEFAULT '{}'::jsonb, artist_pool_opt_in boolean NOT NULL DEFAULT false, swipe_status text NOT NULL DEFAULT 'PENDING' CHECK (swipe_status IN ('PENDING','APPROVED_ARTIST_QUEUE','RECUT_REQUESTED','ARCHIVED')), campaign_id uuid NULL, created_at timestamptz NOT NULL DEFAULT now())`
9. `video_likes(video_id uuid NOT NULL FK videos(id) ON DELETE CASCADE, user_id uuid NOT NULL FK auth.users, created_at timestamptz NOT NULL DEFAULT now(), PK(video_id, user_id))`
10. `video_comments(id uuid PK DEFAULT gen_random_uuid(), video_id uuid NOT NULL FK videos(id) ON DELETE CASCADE, user_id uuid NOT NULL FK auth.users, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`
11. `video_saves(video_id uuid NOT NULL FK videos(id) ON DELETE CASCADE, user_id uuid NOT NULL FK auth.users, created_at timestamptz NOT NULL DEFAULT now(), PK(video_id, user_id))`
12. `user_follows(follower_id uuid NOT NULL FK auth.users, target_user_id uuid NOT NULL FK auth.users, created_at timestamptz NOT NULL DEFAULT now(), PK(follower_id, target_user_id))`

**Mandatory RLS & Triggers:**
- `videos.is_public` MUST default `false`; publish RPC derives `is_public = (user_settings.is_public_account AND parental_consent_ok)`.
- `video_likes`, `video_comments`, `video_saves` triggers atomically increment/decrement `likes_count`, `comments_count`, `saves_count` on `videos`.
- `notifications` RLS: user reads/marks only `user_id = auth.uid()`.
- `tickets` RLS: user reads only `user_id = auth.uid()`; writes only via service-role Edge Function.

---

## 5. Exact REST / Edge Function & AI Worker Contracts

### 5.1 Supabase Edge Functions (`supabase/functions/`)
1. `GET /functions/v1/feed?cursor=<str>&limit=<int>`
   - Response `200`: `{ items: FeedVideo[], next_cursor: string | null }`
   - `FeedVideo`: `{ id, user_id, author_handle, author_initials, author_avatar_color, template_id, trend_id, r2_mp4_url, caption, hashtags, audio_label, audio_tier, likes_count, comments_count, saves_count, shares_count, views_count, viewer_liked, viewer_saved, viewer_following, is_public, artist_pool_opt_in, usability_score, pr_safety_flag, swipe_status, created_at }`
2. `GET /functions/v1/templates?category=toate|prietenie|dans|mancare|noapte`
   - Response `200`: `{ items: VideoTemplate[], playbook_version: string }`
3. `POST /functions/v1/videos/:id/engage` (also accept `video_id` in JSON body if routed directly)
   - Request: `{ action: "like" | "unlike" | "save" | "unsave" | "share" | "comment", comment_text?: string }`
   - Response `200`: `{ video_id: string, likes_count: number, comments_count: number, saves_count: number, shares_count: number, viewer_liked: boolean, viewer_saved: boolean }`
4. `POST /functions/v1/users/:id/follow`
   - Request: `{ action: "follow" | "unfollow" }`
   - Response `200`: `{ target_user_id: string, following: boolean }`
5. `PATCH /functions/v1/user-settings`
   - Request: `Partial<UserSettings>` (`notif_stages_concerts`, `notif_brand_collabs`, `notif_food_offers`, `locale`, `share_location_on_map`, `is_public_account`, `theme_mode`, `expo_push_token`)
   - Response `200`: `{ settings: UserSettings }`
6. `POST /functions/v1/mark-notifications-read`
   - Request: `{ notification_ids?: string[], all?: boolean }`
   - Response `200`: `{ updated_count: number }`
7. `DELETE /functions/v1/delete-account`
   - Response `200`: `{ deleted: true, deleted_at: string }`
8. `POST /functions/v1/link-ticket`
   - Request: `{ ticket_code: string, dob: string /* YYYY-MM-DD */, parental_consent_token?: string }`
   - Response `200`: `{ linked: true, claims: TicketJwtClaims }`
   - Error `403`: `{ error: "PARENTAL_CONSENT_REQUIRED" }` if age `< 16` without `parental_consent_token`
   - Error `404`: `{ error: "TICKET_NOT_FOUND" }`
   - Error `409`: `{ error: "TICKET_NOT_VALID" }` if `ticket_status !== "VALID"`

### 5.2 AI Worker HTTP API (`services/ai-worker/app.py`)
1. `GET /health` -> `{ ok: true, service: "stagebuddy-ai-worker", mode: "live" | "sandbox" }`
2. `POST /v1/run-agent1`
   - Request (optional): `{ regions?: string[], max_candidates?: number, dry_run?: boolean }`
   - Response `200`: `{ playbook_version: string, playbook_markdown: string, templates: VideoTemplate[], candidates_scanned: number, clusters_selected: number }`
   - Formula: `Score = (views * 0.1) + likes` + 4 sanity gates (`publish_age_hours <= 72` relaxing to `168` if `< 200`, `0.02 <= likes/views <= 0.45`, `views >= 10000`, `velocity = Score / max(publish_age_hours, 1)` -> `RISING_FAST`), immediate GDPR PII strip, max 3 templates/song.
3. `POST /v1/edit-video`
   - Request:
     ```json
     {
       "raw_storage_path": "raw/demo/clip-01.mp4",
       "template_id": "tpl-squad-festival",
       "trend_id": "trend-squad-01",
       "campaign_id": null,
       "audio_tier": "TIER_A_GLOBAL",
       "luma_samples": [64, 72, 85],
       "sharpness_var": 120.5,
       "mic_clip_ratio": 0.12,
       "mock_safety_flag": false
     }
     ```
   - Response `200`:
     ```json
     {
       "job_id": "job_...",
       "status": "READY",
       "r2_mp4_url": "https://cdn.stagebuddy.ro/edited/job_....mp4",
       "preview_3s_window": { "start_sec": 0.0, "end_sec": 3.0 },
       "usability_score": 86,
       "pr_safety_flag": false,
       "audio_tier": "TIER_A_GLOBAL",
       "sidecar_json": {
         "caption": "Squad-ul complet la festival! #festival #stagebuddy",
         "hashtags": ["#festival", "#stagebuddy"],
         "burn_into_video": false,
         "disclosure_locked": false
       },
       "render_plan": {
         "real_footage_ratio": 0.72,
         "broll_ratio": 0.28,
         "safe_box": "823x960",
         "lufs_target": -14,
         "cuts": [
           { "start_sec": 0.0, "end_sec": 1.5, "source": "user", "beat_offset_ms": -45 }
         ]
       },
       "latency_ms": 9200
     }
     ```
   - Deterministic Gate Behavior:
     - Black pocket (`mean(luma_samples) < 15` or >70% frames `< 18`) or `sharpness_var < 50` -> `status: "RETAKE_REQUIRED"`, `usability_score < 40`.
     - Safety / PR violation (`mock_safety_flag === true`) -> `status: "BLOCKED_SAFETY"`, `pr_safety_flag: true`.
     - `campaign_id` non-null enforces `disclosure_locked: true` (`#publicitate #ad` included, max 5 hashtags, `TIER_A_BRAND_AD` or `"Original Mic / Voice Only"`).
4. `POST /v1/recut-vibe`
   - Request: `{ raw_storage_path: string, target_trend_id: string, campaign_id?: string | null }`
   - Response `200`: same `EditVideoResponse` shape, reusing raw footage with new `trend_id` recipe.

---

## 6. Testing & Sandbox Fallback Requirements (Cross-OS CI)

1. All external cloud services (Supabase, Upstash, Modal, Cloudflare R2, Gemini, Sightengine, YouTube Data API v3, Bright Data) read credentials from environment variables (`.env`) and MUST include a clean deterministic local/in-memory sandbox fallback when env vars are unset so tests pass 100% offline.
2. Node/TypeScript packages (`packages/shared`, `supabase`, `apps/mobile`, `apps/studio-web`) MUST expose tests runnable via `node --test` (using Node 22/24 built-in TypeScript type-stripping or compiled `.mjs`/`.js` helpers so zero Metro/emulator boot is required).
3. Python (`services/ai-worker`) tests MUST use standard library `unittest.TestCase` runnable via `python3 -m unittest discover -s services/ai-worker/tests -p "test_*.py"` (no external test runner required, and compatible with `pytest`).

---

## 7. Tier 2 — Hartă (Pages 5–7, Bump Coastal Map & Friends)

> **Source Authority:** Reconciled from [docs/architecture/02_TAB2_BUMP_MAP_AND_TAB3_LIVE_STAGE_SYNC.md](architecture/02_TAB2_BUMP_MAP_AND_TAB3_LIVE_STAGE_SYNC.md), `.agents/skills/03-bump-fog-of-war-map/SKILL.md`, and `Ecrane_editabile_Canva.pptx.pdf` Pages 5–7.

### 7.1 Tier Gate Lock
- `ENABLED_TIERS` stays `[1]` on `main` until **Tier 1 (`S1`–`S11`) AND Tier 2 (`S12`–`S15`)** both pass QA Gate (`> 7.0/10` strict floor, target `>= 8.0/10`).
- Upon Tier 2 promotion, orchestrator updates `ENABLED_TIERS = [1, 2]`: the `FloatingPillDock` renders **`[2: Hartă, 1: Acasă]`** in 2 equal slots, and `Setări`/`Notificări` automatically surface Tier 2 (`Locația mea pe hartă`) rows.

### 7.2 Offline Costinești Bundle, Dijkstra `Traseu`, & Fog-of-War (`packages/shared/src/map/`)
- **Canonical Venue Center:** Costinești Beach (`43.952°N, 28.638°E`), offline GeoJSON zone polygons + named POIs:
  - Stages: `Main Stage`, `Essence Stage`, `Trap Arena`
  - Food & Drinks zones + Partner zones
  - Safety & Utility (`is_safety_pin: true`): `Medical`, `WC`, `Info`, `Apă`, `Exit`
- **Routing (`routing.ts`):** Weighted `venue_walk_edges` pedestrian graph + pure-TS Dijkstra shortest-path solver (`< 2 ms` offline execution, `Traseu`), returning dotted `#9428AA` polyline coordinates, total distance (m), and estimated walk time (min).
- **Dual-Layer Fog-of-War (`fogEngine.ts`):**
  - Smooth visual mist grid: **`5m` (`105×80` = `8,400` cells)** rendered by `@shopify/react-native-skia`.
  - Authoritative exploration scoring grid: **`15m` (`35×27` = `945` cells)** synced with Postgres.
  - Completion rule: **`>= 95%` explored rounds up to `100%`** (`Explorat 100%`).
  - Anti-cheat velocity/accuracy gate: rejects GPS jumps `> 12 m/s`, `accuracy_m > 35`, or non-contiguous teleportation (`REJECTED_TELEPORT` / `LOW_ACCURACY`).

### 7.3 8-Layer Z-Order & Safety Invariant (Priority 1 — Law & Safety)
Mobile map rendering (`apps/mobile/app/(tabs)/map.tsx` + `src/features/map/**`) strictly uses `StyleSheet.create` backed by `packages/shared` tokens (zero raw hex, zero `className=`, zero `expo-av`, zero Turkish cedillas) and enforces:
1. **`Z-0`:** `@maplibre/maplibre-react-native` (`androidView="texture"`) offline Costinești coastal tiles.
2. **`Z-1`:** Venue zone polygons (Stages, Food, Beach perimeter).
3. **`Z-2`:** Dotted `#9428AA` `Traseu` navigation polyline (`<= 2 ms` Dijkstra route).
4. **`Z-3`:** `@shopify/react-native-skia` Fog-of-War mist (`#000000` / dark plum mist; drops opacity to `28%` in Storm Mode).
5. **`Z-4`:** Friend avatar pins (`AM` / `IO` initials pills; rendered ONLY when `friendships.status === 'accepted'`, `share_location_on_map === true`, and `updated_at` within `10 minutes`).
6. **`Z-5`:** **Safety & Utility Pins (`Medical`, `WC`, `Info`, `Apă`, `Exit`) — STRICTLY ABOVE `Z-3` FOG** so emergency points are NEVER obscured by fog, regardless of exploration state or Storm Mode.
7. **`Z-6`:** User live blue location pulse.
8. **`Z-7`:** Floating UI controls (Search bar, Category filter pills, 14-detent Edge-Zoom slider, Storm Mode banner/toggle, `9:16` Fog Share Card export trigger, and **Indoor Walk Simulator** strictly gated behind `__DEV__ || DEMO_SIMULATOR_ENABLED` and isolated from production scoring).

### 7.4 PostGIS Tier 2 Schema & GDPR RLS (`supabase/migrations/202612122*.sql`)
1. `venue_zones` (`id`, `slug`, `name`, `zone_type`, `polygon_geojson`, `center_lat`, `center_lng`)
2. `venue_pois` (`id`, `zone_id`, `slug`, `name`, `category` CHECK `('stage','food','safety','utility','partner','entrance')`, `is_safety_pin BOOLEAN NOT NULL DEFAULT false`, `lat`, `lng`, `walk_node_id`)
3. `venue_walk_edges` (`id`, `from_node_id`, `to_node_id`, `distance_m`, `is_accessible BOOLEAN NOT NULL DEFAULT true`)
4. `friendships` (`id`, `requester_id`, `addressee_id`, `status TEXT NOT NULL CHECK (status IN ('pending','accepted','blocked'))`, `created_at`, `updated_at`, `UNIQUE (requester_id, addressee_id)`, `CHECK (requester_id <> addressee_id)`)
5. `user_live_locations` (`user_id PRIMARY KEY`, `lat`, `lng`, `accuracy_m`, `heading_deg`, `speed_mps`, `updated_at`)
   - **Strict GDPR RLS:** `SELECT` allowed ONLY if `auth.uid() = user_id` OR (`EXISTS` accepted friendship in `friendships` between `auth.uid()` and `user_live_locations.user_id` AND target's `user_settings.share_location_on_map = true` AND `user_live_locations.updated_at >= now() - interval '10 minutes'`).
6. `user_fog_cells` (`user_id`, `cell_x`, `cell_y`, `unlocked_at`, `PRIMARY KEY (user_id, cell_x, cell_y)`)
7. `map_first_100_finishers` (`user_id PRIMARY KEY`, `rank INTEGER UNIQUE NOT NULL CHECK (rank BETWEEN 1 AND 100)`, `explored_pct NUMERIC(5,2) NOT NULL`, `claimed_at`) + **ACID `claim_map_finisher(p_user_id UUID)`** Postgres function (`SERIALIZABLE`/row-locked counter guaranteeing atomic unique ranks `1..100`).

### 7.5 Tier 2 Supabase Edge Functions (`S15` — depends on `S3` + `S12`)
1. `GET /functions/v1/venue-bundle` -> `{ venue_center, zones, pois, walk_edges }` (seeded Costinești offline bundle)
2. `GET / POST / PATCH /functions/v1/friends` -> friend list (`pending|accepted|blocked`), invite/accept/block transitions, initials badge computation (`AM`/`IO`)
3. `POST /functions/v1/location-heartbeat` -> Request `{ lat, lng, accuracy_m, timestamp_ms?, speed_mps? }`; enforces `share_location_on_map === true` (`403 LOCATION_SHARING_DISABLED` or no-op pin hide), validates speed `<= 12 m/s` & `accuracy_m <= 35`, unlocks `15m` cells, computes explored `%` (`>= 95% -> 100%`), invokes ACID `claim_map_finisher`, and returns `{ accepted, unlocked_cells_added, explored_pct, finisher_rank, friend_pins }` (strictly filtering `updated_at < 10 min`).

---

## 8. Tier 3 — Pe scenă (Page 2, Live Sentiment & Safe Lightshow)

> **Source Authority:** Reconciled from [docs/architecture/02_TAB2_BUMP_MAP_AND_TAB3_LIVE_STAGE_SYNC.md](architecture/02_TAB2_BUMP_MAP_AND_TAB3_LIVE_STAGE_SYNC.md), `.agents/skills/05-rating-and-live-sentiment/SKILL.md`, and `Ecrane_editabile_Canva.pptx.pdf` Page 2.

### 8.1 Tier Gate & Editorial Layout (`apps/mobile/app/(tabs)/stage.tsx`)
- `ENABLED_TIERS` remains `[1]` on `main` until Tiers 1 -> 2 -> 3 pass Orchestrator QA sequentially (`ENABLED_TIERS = [1, 2, 3]` flips dock slot `[3: Scenă]` cleanly).
- Four editorial bands (`StyleSheet.create` backed ONLY by `packages/shared` tokens; zero raw hex, zero `className=`, zero `expo-av`, zero Turkish cedillas):
  1. **Deep Plum `#4A2552` `LIVE ACUM` Hero (`borderRadius: 24`):** Top-left `MAIN STAGE · 21:30–22:30`, top-right `● LIVE ACUM` (`#DF2349` dot), uppercase artist name (`ALBERT NBN`), right transparent cutout, 2×2 pill chips (`Trap`, `Română`, `✦ Light show`, `Clear 20°C` live weather), live set progress bar (`Început` / `Final`), and bottom **Numberless Split Sentiment Bar** (tap hero opens 88% Artist Bio/Bookmark Modal).
  2. **`Cele mai ascultate piese` (`Toate >`):** Horizontal `118×118 pt` track cards (`artist_top_tracks`) with preview playback / outbound music links.
  3. **`Transmisiune live` (`2 camere`):** Dual cards **`Camera scenă`** (`#4A2552`) & **`Camera public`** (`#252A4A`) with `● LIVE` pill, `👁 2,4K` / `👁 1,1K`, and `expo-video` fullscreen modal (or `"Transmisiune indisponibilă"` if `is_live = false`).
  4. **`Urmează:` Lineup Carousel:** *(Strictly Unicode comma-below **`Urmează:`** — NEVER `Urmeaza:`)* `#4A2552` cards (`ALEX VELEA`, `MGK`, etc.) with `Început` / `Final` timestamps and `T-15m` bell bookmark alert opt-in synced to `Setări` & `Notificări`.

### 8.2 Numberless Split Bar, Lightshow (`<= 2.5 Hz`) & `SET ANULAT` (`packages/shared/src/stage/`)
- **Numberless Split Bar (`sentiment.ts`):** `#22C55E` (left, `👍`) vs `#EF4444` (right, `👎`) + mandatory **`2 px #FFFFFF` center notch** (`clamped 8%..92%`). **ZERO numbers or `%` displayed anywhere!** Restricted to linked ticket holders (`1` vote per artist, `5s` toggle cooldown), active strictly while `status === "LIVE"` (`+5s` grace; `HTTP 409` `"Live set ended — voting closed"` on `ENDED` with `±4 px` shake), hidden behind warm pulse until minimum quorum **`>= 25` votes** (showcase LIVE artist pre-seeded `>= 25` votes). Supports `voting_visibility: "PUBLIC_BAR" | "PRIVATE_FOH_PULSE"`.
- **Epilepsy-Safe Lightshow (`lightshow.ts`):** 3-ping min-RTT clock-offset handshake + `start_at_utc = server_now + 2000ms` (`< 50 ms` skew). Hard clamp **`<= 2.5 Hz`** (`<= 0.5 Hz` Gentle Glow). Uses headless `react-native-torch-nitro`, auto-degrading to Full-Screen Safe Mosaic (`#FF6B6B`, `#F59E0B`, `#38BDF8`, `#A855F7`, `#22C55E` — **STRICT BAN on full-screen saturated red `#FF0000`/`#DC2626`/`#EF4444`**) when camera is busy or thermal/Gentle Glow triggers, restoring cached float brightness on exit.
- **`SET ANULAT` & Costinești Weather (`weather.ts`):** `CANCELED` / `DELAYED > 90m` surfaces `#FDF2F4` / `#DF2349` Fan Relief Banner (`Revendică ramburs / Mergi la apă pe Hartă`) writing to `ticket_refund_requests`; caches `weather_costinesti.json` (`ALARO-4` / Open-Meteo `23 KB`) mapping offline weather onto artist cards.

### 8.3 Tier 3 Schema (`supabase/migrations/202612123*.sql`) & Edge Functions (`S19`)
- **Tables:** `stages`, `artists`, `artist_top_tracks`, `stage_livestreams`, `stage_votes` (`UNIQUE (artist_id, user_id)`), `ticket_refund_requests`, `lightshow_scripts`.
- **Edge Functions:** `GET /functions/v1/stage-schedule`, `POST /functions/v1/stage-vote`, `POST /functions/v1/lightshow-cue`, `GET /functions/v1/stage-weather` (all with offline deterministic sandbox stores).

---

## 9. Tier 4 — Clasament (Page 3, Top-3 Overview & 10-Board CQRS)

> **Source Authority:** Reconciled from [docs/architecture/03_TAB4_LEADERBOARDS_TAB5_FOOD_SAFETY_TAB6_BRAND_PARTNERS.md](architecture/03_TAB4_LEADERBOARDS_TAB5_FOOD_SAFETY_TAB6_BRAND_PARTNERS.md), `.agents/skills/04-gamified-leaderboards/SKILL.md`, and `Ecrane_editabile_Canva.pptx.pdf` Page 3.

### 9.1 Editorial Overview & 10-Board Drill-Down (`apps/mobile/app/(tabs)/ranks.tsx`)
- **Page 3 Overview:** Header `Clasament`, subtitle `Cei mai vizualizați creatori de la festival`, segmented **`Azi | Săptămâna | Total`** pill switcher, and `#4A2552` Deep Plum Top-3 Platform Cards (**`Instagram`**, **`TikTok`**, **`YouTube`**, **`StageBuddy`**, **`Facebook`**, **`Exploratori Hartă`**). Rank badges use Gold `#F5C542`, Silver `#A8B0BC`, and Bronze `#CD853F` strictly with dark **`#111827` ink** (`>= 4.5:1` WCAG AA; never white ink on bronze/gold).
- **Drill-Down 10-Board View (on `>` tap):** Supports `In-App`, `TikTok`, `IG Pro`, `YouTube`, `FB Pro` (`Vizualizări | Aprecieri`) + `Bump Map Exploration` + `Primii 100 Verificați` (`#38BDF8` badge + `#100` divider). Rendered via `@shopify/flash-list` v2 (`getItemType`, NO `estimatedItemSize`) + `expo-image` (`27×48 pt` exact `9:16` thumbnails with `recyclingKey`), non-punitive sticky **`Locul tău · Top X%`** footer (`72 pt` bottom list clearance), upfront `#publicitate` badge (`#FCD34D` + `#111827` ink, `Legea 363/2007`), and `< 18` server-side alcohol exclusion (`Legea 148/2000`).

### 9.2 Scoring, Adaptive Polling, Anti-Fraud & Worker Loops (`packages/shared/src/ranks/`, `S23`)
- **Deterministic Tie-Breaker:** `score = metric + (1 - (created_epoch_sec % 10000000) / 1e7)` preserving IEEE-754 precision up to `10^8`.
- **3-Tier Adaptive Polling:** `Hot` (Top 500 or `< 6h`: `10 min`), `Warm` (`501–2,000` or `6–48h`: `30 min`), `Cold` (`2,001–5,000` or `> 48h`: `4h`).
- **5-Layer Anti-Fraud (`antiFraud.ts`):** ticket-bound ownership, `[festival_open, close + 72h]` attestation, caption `#hashtag` attribution, `TMK+PDQF` export lineage, and anomaly check (`> 35%` ratio or `< 0.1%` on `> 50k` spike) routing calmly to `QUARANTINED_REVIEW` (`Verificare automată în curs`, zero shaming).
- **Schema (`supabase/migrations/202612124*.sql`):** `leaderboard_snapshots` (with `< 18` alcohol-hide RLS), `creator_external_accounts`, `clip_fraud_reviews`.
- **Edge Functions (`S22`):** `GET /functions/v1/leaderboards`, `POST /functions/v1/creator-sync`.
- **Python Worker (`S23`, `services/ai-worker/stage_worker/`):** 5s Redis-stream vote drainer, 15m Costinești weather poller (`weather_costinesti.json`), and Hot/Warm/Cold leaderboard sync scheduler (`unittest` offline sandbox compatible).

---

## 10. Tier 5 — Mâncare (Page 1, White Island QR, Vendor KDS & `+1h`/`+6h` Safety)

> **Source Authority:** Reconciled from [docs/architecture/03_TAB4_LEADERBOARDS_TAB5_FOOD_SAFETY_TAB6_BRAND_PARTNERS.md](architecture/03_TAB4_LEADERBOARDS_TAB5_FOOD_SAFETY_TAB6_BRAND_PARTNERS.md), `.agents/skills/02-festival-food-and-qr-pickup/SKILL.md`, `.agents/skills/05-rating-and-live-sentiment/SKILL.md`, and `Ecrane_editabile_Canva.pptx.pdf` Page 1.

### 10.1 Page 1 Discovery, `1 Order = 1 Vendor`, Dual Payment & Legal Locks (`apps/mobile/app/(tabs)/food.tsx`)
- `ENABLED_TIERS` stays `[1]` on `main` until progressive Tier QA gates pass (`1 -> 2 -> 3 -> 4 -> 5`).
- **Page 1 Layout (`StyleSheet.create` + `packages/shared` tokens ONLY):** Search bar (`Caută restaurant sau preparat`), cuisine pills (`% Oferte | Chinezesc | Tradițional | Vegan`), `Oferte în festival` (`Vezi toate >`), white vendor cards (`★ 4,6 · 20–25 min · Zona A`, `Meniu >`), and 2-column `#4A2552` SKU tiles (`-15%` `#DF2349` pill, bold price + strikethrough, orchid `+` button). Strictly enforces **`1 order = 1 vendor`** atomicity (tapping `+` on a different vendor asks to start a separate order) and reveals a `< 8m` 3-stall Load Shedding strip when a vendor's wait exceeds `35m`.
- **Mandatory Fiscal & Minor Locks:**
  - Dual VAT (`Legea 141/2025`): `11%` food/water vs `21%` alcohol, energy drinks, and CN `2202` sodas.
  - Paperless receipt default OFF (`Tipărește bon fiscal: false`, `Legea 317/2024`).
  - **3-Layer 18+ Lock (`Legea 61/1991` & `Legea 42/2024`):** Blocks **BOTH alcohol AND energy drinks** (`is_alcohol || is_energy_drink`) for `< 18` minors & unverified Guests at: (1) menu render (`55%` dimmed tile + `🔒 18+`), (2) server `POST /functions/v1/food-order` RPC (`403 AGE_18_REQUIRED`), and (3) vendor scanner `age_check_required` bit.
- **Dual Payment Rail (`PaymentRailAdapter`):** Bank Card (`Stripe` test / `BT iPay` + `RoPay`, 2-phase manual auth/capture with `180s` `0 RON` auto-void) + Cashless Wristband Cloud Pre-Order Pocket (`0.00 RON` fee, integer `bani` double-entry ledger `wristband_wallets` + `wallet_ledger_entries`).

### 10.2 `< 1s` White Island QR (`118 B`), Vendor KDS (`vendor-scan.tsx`) & `+1h`/`+6h` Safety Funnel
- **Compact `118-Byte` Base45 Ed25519 QR (`45×45` Version 7 ECC-M):** `54 B` payload (`ver_flags` incl. `age_check_required` & `lane_id`, `kid`, `order_id`, `vendor_id`, `user_id`, `items_hash`, `nonce`, `exp`) + `64 B` Ed25519 signature; `#FFFFFF` **White Island** (`>= 24 pt` & `>= 4.0`-mod quiet zone, `10 pt` Hour Color Bar, `15s` TOTP ring, cached numeric `expo-brightness` -> `1.0` and explicit float restore on close).
- **Vendor KDS (`apps/mobile/app/vendor-scan.tsx`):** Role-gated VisionCamera `['qr-code']` only (`'preview'` res, `1,200 ms` lock, `56 pt` torch, manual `#408`), offline 32-byte Ed25519 verify + SQLite `redeemed_nonces` burn, static non-strobing GREEN/AMBER/RED floods where **AMBER `VERIFICĂ BRĂȚARA 18+` blocks auto-dismiss**.
- **`+1h`/`+6h` Biological Surveillance Funnel & 3-Signal Outbreak Engine:**
  - `+1h` sheet: `👍` closes in `< 850 ms`; `👎` opens 5 structured `{ ro, en }` issue pills (zero free-text). Selecting Stomach pain/nausea reveals Stage 3 with **Zero-Consent `Cel mai apropiat Punct Medical` CTA**, `< 300 KB` EXIF-stripped photo, and **unchecked-by-default GDPR Art. 9 checkbox**.
  - `+6h / 10:00 AM`: silent in-app wellness card (`0` OS push slots).
  - Strictly `1` report per `QR_SCANNED_COMPLETED` order (`COUNT(DISTINCT user_id)`) feeding Signal A (Dynamic Exact Binomial), Signal B (Poisson CUSUM), and Signal C (2×2 Fisher's Exact Co-Exposure); requires 1-tap Ops confirmation before stall halt + `<= 4°C` fridge probe clearance.

### 10.3 Tier 5 Schema (`supabase/migrations/202612125*.sql`) & Edge Functions (`S26`)
- **Tables:** `food_vendors`, `food_menu_items` (`vat_rate CHECK (vat_rate IN (11, 21))`, `is_alcohol`, `is_energy_drink`), `wristband_wallets`, `wallet_ledger_entries`, `food_orders` (`lane_id`, `status`, `items_hash`, `nonce`, `qr_payload`), `food_order_items`, `food_safety_reports`, `stall_outbreak_alerts`.
- **Edge Functions:** `GET /functions/v1/food-menu`, `POST /functions/v1/food-order`, `POST /functions/v1/food-qr-redeem`, `POST /functions/v1/food-safety-report` (offline sandbox fallbacks).

---

## 11. Tier 6 — Colaborări (Page 4 Brand Partners, `<500 ms` YT Bio-Code & Escrow)

> **Source Authority:** Reconciled from [docs/architecture/03_TAB4_LEADERBOARDS_TAB5_FOOD_SAFETY_TAB6_BRAND_PARTNERS.md](architecture/03_TAB4_LEADERBOARDS_TAB5_FOOD_SAFETY_TAB6_BRAND_PARTNERS.md), `.agents/skills/06-brand-partner-offer-cards/SKILL.md`, and `Ecrane_editabile_Canva.pptx.pdf` Page 4.

### 11.1 Page 4 Cards, 3-Tier Ranker, DSA Art. 28 & Bio-Code (`apps/mobile/app/(tabs)/partners.tsx`, `packages/shared/src/partners/`)
- **Page 4 UI (`StyleSheet.create` + `packages/shared` tokens ONLY):** `Toate | TikTok | Instagram | YouTube` filter strip -> clean `#FFFFFF` cards (brand logo plate, Brand + platform, right-aligned **`până la X € / 10K vizualizări`**, `#F6F5FA` **`CERINȚE`** well w/ upfront `#publicitate`), `Salvează` (`saved_brand_campaigns`) + `Vezi detalii` row; Detail/Escrow sheet w/ stacked **`306 px` `52 pt` `Aplică și filmează →`** deep-linking `stagebuddy://create?campaign_id={id}` (pre-locking `@brand`, `#publicitate #ad`, `TIER_A_BRAND_AD` or Voice Only), `useLayoutState` Escrow/Vision drawer, and `< 500 ms` YouTube Bio-Code Sheet (`SB-XXXX` via Edge Function, zero `EXPO_PUBLIC_` keys).
- **3-Tier Lexicographic Ranker:** Tier 1 (`100–200` 100% Qualified), Tier 2 (`10–99` Stretch below `Aproape deblocat` w/ exact unlock delta), Tier 3 (`0–9.99` Locked + `<1k`/`<18` Micro-Perks).
- **Legal & Commercial Guardrails:** 4 anti-fake baselines (`followers >= 1000`, `10-video median_views >= 300`, `engagement_rate >= 3.0%`, `>= 3 posts/90d`); **EU DSA Art. 28 double-blind `age_tier` (`18_PLUS_VERIFIED` — zero self-declared checkboxes)**; **server RLS hides alcohol campaigns (`Ursus`) from `< 18` attendees (`Legea 148/2000`)**; atomic `slots_remaining` + `24h` claim TTL; competitor-exclusion Vision guard; `OUG 18/2026` anti-greenwashing; `Legea 363/2007` `#publicitate`; `CNA 116/2026` notice for `>= 100k`; and T+24/48/72h SHA-256 `campaign_escrow_ledger` (`10%` Art. 114 withholding vs PFA/SRL B2B).

### 11.2 Tier 6 Schema (`supabase/migrations/202612126*.sql`), Edge Functions (`S30`), Worker (`S31`) & Ops Console (`S32`)
- **Tables:** `brand_campaigns` (with server RLS hiding alcohol from `< 18`), `saved_brand_campaigns`, `creator_verifications`, `campaign_claims`, `campaign_escrow_ledger`.
- **Edge Functions (`S30`):** `GET /functions/v1/brand-campaigns`, `POST /functions/v1/youtube-verify`, `POST /functions/v1/campaign-claim`, `GET/POST /functions/v1/campaign-escrow`.
- **Python Worker (`S31`, `services/ai-worker/safety_escrow_worker/`):** 3-Signal Food Safety Outbreak Detector + PII-stripped Inspector Triage Brief + Brand Competitor Vision & T+24/48/72h Escrow auditor (`unittest` offline).
- **Ops Web Console (`S32`, `apps/studio-web/app/ops/**`):** `/ops` console for Venue Bundle preview, 1-tap Food Safety Stall Halt + `<= 4°C` clearance, and Brand Escrow audit ledger.
