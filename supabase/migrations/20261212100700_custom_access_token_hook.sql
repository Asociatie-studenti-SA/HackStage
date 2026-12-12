-- StageBuddy Tier 1 · Supabase Auth custom_access_token_hook (docs/SPEC.md Section 4.1).
-- Injects TicketJwtClaims into app_metadata of every signed access token:
--   ticket_id, ticket_tier, is_adult_18_plus, age_tier, parental_consent_ok, app_role.
-- Ticket fields come from the user's most recently linked VALID ticket; with no
-- such ticket the claims fall back to the safest values (null / false / MINOR).
-- app_role is read from server-only raw_app_meta_data and clamped to the allowed set.

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  claims jsonb := coalesce(event -> 'claims', '{}'::jsonb);
  requested_role text := claims -> 'app_metadata' ->> 'app_role';
  linked_ticket record;
  ticket_claims jsonb;
begin
  select t.id, t.ticket_tier, t.is_adult_18_plus, t.age_tier, t.parental_consent_ok
  into linked_ticket
  from public.tickets as t
  where t.user_id = (event ->> 'user_id')::uuid
    and t.ticket_status = 'VALID'
  order by t.linked_at desc nulls last
  limit 1;

  ticket_claims := jsonb_build_object(
    'ticket_id', linked_ticket.id,
    'ticket_tier', linked_ticket.ticket_tier,
    'is_adult_18_plus', coalesce(linked_ticket.is_adult_18_plus, false),
    'age_tier', case
      when linked_ticket.is_adult_18_plus and linked_ticket.age_tier = '18_PLUS_VERIFIED'
        then '18_PLUS_VERIFIED'
      else 'MINOR_OR_UNVERIFIED'
    end,
    'parental_consent_ok', coalesce(linked_ticket.parental_consent_ok, false),
    'app_role', case
      when requested_role in ('attendee', 'artist_manager', 'wbt_ops', 'admin') then requested_role
      else 'attendee'
    end
  );

  claims := jsonb_set(
    claims,
    '{app_metadata}',
    coalesce(claims -> 'app_metadata', '{}'::jsonb) || ticket_claims
  );

  return jsonb_set(event, '{claims}', claims);
end;
$$;

-- Only Supabase Auth may run the hook; it must never be callable over PostgREST.
grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;

grant select on table public.tickets to supabase_auth_admin;

create policy tickets_select_auth_admin on public.tickets
  for select to supabase_auth_admin
  using (true);
