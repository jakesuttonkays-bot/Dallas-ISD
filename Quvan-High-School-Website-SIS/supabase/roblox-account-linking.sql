-- Quvan High School Roblox identity linking.
-- Run once in the Supabase SQL Editor after the base schema and auth-email-mapping.sql.
-- Roblox identities are unique and are linked only by the authenticated server callback.
alter table public.profiles
  add column if not exists roblox_user_id text,
  add column if not exists roblox_username text;

create unique index if not exists profiles_roblox_user_id_unique
  on public.profiles (roblox_user_id)
  where roblox_user_id is not null;

create index if not exists profiles_roblox_user_id_lookup
  on public.profiles (roblox_user_id)
  where roblox_user_id is not null;
