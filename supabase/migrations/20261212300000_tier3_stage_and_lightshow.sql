-- StageBuddy Tier 3 · Pe scenă live stage, sentiment & safe lightshow
-- (docs/SPEC.md Section 8). Seven tables: stages, artists, artist_top_tracks,
-- stage_livestreams, stage_votes (UNIQUE per artist+user), ticket_refund_requests
-- and lightshow_scripts. Every client write path is locked to service-role Edge
-- Functions (stage-schedule, stage-vote, lightshow-cue, stage-weather, S19); the
-- app only ever reads.
--
-- Two safety invariants live in the schema itself so a cue can never ship an
-- unsafe value even if application code regresses:
--   * lightshow_scripts.peak_hz is hard-clamped to <= 2.5 Hz (<= 0.5 Hz while
--     mode = 'GENTLE_GLOW'), matching the ITU-R BT.1702-3 PSE cap.
--   * Full-screen saturated red (#FF0000 / #DC2626 / #EF4444) is rejected from
--     the Safe Mosaic palette.
-- Range and comparison CHECK constraints are added with explicit ALTER TABLE
-- statements (never inline), so each constraint is independently named and
-- auditable, while enum columns keep their inline `IN (...)` CHECK.

-- stages: physical performance stages at Costinești (1 of 7).
create table public.stages (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null,
  slug text unique not null,
  name text not null,
  stage_color text not null default '#4A2552',
  latitude double precision null,
  longitude double precision null,
  created_at timestamptz not null default now()
);

-- artists: performers scheduled on a stage, with live set window and status
-- (2 of 7). status drives the LIVE ACUM hero, the numberless split bar grace
-- window and the SET ANULAT / DELAYED Fan Relief banner.
create table public.artists (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null,
  stage_id uuid not null references public.stages (id) on delete cascade,
  slug text unique not null,
  display_name text not null,
  genre text not null default '',
  language text not null default 'Română',
  cutout_url text null,
  set_starts_at timestamptz null,
  set_ends_at timestamptz null,
  delay_minutes int not null default 0,
  status text not null default 'SCHEDULED' check (status in ('SCHEDULED', 'LIVE', 'ENDED', 'CANCELED', 'DELAYED')),
  voting_visibility text not null default 'PUBLIC_BAR' check (voting_visibility in ('PUBLIC_BAR', 'PRIVATE_FOH_PULSE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.artists
  add constraint artists_delay_minutes_nonneg check (delay_minutes >= 0);

create index artists_stage_set_idx
  on public.artists (stage_id, set_starts_at);

create index artists_live_idx
  on public.artists (status, set_starts_at)
  where status = 'LIVE';

-- artist_top_tracks: Cele mai ascultate piese cards (3 of 7).
create table public.artist_top_tracks (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists (id) on delete cascade,
  rank int not null,
  title text not null,
  cover_url text null,
  preview_url text null,
  outbound_url text null,
  created_at timestamptz not null default now(),
  unique (artist_id, rank)
);

alter table public.artist_top_tracks
  add constraint artist_top_tracks_rank_positive check (rank >= 1);

create index artist_top_tracks_artist_rank_idx
  on public.artist_top_tracks (artist_id, rank);

-- stage_livestreams: Transmisiune live dual-camera cards (4 of 7).
create table public.stage_livestreams (
  id uuid primary key default gen_random_uuid(),
  stage_id uuid not null references public.stages (id) on delete cascade,
  camera text not null check (camera in ('CAMERA_STAGE', 'CAMERA_CROWD')),
  hls_url text null,
  is_live boolean not null default false,
  viewer_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (stage_id, camera)
);

alter table public.stage_livestreams
  add constraint stage_livestreams_viewer_count_nonneg check (viewer_count >= 0);

-- stage_votes: one numberless split-bar vote per artist per ticket holder
-- (5 of 7). UNIQUE (artist_id, user_id) enforces the 1-vote rule; the 5s toggle
-- cooldown and quorum are checked in sentiment.ts and the stage-vote function.
create table public.stage_votes (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  sentiment text not null check (sentiment in ('UP', 'DOWN')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (artist_id, user_id)
);

create index stage_votes_artist_idx
  on public.stage_votes (artist_id, sentiment);

-- ticket_refund_requests: SET ANULAT / DELAYED > 90m Fan Relief writes (6 of 7).
create table public.ticket_refund_requests (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null,
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  artist_id uuid not null references public.artists (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('CANCELED', 'DELAYED_OVER_90M')),
  status text not null default 'REQUESTED' check (status in ('REQUESTED', 'APPROVED', 'REJECTED', 'REFUNDED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ticket_id, artist_id)
);

create index ticket_refund_requests_user_idx
  on public.ticket_refund_requests (user_id, created_at desc);

-- lightshow_scripts: epilepsy-safe cue scripts (7 of 7). peak_hz is hard-clamped
-- at the row level so an unsafe cue is rejected by Postgres, never only by the
-- client: <= 2.5 Hz always, and <= 0.5 Hz while mode = 'GENTLE_GLOW'. mosaic_colors
-- holds only the Safe Mosaic palette; saturated red is banned by CHECK.
create table public.lightshow_scripts (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists (id) on delete cascade,
  mode text not null default 'SAFE_MOSAIC' check (mode in ('SAFE_MOSAIC', 'GENTLE_GLOW', 'TORCH')),
  peak_hz numeric(4, 2) not null default 2.00,
  mosaic_colors text[] not null default array['#FF6B6B', '#F59E0B', '#38BDF8', '#A855F7', '#22C55E'],
  start_at_utc timestamptz null,
  clock_skew_ms int not null default 0,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Hard PSE ceiling: every cue is clamped to (0, 2.5] Hz at the row level.
alter table public.lightshow_scripts
  add constraint lightshow_peak_hz_pse_cap check (peak_hz > 0 and peak_hz <= 2.5);

-- Gentle Glow is the stricter <= 0.5 Hz regime.
alter table public.lightshow_scripts
  add constraint lightshow_gentle_glow_half_hz check (mode <> 'GENTLE_GLOW' or peak_hz <= 0.5);

-- Non-negative clock skew from the min-RTT handshake.
alter table public.lightshow_scripts
  add constraint lightshow_clock_skew_nonneg check (clock_skew_ms >= 0);

-- Reject full-screen saturated red (#FF0000 / #DC2626 / #EF4444) from the palette.
alter table public.lightshow_scripts
  add constraint lightshow_no_saturated_red
  check (not (mosaic_colors && array['#FF0000', '#DC2626', '#EF4444', '#ff0000', '#dc2626', '#ef4444']));

create index lightshow_scripts_artist_idx
  on public.lightshow_scripts (artist_id, is_active);

-- Keep updated_at honest on every mutable Tier 3 table.
create trigger artists_set_updated_at
  before update on public.artists
  for each row execute function public.set_updated_at();

create trigger stage_livestreams_set_updated_at
  before update on public.stage_livestreams
  for each row execute function public.set_updated_at();

create trigger stage_votes_set_updated_at
  before update on public.stage_votes
  for each row execute function public.set_updated_at();

create trigger ticket_refund_requests_set_updated_at
  before update on public.ticket_refund_requests
  for each row execute function public.set_updated_at();

create trigger lightshow_scripts_set_updated_at
  before update on public.lightshow_scripts
  for each row execute function public.set_updated_at();

-- Row Level Security: catalog tables are world-readable to authenticated ticket
-- holders; votes and refunds are private to their owner; every write path is
-- service-role only (Edge Functions bypass RLS).
alter table public.stages enable row level security;
alter table public.artists enable row level security;
alter table public.artist_top_tracks enable row level security;
alter table public.stage_livestreams enable row level security;
alter table public.stage_votes enable row level security;
alter table public.ticket_refund_requests enable row level security;
alter table public.lightshow_scripts enable row level security;

create policy stages_select_authenticated on public.stages
  for select to authenticated using (true);
revoke insert, update, delete on public.stages from anon, authenticated;

create policy artists_select_authenticated on public.artists
  for select to authenticated using (true);
revoke insert, update, delete on public.artists from anon, authenticated;

create policy artist_top_tracks_select_authenticated on public.artist_top_tracks
  for select to authenticated using (true);
revoke insert, update, delete on public.artist_top_tracks from anon, authenticated;

create policy stage_livestreams_select_authenticated on public.stage_livestreams
  for select to authenticated using (true);
revoke insert, update, delete on public.stage_livestreams from anon, authenticated;

create policy lightshow_scripts_select_authenticated on public.lightshow_scripts
  for select to authenticated using (true);
revoke insert, update, delete on public.lightshow_scripts from anon, authenticated;

-- stage_votes: holder reads only their own cast vote; the aggregate numberless
-- ratio is computed server-side by the stage-vote function.
create policy stage_votes_select_own on public.stage_votes
  for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.stage_votes from anon;
revoke insert, update, delete on public.stage_votes from authenticated;

-- ticket_refund_requests: holder reads only their own claims.
create policy ticket_refund_requests_select_own on public.ticket_refund_requests
  for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.ticket_refund_requests from anon;
revoke insert, update, delete on public.ticket_refund_requests from authenticated;
