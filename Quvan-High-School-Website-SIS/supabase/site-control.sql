-- Quvan High School website availability control. Run once in Supabase SQL Editor.
create table if not exists public.site_control (
 id boolean primary key default true check (id = true),
 scope text not null default 'open' check (scope in ('open','website','sis','both')),
 message text not null default 'Quvan High School is temporarily unavailable while we complete scheduled maintenance. Please check back soon.',
 updated_at timestamptz not null default now()
);
alter table public.site_control enable row level security;
insert into public.site_control (id,scope) values (true,'open') on conflict (id) do nothing;
-- No browser policies. Only the trusted Vercel API uses the Supabase server secret.