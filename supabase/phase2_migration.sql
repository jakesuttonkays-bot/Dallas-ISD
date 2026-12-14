-- ASHTON HIGH SCHOOL PHASE 2 MIGRATION
-- Run this AFTER the original schema.sql has already succeeded.
create extension if not exists pgcrypto;

create table if not exists public.cms_announcements (
 id uuid primary key default gen_random_uuid(), title text not null, summary text not null default '', body text not null default '',
 status text not null default 'draft' check(status in ('draft','published')), pinned boolean not null default false,
 published_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.cms_pages (
 id uuid primary key default gen_random_uuid(), slug text not null unique, title text not null, content text not null default '',
 status text not null default 'draft' check(status in ('draft','published')), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.cms_categories (
 id uuid primary key default gen_random_uuid(), name text not null, slug text not null unique, sort_order integer not null default 0,
 is_visible boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.employment_applications (
 id uuid primary key default gen_random_uuid(), name text not null, email text not null, position text not null, department text not null default '',
 experience text not null default '', why text not null default '', status text not null default 'submitted' check(status in ('submitted','reviewing','approved','declined')),
 review_notes text not null default '', reviewed_by uuid references public.profiles(id), reviewed_at timestamptz,
 created_at timestamptz not null default now()
);
create table if not exists public.sis_enrollments (
 id uuid primary key default gen_random_uuid(), student_profile_id uuid references public.profiles(id) on delete cascade,
 roblox_user_id bigint, course_name text not null, teacher_name text not null default '', period text not null default '', room text not null default '', term text not null default '',
 source_record_id text, updated_at timestamptz not null default now()
);
create table if not exists public.sis_assignments (
 id uuid primary key default gen_random_uuid(), student_profile_id uuid references public.profiles(id) on delete cascade,
 roblox_user_id bigint, course_name text not null, title text not null, description text not null default '', due_at timestamptz,
 status text not null default 'assigned', source_record_id text, updated_at timestamptz not null default now()
);
create table if not exists public.sis_grades (
 id uuid primary key default gen_random_uuid(), student_profile_id uuid references public.profiles(id) on delete cascade,
 roblox_user_id bigint, course_name text not null, assignment_title text not null default '', score numeric, possible numeric,
 letter_grade text not null default '', source_record_id text, updated_at timestamptz not null default now()
);
create table if not exists public.sis_attendance (
 id uuid primary key default gen_random_uuid(), student_profile_id uuid references public.profiles(id) on delete cascade,
 roblox_user_id bigint, school_date date not null, status text not null, course_name text not null default '', notes text not null default '', source_record_id text,
 updated_at timestamptz not null default now()
);
create table if not exists public.sis_notices (
 id uuid primary key default gen_random_uuid(), title text not null, body text not null default '', is_published boolean not null default false,
 published_at timestamptz, created_at timestamptz not null default now()
);

alter table public.cms_announcements enable row level security;
alter table public.cms_pages enable row level security;
alter table public.cms_categories enable row level security;
alter table public.employment_applications enable row level security;
alter table public.sis_enrollments enable row level security;
alter table public.sis_assignments enable row level security;
alter table public.sis_grades enable row level security;
alter table public.sis_attendance enable row level security;
alter table public.sis_notices enable row level security;

-- Public visitors can read only published CMS material; writes go through trusted APIs.
drop policy if exists "published announcements are public" on public.cms_announcements;
create policy "published announcements are public" on public.cms_announcements for select to anon, authenticated using(status='published');
drop policy if exists "published pages are public" on public.cms_pages;
create policy "published pages are public" on public.cms_pages for select to anon, authenticated using(status='published');
drop policy if exists "visible categories are public" on public.cms_categories;
create policy "visible categories are public" on public.cms_categories for select to anon, authenticated using(is_visible=true);
drop policy if exists "published SIS notices require active user" on public.sis_notices;
create policy "published SIS notices require active user" on public.sis_notices for select to authenticated using(is_published=true and public.cn_is_active_user());
-- Student-facing records can only be read by their own account. Admin/staff data access is mediated by server-side permissions.
drop policy if exists "students read own class enrollment" on public.sis_enrollments;
create policy "students read own class enrollment" on public.sis_enrollments for select to authenticated using(student_profile_id=auth.uid() and public.cn_is_active_user());
drop policy if exists "students read own assignments" on public.sis_assignments;
create policy "students read own assignments" on public.sis_assignments for select to authenticated using(student_profile_id=auth.uid() and public.cn_is_active_user());
drop policy if exists "students read own grades" on public.sis_grades;
create policy "students read own grades" on public.sis_grades for select to authenticated using(student_profile_id=auth.uid() and public.cn_is_active_user());
drop policy if exists "students read own attendance" on public.sis_attendance;
create policy "students read own attendance" on public.sis_attendance for select to authenticated using(student_profile_id=auth.uid() and public.cn_is_active_user());
-- No browser-side write policies are intentionally created. Server service key is never sent to browsers.

create index if not exists employment_status_idx on public.employment_applications(status,created_at desc);
create index if not exists sis_enrollments_student_idx on public.sis_enrollments(student_profile_id);
create index if not exists sis_assignments_student_due_idx on public.sis_assignments(student_profile_id,due_at);
create index if not exists sis_grades_student_idx on public.sis_grades(student_profile_id);
create index if not exists sis_attendance_student_date_idx on public.sis_attendance(student_profile_id,school_date desc);

-- The permanent Owner identity must match this email. Provision the auth user first,
-- then run the owner bootstrap SQL in OWNER-SETUP.md. Never grant Owner to another email.
create or replace function public.cn_guard_owner_identity()
returns trigger language plpgsql as $$
begin
 if new.role='owner' and lower(new.school_email) <> 'jake.monroe@ashtonhigh.com' then
  raise exception 'Only the designated Ashton owner can hold the Owner role';
 end if;
 if old.role='owner' and (new.role <> 'owner' or lower(new.school_email) <> 'jake.monroe@ashtonhigh.com') then
  raise exception 'The permanent Owner account cannot be demoted';
 end if;
 return new;
end; $$;
drop trigger if exists cn_owner_identity_guard on public.profiles;
create trigger cn_owner_identity_guard before insert or update on public.profiles for each row execute function public.cn_guard_owner_identity();

create or replace function public.cn_protect_owner_delete()
returns trigger language plpgsql as $$
begin
 if old.role='owner' and lower(old.school_email)='jake.monroe@ashtonhigh.com' then
  raise exception 'The permanent Ashton Owner account cannot be deleted';
 end if;
 return old;
end; $$;
drop trigger if exists cn_owner_delete_guard on public.profiles;
create trigger cn_owner_delete_guard before delete on public.profiles for each row execute function public.cn_protect_owner_delete();

-- CMS revisions, navigation, and media catalog.
create table if not exists public.cms_versions (
 id uuid primary key default gen_random_uuid(), entity_type text not null check(entity_type in ('announcement','page','category','navigation')),
 entity_id uuid not null, snapshot jsonb not null, created_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create table if not exists public.cms_navigation (
 id uuid primary key default gen_random_uuid(), label text not null, href text not null, sort_order integer not null default 0,
 is_visible boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.cms_media (
 id uuid primary key default gen_random_uuid(), label text not null, public_url text not null, media_type text not null default 'image',
 created_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
alter table public.cms_versions enable row level security;
alter table public.cms_navigation enable row level security;
alter table public.cms_media enable row level security;
drop policy if exists "visible navigation is public" on public.cms_navigation;
create policy "visible navigation is public" on public.cms_navigation for select to anon, authenticated using(is_visible=true);
drop policy if exists "media catalog is public" on public.cms_media;
create policy "media catalog is public" on public.cms_media for select to anon, authenticated using(true);
alter table public.cms_pages add column if not exists hero_image_url text not null default '';


-- One-way Roblox SIS mirror keys and bridge health history.
-- The Roblox game remains authoritative; this endpoint only mirrors approved records.
alter table public.sis_enrollments add column if not exists source_record_id text;
alter table public.sis_assignments add column if not exists source_record_id text;
alter table public.sis_grades add column if not exists source_record_id text;
alter table public.sis_attendance add column if not exists source_record_id text;
create unique index if not exists sis_enrollments_source_record_uidx on public.sis_enrollments(source_record_id);
create unique index if not exists sis_assignments_source_record_uidx on public.sis_assignments(source_record_id);
create unique index if not exists sis_grades_source_record_uidx on public.sis_grades(source_record_id);
create unique index if not exists sis_attendance_source_record_uidx on public.sis_attendance(source_record_id);
create table if not exists public.roblox_sync_runs (
 id bigint generated always as identity primary key,
 source text not null default 'SouthwoodHillsSIS2',
 counts jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
alter table public.roblox_sync_runs enable row level security;
-- No client policies: only the trusted Vercel bridge service key can write/read this table.

-- Secure website-to-Roblox staff command queue. Roblox executes commands only
-- for the linked staff member who is currently online and authorized in-game.
create table if not exists public.roblox_sis_commands (
 id uuid primary key default gen_random_uuid(),
 requested_by uuid not null references public.profiles(id) on delete cascade,
 roblox_user_id bigint not null,
 action text not null check (action in ('GradebookCreateAssignment','GradebookPostScores','AttendanceSubmitSheet')),
 payload jsonb not null default '{}'::jsonb,
 status text not null default 'pending' check (status in ('pending','processing','completed','failed')),
 result jsonb,
 error text not null default '',
 created_at timestamptz not null default now(),
 started_at timestamptz,
 completed_at timestamptz
);
create index if not exists roblox_sis_commands_queue_idx on public.roblox_sis_commands(status,created_at);
create index if not exists roblox_sis_commands_owner_idx on public.roblox_sis_commands(requested_by,created_at desc);
alter table public.roblox_sis_commands enable row level security;
-- All access is mediated by Vercel server routes using the server-only key.
