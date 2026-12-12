-- StageBuddy Tier 1 demo seed · Beach, Please! 2026, Costinești (RO).
-- Runs after migrations on `supabase db reset`. Demo password for every account: StageBuddy2026!
-- Engagement counters (likes_count, comments_count, saves_count) are never
-- written here: the bump_video_counter triggers derive them from the rows below.
-- videos.is_public is derived with the publish rule
-- (user_settings.is_public_account AND ticket parental_consent_ok), never hard-coded.

-- 1. Auth users (handle_new_auth_user provisions profiles + privacy-default settings).
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000',
  seed.id,
  'authenticated',
  'authenticated',
  seed.email,
  extensions.crypt('StageBuddy2026!', extensions.gen_salt('bf')),
  '2026-07-01 10:00:00+03',
  jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'app_role', seed.app_role),
  jsonb_build_object('display_name', seed.display_name),
  '2026-07-01 10:00:00+03',
  '2026-07-01 10:00:00+03',
  '', '', '', ''
from (values
  ('a1000000-0000-4000-8000-000000000001'::uuid, 'andreea.munteanu@demo.stagebuddy.ro', 'Andreea Munteanu', 'attendee'),
  ('a1000000-0000-4000-8000-000000000002'::uuid, 'ioana.olteanu@demo.stagebuddy.ro', 'Ioana Olteanu', 'attendee'),
  ('a1000000-0000-4000-8000-000000000003'::uuid, 'radu.popescu@demo.stagebuddy.ro', 'Radu Popescu', 'attendee'),
  ('a1000000-0000-4000-8000-000000000004'::uuid, 'bianca.ionescu@demo.stagebuddy.ro', 'Bianca Ionescu', 'attendee'),
  ('a1000000-0000-4000-8000-000000000005'::uuid, 'mihai.stoica@wbt.stagebuddy.ro', 'Mihai Stoica', 'wbt_ops')
) as seed (id, email, display_name, app_role);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select
  u.id,
  u.id,
  u.id::text,
  'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  '2026-07-01 10:00:00+03',
  '2026-07-01 10:00:00+03',
  '2026-07-01 10:00:00+03'
from auth.users as u
where u.email like '%.stagebuddy.ro';

-- 2. Public profiles shown on Feed cards. Initials come from display_name;
-- avatar_color stores a theme token key.
update public.profiles as p
set handle = seed.handle,
    avatar_color = seed.avatar_color
from (values
  ('a1000000-0000-4000-8000-000000000001'::uuid, 'andreea.bp', 'brand.orchidStart'),
  ('a1000000-0000-4000-8000-000000000002'::uuid, 'ioana.costinesti', 'brand.navy'),
  ('a1000000-0000-4000-8000-000000000003'::uuid, 'radu.drops', 'accent.coral'),
  ('a1000000-0000-4000-8000-000000000004'::uuid, 'bianca.vibes', 'accent.gold'),
  ('a1000000-0000-4000-8000-000000000005'::uuid, 'mihai.wbt', 'brand.plum')
) as seed (user_id, handle, avatar_color)
where p.user_id = seed.user_id;

-- 3. Setări: Andreea, Ioana and Bianca opted in to a public account; Ioana also
-- shares her map pin. Everyone else keeps the Art. 25 privacy defaults.
update public.user_settings as s
set is_public_account = seed.is_public_account,
    share_location_on_map = seed.share_location_on_map,
    locale = seed.locale,
    theme_mode = seed.theme_mode
from (values
  ('a1000000-0000-4000-8000-000000000001'::uuid, true, false, 'ro', 'light_plum'),
  ('a1000000-0000-4000-8000-000000000002'::uuid, true, true, 'ro', 'night_oled'),
  ('a1000000-0000-4000-8000-000000000003'::uuid, false, false, 'en', 'light_plum'),
  ('a1000000-0000-4000-8000-000000000004'::uuid, true, false, 'ro', 'sunlight_hbm'),
  ('a1000000-0000-4000-8000-000000000005'::uuid, false, false, 'ro', 'light_plum')
) as seed (user_id, is_public_account, share_location_on_map, locale, theme_mode)
where s.user_id = seed.user_id;

