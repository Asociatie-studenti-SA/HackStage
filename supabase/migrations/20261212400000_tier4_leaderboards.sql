-- StageBuddy Tier 4 · Clasament (Page 3, Top-3 Overview & 10-Board CQRS).
-- Implements docs/SPEC.md Section 9:
--   1. creator_external_accounts (1:1 ticket-bound OAuth, IG Pro / FB Page boundaries, Hot/Warm/Cold polling)
--   2. leaderboard_snapshots (10 video boards + Map Exploration + Primii 100, IEEE-754 score, <18 alcohol-hide RLS)
--   3. clip_fraud_reviews (5-layer anti-fraud audit log routing spikes calmly to QUARANTINED_REVIEW)

-- ---------------------------------------------------------------------------
-- Helper functions: IEEE-754 tie-breaker score & <18 verification check
-- ---------------------------------------------------------------------------

-- Deterministic tie-breaker: score = metric + (1 - (created_epoch_sec % 10000000) / 1e7)
-- Preserves exact integer metrics up to 10^8 in IEEE-754 binary64 (53-bit significand).
create or replace function public.compute_leaderboard_score(
  p_metric bigint,
  p_created_epoch_sec bigint
)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select greatest(p_metric, 0)::double precision
    + (1.0::double precision - (mod(greatest(p_created_epoch_sec, 0), 10000000::bigint)::double precision / 10000000.0::double precision));
$$;

-- Server-side 18+ age verification (Legea 148/2000 & EU DSA Art. 28).
-- Re-checks both signed JWT claims AND a VALID linked ticket in public.tickets so
-- canceled or transferred tickets cannot bypass <18 alcohol exclusion via stale tokens.
create or replace function public.viewer_is_adult_18_plus()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    auth.uid() is not null
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'is_adult_18_plus', 'false') = 'true'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'age_tier', 'MINOR_OR_UNVERIFIED') = '18_PLUS_VERIFIED'
    and exists (
      select 1
      from public.tickets as t
      where t.user_id = (select auth.uid())
        and t.ticket_status = 'VALID'
        and t.is_adult_18_plus
        and t.age_tier = '18_PLUS_VERIFIED'
    );
$$;

revoke all on function public.viewer_is_adult_18_plus() from public;
grant execute on function public.viewer_is_adult_18_plus() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. creator_external_accounts
-- ---------------------------------------------------------------------------

