-- StageBuddy Tier 2 · Harta PostGIS map & friends schema (docs/SPEC.md Section 7.4).
-- PostGIS and pgcrypto are already enabled by the Tier 1
-- 20261212100000_extensions_and_helpers.sql migration, so this file only adds
-- the seven Tier 2 tables, their GDPR-strict RLS, and the ACID finisher RPC.
-- The Costinesti seed mirrors packages/shared/src/map/venueData.ts node ids,
-- POIs and edge weights so the offline bundle and venue-bundle Edge Function
-- (S15) never drift.

-- 1. venue_zones — GeoJSON zone polygons (stages, food, partner, beach).
create table public.venue_zones (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  zone_type text not null,
  polygon_geojson jsonb not null,
  center_lat double precision not null,
  center_lng double precision not null
);

-- 2. venue_pois — named POIs; is_safety_pin marks the Z-5 above-fog pins.
create table public.venue_pois (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid null references public.venue_zones (id) on delete set null,
  slug text unique not null,
  name text not null,
  category text not null check (category in ('stage', 'food', 'safety', 'utility', 'partner', 'entrance')),
  is_safety_pin boolean not null default false,
  lat double precision not null,
  lng double precision not null,
  walk_node_id text not null
);

create index venue_pois_zone_idx on public.venue_pois (zone_id);
create index venue_pois_safety_idx on public.venue_pois (is_safety_pin) where is_safety_pin;

-- 3. venue_walk_edges — weighted pedestrian graph for the Dijkstra Traseu.
create table public.venue_walk_edges (
  id uuid primary key default gen_random_uuid(),
  from_node_id text not null,
  to_node_id text not null,
  distance_m double precision not null,
  is_accessible boolean not null default true,
  unique (from_node_id, to_node_id)
);

alter table public.venue_walk_edges
  add constraint venue_walk_edges_distance_nonneg check (distance_m >= 0);
alter table public.venue_walk_edges
  add constraint venue_walk_edges_no_self_loop check (from_node_id <> to_node_id);

-- 4. friendships — invite / accept / block edges between two users.
create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users (id) on delete cascade,
  addressee_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (requester_id, addressee_id)
);

alter table public.friendships
  add constraint friendships_no_self check (requester_id <> addressee_id);

create index friendships_addressee_idx on public.friendships (addressee_id, status);
create index friendships_requester_idx on public.friendships (requester_id, status);

create trigger friendships_set_updated_at
  before update on public.friendships
  for each row execute function public.set_updated_at();

-- 5. user_live_locations — one live pin per user (GDPR privacy-by-default).
create table public.user_live_locations (
  user_id uuid primary key references auth.users (id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  accuracy_m double precision not null,
  heading_deg double precision null,
  speed_mps double precision null,
  updated_at timestamptz not null default now()
);

alter table public.user_live_locations
  add constraint user_live_locations_accuracy_nonneg check (accuracy_m >= 0);
alter table public.user_live_locations
  add constraint user_live_locations_heading_range
  check (heading_deg is null or (heading_deg >= 0 and heading_deg < 360));
alter table public.user_live_locations
  add constraint user_live_locations_speed_nonneg
  check (speed_mps is null or speed_mps >= 0);

create trigger user_live_locations_set_updated_at
  before update on public.user_live_locations
  for each row execute function public.set_updated_at();

-- 6. user_fog_cells — unlocked 15 m scoring cells per user (exploration %).
create table public.user_fog_cells (
  user_id uuid not null references auth.users (id) on delete cascade,
  cell_x integer not null,
  cell_y integer not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, cell_x, cell_y)
);

-- Scoring grid is 35 x 27 cells (SPEC 7.2), so cell indices are bounded.
alter table public.user_fog_cells
  add constraint user_fog_cells_x_range check (cell_x >= 0 and cell_x < 35);
alter table public.user_fog_cells
  add constraint user_fog_cells_y_range check (cell_y >= 0 and cell_y < 27);

-- 7. map_first_100_finishers — first 100 users to explore the map (ranks 1..100).
create table public.map_first_100_finishers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  rank integer unique not null,
  explored_pct numeric(5, 2) not null,
  claimed_at timestamptz not null default now()
);

alter table public.map_first_100_finishers
  add constraint map_first_100_finishers_rank_range check (rank between 1 and 100);
alter table public.map_first_100_finishers
  add constraint map_first_100_finishers_pct_range check (explored_pct >= 0 and explored_pct <= 100);