-- 4. Tickets (organizer tenant: Beach, Please! 2026). Bianca is 15 with no
-- guardian consent yet; BP26-GA-DEMO-0001 stays unlinked for the link-ticket demo.
insert into public.tickets (
  organizer_tenant_id, ticket_code, ticket_status, user_id, ticket_tier, dob,
  is_adult_18_plus, age_tier, parental_consent_ok, wristband_qr_uid, linked_at
) values
  ('b0000000-2026-4000-8000-00000000be01', 'BP26-VIP-004821', 'VALID', 'a1000000-0000-4000-8000-000000000001', 'VIP', '2003-04-17', true, '18_PLUS_VERIFIED', true, 'WB-CST-7F3A91C2', '2026-07-08 18:02:00+03'),
  ('b0000000-2026-4000-8000-00000000be01', 'BP26-GA-118734', 'VALID', 'a1000000-0000-4000-8000-000000000002', 'GA', '2004-11-02', true, '18_PLUS_VERIFIED', true, 'WB-CST-2B8E4D10', '2026-07-08 18:40:00+03'),
  ('b0000000-2026-4000-8000-00000000be01', 'BP26-PRM-055209', 'VALID', 'a1000000-0000-4000-8000-000000000003', 'PROMENADE', '2001-06-25', true, '18_PLUS_VERIFIED', true, 'WB-CST-9C1D7E55', '2026-07-08 19:15:00+03'),
  ('b0000000-2026-4000-8000-00000000be01', 'BP26-GA-120911', 'VALID', 'a1000000-0000-4000-8000-000000000004', 'GA', '2011-03-09', false, 'MINOR_OR_UNVERIFIED', false, 'WB-CST-4E6F0A83', '2026-07-08 20:05:00+03'),
  ('b0000000-2026-4000-8000-00000000be01', 'BP26-BKS-000042', 'VALID', 'a1000000-0000-4000-8000-000000000005', 'BACKSTAGE', '1994-09-30', true, '18_PLUS_VERIFIED', true, 'WB-CST-0A0B0C42', '2026-07-07 12:00:00+03'),
  ('b0000000-2026-4000-8000-00000000be01', 'BP26-GA-DEMO-0001', 'VALID', null, 'GA', null, false, 'MINOR_OR_UNVERIFIED', false, 'WB-CST-DE30C001', null),
  ('b0000000-2026-4000-8000-00000000be01', 'BP26-GA-099310', 'CANCELED', null, 'GA', null, false, 'MINOR_OR_UNVERIFIED', false, 'WB-CST-5D2C9B17', null);

