-- EDUSPHERE Foundation: starter relational schema (review before production migration)
create extension if not exists pgcrypto;
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text, avatar_url text, preferred_language text not null default 'en',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.curricula (
  id uuid primary key default gen_random_uuid(), name text not null, country_code text,
  board_name text, language text, description text, is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.academic_nodes (
  id uuid primary key default gen_random_uuid(), curriculum_id uuid not null references public.curricula(id) on delete cascade,
  parent_id uuid references public.academic_nodes(id) on delete cascade,
  node_type text not null check (node_type in ('stage','grade','subject','book','chapter','topic')),
  name text not null, slug text not null, sort_order integer not null default 0, description text,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
  unique(curriculum_id,parent_id,node_type,slug)
);
create index if not exists academic_nodes_parent_idx on public.academic_nodes(parent_id);
create index if not exists academic_nodes_curriculum_idx on public.academic_nodes(curriculum_id,node_type);
create table if not exists public.competencies (
  id uuid primary key default gen_random_uuid(), curriculum_id uuid references public.curricula(id) on delete cascade,
  code text, name text not null, description text, created_at timestamptz not null default now()
);
create table if not exists public.learning_outcomes (
  id uuid primary key default gen_random_uuid(), academic_node_id uuid references public.academic_nodes(id) on delete cascade,
  competency_id uuid references public.competencies(id) on delete set null, code text, statement text not null,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(), title text not null, description text, resource_type text not null,
  status text not null default 'draft' check (status in ('draft','review','published','archived')),
  visibility text not null default 'private' check (visibility in ('public','community','private','restricted')),
  language text not null default 'en', source_attribution text, license_info text,
  created_by uuid references auth.users(id) on delete set null, metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists resources_type_status_idx on public.resources(resource_type,status);
create table if not exists public.resource_academic_links (
  resource_id uuid not null references public.resources(id) on delete cascade,
  academic_node_id uuid not null references public.academic_nodes(id) on delete cascade,
  primary key(resource_id,academic_node_id)
);
create table if not exists public.resource_outcome_links (
  resource_id uuid not null references public.resources(id) on delete cascade,
  outcome_id uuid not null references public.learning_outcomes(id) on delete cascade,
  primary key(resource_id,outcome_id)
);
create table if not exists public.resource_files (
  id uuid primary key default gen_random_uuid(), resource_id uuid references public.resources(id) on delete cascade,
  storage_bucket text not null, storage_path text not null, file_name text not null, mime_type text,
  file_size bigint, checksum text, created_at timestamptz not null default now()
);
create table if not exists public.resource_tags (
  resource_id uuid not null references public.resources(id) on delete cascade, tag text not null,
  primary key(resource_id,tag)
);
create table if not exists public.pdf_sources (
  id uuid primary key default gen_random_uuid(), uploaded_by uuid references auth.users(id) on delete set null,
  storage_path text, original_name text not null, detected_curriculum text, detected_grade text,
  detected_subject text, detected_chapter text, processing_status text not null default 'uploaded',
  extracted_text text, page_count integer, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create table if not exists public.ai_jobs (
  id uuid primary key default gen_random_uuid(), created_by uuid references auth.users(id) on delete set null,
  job_type text not null, provider text, model text,
  status text not null default 'queued' check(status in ('queued','processing','completed','failed','cancelled')),
  input jsonb not null default '{}'::jsonb, output jsonb, error_message text, token_usage jsonb,
  created_at timestamptz not null default now(), completed_at timestamptz
);
create table if not exists public.saved_resources (
  user_id uuid not null references auth.users(id) on delete cascade,
  resource_id uuid not null references public.resources(id) on delete cascade,
  created_at timestamptz not null default now(), primary key(user_id,resource_id)
);
-- RLS and policies must be configured before production data is stored.
