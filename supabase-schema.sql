-- Run this complete SQL once in Supabase: SQL Editor > New query > Run.
create extension if not exists pgcrypto;

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  password_hash text not null,
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now()
);

create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(student_id, course_id)
);

-- API access is performed only by the backend using the service-role key.
alter table public.courses enable row level security;
alter table public.students enable row level security;
alter table public.enrollments enable row level security;


-- Private file storage for course videos and notes.
insert into storage.buckets (id, name, public, file_size_limit)
values ('course-resources', 'course-resources', false, 262144000)
on conflict (id) do update set public = false, file_size_limit = 262144000;

create table if not exists public.course_resources (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  kind text not null check (kind in ('video','notes')),
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  created_at timestamptz not null default now()
);
alter table public.course_resources enable row level security;


-- Private Admin <-> Student inbox messages. Never expose messages to other students.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  sender_role text not null check (sender_role in ('admin','student')),
  body text not null check (char_length(body) between 1 and 3000),
  created_at timestamptz not null default now()
);
create index if not exists messages_student_created_idx on public.messages(student_id, created_at);
alter table public.messages enable row level security;
