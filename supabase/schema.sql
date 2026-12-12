-- Run in Supabase SQL Editor. The answer key is isolated in a private schema.
create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from anon, authenticated;
create type public.app_role as enum ('student','owner');
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null default '',
 role public.app_role not null default 'student',
 created_at timestamptz not null default now()
);
create table private.question_bank (
 id uuid primary key default gen_random_uuid(),
 level text not null check(level in ('A1','A2','B1','B2','C1')),
 skill text not null,
 prompt text not null,
 options jsonb not null check(jsonb_typeof(options)='array' and jsonb_array_length(options)=4),
 correct_index int not null check(correct_index between 0 and 3),
 explanation text not null,
 active boolean not null default true
);
create table public.attempts (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references auth.users(id) on delete cascade,
 started_at timestamptz not null default now(),
 completed_at timestamptz,
 status text not null default 'in_progress' check(status in ('in_progress','completed','expired')),
 score int,
 cefr_level text,
 correct_count int,
 total_questions int not null default 0,
 current_level text not null default 'A2'
);
create table public.attempt_questions (
 id uuid primary key default gen_random_uuid(),
 attempt_id uuid not null references public.attempts(id) on delete cascade,
 question_id uuid not null references private.question_bank(id),
 sequence int not null,
 selected_index int check(selected_index between 0 and 3),
 answered_at timestamptz,
 unique(attempt_id,question_id),
 unique(attempt_id,sequence)
);
alter table public.profiles enable row level security;
alter table public.attempts enable row level security;
alter table public.attempt_questions enable row level security;
create policy "profile self read" on public.profiles for select to authenticated using(id=auth.uid());
create policy "profile self update name" on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid() and role='student');
create policy "student reads own attempts" on public.attempts for select to authenticated using(student_id=auth.uid());
create policy "student reads own attempt questions" on public.attempt_questions for select to authenticated using(exists(select 1 from public.attempts a where a.id=attempt_id and a.student_id=auth.uid()));
-- No client insert/update policies: all test writes and grading run through the Edge Function using service role.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.profiles(id,full_name) values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''));
 return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
-- Owner promotion must be performed manually by project owner in SQL Editor:
-- update public.profiles set role='owner' where id=(select id from auth.users where email='YOUR_OWNER_EMAIL');
-- Do not expose private.question_bank through PostgREST.