-- 5. Page 9 Template-uri, synced from Agent 1 playbook 2026-07-09T06:00Z.
insert into public.video_templates (
  id, trend_id, trend_rank, category, title_i18n, target_age_range, theme_i18n,
  duration_sec, preview_video_url, preview_card_theme, usage_count, recipe_yaml
) values
  (
    'c1000000-0000-4000-8000-000000000001', 'trend-squad-01', 1, 'prietenie',
    '{"ro": "Squad-ul complet la festival", "en": "The full squad at the festival"}',
    '16-24',
    '{"ro": "Prieteni, plajă și primul drop", "en": "Friends, beach and the first drop"}',
    15, 'https://cdn.stagebuddy.ro/templates/trend-squad-01.mp4', 'plum', 1284,
    '{"hook_sec": [0.0, 1.5], "drop_cut_sec": [0.5, 0.9], "breather_sec": [2.5, 3.5], "beat_anticipation_ms": -45, "broll_ratio_max": 0.30, "lufs_target": -14, "safe_box": "823x960"}'
  ),
  (
    'c1000000-0000-4000-8000-000000000002', 'trend-dance-02', 2, 'dans',
    '{"ro": "Pași de dans pe nisip", "en": "Dance moves on the sand"}',
    '16-24',
    '{"ro": "Coregrafie pe beat, la apus", "en": "Beat-synced choreography at sunset"}',
    12, 'https://cdn.stagebuddy.ro/templates/trend-dance-02.mp4', 'navy', 962,
    '{"hook_sec": [0.0, 1.2], "drop_cut_sec": [0.5, 0.7], "breather_sec": [2.5, 3.0], "beat_anticipation_ms": -33, "broll_ratio_max": 0.25, "lufs_target": -14, "safe_box": "823x960"}'
  ),
  (
    'c1000000-0000-4000-8000-000000000003', 'trend-food-03', 3, 'mancare',
    '{"ro": "Cel mai bun langoș din Costinești", "en": "The best langos in Costinesti"}',
    '18-30',
    '{"ro": "Recenzie rapidă de street food", "en": "Quick street food review"}',
    10, 'https://cdn.stagebuddy.ro/templates/trend-food-03.mp4', 'plum', 418,
    '{"hook_sec": [0.0, 1.8], "drop_cut_sec": [0.6, 0.9], "breather_sec": [3.0, 3.5], "beat_anticipation_ms": -50, "broll_ratio_max": 0.20, "lufs_target": -14, "safe_box": "823x960"}'
  ),
  (
    'c1000000-0000-4000-8000-000000000004', 'trend-night-04', 4, 'noapte',
    '{"ro": "Lightshow la miezul nopții", "en": "Midnight lightshow"}',
    '18-30',
    '{"ro": "Lasere, confetti și mulțimea", "en": "Lasers, confetti and the crowd"}',
    15, 'https://cdn.stagebuddy.ro/templates/trend-night-04.mp4', 'navy', 1530,
    '{"hook_sec": [0.0, 1.6], "drop_cut_sec": [0.5, 0.8], "breather_sec": [2.5, 3.5], "beat_anticipation_ms": -67, "broll_ratio_max": 0.30, "lufs_target": -14, "safe_box": "823x960", "flash_rate_hz_max": 2.5}'
  ),
  (
    'c1000000-0000-4000-8000-000000000005', 'trend-recap-05', 5, 'general',
    '{"ro": "Recapitularea zilei", "en": "Daily recap"}',
    '16-30',
    '{"ro": "Cele mai bune momente din ziua 1", "en": "The best moments of day 1"}',
    20, 'https://cdn.stagebuddy.ro/templates/trend-recap-05.mp4', 'plum', 207,
    '{"hook_sec": [0.0, 1.8], "drop_cut_sec": [0.7, 0.9], "breather_sec": [3.0, 3.5], "beat_anticipation_ms": -45, "broll_ratio_max": 0.30, "lufs_target": -14, "safe_box": "823x960"}'
  );

insert into public.trend_playbooks (playbook_version, markdown_body, candidates_scanned, clusters_selected, created_at)
values (
  '2026-07-09T06:00Z',
  E'# trends_playbook.md · Beach, Please! 2026\n\n'
  '## 1. trend-squad-01 (prietenie) · RISING_FAST\n- Hook 1.2–1.8s, drop cuts 0.5–0.9s, crowd breather 2.5–3.5s\n- Cuts land 1–2 frames (33–67 ms) ahead of the beat\n\n'
  '## 2. trend-dance-02 (dans)\n- Sunset choreography, 823x960 safe box, -14 LUFS\n\n'
  '## 3. trend-night-04 (noapte)\n- Lightshow clips, flash rate clamped to <= 2.5 Hz\n',
  4820,
  5,
  '2026-07-09 09:00:00+03'
);

-- 6. Agent 2 B-roll packs (rights cleared by the WBT artist managers).
insert into public.artist_broll_packs (artist_id, artist_name, lighting_tag, camera_motion, r2_clip_url, duration_sec, is_rights_cleared)
values
  ('d1000000-0000-4000-8000-000000000001', 'Azteca', 'laser_magenta', 'dolly_in', 'https://cdn.stagebuddy.ro/broll/azteca-laser-01.mp4', 3.50, true),
  ('d1000000-0000-4000-8000-000000000001', 'Azteca', 'pyro_gold', 'crane_up', 'https://cdn.stagebuddy.ro/broll/azteca-pyro-02.mp4', 2.75, true),
  ('d1000000-0000-4000-8000-000000000002', 'Killa Fonic', 'strobe_white_2hz', 'handheld', 'https://cdn.stagebuddy.ro/broll/killa-fonic-strobe-01.mp4', 4.00, true),
  ('d1000000-0000-4000-8000-000000000003', 'Ian', 'sunset_warm', 'drone_orbit', 'https://cdn.stagebuddy.ro/broll/ian-sunset-01.mp4', 5.25, true),
  (null, 'Beach, Please! Crowd', 'sunset_warm', 'drone_pan', 'https://cdn.stagebuddy.ro/broll/crowd-costinesti-sunset.mp4', 6.00, false);

