-- StageBuddy Tier 1 · Agent 1 trend catalog and Agent 2 B-roll inventory.
-- Tables 5-7 of docs/SPEC.md Section 4.2, written by the service-role AI worker
-- every 6h (trends_playbook.md sync) and read by Page 9 Template-uri.

create table public.video_templates (
  id uuid primary key default gen_random_uuid(),
  trend_id text unique not null,
  trend_rank smallint not null,
  category text not null check (category in ('prietenie', 'dans', 'mancare', 'noapte', 'general')),
  title_i18n jsonb not null,
  target_age_range text not null,
  theme_i18n jsonb not null,
  duration_sec int not null,
  preview_video_url text not null,
  preview_card_theme text not null default 'plum' check (preview_card_theme in ('plum', 'navy')),
  usage_count int not null default 0,
  recipe_yaml jsonb not null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create index video_templates_active_rank_idx
  on public.video_templates (category, trend_rank)
  where is_active;

create trigger video_templates_set_updated_at
  before update on public.video_templates
  for each row execute function public.set_updated_at();

create table public.trend_playbooks (
  id uuid primary key default gen_random_uuid(),
  playbook_version text unique not null,
  markdown_body text not null,
  candidates_scanned int not null default 0,
  clusters_selected int not null default 0,
  created_at timestamptz not null default now()
);

create index trend_playbooks_created_idx
  on public.trend_playbooks (created_at desc);

create table public.artist_broll_packs (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid null,
  artist_name text not null,
  lighting_tag text not null,
  camera_motion text not null,
  r2_clip_url text not null,
  duration_sec numeric(5,2) not null,
  is_rights_cleared boolean not null default true,
  created_at timestamptz not null default now()
);

create index artist_broll_packs_artist_idx
  on public.artist_broll_packs (artist_name, lighting_tag);
