-- Quvan High School: automatic balanced Grade 9–12 enrollment.
-- Run this additive migration in the Supabase SQL Editor as postgres.

alter table public.profiles
  add column if not exists grade_level smallint;

alter table public.profiles
  add column if not exists roblox_user_id text;

create unique index if not exists profiles_roblox_user_id_unique
  on public.profiles (roblox_user_id)
  where roblox_user_id is not null;

alter table public.profiles
  drop constraint if exists profiles_grade_level_check;

alter table public.profiles
  add constraint profiles_grade_level_check
  check (grade_level is null or grade_level between 9 and 12);

create index if not exists profiles_student_grade_idx
  on public.profiles (grade_level)
  where account_type = 'student';

create or replace function public.quvan_assign_student_grade(student_id uuid)
returns smallint
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_grade smallint;
begin
  perform pg_advisory_xact_lock(hashtext('quvan-grade-enrollment'));

  select g.grade
    into selected_grade
  from generate_series(9, 12) as g(grade)
  left join public.profiles p
    on p.grade_level = g.grade
   and p.account_type = 'student'
  group by g.grade
  order by count(p.id), g.grade
  limit 1;

  update public.profiles
     set grade_level = selected_grade,
         account_status = 'active',
         updated_at = now()
   where id = student_id
     and account_type = 'student';

  if not found then
    raise exception 'Student profile was not found for automatic enrollment';
  end if;

  return selected_grade;
end;
$$;

revoke all on function public.quvan_assign_student_grade(uuid) from public;
revoke all on function public.quvan_assign_student_grade(uuid) from anon, authenticated;
grant execute on function public.quvan_assign_student_grade(uuid) to service_role;
