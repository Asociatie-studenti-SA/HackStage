-- StageBuddy Tier 1 · Publish RPC (docs/SPEC.md Section 4.2, Mandatory RLS & Triggers).
-- is_public = (user_settings.is_public_account AND parental_consent_ok).
-- parental_consent_ok is re-read from the caller's VALID ticket in the DB, so a
-- canceled or transferred ticket never keeps publishing rights via a 1h JWT.

create or replace function public.current_parental_consent_ok(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select t.parental_consent_ok
      from public.tickets as t
      where t.user_id = p_user_id
        and t.ticket_status = 'VALID'
      order by t.linked_at desc nulls last
      limit 1
    ),
    false
  );
$$;

revoke all on function public.current_parental_consent_ok(uuid) from public, anon, authenticated;

create or replace function public.publish_video(p_video_id uuid)
returns public.videos
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id constant uuid := auth.uid();
  published public.videos;
begin
  if caller_id is null then
    raise exception 'publish_video: authentication required' using errcode = '28000';
  end if;

  update public.videos as v
  set is_public = coalesce(s.is_public_account, false)
                  and public.current_parental_consent_ok(caller_id)
  from public.user_settings as s
  where v.id = p_video_id
    and v.user_id = caller_id
    and v.status = 'READY'
    and not v.pr_safety_flag
    and s.user_id = caller_id
  returning v.* into published;

  if published.id is null then
    raise exception 'publish_video: video % not publishable by caller', p_video_id using errcode = 'P0002';
  end if;

  return published;
end;
$$;

revoke all on function public.publish_video(uuid) from public, anon;
grant execute on function public.publish_video(uuid) to authenticated;

-- Switching the account back to private hides every clip again (Art. 25/7(3)).
create or replace function public.hide_videos_when_account_private()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.videos
  set is_public = false
  where user_id = new.user_id
    and is_public;
  return null;
end;
$$;

revoke all on function public.hide_videos_when_account_private() from public;

create trigger user_settings_hide_videos_when_private
  after update of is_public_account on public.user_settings
  for each row
  when (old.is_public_account and not new.is_public_account)
  execute function public.hide_videos_when_account_private();