-- ---------------------------------------------------------------------------
-- ACID claim_map_finisher(p_user_id): atomically assigns the next unique rank
-- 1..100. A SERIALIZABLE-safe advisory lock serializes concurrent claimers so
-- two users can never win the same rank, and the UNIQUE(rank) constraint is a
-- hard backstop. Idempotent: re-claiming returns the caller's existing rank.
-- ---------------------------------------------------------------------------
create or replace function public.claim_map_finisher(p_user_id uuid, p_explored_pct numeric default 100)
returns public.map_first_100_finishers
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing public.map_first_100_finishers;
  next_rank integer;
  claimed public.map_first_100_finishers;
begin
  if p_user_id is null then
    raise exception 'claim_map_finisher: user id required' using errcode = '22004';
  end if;

  -- Serialize all finisher claims on a single advisory lock, released at commit.
  perform pg_advisory_xact_lock(hashtext('stagebuddy.map_first_100_finishers'));

  select * into existing
  from public.map_first_100_finishers
  where user_id = p_user_id;

  if found then
    return existing;
  end if;

  select coalesce(max(rank), 0) + 1 into next_rank
  from public.map_first_100_finishers;

  -- Only the first 100 explorers get a badge; everyone after is a no-op.
  if next_rank > 100 then
    return null;
  end if;

  insert into public.map_first_100_finishers (user_id, rank, explored_pct)
  values (p_user_id, next_rank, least(100, greatest(0, p_explored_pct)))
  returning * into claimed;

  return claimed;
end;
$$;

revoke all on function public.claim_map_finisher(uuid, numeric) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security. service_role (Edge Functions) bypasses RLS and owns every
-- write path for the venue catalog, live locations, fog cells and finishers.
-- ---------------------------------------------------------------------------
alter table public.venue_zones enable row level security;
alter table public.venue_pois enable row level security;
alter table public.venue_walk_edges enable row level security;
alter table public.friendships enable row level security;
alter table public.user_live_locations enable row level security;
alter table public.user_fog_cells enable row level security;
alter table public.map_first_100_finishers enable row level security;

-- Offline venue bundle is a public, read-only catalog.
create policy venue_zones_select_all on public.venue_zones
  for select to anon, authenticated
  using (true);

create policy venue_pois_select_all on public.venue_pois
  for select to anon, authenticated
  using (true);

create policy venue_walk_edges_select_all on public.venue_walk_edges
  for select to anon, authenticated
  using (true);

revoke insert, update, delete on public.venue_zones from anon, authenticated;
revoke insert, update, delete on public.venue_pois from anon, authenticated;
revoke insert, update, delete on public.venue_walk_edges from anon, authenticated;

-- friendships: both sides of an edge can read it; writes go through the friends
-- Edge Function (service_role) so invite/accept/block transitions stay validated.
create policy friendships_select_involved on public.friendships
  for select to authenticated
  using (requester_id = (select auth.uid()) or addressee_id = (select auth.uid()));

revoke all on public.friendships from anon;
revoke insert, update, delete on public.friendships from authenticated;

-- user_live_locations: STRICT GDPR gate. A caller sees their own pin, or a
-- friend's pin only when the friendship is accepted, the friend opted in via
-- user_settings.share_location_on_map, and the fix is fresher than 10 minutes.
create policy user_live_locations_select_gdpr on public.user_live_locations
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      user_live_locations.updated_at >= now() - interval '10 minutes'
      and exists (
        select 1
        from public.friendships as f
        where f.status = 'accepted'
          and (
            (f.requester_id = (select auth.uid()) and f.addressee_id = user_live_locations.user_id)
            or (f.addressee_id = (select auth.uid()) and f.requester_id = user_live_locations.user_id)
          )
      )
      and exists (
        select 1
        from public.user_settings as s
        where s.user_id = user_live_locations.user_id
          and s.share_location_on_map = true
      )
    )
  );

revoke all on public.user_live_locations from anon;
revoke insert, update, delete on public.user_live_locations from authenticated;

-- user_fog_cells: strictly private — only the owner reads their exploration grid.
create policy user_fog_cells_select_own on public.user_fog_cells
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.user_fog_cells from anon;
revoke insert, update, delete on public.user_fog_cells from authenticated;

-- map_first_100_finishers: the Clasament badge wall is public, read-only.
create policy map_first_100_finishers_select_all on public.map_first_100_finishers
  for select to anon, authenticated
  using (true);

