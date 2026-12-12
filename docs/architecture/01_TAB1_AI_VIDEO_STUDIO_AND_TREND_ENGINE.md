# 01 — Tab `Acasă` (Tab 1) Architecture: `Feed`, `Template-uri`, AI Video Studio & Multi-Platform Export

> **Target Track & Tier 1 Status:** HACKSTAGE Official **Jackpot** (*"Automated fan-style short videos (UGC) for artists on TikTok and Instagram"* — `9.70/10` top winning problem). **Must-Ship Tier 1 (`H0–H10`)**: All 3 Builders complete Tier 1 (`Acasă`: Page 8 `Feed` + Page 9 `Creează clip` + Global `Setări` Page 10 & `Notificări` Page 11) end-to-end (verified `> 7.0/10` by Orchestrator Laptop 4) before unlocking Tier 2. Standalone runnable even when `ENABLED_TIERS = [1]` (with floating dock hidden).

---

## 1. Strategic & Legal Verdict: Why Method C Wins (CapCut & Pure AI Video Eliminated)

### A. Why CapCut & BytePlus Are Eliminated
- **CapCut Consumer / AutoCut / Pippit:** Zero public REST API, server rendering endpoint, or SDK. Unofficial GitHub draft wrappers (`CapCutAPI`) fail against encrypted `draft_content.json` (CapCut `8.4–9.3` / JianYing `6+`), still require manual desktop export, violate CapCut's anti-automation ToS, and inject template watermarks banned by TikTok's own sharing rules. Moreover, CapCut's 2025–2026 Terms grant ByteDance broad non-confidential commercial rights over uploaded artist footage.
- **BytePlus Video Editor SDK:** Runs 100% on-device, sits behind enterprise sales (`"Contact sales"`), mandates annual per-app licenses, and requires a **2–3 week go-live timeline**—unusable in a 24-hour hackathon.

### B. Real Footage Only (Method A) vs. Pure Prompt-to-Video (Method B) vs. Hybrid DB (Method C)

| Criterion | Method A: Real Footage Only | Method B: Pure Prompt-to-Video (`Veo 3.1` / `Runway Gen-4.5` / `Kling 4.0`) | Method C: Hybrid Real Footage + Curated Human-Edited Reference DB (**CHOSEN**) |
| :--- | :--- | :--- | :--- |
| **TikTok Retention** | Medium–Low (one dark, shaky mid-crowd angle gets boring after 3s). | Low (`50%` of Gen Z unfollow/mute accounts for "AI slop"; algorithmic swipe-away). | **Highest** (authentic first-person memory + dynamic 2–3s human-paced stage B-roll payoffs). |
| **Cost per 20s 1080p Clip** | `~USD 0.0098` (NVENC) | **`USD 3.60–12.00`** with `1.5x` retries (`USD 36k–120k` per 10k festival clips; Sora 2 shut down Sept 2026). | **`~USD 0.0098` (Modal NVENC)** or `~USD 0.056` (Shotstack Volume). |
| **Latency** | `~9–17s` | `2–6 minutes` chaining 8–10s generations. | **`~9–17s`** (`+0.2s` vector B-roll lookup). |
| **Legal & Deepfake Risk** | Clean. | **High Risk:** Hallucinates real artists' faces; triggers **EU AI Act Art. 50** (binding since Aug 2 / Dec 2, 2026; up to `EUR 15M` or `3%` turnover fines) + TikTok C2PA synthetic labeling. | **100% Safe:** Covered by **EU AI Act Art. 50(2) & Recital 134 Standard Editing Exemption** (assistive cutting/grading of real footage + rights-cleared human B-roll). |

---

## 2. Offline Human-Edited Reference Vault ("Editing DNA")

Before festival doors open (or using 10–15 curated Beach, Please! / NIBIRU clips for the hackathon), an offline ingestion job processes proven human-edited festival recaps to build a reusable **Reference Style & B-Roll Vault**:
1. **Shot Boundary Detection:** **`TransNetV2`** (`transnetv2-pytorch`) detects hard cuts, strobe flashes, and smoke fades cleanly (`PySceneDetect` CPU fallback).
2. **Beat-Relative Cut DNA:** **`beat_this`** translates absolute cut timestamps into musical **bar/beat offsets** (e.g., `Bar 1 Beat 1` hold -> `4x 1-beat` drop cuts), making every human rhythm portable to any song BPM.
3. **Multimodal B-Roll Indexing:** **Gemini Embedding 2** (`768-dim` truncated vectors; video + separate audio embeddings up to 180s) indexes rights-cleared official stage/crowd/pyro B-roll by artist, lighting (`daylight` vs. `night_laser`), and camera motion (`zoom_punch`, `whip_pan`, `aerial_wide`).
4. **70/30 Authenticity Lock:** During live rendering, the attendee's own clip strictly anchors **60%–80% of runtime**; only `1–3` designated drop slots pull matched festival B-roll graded through a **unified concert `.cube` LUT** so transitions look seamless and human.

