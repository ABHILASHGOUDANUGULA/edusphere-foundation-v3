-- EDUSPHERE V2 additive migration
-- Apply only after taking a Supabase backup. This migration preserves all existing tables/data.
begin;

create extension if not exists pgcrypto;

-- User profile and role metadata. Authorization still depends on server-verified auth.uid().
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  preferred_language text not null default 'en',
  role text not null default 'teacher' check (role in ('teacher','content_manager','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Curriculum catalog, separate from the existing class/subject/chapter ownership model.
create table if not exists public.curricula (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country_code text not null default 'IN',
  board_name text,
  language text,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists curricula_identity_uidx
  on public.curricula (country_code, name, coalesce(board_name, ''));

create table if not exists public.competencies (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid references public.curricula(id) on delete cascade,
  code text,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);
create index if not exists competencies_curriculum_idx
  on public.competencies(curriculum_id);

create table if not exists public.academic_nodes (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references public.curricula(id) on delete cascade,
  parent_id uuid,
  node_type text not null check (node_type in ('stage','grade','subject','book','chapter','topic')),
  name text not null,
  slug text not null,
  sort_order integer not null default 0,
  description text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint academic_nodes_parent_fk
    foreign key (parent_id) references public.academic_nodes(id) on delete cascade
);
create unique index if not exists academic_nodes_identity_uidx
  on public.academic_nodes(curriculum_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), node_type, slug);
create index if not exists academic_nodes_curriculum_type_idx
  on public.academic_nodes(curriculum_id, node_type);
create index if not exists academic_nodes_parent_idx
  on public.academic_nodes(parent_id);

create table if not exists public.learning_outcomes (
  id uuid primary key default gen_random_uuid(),
  academic_node_id uuid references public.academic_nodes(id) on delete cascade,
  competency_id uuid references public.competencies(id) on delete set null,
  code text,
  statement text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists learning_outcomes_node_idx
  on public.learning_outcomes(academic_node_id);
create index if not exists learning_outcomes_competency_idx
  on public.learning_outcomes(competency_id);

-- Resource history: immutable snapshots of content/metadata for audit and rollback.
create table if not exists public.generated_resource_versions (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.generated_resources(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  version integer not null,
  title text not null,
  content text,
  storage_path text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(resource_id, version)
);
create index if not exists generated_resource_versions_owner_idx
  on public.generated_resource_versions(owner_id, resource_id);

-- Drive connection metadata only. OAuth tokens must be stored encrypted by a trusted backend,
-- never in browser-readable columns or localStorage.
create table if not exists public.drive_connections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'google_drive' check (provider = 'google_drive'),
  account_email text,
  source_folder_id text,
  output_folder_id text,
  connection_status text not null default 'not_connected'
    check (connection_status in ('not_connected','connected','expired','error')),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, provider)
);
create index if not exists drive_connections_owner_idx on public.drive_connections(owner_id);

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid references public.chapters(id) on delete set null,
  run_type text not null check (run_type in ('drive_scan','pdf_process','resource_generation','drive_export')),
  status text not null default 'queued'
    check (status in ('queued','processing','completed','failed','cancelled')),
  input_data jsonb not null default '{}'::jsonb,
  output_data jsonb not null default '{}'::jsonb,
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists automation_runs_owner_status_idx
  on public.automation_runs(owner_id, status, created_at desc);

-- Add query indexes only where the live schema does not already provide an equivalent.
create index if not exists generated_resources_owner_status_idx
  on public.generated_resources(owner_id, status, created_at desc);
create index if not exists generation_jobs_owner_status_idx
  on public.generation_jobs(owner_id, status, created_at desc);
create index if not exists chapter_files_owner_chapter_idx
  on public.chapter_files(owner_id, chapter_id);
create index if not exists chapters_owner_updated_idx
  on public.chapters(owner_id, updated_at desc);

-- Timestamp maintenance.
create or replace function public.edusphere_set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
for each row execute function public.edusphere_set_updated_at();

drop trigger if exists drive_connections_updated_at on public.drive_connections;
create trigger drive_connections_updated_at before update on public.drive_connections
for each row execute function public.edusphere_set_updated_at();

-- RLS on all new tables.
alter table public.profiles enable row level security;
alter table public.curricula enable row level security;
alter table public.competencies enable row level security;
alter table public.academic_nodes enable row level security;
alter table public.learning_outcomes enable row level security;
alter table public.generated_resource_versions enable row level security;
alter table public.drive_connections enable row level security;
alter table public.automation_runs enable row level security;

-- Profiles: users can read/update their own profile. Role changes are not permitted by this policy;
-- role assignment must be performed through a trusted admin workflow.
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
for select to authenticated using (id = (select auth.uid()));
-- Do not grant self-service role changes. Profile updates will be added with
-- an explicit column allow-list when profile editing is implemented.
drop policy if exists profiles_update_own on public.profiles;
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
for insert to authenticated with check (
  id = (select auth.uid()) and role = 'teacher'
);

-- Public catalog is readable to signed-in users; mutations remain service/admin-only.
drop policy if exists curricula_read_active on public.curricula;
create policy curricula_read_active on public.curricula
for select to authenticated using (is_active = true);
drop policy if exists competencies_read_authenticated on public.competencies;
create policy competencies_read_authenticated on public.competencies
for select to authenticated using (true);
drop policy if exists academic_nodes_read_authenticated on public.academic_nodes;
create policy academic_nodes_read_authenticated on public.academic_nodes
for select to authenticated using (true);
drop policy if exists learning_outcomes_read_authenticated on public.learning_outcomes;
create policy learning_outcomes_read_authenticated on public.learning_outcomes
for select to authenticated using (true);

-- Resource versions are owner-readable and owner-insertable. No client-side deletion policy.
drop policy if exists resource_versions_select_own on public.generated_resource_versions;
create policy resource_versions_select_own on public.generated_resource_versions
for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists resource_versions_insert_own on public.generated_resource_versions;
create policy resource_versions_insert_own on public.generated_resource_versions
for insert to authenticated with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.generated_resources r
    where r.id = resource_id and r.owner_id = (select auth.uid())
  )
);

drop policy if exists drive_connections_owner_all on public.drive_connections;
create policy drive_connections_owner_all on public.drive_connections
for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

drop policy if exists automation_runs_owner_all on public.automation_runs;
create policy automation_runs_owner_all on public.automation_runs
for all to authenticated
using (owner_id = (select auth.uid()))
with check (
  owner_id = (select auth.uid())
  and (
    chapter_id is null
    or exists (select 1 from public.chapters c
               where c.id = chapter_id and c.owner_id = (select auth.uid()))
  )
);

-- Existing child records must point to a chapter owned by the same user.
-- These policies supplement existing owner policies; PostgreSQL permissive policies OR together,
-- so the existing broad ALL policies should be replaced in a later controlled policy migration
-- after verifying dependent application behavior. The API must enforce the same ownership checks.
commit;