revoke insert, update, delete on public.map_first_100_finishers from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Costinesti offline seed (mirrors packages/shared/src/map/venueData.ts).
-- ---------------------------------------------------------------------------
insert into public.venue_zones (slug, name, zone_type, polygon_geojson, center_lat, center_lng) values
  ('stages-north', 'Scene principale', 'stage',
    '{"type":"Polygon","coordinates":[[[28.63500,43.95195],[28.63940,43.95195],[28.63940,43.95375],[28.63500,43.95375],[28.63500,43.95195]]]}'::jsonb,
    43.95285, 28.63720),
  ('food-court', 'Zona Mancare & Bauturi', 'food',
    '{"type":"Polygon","coordinates":[[[28.63600,43.95050],[28.63840,43.95050],[28.63840,43.95190],[28.63600,43.95190],[28.63600,43.95050]]]}'::jsonb,
    43.95120, 28.63720),
  ('partner-strip', 'Zona Parteneri', 'partner',
    '{"type":"Polygon","coordinates":[[[28.63830,43.95040],[28.64070,43.95040],[28.64070,43.95160],[28.63830,43.95160],[28.63830,43.95040]]]}'::jsonb,
    43.95100, 28.63950),
  ('beach-perimeter', 'Plaja Costinesti', 'beach',
    '{"type":"Polygon","coordinates":[[[28.63500,43.95020],[28.64100,43.95020],[28.64100,43.95380],[28.63500,43.95380],[28.63500,43.95020]]]}'::jsonb,
    43.952, 28.638);

insert into public.venue_walk_edges (from_node_id, to_node_id, distance_m, is_accessible) values
  ('gate-north', 'stage-main', 52.93, true),
  ('gate-north', 'plaza-central', 137.22, true),
  ('plaza-central', 'info-point', 6.85, true),
  ('plaza-central', 'promenade-west', 160.49, true),
  ('plaza-central', 'promenade-east', 168.48, true),
  ('plaza-central', 'food-court', 109.61, true),
  ('plaza-central', 'medical-post', 71.54, true),
  ('promenade-west', 'stage-trap', 54.81, true),
  ('promenade-west', 'wc-block', 74.00, true),
  ('promenade-east', 'stage-essence', 132.50, true),
  ('promenade-east', 'partner-strip', 111.01, true),
  ('promenade-east', 'water-point', 88.76, true),
  ('stage-main', 'stage-essence', 176.46, true),
  ('stage-main', 'stage-trap', 125.10, true),
  ('stage-essence', 'medical-post', 68.51, true),
  ('medical-post', 'water-point', 70.91, true),
  ('food-court', 'wc-block', 72.21, true),
  ('food-court', 'partner-strip', 185.46, true),
  ('food-court', 'gate-south', 155.95, true),
  ('gate-south', 'partner-strip', 87.13, true),
  ('promenade-east', 'beach-deck', 79.58, true),
  ('water-point', 'beach-deck', 9.86, false);

insert into public.venue_pois (zone_id, slug, name, category, is_safety_pin, lat, lng, walk_node_id)
select z.id, v.slug, v.name, v.category, v.is_safety_pin, v.lat, v.lng, v.walk_node_id
from (values
  ('stages-north', 'main-stage', 'Main Stage', 'stage', false, 43.95300, 28.63700, 'stage-main'),
  ('stages-north', 'essence-stage', 'Essence Stage', 'stage', false, 43.95290, 28.63920, 'stage-essence'),
  ('stages-north', 'trap-arena', 'Trap Arena', 'stage', false, 43.95250, 28.63560, 'stage-trap'),
  ('food-court', 'food-court', 'Food & Drinks', 'food', false, 43.95120, 28.63720, 'food-court'),
  ('partner-strip', 'partner-zone', 'Partner Zone', 'partner', false, 43.95100, 28.63950, 'partner-strip'),
  ('beach-perimeter', 'gate-north', 'Intrare Nord', 'entrance', false, 43.95320, 28.63760, 'gate-north'),
  ('beach-perimeter', 'gate-south', 'Intrare Sud', 'entrance', false, 43.95040, 28.63880, 'gate-south'),
  ('stages-north', 'medical', 'Medical', 'safety', true, 43.95240, 28.63870, 'medical-post'),
  ('food-court', 'wc', 'WC', 'utility', true, 43.95150, 28.63640, 'wc-block'),
  ('beach-perimeter', 'info', 'Info', 'utility', true, 43.95205, 28.63805, 'info-point'),
  ('partner-strip', 'apa', 'Apă', 'utility', true, 43.95180, 28.63900, 'water-point'),
  ('beach-perimeter', 'exit', 'Exit', 'safety', true, 43.95040, 28.63880, 'gate-south')
) as v(zone_slug, slug, name, category, is_safety_pin, lat, lng, walk_node_id)
join public.venue_zones as z on z.slug = v.zone_slug;
