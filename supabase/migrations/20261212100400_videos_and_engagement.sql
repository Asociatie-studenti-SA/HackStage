-- StageBuddy Tier 1 · Page 8 Feed clips, engagement and follows.
-- Tables 8-12 of docs/SPEC.md Section 4.2. videos.is_public defaults false
-- (GDPR Art. 25); only public.publish_video() may flip it.

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  template_id uuid null references public.video_templates (id) on delete set null,
  performance_id uuid null,
  matched_isrc text null,
  play_offset_ms int not null default 0,
  audio_tier text not null default 'TIER_A_GLOBAL' check (audio_tier in ('TIER_A_GLOBAL', 'TIER_A_BRAND_AD', 'TIER_B_ORGANIC')),
  audio_label text not null,
  artist_id uuid null,
  caption text not null default '',
  hashtags text[] not null default '{}',
  raw_storage_path text not null,
  r2_mp4_url text not null,
  likes_count int not null default 0,
  comments_count int not null default 0,
  saves_count int not null default 0,
  shares_count int not null default 0,
  views_count int not null default 0,
  is_public boolean not null default false,
  status text not null default 'READY' check (status in ('PROCESSING', 'READY', 'RETAKE_REQUIRED', 'BLOCKED_SAFETY', 'ARCHIVED')),
  trend_id text not null,
  usability_score int not null default 0,
  pr_safety_flag boolean not null default false,
  perceptual_hash text null,
  sidecar_json jsonb not null default '{}'::jsonb,
  artist_pool_opt_in boolean not null default false,
  swipe_status text not null default 'PENDING' check (swipe_status in ('PENDING', 'APPROVED_ARTIST_QUEUE', 'RECUT_REQUESTED', 'ARCHIVED')),
  campaign_id uuid null,
  created_at timestamptz not null default now()
);

-- Feed cursor scan: newest public READY clips first.
create index videos_public_feed_idx
  on public.videos (created_at desc, id desc)
  where is_public and status = 'READY';

create index videos_user_created_idx
  on public.videos (user_id, created_at desc);

-- WBT Swipe Deck queue (artist pool opt-ins awaiting review).
create index videos_swipe_queue_idx
  on public.videos (swipe_status, created_at desc)
  where artist_pool_opt_in;

create table public.video_likes (
  video_id uuid not null references public.videos (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (video_id, user_id)
);

create index video_likes_user_idx on public.video_likes (user_id);

create table public.video_comments (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create index video_comments_video_created_idx
  on public.video_comments (video_id, created_at desc);

create table public.video_saves (
  video_id uuid not null references public.videos (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (video_id, user_id)
);

create index video_saves_user_idx on public.video_saves (user_id);

create table public.user_follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  target_user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, target_user_id)
);

create index user_follows_target_idx on public.user_follows (target_user_id);

-- Atomic engagement counters. TG_ARGV[0] names the videos counter column.
-- A single-row UPDATE takes the row lock, so concurrent likes never lose
-- increments; GREATEST() keeps a counter from going negative on delete.
-- SECURITY DEFINER lets a viewer's like bump a video they cannot UPDATE.
create or replace function public.bump_video_counter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  counter_column constant text := tg_argv[0];
  delta constant int := case tg_op when 'INSERT' then 1 else -1 end;
  target_video_id constant uuid := case tg_op when 'INSERT' then new.video_id else old.video_id end;
begin
  if counter_column not in ('likes_count', 'comments_count', 'saves_count') then
    raise exception 'bump_video_counter: unsupported counter column %', counter_column;
  end if;

  execute format(
    'update public.videos set %1$I = greatest(%1$I + $1, 0) where id = $2',
    counter_column
  )
  using delta, target_video_id;

  return null;
end;
$$;

revoke all on function public.bump_video_counter() from public;

create trigger video_likes_bump_likes_count
  after insert or delete on public.video_likes
  for each row execute function public.bump_video_counter('likes_count');

create trigger video_comments_bump_comments_count
  after insert or delete on public.video_comments
  for each row execute function public.bump_video_counter('comments_count');

create trigger video_saves_bump_saves_count
  after insert or delete on public.video_saves
  for each row execute function public.bump_video_counter('saves_count');
