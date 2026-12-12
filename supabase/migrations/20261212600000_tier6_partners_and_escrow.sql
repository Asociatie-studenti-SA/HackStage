-- StageBuddy Tier 6 · Colaborări (Page 4 Brand Partners, YT Bio-Code & Escrow).
-- Implements docs/SPEC.md Section 11.2:
--   1. brand_campaigns        (brand offer cards, server RLS hides alcohol from <18 — Legea 148/2000 & DSA Art. 28)
--   2. saved_brand_campaigns  (Salvează bookmarks, owner-only)
--   3. creator_verifications  (4 anti-fake baselines + YT Bio-Code + double-blind age_tier)
--   4. campaign_claims        (atomic slots_remaining decrement + 24h claim TTL)
--   5. campaign_escrow_ledger (T+24/48/72h SHA-256 ledger, 10% Art. 114 withholding vs PFA/SRL B2B)

-- ---------------------------------------------------------------------------
-- 1. brand_campaigns
-- ---------------------------------------------------------------------------

create table public.brand_campaigns (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null,
  brand_id text not null check (brand_id in ('coca-cola', 'fanta', 'bt', 'emag', 'lidl', 'ursus')),
  brand_display_name text not null,
  platform text not null check (platform in ('tiktok', 'instagram', 'youtube')),
  title_i18n jsonb not null,
  requirements_i18n jsonb not null,
  audience_age_min int not null default 13,
  audience_age_max int not null default 99,
  min_followers int not null default 1000,
  payout_rate_eur_cents bigint not null,
  payout_per_views int not null default 10000,
  audio_policy text not null default 'TIER_A_BRAND_AD' check (audio_policy in ('TIER_A_BRAND_AD', 'VOICE_ONLY')),
  disclosure_hashtags text[] not null default array['#publicitate', '#ad'],
  excluded_competitor_brands text[] not null default '{}',
  slots_total int not null,
  slots_remaining int not null,
  claim_ttl_hours int not null default 24,
  is_paid boolean not null default true,
  is_alcohol_content boolean not null default false,
  requires_adult_18_plus boolean not null default false,
  projected_reach int not null default 0,
  requires_cna_notice boolean not null default false,
  has_substantiated_green_proof boolean not null default false,
  status text not null default 'ACTIVE' check (status in ('DRAFT', 'ACTIVE', 'PAUSED', 'ENDED')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.brand_campaigns
  add constraint brand_campaigns_slots_remaining_le_total_chk check (slots_remaining <= slots_total);

alter table public.brand_campaigns
  add constraint brand_campaigns_nonneg_counts_chk check (
    audience_age_min >= 13
    and audience_age_max >= audience_age_min
    and min_followers >= 0
    and payout_rate_eur_cents >= 0
    and payout_per_views > 0
    and slots_total >= 0
    and slots_remaining >= 0
    and claim_ttl_hours > 0
    and projected_reach >= 0
  );

-- Alcohol campaigns (Ursus) must always demand verified-adult audiences (DSA Art. 28 + Legea 148/2000).
alter table public.brand_campaigns
  add constraint brand_campaigns_alcohol_requires_adult_chk check (not is_alcohol_content or requires_adult_18_plus);

-- CNA 116/2026 broadcast notice is mandatory once projected reach crosses 100k.
alter table public.brand_campaigns
  add constraint brand_campaigns_cna_notice_chk check (projected_reach < 100000 or requires_cna_notice);

create index brand_campaigns_active_platform_idx
  on public.brand_campaigns (platform, status, starts_at desc)
  where status = 'ACTIVE';

create index brand_campaigns_tenant_idx
  on public.brand_campaigns (organizer_tenant_id, status);

create trigger brand_campaigns_set_updated_at
  before update on public.brand_campaigns
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. saved_brand_campaigns
-- ---------------------------------------------------------------------------

create table public.saved_brand_campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  campaign_id uuid not null references public.brand_campaigns (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.saved_brand_campaigns
  add constraint saved_brand_campaigns_user_campaign_key unique (user_id, campaign_id);

create index saved_brand_campaigns_user_idx
  on public.saved_brand_campaigns (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. creator_verifications
-- ---------------------------------------------------------------------------

create table public.creator_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  ticket_id uuid null references public.tickets (id) on delete set null,
  platform text not null check (platform in ('tiktok', 'instagram', 'youtube', 'facebook')),
  external_handle text not null,
  -- EU DSA Art. 28 double-blind age tier: server-resolved from the JWT ticket claim, never a checkbox.
  age_tier text not null default 'MINOR_OR_UNVERIFIED' check (age_tier in ('18_PLUS_VERIFIED', 'MINOR_OR_UNVERIFIED')),
  -- YouTube Bio-Code (SB-XXXX) verified server-side via Edge Function (zero client API keys).
  bio_challenge_code text null,
  bio_code_verified boolean not null default false,
  bio_code_verified_at timestamptz null,
  -- 4 anti-fake baselines (followers>=1000, median_views>=300, engagement>=3%, >=3 posts/90d).
  followers_count int not null default 0,
  median_views int not null default 0,
  engagement_rate_pct numeric(5, 2) not null default 0,
  posts_last_90d int not null default 0,
  anti_fake_passed boolean not null default false,
  anti_fake_failed_reasons text[] not null default '{}',
  verification_status text not null default 'PENDING' check (verification_status in ('PENDING', 'VERIFIED', 'REJECTED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.creator_verifications
  add constraint creator_verifications_user_platform_key unique (user_id, platform);

alter table public.creator_verifications
  add constraint creator_verifications_nonneg_metrics_chk check (
    followers_count >= 0
    and median_views >= 0
    and engagement_rate_pct >= 0
    and posts_last_90d >= 0
  );

create index creator_verifications_user_idx
  on public.creator_verifications (user_id, platform);

create trigger creator_verifications_set_updated_at
  before update on public.creator_verifications
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. campaign_claims (atomic slot decrement + 24h TTL)
-- ---------------------------------------------------------------------------

create table public.campaign_claims (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.brand_campaigns (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  ticket_id uuid null references public.tickets (id) on delete set null,
  claim_status text not null default 'CLAIMED' check (claim_status in ('CLAIMED', 'SUBMITTED', 'EXPIRED', 'RELEASED', 'FULFILLED')),
  claimed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  submitted_video_id uuid null references public.videos (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.campaign_claims
  add constraint campaign_claims_ttl_after_claim_chk check (expires_at > claimed_at);

-- One active (non-terminal) claim per user per campaign; terminal claims may repeat historically.
create unique index campaign_claims_active_user_campaign_uidx
  on public.campaign_claims (campaign_id, user_id)
  where claim_status in ('CLAIMED', 'SUBMITTED');

create index campaign_claims_expiry_idx
  on public.campaign_claims (expires_at asc)
  where claim_status = 'CLAIMED';

create index campaign_claims_user_idx
  on public.campaign_claims (user_id, claimed_at desc);

create trigger campaign_claims_set_updated_at
  before update on public.campaign_claims
  for each row execute function public.set_updated_at();

-- Atomic claim: decrements slots_remaining and inserts the claim in a single transaction so two
-- concurrent claimers can never oversell the last slot. Re-checks age_tier server-side (DSA Art. 28)
-- and the double-blind alcohol gate (Legea 148/2000), then stamps a `claim_ttl_hours` (24h) TTL.
create or replace function public.claim_campaign_slot(p_campaign_id uuid)
returns public.campaign_claims
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_campaign public.brand_campaigns;
  v_claim public.campaign_claims;
  v_ticket_id uuid;
begin
  if v_user_id is null then
    raise exception 'authentication required to claim a campaign'
      using errcode = '28000';
  end if;

  -- Lock the campaign row to serialize concurrent slot decrements.
  select * into v_campaign
  from public.brand_campaigns
  where id = p_campaign_id
  for update;

  if not found then
    raise exception 'campaign % not found', p_campaign_id
      using errcode = 'P0002';
  end if;

  if v_campaign.status <> 'ACTIVE' then
    raise exception 'campaign % is not active', p_campaign_id
      using errcode = 'P0001';
  end if;

  -- EU DSA Art. 28 double-blind age gate re-check against the signed ticket claim.
  if (v_campaign.requires_adult_18_plus or v_campaign.is_alcohol_content)
     and not public.viewer_is_adult_18_plus() then
    raise exception 'age verification (18+) required for campaign %', p_campaign_id
      using errcode = 'P0001';
  end if;

  if v_campaign.slots_remaining <= 0 then
    raise exception 'no slots remaining for campaign %', p_campaign_id
      using errcode = 'P0001';
  end if;

  -- Reject a second active claim by the same user on the same campaign.
  if exists (
    select 1 from public.campaign_claims c
    where c.campaign_id = p_campaign_id
      and c.user_id = v_user_id
      and c.claim_status in ('CLAIMED', 'SUBMITTED')
  ) then
    raise exception 'user already holds an active claim on campaign %', p_campaign_id
      using errcode = '23505';
  end if;

  select t.id into v_ticket_id
  from public.tickets t
  where t.user_id = v_user_id
    and t.ticket_status = 'VALID'
  order by t.created_at asc
  limit 1;

  update public.brand_campaigns
  set slots_remaining = slots_remaining - 1
  where id = p_campaign_id;

  insert into public.campaign_claims (campaign_id, user_id, ticket_id, claim_status, claimed_at, expires_at)
  values (
    p_campaign_id,
    v_user_id,
    v_ticket_id,
    'CLAIMED',
    now(),
    now() + make_interval(hours => v_campaign.claim_ttl_hours)
  )
  returning * into v_claim;

  return v_claim;
end;
$$;

revoke all on function public.claim_campaign_slot(uuid) from public;
grant execute on function public.claim_campaign_slot(uuid) to authenticated;

-- Releases an expired (past-TTL) claim and returns its slot to the pool atomically.
create or replace function public.release_expired_campaign_claim(p_claim_id uuid)
returns public.campaign_claims
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim public.campaign_claims;
begin
  select * into v_claim
  from public.campaign_claims
  where id = p_claim_id
  for update;

  if not found then
    raise exception 'claim % not found', p_claim_id
      using errcode = 'P0002';
  end if;

  if v_claim.claim_status <> 'CLAIMED' or v_claim.expires_at > now() then
    return v_claim;
  end if;

  update public.campaign_claims
  set claim_status = 'EXPIRED'
  where id = p_claim_id
  returning * into v_claim;

  update public.brand_campaigns
  set slots_remaining = least(slots_remaining + 1, slots_total)
  where id = v_claim.campaign_id;

  return v_claim;
end;
$$;

revoke all on function public.release_expired_campaign_claim(uuid) from public;
grant execute on function public.release_expired_campaign_claim(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 5. campaign_escrow_ledger (T+24/48/72h SHA-256 ledger)
-- ---------------------------------------------------------------------------

create table public.campaign_escrow_ledger (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.campaign_claims (id) on delete cascade,
  campaign_id uuid not null references public.brand_campaigns (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  milestone text not null check (milestone in ('BLOCKED', 'T24', 'T48', 'T72', 'RELEASED')),
  escrow_status text not null default 'BLOCKED' check (escrow_status in ('BLOCKED', 'T24_OK', 'T48_OK', 'T72_OK', 'RELEASED', 'CLAWED_BACK')),
  -- Payout breakdown: 10% Art. 114 withholding for individuals, 0 for PFA/SRL B2B self-invoicing.
  payout_entity_type text not null default 'INDIVIDUAL' check (payout_entity_type in ('INDIVIDUAL', 'PFA', 'SRL')),
  gross_eur_cents bigint not null,
  withheld_eur_cents bigint not null default 0,
  net_eur_cents bigint not null,
  competitor_exclusion_ok boolean not null default false,
  -- SHA-256 hex digest of the ordered ledger chain for tamper-evident audit.
  entry_sha256 text not null,
  prev_sha256 text null,
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.campaign_escrow_ledger
  add constraint campaign_escrow_ledger_net_le_gross_chk check (net_eur_cents = gross_eur_cents - withheld_eur_cents);

alter table public.campaign_escrow_ledger
  add constraint campaign_escrow_ledger_nonneg_amounts_chk check (
    gross_eur_cents >= 0 and withheld_eur_cents >= 0 and net_eur_cents >= 0
  );

alter table public.campaign_escrow_ledger
  add constraint campaign_escrow_ledger_sha256_shape_chk check (
    entry_sha256 ~ '^[0-9a-f]{64}$'
    and (prev_sha256 is null or prev_sha256 ~ '^[0-9a-f]{64}$')
  );

create index campaign_escrow_ledger_claim_idx
  on public.campaign_escrow_ledger (claim_id, recorded_at asc);

create index campaign_escrow_ledger_user_idx
  on public.campaign_escrow_ledger (user_id, recorded_at desc);

create trigger campaign_escrow_ledger_set_updated_at
  before update on public.campaign_escrow_ledger
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security (RLS) & Grants
-- ---------------------------------------------------------------------------

alter table public.brand_campaigns enable row level security;
alter table public.saved_brand_campaigns enable row level security;
alter table public.creator_verifications enable row level security;
alter table public.campaign_claims enable row level security;
alter table public.campaign_escrow_ledger enable row level security;

-- brand_campaigns: server RLS hides alcohol (Ursus) and adult-only deals from <18 (Legea 148/2000 & DSA Art. 28).
create policy brand_campaigns_select_visible on public.brand_campaigns
  for select to anon, authenticated
  using (
    status = 'ACTIVE'
    and (
      (not is_alcohol_content and not requires_adult_18_plus)
      or public.viewer_is_adult_18_plus()
      or public.jwt_app_role() in ('wbt_ops', 'admin')
    )
  );

revoke insert, update, delete on public.brand_campaigns from anon, authenticated;

-- saved_brand_campaigns: owners manage their own bookmarks; no anon access.
create policy saved_brand_campaigns_select_own on public.saved_brand_campaigns
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy saved_brand_campaigns_insert_own on public.saved_brand_campaigns
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy saved_brand_campaigns_delete_own on public.saved_brand_campaigns
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.saved_brand_campaigns from anon;

-- creator_verifications: owners read their own verification; writes service-role only.
create policy creator_verifications_select_own_or_staff on public.creator_verifications
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.jwt_app_role() in ('wbt_ops', 'admin')
  );

revoke all on public.creator_verifications from anon;
revoke insert, update, delete on public.creator_verifications from authenticated;

-- campaign_claims: owners read their own claims; staff audit all. Writes flow through the atomic RPC.
create policy campaign_claims_select_own_or_staff on public.campaign_claims
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.jwt_app_role() in ('wbt_ops', 'admin')
  );

revoke all on public.campaign_claims from anon;
revoke insert, update, delete on public.campaign_claims from authenticated;

-- campaign_escrow_ledger: owners read their own payouts; staff audit all; writes service-role only.
create policy campaign_escrow_ledger_select_own_or_staff on public.campaign_escrow_ledger
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.jwt_app_role() in ('wbt_ops', 'admin')
  );

revoke all on public.campaign_escrow_ledger from anon;
revoke insert, update, delete on public.campaign_escrow_ledger from authenticated;