---

## 3. Agent 1: 24/7 Trend Scanner & `trends_playbook.md` Engine

```mermaid
flowchart LR
    Cron["Supabase pg_cron (0 */6 * * *)"] -->|"pg_net trigger"| Worker["Modal Agent 1 Worker"]
    Worker -->|"20 calls / scan ($0)"| YT["YouTube Data API v3 (mostPopular Music: RO, US, GB, DE, FR)"]
    Worker -->|"Logged-out public (<5k free demo)"| BD["Bright Data Web Scraper API (Failover: Apify / EnsembleData)"]
    YT --> Pool["1,000 Raw Candidates (In-Memory Only)"]
    BD --> Pool
    Pool --> Score["Score = (views * 0.1) + likes + 4 Sanity Gates"]
    Score --> PII["Immediate GDPR PII Strip (Drop handles/avatars/comments)"]
    PII --> Cluster["768-dim Gemini Embedding 2 + HDBSCAN (Max 3 templates/song)"]
    Cluster -->|"Top 100 Clusters"| Flash["Gemini 3 Flash (Batch API) -> Playbook Synthesizer"]
    Flash --> MD["Publish trends_playbook_v{ts}.md (+ LKG Fallback Cache)"]
```

### Ranking Formula Audit & 4 Mandatory Sanity Gates
Algebraically, $\text{Score} = (\text{views} \times 0.1) + \text{likes} = \text{views} \cdot (0.1 + r)$ where $r = \text{likes}/\text{views}$ reaches an exact **50/50 weight split at a 10% like rate**. To prevent stale multi-week memes, view-botted ragebait, or bought-like spam from hijacking the Top 100, keep the transparent formula as **Primary Score** and wrap it in **4 deterministic filters**:
1. **Freshness Gate:** `publish_age_hours <= 72` (relaxes to `168h` only if pool `< 200` clips).
2. **Authenticity Band:** `2.0% <= (likes / views) <= 45.0%` (blocks ragebait/view-bots below 2% and like-farms above 45%).
3. **Volume Floor:** `views >= 10,000` (eliminates tiny private-circle outliers).
4. **Momentum Badge:** `velocity = PrimaryScore / max(publish_age_hours, 1)` tags ascending clips as `RISING_FAST`.

### Dual-Consumption `trends_playbook.md` + `video_templates` Contract
Both human creators and Agent 2 consume one versioned Markdown document synced directly into **`video_templates`** (`trend_rank`, `category`, `title_i18n`, `target_age_range`, `theme_i18n`, `duration_sec`, `preview_video_url`, `preview_card_theme: 'plum'|'navy'`, `usage_count`) containing **YAML frontmatter**, **bilingual `{ ro, en }` 2-sentence filming tips**, and **1 strict fenced `yaml` edit recipe per trend** (`trend_id`, `bpm_range`, `sync_anchor`, `master_track_gain: 0.80`, `live_crowd_ambience_gain: 0.20`, `cut_cadence_beats`, `transitions`, `color_lut_preset`, `broll_slot_rules` capped at `<= 30%`, and bilingual `sidecar_caption_template` with `burn_into_video: false`).

---

## 4. Tab 1 Capture, Agent 2 Auto-Editor & `< 25s` Cloud Pipeline

