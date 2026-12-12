-- StageBuddy Tier 1 · Festival tickets (table 4 of docs/SPEC.md Section 4.2).
-- Rows are written only by the service-role link-ticket Edge Function; the
-- custom_access_token_hook reads them to sign TicketJwtClaims.
-- parental_consent_ok is true whenever consent is satisfied: holder aged 16+,
-- or a verified guardian token for holders under 16.

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  organizer_tenant_id uuid not null,
  ticket_code text unique not null,
  ticket_status text not null default 'VALID' check (ticket_status in ('VALID', 'REFUND_REQUESTED', 'CANCELED', 'TRANSFERRED')),
  user_id uuid null references auth.users (id) on delete set null,
  ticket_tier text not null check (ticket_tier in ('GA', 'PROMENADE', 'VIP', 'BACKSTAGE')),
  dob date null,
  is_adult_18_plus boolean not null default false,
  age_tier text not null default 'MINOR_OR_UNVERIFIED' check (age_tier in ('18_PLUS_VERIFIED', 'MINOR_OR_UNVERIFIED')),
  parental_consent_ok boolean not null default false,
  wristband_qr_uid text unique not null,
  linked_at timestamptz null
);

create index tickets_user_status_idx
  on public.tickets (user_id, ticket_status, linked_at desc);
