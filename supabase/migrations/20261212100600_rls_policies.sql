-- StageBuddy Tier 1 · Row Level Security for all 12 Tier 1 tables.
-- service_role bypasses RLS (Edge Functions, AI worker). Column-level grants
-- stop clients from touching server-owned columns (counters, is_public, status).

alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.notifications enable row level security;
alter table public.tickets enable row level security;
alter table public.video_templates enable row level security;
alter table public.trend_playbooks enable row level security;
alter table public.artist_broll_packs enable row level security;
alter table public.videos enable row level security;
alter table public.video_likes enable row level security;
alter table public.video_comments enable row level security;
alter table public.video_saves enable row level security;
alter table public.user_follows enable row level security;

-- profiles: handles/initials render on every Feed card; owners edit their own.
create policy profiles_select_authenticated on public.profiles
  for select to authenticated
  using (true);

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, handle, avatar_url, initials, avatar_color) on public.profiles to authenticated;

-- user_settings: strictly private to the owner (Setări, Page 10).
create policy user_settings_select_own on public.user_settings
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy user_settings_update_own on public.user_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.user_settings from anon;
revoke insert, update, delete on public.user_settings from authenticated;
grant update (
  notif_stages_concerts, notif_brand_collabs, notif_food_offers, locale,
  share_location_on_map, is_public_account, theme_mode, expo_push_token
) on public.user_settings to authenticated;

-- notifications: user reads and marks only rows where user_id = auth.uid().
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy notifications_mark_read_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.notifications from anon;
revoke insert, update, delete on public.notifications from authenticated;
grant update (is_read) on public.notifications to authenticated;

-- tickets: user reads only own row; writes only via service-role Edge Function.
create policy tickets_select_own on public.tickets
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.tickets from anon;
revoke insert, update, delete on public.tickets from authenticated;

-- video_templates & trend_playbooks: public catalog for Page 9 Template-uri.
create policy video_templates_select_active on public.video_templates
  for select to anon, authenticated
  using (is_active);

create policy trend_playbooks_select_all on public.trend_playbooks
  for select to anon, authenticated
  using (true);

revoke insert, update, delete on public.video_templates from anon, authenticated;
revoke insert, update, delete on public.trend_playbooks from anon, authenticated;

-- artist_broll_packs: rights-cleared inventory visible to WBT staff only.
create policy artist_broll_packs_select_staff on public.artist_broll_packs
  for select to authenticated
  using (is_rights_cleared and public.jwt_app_role() in ('artist_manager', 'wbt_ops', 'admin'));

revoke all on public.artist_broll_packs from anon;
revoke insert, update, delete on public.artist_broll_packs from authenticated;

-- videos: public READY clips for everyone signed in, all own clips for the
-- owner, and the opted-in safe pool for the WBT Swipe Deck staff.
create policy videos_select_visible on public.videos
  for select to authenticated
  using (
    (is_public and status = 'READY')
    or user_id = (select auth.uid())
    or (
      artist_pool_opt_in
      and not pr_safety_flag
      and status = 'READY'
      and public.jwt_app_role() in ('artist_manager', 'wbt_ops', 'admin')
    )
  );

create policy videos_update_own on public.videos
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy videos_delete_own on public.videos
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.videos from anon;
revoke insert, update on public.videos from authenticated;
grant update (caption, hashtags, artist_pool_opt_in) on public.videos to authenticated;

-- video_likes / video_saves: own rows only, on videos the caller can see.
create policy video_likes_select_own on public.video_likes
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy video_likes_insert_own on public.video_likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.videos as v where v.id = video_id)
  );

create policy video_likes_delete_own on public.video_likes
  for delete to authenticated
  using (user_id = (select auth.uid()));

create policy video_saves_select_own on public.video_saves
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy video_saves_insert_own on public.video_saves
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.videos as v where v.id = video_id)
  );

create policy video_saves_delete_own on public.video_saves
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- video_comments: readable wherever the parent video is visible (the EXISTS
-- subquery runs under the caller's videos RLS); authors insert/delete own.
create policy video_comments_select_visible on public.video_comments
  for select to authenticated
  using (exists (select 1 from public.videos as v where v.id = video_id));

create policy video_comments_insert_own on public.video_comments
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.videos as v where v.id = video_id)
  );

create policy video_comments_delete_own on public.video_comments
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.video_likes from anon;
revoke all on public.video_saves from anon;
revoke all on public.video_comments from anon;
revoke update on public.video_likes from authenticated;
revoke update on public.video_saves from authenticated;
revoke update on public.video_comments from authenticated;

-- user_follows: both sides of an edge can see it; nobody follows themselves.
create policy user_follows_select_involved on public.user_follows
  for select to authenticated
  using (follower_id = (select auth.uid()) or target_user_id = (select auth.uid()));

create policy user_follows_insert_own on public.user_follows
  for insert to authenticated
  with check (follower_id = (select auth.uid()) and target_user_id <> (select auth.uid()));

create policy user_follows_delete_own on public.user_follows
  for delete to authenticated
  using (follower_id = (select auth.uid()));

revoke all on public.user_follows from anon;
revoke update on public.user_follows from authenticated;