| Stage | Execution Location | Exact Logic & Latency Budget | Failure / Festival Signal Recovery |
| :--- | :--- | :--- | :--- |
| **Stage 0: Capture & Pre-Flight** | **Phone** (`VisionCamera v5.2.5` + `Compressor v2.0.6`) | Record `9:16` `1080p30`; check 5 frames for pocket blackness (`mean luma Y < 15`); hardware-encode to `1080p30 @ 5 Mbps` (`~12.5 MB` / 20s) on 5G or `720p30 @ 3 Mbps` (`~7.5 MB`) on congested 4G. (`0.5–2.0s`) | Reject black pocket recordings locally before wasting mobile data. |
| **Stage 1: Resumable Upload** | **Phone -> Supabase TUS** | Upload in **6 MB TUS chunks** (`tus-js-client`). | If uplink `< 2.5 Mbps` (Beach, Please! stage-front congestion), shift to **Background Resumable Queue** and push-notify when edit finishes. |
| **Stage 2: Deterministic Signal Gate** | **Modal CPU** (`~0.8s`) | Luminance gate (`Y < 18` >70% frames); OpenCV Laplacian sharpness (`var < 50` masked `do_not_use`); FFmpeg `astats` mic clipping check (`>= -0.1 dBFS` >30% frames). | Clipped bass triggers **Tier-A Master Audio Assist ONLY for `TIER_A` DDEX-cleared songs**: uses `GCC-PHAT` phase-alignment + **dynamic ducking/crossfading** (crowd roar at intro/outro/transitions, clean master on drop—never clashing simultaneous live vs. studio vocals!). **Tier-B guest headliners** keep EQ-limited live mic audio for organic shares, or clean voice/crowd stem / TikTok CML swap on commercial Tab 6 exports. |
| **Stage 3: Parallel AI & Beat Lock** | **Modal + Cloud APIs** (`~3.5–5.0s`) | **In parallel:** (a) **Sightengine** safety/NSFW check (`~287 ms`), (b) **Gemini 3 Flash** (`Static` mode, `media_resolution: "low"`, inline `< 20 MB`, `2 fps` -> JSON hook timestamps + `usability_score` + **PR/Brand-Safety speech/visual flag** catching on-stage incidents or competitor logos), (c) **ACRCloud** (`play_offset_ms` lock) or **`beat_this`** fallback (never `madmom`). | Clips flagging crowd injury/PR risk are blocked from the WBT Swipe Queue; if `usability_score < 40`, ask for quick retake or offer "B-Roll Highlight Recap". |
| **Stage 4: Hybrid Render** | **Modal L4 NVENC** (`~4s` encode / `~9.2s` total, `keep_warm=1` + burst autoscale) **OR Shotstack** (`~10–14s`) | Apply `trends_playbook.md` recipe: frame inside **`823×960 px`** universal organic safe box (`x: 120–780` below `y: 840` for Spark ads), **wave-shaped shot cadence** (`1.2–1.8s` hook -> `0.5–0.9s` drop -> `2.5–3.5s` crowd breather) landing primary cuts **`1–2 frames` (`33–67 ms`) ahead** of the beat, `130 Hz` high-pass crowd J-cuts (`15%–25%`), `lut3d` + light 35mm grain, `-14 LUFS`, `-movflags +faststart`. Output to **Cloudflare R2** (`USD 0` egress). | Zero burned-in text, logos, or hashtags. Subtle `"Edited with StageBuddy AI Assist"` metadata/FAQ disclosure honors EU AI Act transparency. **Shotstack (`USD 10` PAYG)** acts as instant JSON fallback. |

---

## 5. User-Approved `Acasă` Dual-Mode Flow (`Feed` Page 8 & `Creează clip` Page 9) + 3s Export + Swipe Deck

1. **Top Segment Switcher (`Feed` | `Creează clip`) & Global Utilities (`Setări` | `Notificări`):**
   - **Page 8 — `Feed` (Full-Bleed `#3B1945 -> #260F2E` 9:16 Player):** Plays approved festival clips (`expo-video` inside `FlashList v2`) with right-side engagement stack (**Avatar circle + `+` Follow -> `user_follows`**, **Heart `12,4K` -> `video_likes`**, **Comment `342` -> `video_comments` sheet**, **Bookmark `1,2K` -> `video_saves`**, **Share `Trimite` -> Sequential Multi-Post / OS Share**), bottom-left `@handle`, caption + `#hashtags`, `Sunet original · Artist`, and the crisp white **`Folosește template-ul`** CTA pill (deep-linking straight into `Creează clip` with `template_id` pre-locked!). Exceeding view milestones (e.g. `> 10K vizualizări`) automatically pushes an entry into Page 11 **`Notificări`**.
   - **Page 9 — `Creează clip` (`Template-uri` Catalog):** Light `#FFFFFF` canvas featuring category chips (`Toate | Prietenie | Dans | Mâncare | Noapte`) and stacked white template cards backed by **`video_templates`** (`#1 în trend` / `#2 în trend` coral pill, dark `#4A2552`/`#252A4A` 9:16 3s preview player, `Folosit de 12,4K ori`, `#F4F3F8` `DETALII` box with `Target`, `Temă`, `Durată`). Each card triggers **two creation entry points** converging on the identical `< 25s` Modal Agent 2 pipeline: **`Generează clip`** (`VisionCamera v5` live festival filming) and **`Încarcă clip`** (`expo-image-picker` local camera-roll selection -> TUS upload).
