-- StageBuddy Tier 1 · Extensions and shared helpers (docs/SPEC.md Section 4).
-- PostGIS (SRID 4326) is enabled now so Tier 2 venue geometry migrations
-- (venue_pois, venue_zones) only add tables, never extensions.

create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- Keeps every `updated_at timestamptz NOT NULL DEFAULT now()` column honest on UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Server-signed role claim injected by custom_access_token_hook (TicketJwtClaims.app_role).
create or replace function public.jwt_app_role()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'app_role', 'attendee');
$$;
