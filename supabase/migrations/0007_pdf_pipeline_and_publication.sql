-- EDUSPHERE durable PDF analysis, classification review and publication workflow.
-- Additive migration: does not delete or rewrite existing records.
begin;

create table if not exists public.pdf_analysis_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  drive_sync_file_id uuid references public.drive_sync_files(id) on delete set null,
  source_storage_path text not null,
  source_file_name text not null,
  status text not null default 'queued'
    check (status in ('queued','extracting','classifying','review_required','ready_for_generation','completed','failed')),
  page_count integer,
  extracted_text text,
  extraction_metadata jsonb not null default '{}'::jsonb,
  classification jsonb not null default '{}'::jsonb,
  chapter_candidates jsonb not null default '[]'::jsonb,
  teacher_confirmed_class text,
  teacher_confirmed_subject text,
  teacher_confirmed_chapters jsonb not null default '[]'::jsonb,
  confidence numeric(5,4),
  error_message text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pdf_analysis_owner_status_idx
  on public.pdf_analysis_records(owner_id, status, created_at desc);
create unique index if not exists pdf_analysis_drive_file_uidx
  on public.pdf_analysis_records(owner_id, drive_sync_file_id)
  where drive_sync_file_id is not null;

create table if not exists public.resource_publications (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  draft_id uuid,
  chapter_id uuid references public.chapters(id) on delete set null,
  resource_type text not null,
  title text not null,
  content text not null,
  status text not null default 'draft'
    check (status in ('draft','in_review','approved','published','archived')),
  version integer not null default 1 check (version > 0),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists resource_publications_owner_status_idx
  on public.resource_publications(owner_id, status, updated_at desc);
create index if not exists resource_publications_chapter_idx
  on public.resource_publications(chapter_id, status);

create table if not exists public.drive_sync_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  monitoring_enabled boolean not null default false,
  poll_interval_minutes integer not null default 60
    check (poll_interval_minutes between 15 and 1440),
  last_change_token text,
  last_checked_at timestamptz,
  next_check_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.pdf_analysis_records enable row level security;
alter table public.resource_publications enable row level security;
alter table public.drive_sync_settings enable row level security;

drop policy if exists pdf_analysis_owner_all on public.pdf_analysis_records;
create policy pdf_analysis_owner_all on public.pdf_analysis_records
  for all to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists resource_publications_owner_all on public.resource_publications;
create policy resource_publications_owner_all on public.resource_publications
  for all to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists drive_sync_settings_owner_all on public.drive_sync_settings;
create policy drive_sync_settings_owner_all on public.drive_sync_settings
  for all to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Explicit SQL privileges are separate from RLS and prevent the 42501 failures
-- encountered during the first EDUSPHERE rollout.
grant select, insert, update, delete on public.pdf_analysis_records to authenticated;
grant select, insert, update, delete on public.resource_publications to authenticated;
grant select, insert, update, delete on public.drive_sync_settings to authenticated;

-- Existing app tables: grant only the operations needed by signed-in teachers.
grant select on public.academic_classes, public.subjects, public.instruction_profiles to authenticated;
grant select, insert, update, delete on public.drive_connections, public.drive_oauth_credentials, public.drive_sync_files to authenticated;
grant select, insert, update, delete on public.chapter_files, public.chapter_resource_drafts, public.generation_jobs to authenticated;
grant select, insert, update, delete on public.chapters to authenticated;
grant select, insert, update, delete on public.generated_resources to authenticated;
grant select on public.curricula, public.academic_nodes, public.competencies, public.learning_outcomes to authenticated;
grant select, insert, update, delete on public.automation_runs, public.generated_resource_versions to authenticated;

commit;
notify pgrst, 'reload schema';