2. **Fast 3-Second Looping Hook Preview + "Re-Cut Vibe" (Optional `campaign_id` Decoupling):** Immediately after rendering completes, `Acasă` opens a clean Plum-Editorial export sheet playing the **top 3-second hook on loop** (tap-to-watch-full-clip, **1-tap `"Schimbă Vibe / Re-Cut"`** reusing cloud raw footage against another `.md` trend in `< 12s`, and audio toggle), displaying **zero** burned-in watermarks. When **Tier 6 (`Colaborări`)** is hidden (`!ENABLED_TIERS.includes(6)`), `campaign_id` defaults `null` and `Acasă` operates seamlessly with zero broken links.
3. **Platform Multi-Select Checkboxes & Sequential Export Stepper (`RO | EN`):** Users explicitly toggle where to publish (Just-In-Time Ticket + `< 16` GDPR parental verification triggers on first publish):
   - `[x] StageBuddy In-App Feed` (instant publish to `Feed` + `Clasament` leaderboard entry + optional *"Submit to Official Artist Pool"* toggle; public posts respect Page 10 `Cont public` & GDPR Art. 8 `< 16` parental flag)
   - `[ ] TikTok` (via audited Direct Post OR **24h Sandbox + Share Kit fallback**)
   - `[ ] Instagram Reels` (via Meta Container API OR native Share Sheet)
   - `[ ] Facebook` (via Facebook Page API OR native Share Sheet)
   - *Sequential Mobile Handoff (No OS Share-Sheet Collisions):* Because iOS/Android cannot open multiple external Share Sheets simultaneously, tapping **"Publică"** executes a clean **Sequential Export Stepper** (`1/3 StageBuddy -> 2/3 TikTok Direct/Share Kit -> 3/3 IG/FB Native Share Sheet + Auto-Copied Caption`).
4. **Editable Sidecar Caption & Compliance Controls:** Editable text box pre-filled with the `trends_playbook.md` linking description, `@artist` tag, and **at most 5 `#hashtags`** (honoring Instagram's post-Dec 2025 5-hashtag cap).
5. **TikTok Mandatory Consent & 24h Demo vs. Production Compliance:**
   - **Unaudited App Trap:** Unaudited TikTok clients cannot post publicly via Direct Post (`SELF_ONLY` private accounts, 5 users/24h).
   - **24h Hackathon Demo Flow:** (a) Live TikTok Sandbox Direct Post to whitelisted private test account showing **all mandatory TikTok UX elements** (creator nickname, **no-default privacy dropdown**, unchecked interaction & commercial disclosure toggles, `"By posting, you agree to TikTok's Music Usage Confirmation"`); AND (b) `"Share Publicly to TikTok"` button invoking **TikTok Share Kit SDK / Android Intent** + 1-tap clipboard copy of the caption.
   - **12-Month Audited Production Flow:** Submit TikTok app review 6–8 weeks early with Global Records legal entity, public site, verified R2 `PULL_FROM_URL` domain, and peak daily cap (`10k–25k` users).
6. **Global Records Catalog Moat & Artist/WBT Swipe Deck:**
   - **Tier A — `TIER_A_GLOBAL` (Organic/Label) vs. `TIER_A_BRAND_AD` (Commercial Tab `Colaborări`):** DDEX/ISRC clearance for organic artist promotion does *not* automatically authorize third-party brand commercials; commercial deals allow **explicit `TIER_A_BRAND_AD`-cleared tracks OR `"Original Mic / Voice Only"`**.
   - **Tier B (`TIER_B_ORGANIC` — Guest International / Co-Published):** Organic fan shares keep EQ-limited live mic audio; commercial campaigns use `"Original Mic / Voice Only"` or platform-cleared CML / Meta Sound Collection.
   - **WBT / Artist Manager Swipe Deck (Strictly Role-Gated inside `apps/studio-web` — Never Attendee `Acasă`):** Clips with `usability_score >= 78` and fan opt-in enter a Tinder-style queue on the WBT/artist manager web/tablet dashboard: **Swipe Right** -> schedules onto official artist account with `@fan` credit; **Swipe Up** -> re-renders raw footage with a different `.md` trend in `< 12s`; **Swipe Left** -> archives.