-- 7. Page 8 Feed clips. is_public follows the publish rule for each author.
insert into public.videos (
  id, organizer_tenant_id, user_id, template_id, performance_id, matched_isrc, play_offset_ms,
  audio_tier, audio_label, artist_id, caption, hashtags, raw_storage_path, r2_mp4_url,
  shares_count, views_count, is_public, status, trend_id, usability_score, pr_safety_flag,
  perceptual_hash, sidecar_json, artist_pool_opt_in, swipe_status, created_at
)
select
  clip.id,
  'b0000000-2026-4000-8000-00000000be01',
  clip.user_id,
  clip.template_id,
  null,
  clip.matched_isrc,
  clip.play_offset_ms,
  clip.audio_tier,
  clip.audio_label,
  clip.artist_id,
  clip.caption,
  clip.hashtags,
  clip.raw_storage_path,
  clip.r2_mp4_url,
  clip.shares_count,
  clip.views_count,
  clip.status = 'READY' and not clip.pr_safety_flag and s.is_public_account and t.parental_consent_ok,
  clip.status,
  clip.trend_id,
  clip.usability_score,
  clip.pr_safety_flag,
  clip.perceptual_hash,
  jsonb_build_object('caption', clip.caption, 'hashtags', to_jsonb(clip.hashtags), 'burn_into_video', false, 'disclosure_locked', false),
  clip.artist_pool_opt_in,
  clip.swipe_status,
  clip.created_at