create table public.creator_external_accounts (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  ticket_id uuid null references public.tickets (id) on delete set null,
  platform text not null check (platform in ('tiktok', 'instagram', 'youtube', 'facebook')),
  external_user_id text not null,
  external_handle text not null,
  account_type text not null check (account_type in ('personal', 'creator_pro', 'business', 'page', 'channel', 'professional_mode')),
  verification_method text not null default 'oauth' check (verification_method in ('oauth', 'yt_biocode', 'seeded_demo')),
  verification_status text not null default 'PENDING' check (verification_status in ('PENDING', 'VERIFIED', 'PRO_REQUIRED', 'SUSPENDED')),
  is_creator_pro_eligible boolean not null default false,
  followers_count int not null default 0,
  bio_challenge_code text null,
  polling_tier text not null default 'warm' check (polling_tier in ('hot', 'warm', 'cold')),
  last_rank int null,
  is_dormant_zero_impressions boolean not null default false,
  last_synced_at timestamptz null,
  next_poll_at timestamptz not null default now(),
  token_expires_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.creator_external_accounts
  add constraint creator_external_accounts_user_platform_key unique (user_id, platform);

alter table public.creator_external_accounts
  add constraint creator_external_accounts_platform_ext_id_key unique (platform, external_user_id);

alter table public.creator_external_accounts
  add constraint creator_external_accounts_followers_nonneg_chk check (followers_count >= 0);

alter table public.creator_external_accounts
  add constraint creator_external_accounts_last_rank_pos_chk check (last_rank is null or last_rank >= 1);

alter table public.creator_external_accounts
  add constraint creator_external_accounts_pro_eligible_chk check (
    verification_status <> 'VERIFIED'
    or platform not in ('instagram', 'facebook')
    or is_creator_pro_eligible
  );

alter table public.creator_external_accounts
  add constraint creator_external_accounts_platform_type_chk check (
    verification_status <> 'VERIFIED'
    or (platform = 'instagram' and account_type in ('creator_pro', 'business'))
    or (platform = 'facebook' and account_type = 'page')
    or platform in ('tiktok', 'youtube')
  );

-- Enforce strict 1:1 ticket-bound ownership per platform when linked to a ticket.
create unique index creator_external_accounts_ticket_platform_uidx
  on public.creator_external_accounts (ticket_id, platform)
  where ticket_id is not null;

-- Adaptive Hot/Warm/Cold worker polling queue index.
create index creator_external_accounts_poll_idx
  on public.creator_external_accounts (polling_tier, next_poll_at asc)
  where verification_status = 'VERIFIED' and not is_dormant_zero_impressions;

create index creator_external_accounts_user_idx
  on public.creator_external_accounts (user_id, platform);

create trigger creator_external_accounts_set_updated_at
  before update on public.creator_external_accounts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. leaderboard_snapshots
-- ---------------------------------------------------------------------------

create table public.leaderboard_snapshots (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null,
  board_id text not null check (board_id in (
    'inapp_views', 'inapp_likes',
    'tiktok_views', 'tiktok_likes',
    'instagram_views', 'instagram_likes',
    'youtube_views', 'youtube_likes',
    'facebook_views', 'facebook_likes',
    'map_exploration', 'map_first100'
  )),
  platform text not null check (platform in ('inapp', 'tiktok', 'instagram', 'youtube', 'facebook', 'map')),
  metric_kind text not null check (metric_kind in ('views', 'likes', 'exploration', 'first100')),
  time_window text not null check (time_window in ('today', 'week', 'all')),
  entry_key text not null,
  user_id uuid null references auth.users (id) on delete cascade,
  video_id uuid null references public.videos (id) on delete set null,
  external_account_id uuid null references public.creator_external_accounts (id) on delete set null,
  external_clip_id text null,
  creator_handle text not null,
  creator_display_name text not null default '',
  creator_initials text not null,
  avatar_color text not null default 'brand.orchidStart',
  thumbnail_url text null,
  clip_deep_link text null,
  rank_position int not null,
  rank_delta int not null default 0,
  metric_value bigint not null,
  created_epoch_sec bigint not null,
  score_ieee754 double precision not null,
  explored_pct numeric(5, 2) null,
  polling_tier text not null default 'warm' check (polling_tier in ('hot', 'warm', 'cold')),
  is_sponsored boolean not null default false,
  is_alcohol_content boolean not null default false,
  is_age_restricted_18_plus boolean not null default false,
  is_first_100_verified boolean not null default false,
  fraud_status text not null default 'VERIFIED' check (fraud_status in ('VERIFIED', 'QUARANTINED_REVIEW', 'REJECTED')),
  is_demo_snapshot boolean not null default false,
  snapshot_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.leaderboard_snapshots
  add constraint leaderboard_snapshots_board_window_entry_key unique (board_id, time_window, entry_key);

alter table public.leaderboard_snapshots
  add constraint leaderboard_snapshots_rank_pos_chk check (rank_position >= 1);

alter table public.leaderboard_snapshots
  add constraint leaderboard_snapshots_metric_nonneg_chk check (metric_value >= 0);

alter table public.leaderboard_snapshots
  add constraint leaderboard_snapshots_epoch_nonneg_chk check (created_epoch_sec >= 0);

alter table public.leaderboard_snapshots
  add constraint leaderboard_snapshots_explored_pct_chk check (
    explored_pct is null or (explored_pct >= 0 and explored_pct <= 100)
  );

create index leaderboard_snapshots_board_window_score_idx
  on public.leaderboard_snapshots (board_id, time_window, score_ieee754 desc, rank_position asc)
  where fraud_status = 'VERIFIED';

create index leaderboard_snapshots_user_idx
  on public.leaderboard_snapshots (user_id, board_id, time_window);

create index leaderboard_snapshots_quarantine_idx
  on public.leaderboard_snapshots (fraud_status, snapshot_at desc)
  where fraud_status = 'QUARANTINED_REVIEW';

create trigger leaderboard_snapshots_set_updated_at
  before update on public.leaderboard_snapshots
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. clip_fraud_reviews
-- ---------------------------------------------------------------------------

create table public.clip_fraud_reviews (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null,
  snapshot_id uuid null references public.leaderboard_snapshots (id) on delete cascade,
  video_id uuid null references public.videos (id) on delete set null,
  user_id uuid not null references auth.users (id) on delete cascade,
  ticket_id uuid null references public.tickets (id) on delete set null,
  platform text not null check (platform in ('inapp', 'tiktok', 'instagram', 'youtube', 'facebook')),
  external_clip_id text null,
  review_status text not null default 'QUARANTINED_REVIEW' check (review_status in ('VERIFIED', 'QUARANTINED_REVIEW', 'REJECTED')),
  failed_layers text[] not null default '{}',
  ticket_bound_ok boolean not null default false,
  time_window_ok boolean not null default false,
  hashtag_attribution_ok boolean not null default false,
  export_lineage_ok boolean not null default false,
  anomaly_check_ok boolean not null default false,
  tmk_pdqf_hash text null,
  pdq_thumbnail_hash text null,
  views_snapshot bigint not null default 0,
  likes_snapshot bigint not null default 0,
  likes_views_ratio double precision null,
  z_score double precision null,
  calm_notice_i18n jsonb not null default '{"ro":"Verificare automată în curs","en":"Automated review in progress"}'::jsonb,
  reviewer_user_id uuid null references auth.users (id) on delete set null,
  reviewed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.clip_fraud_reviews
  add constraint clip_fraud_reviews_views_nonneg_chk check (views_snapshot >= 0);

alter table public.clip_fraud_reviews
  add constraint clip_fraud_reviews_likes_nonneg_chk check (likes_snapshot >= 0);

alter table public.clip_fraud_reviews
  add constraint clip_fraud_reviews_ratio_nonneg_chk check (likes_views_ratio is null or likes_views_ratio >= 0);

create index clip_fraud_reviews_status_idx
  on public.clip_fraud_reviews (review_status, created_at desc);

create index clip_fraud_reviews_user_idx
  on public.clip_fraud_reviews (user_id, created_at desc);

create trigger clip_fraud_reviews_set_updated_at
  before update on public.clip_fraud_reviews
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security (RLS) & Column/Table Grants
-- ---------------------------------------------------------------------------

alter table public.creator_external_accounts enable row level security;
alter table public.leaderboard_snapshots enable row level security;
alter table public.clip_fraud_reviews enable row level security;

-- creator_external_accounts: owners read their own links; ops/admin audit; writes service-role only.
create policy creator_external_accounts_select_own_or_staff on public.creator_external_accounts
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.jwt_app_role() in ('wbt_ops', 'admin')
  );

revoke all on public.creator_external_accounts from anon;
revoke insert, update, delete on public.creator_external_accounts from authenticated;

-- leaderboard_snapshots: <18 alcohol-hide RLS (Legea 148/2000 & DSA Art. 28) + non-punitive quarantine isolation.
create policy leaderboard_snapshots_select_visible on public.leaderboard_snapshots
  for select to anon, authenticated
  using (
    (
      fraud_status = 'VERIFIED'
      or (fraud_status = 'QUARANTINED_REVIEW' and user_id = (select auth.uid()))
      or public.jwt_app_role() in ('wbt_ops', 'admin')
    )
    and (
      (not is_alcohol_content and not is_age_restricted_18_plus)
      or public.viewer_is_adult_18_plus()
      or public.jwt_app_role() in ('wbt_ops', 'admin')
    )
  );

revoke insert, update, delete on public.leaderboard_snapshots from anon, authenticated;

-- clip_fraud_reviews: creator sees own calm review status; ops/admin review all; writes service-role only.
create policy clip_fraud_reviews_select_own_or_staff on public.clip_fraud_reviews
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.jwt_app_role() in ('wbt_ops', 'admin')
  );

revoke all on public.clip_fraud_reviews from anon;
revoke insert, update, delete on public.clip_fraud_reviews from authenticated;
