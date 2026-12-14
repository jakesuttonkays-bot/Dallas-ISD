-- Ashton SIS foundation schema.
-- Run in Supabase SQL Editor. Roblox classroom/grade records remain authoritative
-- in the existing Roblox DataStores; this schema stores website identities,
-- staff metadata, permissions, internal mail, and audit events.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  school_email text not null unique,
  account_type text not null check (account_type in ('student','staff')),
  role text not null default 'student' check (role in ('owner','school_admin','staff','student')),
  account_status text not null default 'pending' check (account_status in ('pending','active','suspended')),
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint owner_must_be_staff check (role <> 'owner' or account_type = 'staff')
);

create table if not exists public.roblox_links (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  roblox_user_id bigint not null unique,
  roblox_username text not null,
  verified_at timestamptz not null,
  verification_method text not null default 'roblox_oidc',
  created_at timestamptz not null default now()
);

create table if not exists public.staff_details (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  position text not null,
  department text,
  updated_at timestamptz not null default now()
);

create table if not exists public.account_permissions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  permission text not null,
  granted_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique(profile_id, permission)
);

create table if not exists public.mail_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id),
  subject text not null default '',
  body text not null,
  created_at timestamptz not null default now(),
  deleted_by_sender_at timestamptz,
  constraint internal_subject_length check (char_length(subject) <= 250),
  constraint internal_body_length check (char_length(body) <= 50000)
);

create table if not exists public.mail_recipients (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.mail_messages(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id),
  read_at timestamptz,
  deleted_at timestamptz,
  unique(message_id, recipient_id)
);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id),
  action text not null,
  target_profile_id uuid references public.profiles(id),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists profiles_status_idx on public.profiles(account_status);
create index if not exists profiles_role_idx on public.profiles(role);
create index if not exists mail_sender_idx on public.mail_messages(sender_id, created_at desc);
create index if not exists mail_recipient_idx on public.mail_recipients(recipient_id, read_at);
create index if not exists audit_logs_created_idx on public.audit_logs(created_at desc);

-- Helper functions avoid recursive RLS checks. These functions only read the
-- caller's own profile/permission rows and do not grant write access.
create or replace function public.cn_is_active_user()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.account_status = 'active'
); $$;

create or replace function public.cn_is_owner()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.role = 'owner' and p.account_status = 'active'
); $$;

create or replace function public.cn_has_permission(required_permission text)
returns boolean language sql stable security definer set search_path = public
as $$ select public.cn_is_owner() or exists (
  select 1 from public.profiles p
  join public.account_permissions ap on ap.profile_id = p.id
  where p.id = auth.uid() and p.account_status = 'active'
    and ap.permission = required_permission
); $$;

alter table public.profiles enable row level security;
alter table public.roblox_links enable row level security;
alter table public.staff_details enable row level security;
alter table public.account_permissions enable row level security;
alter table public.mail_messages enable row level security;
alter table public.mail_recipients enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles: users can read their own profile; authorized directory viewers and
-- owner/admin backend can be granted additional policies in the next phase.
drop policy if exists "profile read self or directory permission" on public.profiles;
create policy "profile read self or directory permission" on public.profiles
for select to authenticated using (
  id = auth.uid()
  or (account_type = 'student' and public.cn_has_permission('view_student_directory'))
  or (account_type = 'staff' and public.cn_has_permission('view_staff_directory'))
);

-- No browser-side insert/update/delete policies for identity, role, or status.
-- Trusted server endpoints using the Supabase secret key perform provisioning.
drop policy if exists "profile update self display name" on public.profiles;
create policy "profile update self display name" on public.profiles
for update to authenticated using (id = auth.uid() and public.cn_is_active_user())
with check (id = auth.uid() and public.cn_is_active_user());

-- Restrict client-side profile edits to display_name only. Roles, account type,
-- status, and school email can only be changed by trusted server-side code.
revoke update on table public.profiles from authenticated;
grant update (display_name) on table public.profiles to authenticated;

-- Roblox verification records are written only by the trusted OAuth callback.
drop policy if exists "roblox link read self" on public.roblox_links;
create policy "roblox link read self" on public.roblox_links
for select to authenticated using (profile_id = auth.uid());

-- Staff metadata is visible to the staff member and authorized directory viewers.
drop policy if exists "staff details read permitted" on public.staff_details;
create policy "staff details read permitted" on public.staff_details
for select to authenticated using (
  profile_id = auth.uid() or public.cn_has_permission('view_staff_directory')
);

-- Permission rows are visible only to the account holder and owner.
drop policy if exists "permissions read self or owner" on public.account_permissions;
create policy "permissions read self or owner" on public.account_permissions
for select to authenticated using (profile_id = auth.uid() or public.cn_is_owner());

-- Internal mail: sender and recipients can read messages. No external addresses
-- exist in this schema; recipients are internal profile IDs only.
drop policy if exists "message read sender or recipient" on public.mail_messages;
create policy "message read sender or recipient" on public.mail_messages
for select to authenticated using (
  public.cn_is_active_user() and (
    sender_id = auth.uid() or exists (
      select 1 from public.mail_recipients mr
      where mr.message_id = id and mr.recipient_id = auth.uid() and mr.deleted_at is null
    )
  )
);

drop policy if exists "recipient read own delivery" on public.mail_recipients;
create policy "recipient read own delivery" on public.mail_recipients
for select to authenticated using (recipient_id = auth.uid() and public.cn_is_active_user());

-- Message creation and recipient fan-out are intentionally server-mediated so
-- the next phase can validate active accounts, class membership, and permissions.

-- Audit events are private to the owner. Writes are server-mediated.
drop policy if exists "audit logs owner read" on public.audit_logs;
create policy "audit logs owner read" on public.audit_logs
for select to authenticated using (public.cn_is_owner());

-- Important bootstrap note:
-- Create the Owner auth user through a trusted admin/server process, then insert
-- its profile with role='owner' and account_status='active'. Do not expose the
-- Supabase secret key or grant clients permission to set their own roles.