from (values
  (
    'e1000000-0000-4000-8000-000000000001'::uuid, 'a1000000-0000-4000-8000-000000000001'::uuid,
    'c1000000-0000-4000-8000-000000000001'::uuid, 'ROA232600101', 41250, 'TIER_A_GLOBAL', 'Azteca · Vara pe plajă',
    'd1000000-0000-4000-8000-000000000001'::uuid, 'Squad-ul complet la festival! 🌊', array['#festival', '#stagebuddy', '#beachplease'],
    'raw/a1000000-0000-4000-8000-000000000001/clip-01.mp4', 'https://cdn.stagebuddy.ro/edited/job_bp26_0001.mp4',
    86, 12480, 'READY', 'trend-squad-01', 88, false, 'f0e1d2c3b4a59687', true, 'APPROVED_ARTIST_QUEUE',
    '2026-07-09 21:14:00+03'::timestamptz
  ),
  (
    'e1000000-0000-4000-8000-000000000002'::uuid, 'a1000000-0000-4000-8000-000000000002'::uuid,
    'c1000000-0000-4000-8000-000000000004'::uuid, 'ROA232600207', 98400, 'TIER_A_GLOBAL', 'Killa Fonic · Noaptea pe malul mării',
    'd1000000-0000-4000-8000-000000000002'::uuid, 'Lightshow-ul de la miezul nopții ✨', array['#costinesti', '#lightshow', '#stagebuddy'],
    'raw/a1000000-0000-4000-8000-000000000002/clip-02.mp4', 'https://cdn.stagebuddy.ro/edited/job_bp26_0002.mp4',
    142, 20915, 'READY', 'trend-night-04', 92, false, '1a2b3c4d5e6f7081', true, 'PENDING',
    '2026-07-10 00:07:00+03'::timestamptz
  ),
  (
    'e1000000-0000-4000-8000-000000000003'::uuid, 'a1000000-0000-4000-8000-000000000002'::uuid,
    'c1000000-0000-4000-8000-000000000003'::uuid, null, 0, 'TIER_B_ORGANIC', 'Original Mic / Voice Only',
    null, 'Langoșul care merită coada 😋', array['#mancare', '#costinesti'],
    'raw/a1000000-0000-4000-8000-000000000002/clip-03.mp4', 'https://cdn.stagebuddy.ro/edited/job_bp26_0003.mp4',
    19, 3204, 'READY', 'trend-food-03', 74, false, '9081a2b3c4d5e6f7', false, 'PENDING',
    '2026-07-09 17:42:00+03'::timestamptz
  ),
  (
    'e1000000-0000-4000-8000-000000000004'::uuid, 'a1000000-0000-4000-8000-000000000003'::uuid,
    'c1000000-0000-4000-8000-000000000002'::uuid, 'ROA232600315', 12000, 'TIER_A_GLOBAL', 'Ian · Apus în Costinești',
    'd1000000-0000-4000-8000-000000000003'::uuid, 'Pași de dans la apus', array['#dans', '#stagebuddy'],
    'raw/a1000000-0000-4000-8000-000000000003/clip-04.mp4', 'https://cdn.stagebuddy.ro/edited/job_bp26_0004.mp4',
    0, 0, 'READY', 'trend-dance-02', 81, false, '0f1e2d3c4b5a6978', false, 'PENDING',
    '2026-07-09 20:31:00+03'::timestamptz
  ),
  (
    'e1000000-0000-4000-8000-000000000005'::uuid, 'a1000000-0000-4000-8000-000000000004'::uuid,
    'c1000000-0000-4000-8000-000000000005'::uuid, null, 0, 'TIER_A_GLOBAL', 'Beach, Please! · Recap Ziua 1',
    null, 'Ziua 1 a fost incredibilă!', array['#recap', '#beachplease'],
    'raw/a1000000-0000-4000-8000-000000000004/clip-05.mp4', 'https://cdn.stagebuddy.ro/edited/job_bp26_0005.mp4',
    0, 0, 'READY', 'trend-recap-05', 69, false, '8796a5b4c3d2e1f0', false, 'PENDING',
    '2026-07-09 23:50:00+03'::timestamptz
  ),
  (
    'e1000000-0000-4000-8000-000000000006'::uuid, 'a1000000-0000-4000-8000-000000000001'::uuid,
    'c1000000-0000-4000-8000-000000000004'::uuid, null, 0, 'TIER_A_GLOBAL', 'Azteca · Vara pe plajă',
    null, '', array[]::text[],
    'raw/a1000000-0000-4000-8000-000000000001/clip-06.mp4', 'https://cdn.stagebuddy.ro/edited/job_bp26_0006.mp4',
    0, 0, 'RETAKE_REQUIRED', 'trend-night-04', 31, false, null, false, 'PENDING',
    '2026-07-10 01:12:00+03'::timestamptz
  )
) as clip (
  id, user_id, template_id, matched_isrc, play_offset_ms, audio_tier, audio_label,
  artist_id, caption, hashtags, raw_storage_path, r2_mp4_url,
  shares_count, views_count, status, trend_id, usability_score, pr_safety_flag, perceptual_hash,
  artist_pool_opt_in, swipe_status, created_at
)
join public.user_settings as s on s.user_id = clip.user_id
join public.tickets as t on t.user_id = clip.user_id and t.ticket_status = 'VALID';

-- 8. Engagement rows (triggers maintain the counters on public.videos).
insert into public.video_likes (video_id, user_id, created_at) values
  ('e1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', '2026-07-09 21:20:00+03'),
  ('e1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000003', '2026-07-09 21:33:00+03'),
  ('e1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000004', '2026-07-09 22:01:00+03'),
  ('e1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001', '2026-07-10 00:15:00+03'),
  ('e1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000003', '2026-07-10 00:22:00+03'),
  ('e1000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000001', '2026-07-09 18:05:00+03');

insert into public.video_comments (video_id, user_id, body, created_at) values
  ('e1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', 'Ce seară! Ne vedem diseară la scena principală 🔥', '2026-07-09 21:25:00+03'),
  ('e1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000003', 'Unde ați stat? Eram și eu în față!', '2026-07-09 21:40:00+03'),
  ('e1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001', 'Laserele astea sunt ireale ✨', '2026-07-10 00:18:00+03');

