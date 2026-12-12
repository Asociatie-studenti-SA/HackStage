-- StageBuddy Tier 1 · Global profile, Setări (Page 10) and Notificări (Page 11).
-- Tables 1-3 of docs/SPEC.md Section 4.2. Every user FK cascades so
-- DELETE /functions/v1/delete-account honours GDPR Art. 17 erasure.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  handle text unique not null,
  avatar_url text null,
  initials text not null,
  avatar_color text not null,
  updated_at timestamptz not null default now()
);

-- GDPR Art. 25 privacy-by-default: location sharing and public account start OFF.
create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  notif_stages_concerts boolean not null default true,
  notif_brand_collabs boolean not null default true,
  notif_food_offers boolean not null default false,
  locale text not null default 'ro' check (locale in ('ro', 'en')),
  share_location_on_map boolean not null default false,
  is_public_account boolean not null default false,
  theme_mode text not null default 'light_plum' check (theme_mode in ('light_plum', 'night_oled', 'sunlight_hbm')),
  expo_push_token text null,
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null check (category in ('stage', 'collab', 'food', 'leaderboard', 'video', 'safety')),
  title_i18n jsonb not null,
  body_i18n jsonb not null,
  icon_type text not null,
  accent_token text not null,
  deep_link_path text not null,
  required_tier smallint not null default 1,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger user_settings_set_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

-- "Andreea Munteanu" -> "AM"; single words keep their first two letters.
create or replace function public.initials_from(display_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(
    case
      when array_length(words, 1) >= 2 then left(words[1], 1) || left(words[2], 1)
      else left(coalesce(words[1], 'SB'), 2)
    end
  )
  from (select regexp_split_to_array(btrim(display_name), '\s+') as words) as parts;
$$;

-- Every new auth user gets a profile and privacy-by-default settings row, so
-- the Art. 25 defaults apply even if the client never PATCHes user-settings.
-- The generated handle is unique because it embeds the user's uuid.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chosen_name text := coalesce(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), 'Festivalier');
begin
  insert into public.profiles (user_id, display_name, handle, initials, avatar_color)
  values (
    new.id,
    chosen_name,
    'user_' || replace(new.id::text, '-', ''),
    public.initials_from(chosen_name),
    'brand.orchidStart'
  )
  on conflict (user_id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();
