-- EDUSPHERE Foundation database. Apply in Supabase SQL Editor.
-- Public academic data is readable; creation/modification is reserved for trusted admin workflows.
create extension if not exists pgcrypto;

create table if not exists public.curricula (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country_code text not null default 'IN',
  board_name text,
  language text,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(country_code, name, board_name)
);

create table if not exists public.academic_nodes (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  parent_id uuid references public.academic_nodes(id) on delete cascade,
  node_type text not null check (node_type in ('stage','grade','subject','book','chapter','topic')),
  name text not null,
  slug text not null,
  sort_order integer not null default 0,
  description text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(curriculum_id, parent_id, node_type, slug)
);
create index if not exists academic_nodes_parent_idx on public.academic_nodes(parent_id);
create index if not exists academic_nodes_curriculum_type_idx on public.academic_nodes(curriculum_id,node_type);

create table if not exists public.competencies (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid references public.curricula(id) on delete cascade,
  code text,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);
create table if not exists public.learning_outcomes (
  id uuid primary key default gen_random_uuid(),
  academic_node_id uuid references public.academic_nodes(id) on delete cascade,
  competency_id uuid references public.competencies(id) on delete set null,
  code text,
  statement text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.curricula enable row level security;
alter table public.academic_nodes enable row level security;
alter table public.competencies enable row level security;
alter table public.learning_outcomes enable row level security;

-- Read-only public access for published academic structure. Writes are intentionally not opened here.
drop policy if exists "Read active curricula" on public.curricula;
create policy "Read active curricula" on public.curricula for select to anon, authenticated using (is_active = true);
drop policy if exists "Read academic nodes" on public.academic_nodes;
create policy "Read academic nodes" on public.academic_nodes for select to anon, authenticated using (true);
drop policy if exists "Read competencies" on public.competencies;
create policy "Read competencies" on public.competencies for select to anon, authenticated using (true);
drop policy if exists "Read learning outcomes" on public.learning_outcomes;
create policy "Read learning outcomes" on public.learning_outcomes for select to anon, authenticated using (true);

-- Seed a demo curriculum. Remove or rename if you prefer to add your own.
insert into public.curricula(name,country_code,board_name,language,description)
values ('NCERT','IN','NCERT / CBSE','English','Starter curriculum record for EDUSPHERE testing')
on conflict (country_code,name,board_name) do nothing;
