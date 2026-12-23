-- Quvan High School: separate school login names from deliverable email addresses.
-- Run once in Supabase SQL Editor using the postgres role.
-- Existing Auth users keep their UUIDs and current Auth email addresses.

alter table public.profiles
  add column if not exists auth_email text;

-- Preserve existing accounts by copying each current Supabase Auth email into
-- the private mapping column. This includes the existing permanent Owner.
update public.profiles p
set auth_email = lower(u.email)
from auth.users u
where u.id = p.id
  and (p.auth_email is null or btrim(p.auth_email) = '');

create unique index if not exists profiles_auth_email_unique
  on public.profiles (lower(auth_email))
  where auth_email is not null;

comment on column public.profiles.auth_email is
  'Private deliverable Supabase Auth email. Never expose in public profile or SIS responses.';