insert into public.video_saves (video_id, user_id, created_at) values
  ('e1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', '2026-07-09 21:21:00+03'),
  ('e1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001', '2026-07-10 00:16:00+03'),
  ('e1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000004', '2026-07-10 00:30:00+03');

insert into public.user_follows (follower_id, target_user_id, created_at) values
  ('a1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002', '2026-07-08 19:00:00+03'),
  ('a1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001', '2026-07-08 19:02:00+03'),
  ('a1000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000001', '2026-07-09 21:34:00+03'),
  ('a1000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000002', '2026-07-10 00:31:00+03');

-- 9. Notificări (Page 11). required_tier 0 = always shown; others are filtered
-- client-side by ENABLED_TIERS.
insert into public.notifications (
  user_id, category, title_i18n, body_i18n, icon_type, accent_token, deep_link_path, required_tier, is_read, created_at
) values
  (
    'a1000000-0000-4000-8000-000000000001', 'video',
    '{"ro": "Clipul tău e gata!", "en": "Your clip is ready!"}',
    '{"ro": "Squad-ul complet la festival a fost editat în 9,2 secunde.", "en": "The full squad at the festival was edited in 9.2 seconds."}',
    'video', 'brand.orchidText', '/?video_id=e1000000-0000-4000-8000-000000000001', 1, true, '2026-07-09 21:14:30+03'
  ),
  (
    'a1000000-0000-4000-8000-000000000001', 'video',
    '{"ro": "Ioana Olteanu a apreciat clipul tău", "en": "Ioana Olteanu liked your clip"}',
    '{"ro": "Squad-ul complet la festival are aprecieri noi.", "en": "The full squad at the festival has new likes."}',
    'heart', 'accent.coral', '/?video_id=e1000000-0000-4000-8000-000000000001', 1, false, '2026-07-09 21:20:05+03'
  ),
  (
    'a1000000-0000-4000-8000-000000000001', 'safety',
    '{"ro": "Alertă meteo: vânt puternic", "en": "Weather alert: strong wind"}',
    '{"ro": "Rafale de 55 km/h în Costinești. Urmează instrucțiunile echipei de siguranță.", "en": "55 km/h gusts in Costinesti. Follow the safety team instructions."}',
    'storm', 'status.warning', '/notifications', 0, false, '2026-07-10 02:10:00+03'
  ),
  (
    'a1000000-0000-4000-8000-000000000001', 'stage',
    '{"ro": "Urmează: Azteca pe Main Stage", "en": "Up next: Azteca on Main Stage"}',
    '{"ro": "Concertul începe în 15 minute.", "en": "The show starts in 15 minutes."}',
    'music', 'brand.orchidText', '/stage', 3, false, '2026-07-09 22:45:00+03'
  ),
  (
    'a1000000-0000-4000-8000-000000000002', 'leaderboard',
    '{"ro": "Ai intrat în Top 3 azi!", "en": "You made today''s Top 3!"}',
    '{"ro": "Lightshow-ul de la miezul nopții e pe locul 2.", "en": "Midnight lightshow is in 2nd place."}',
    'trophy', 'accent.gold', '/leaderboard', 4, false, '2026-07-10 08:00:00+03'
  ),
  (
    'a1000000-0000-4000-8000-000000000002', 'food',
    '{"ro": "-15% la langoș până la 18:00", "en": "-15% on langos until 18:00"}',
    '{"ro": "Ofertă la Langoș Costinești, zona Food Court.", "en": "Deal at Langos Costinesti, Food Court area."}',
    'food', 'status.positive', '/food', 5, false, '2026-07-10 15:30:00+03'
  ),
  (
    'a1000000-0000-4000-8000-000000000003', 'collab',
    '{"ro": "Colaborare nouă disponibilă", "en": "New brand collab available"}',
    '{"ro": "Un partener caută clipuri de dans de la festival.", "en": "A partner is looking for festival dance clips."}',
    'handshake', 'brand.orchidText', '/collabs', 6, false, '2026-07-10 11:00:00+03'
  );
