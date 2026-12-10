-- Edusphere Universal Resource Studio. Additive: does not alter existing resource tables.
begin;

create table if not exists public.resource_studio_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  source_draft_id uuid references public.chapter_resource_drafts(id) on delete set null,
  title text not null check (length(title) between 1 and 180),
  resource_type text not null default 'Interactive Activity',
  description text not null default '',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  current_version integer not null default 1 check (current_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, owner_id)
);
create unique index if not exists resource_studio_projects_source_draft_uidx on public.resource_studio_projects(source_draft_id) where source_draft_id is not null;
create index if not exists resource_studio_projects_chapter_idx on public.resource_studio_projects(owner_id, chapter_id, updated_at desc);

create table if not exists public.resource_studio_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.resource_studio_projects(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  path text not null check (length(path) between 1 and 500),
  content text not null default '' check (length(content) <= 2097152),
  language text not null default 'plaintext',
  is_entry boolean not null default false,
  updated_at timestamptz not null default now(),
  unique(project_id, path)
);
create index if not exists resource_studio_files_project_idx on public.resource_studio_files(owner_id, project_id, path);

create table if not exists public.resource_studio_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.resource_studio_projects(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  version integer not null check (version > 0),
  label text not null default 'Saved version',
  files_snapshot jsonb not null,
  assets_snapshot jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique(project_id, version)
);
create index if not exists resource_studio_versions_project_idx on public.resource_studio_versions(owner_id, project_id, version desc);

create table if not exists public.resource_studio_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.resource_studio_projects(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  asset_path text not null,
  storage_path text not null,
  mime_type text,
  size_bytes bigint not null default 0,
  created_at timestamptz not null default now(),
  unique(project_id, asset_path)
);

create table if not exists public.resource_studio_publications (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.resource_studio_projects(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  version integer not null,
  files_snapshot jsonb not null,
  assets_snapshot jsonb not null default '[]'::jsonb,
  published_by uuid not null references auth.users(id),
  published_at timestamptz not null default now(),
  is_current boolean not null default true,
  unique(project_id, version)
);
create index if not exists resource_studio_publications_current_idx on public.resource_studio_publications(project_id, is_current) where is_current;

create or replace function public.resource_studio_touch_updated_at()
returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;
drop trigger if exists resource_studio_projects_touch on public.resource_studio_projects;
create trigger resource_studio_projects_touch before update on public.resource_studio_projects for each row execute function public.resource_studio_touch_updated_at();
drop trigger if exists resource_studio_files_touch on public.resource_studio_files;
create trigger resource_studio_files_touch before update on public.resource_studio_files for each row execute function public.resource_studio_touch_updated_at();

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('teacher','content_manager','admin','student'));

alter table public.resource_studio_projects enable row level security;
alter table public.resource_studio_files enable row level security;
alter table public.resource_studio_versions enable row level security;
alter table public.resource_studio_assets enable row level security;
alter table public.resource_studio_publications enable row level security;

-- Owners can manage their own projects only when they own the parent chapter.
drop policy if exists resource_studio_projects_owner on public.resource_studio_projects;
create policy resource_studio_projects_owner on public.resource_studio_projects for all to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.chapters c where c.id = chapter_id and c.owner_id = (select auth.uid())))
with check (owner_id = (select auth.uid()) and exists (select 1 from public.chapters c where c.id = chapter_id and c.owner_id = (select auth.uid())));

drop policy if exists resource_studio_files_owner on public.resource_studio_files;
create policy resource_studio_files_owner on public.resource_studio_files for all to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.resource_studio_projects p where p.id = project_id and p.owner_id = (select auth.uid())))
with check (owner_id = (select auth.uid()) and exists (select 1 from public.resource_studio_projects p where p.id = project_id and p.owner_id = (select auth.uid())));

drop policy if exists resource_studio_versions_owner_read on public.resource_studio_versions;
create policy resource_studio_versions_owner_read on public.resource_studio_versions for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists resource_studio_versions_owner_insert on public.resource_studio_versions;
create policy resource_studio_versions_owner_insert on public.resource_studio_versions for insert to authenticated with check (owner_id = (select auth.uid()) and exists (select 1 from public.resource_studio_projects p where p.id = project_id and p.owner_id = (select auth.uid())));

drop policy if exists resource_studio_assets_owner on public.resource_studio_assets;
create policy resource_studio_assets_owner on public.resource_studio_assets for all to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.resource_studio_projects p where p.id = project_id and p.owner_id = (select auth.uid())))
with check (owner_id = (select auth.uid()) and exists (select 1 from public.resource_studio_projects p where p.id = project_id and p.owner_id = (select auth.uid())));

-- Students/teachers can read only the current published immutable snapshot. Draft source remains owner-only.
drop policy if exists resource_studio_publications_read_published on public.resource_studio_publications;
drop policy if exists resource_studio_publications_owner_read on public.resource_studio_publications;
create policy resource_studio_publications_owner_read on public.resource_studio_publications for select to authenticated
using (owner_id = (select auth.uid()));
drop policy if exists resource_studio_publications_publish_admin on public.resource_studio_publications;
create policy resource_studio_publications_publish_admin on public.resource_studio_publications for insert to authenticated
with check (owner_id = (select auth.uid()) and published_by = (select auth.uid()) and exists (
  select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role in ('admin','content_manager')
) and exists (select 1 from public.resource_studio_projects p where p.id = project_id and p.owner_id = (select auth.uid())));
drop policy if exists resource_studio_publications_admin_update on public.resource_studio_publications;
create policy resource_studio_publications_admin_update on public.resource_studio_publications for update to authenticated
using (owner_id = (select auth.uid()) and exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role in ('admin','content_manager')))
with check (owner_id = (select auth.uid()) and exists (select 1 from public.profiles pr where pr.id = (select auth.uid()) and pr.role in ('admin','content_manager')));


-- Extend the durable PDF worker lease so slow OCR pages are not reclaimed as duplicate jobs.
create or replace function public.claim_pdf_analysis_record(p_worker_id text)
returns setof public.pdf_analysis_records
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role required';
  end if;
  return query
  update public.pdf_analysis_records r
  set status = 'extracting',
      worker_id = left(p_worker_id, 120),
      lease_expires_at = now() + interval '10 minutes',
      started_at = coalesce(r.started_at, now()),
      updated_at = now()
  where r.id = (
    select candidate.id
    from public.pdf_analysis_records candidate
    where candidate.status = 'queued'
       or (candidate.status in ('extracting','identifying','ocr_processing','visual_analysis','saving') and candidate.lease_expires_at < now())
    order by candidate.created_at
    for update skip locked
    limit 1
  )
  returning r.*;
end;
$$;
revoke all on function public.claim_pdf_analysis_record(text) from public, anon, authenticated;
grant execute on function public.claim_pdf_analysis_record(text) to service_role;

-- Publish the approved snapshot atomically so a failed publish never removes the last good version.
create or replace function public.publish_resource_studio_version(
  p_project_id uuid,
  p_version integer,
  p_files_snapshot jsonb,
  p_assets_snapshot jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_publication_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.role in ('admin','content_manager')) then
    raise exception 'publishing permission required';
  end if;
  select owner_id into v_owner from public.resource_studio_projects where id = p_project_id for update;
  if v_owner is null or v_owner <> auth.uid() then raise exception 'project ownership required'; end if;
  update public.resource_studio_publications set is_current = false where project_id = p_project_id and is_current = true;
  insert into public.resource_studio_publications (project_id, owner_id, version, files_snapshot, assets_snapshot, published_by, is_current)
  values (p_project_id, v_owner, p_version, p_files_snapshot, coalesce(p_assets_snapshot, '[]'::jsonb), auth.uid(), true)
  returning id into v_publication_id;
  update public.resource_studio_projects set status = 'published' where id = p_project_id;
  return v_publication_id;
end;
$$;
revoke all on function public.publish_resource_studio_version(uuid, integer, jsonb, jsonb) from public, anon;
grant execute on function public.publish_resource_studio_version(uuid, integer, jsonb, jsonb) to authenticated;

-- Private bucket for project assets (models, textures, images and audio).
insert into storage.buckets (id, name, public, file_size_limit)
values ('resource-studio-assets', 'resource-studio-assets', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;
drop policy if exists resource_studio_asset_objects_select on storage.objects;
create policy resource_studio_asset_objects_select on storage.objects for select to authenticated
using (bucket_id = 'resource-studio-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists resource_studio_asset_objects_insert on storage.objects;
create policy resource_studio_asset_objects_insert on storage.objects for insert to authenticated
with check (bucket_id = 'resource-studio-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists resource_studio_asset_objects_update on storage.objects;
create policy resource_studio_asset_objects_update on storage.objects for update to authenticated
using (bucket_id = 'resource-studio-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'resource-studio-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists resource_studio_asset_objects_delete on storage.objects;
create policy resource_studio_asset_objects_delete on storage.objects for delete to authenticated
using (bucket_id = 'resource-studio-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

revoke all on public.resource_studio_projects, public.resource_studio_files, public.resource_studio_versions, public.resource_studio_assets, public.resource_studio_publications from anon;
grant select, insert, update, delete on public.resource_studio_projects, public.resource_studio_files, public.resource_studio_assets to authenticated;
grant select, insert on public.resource_studio_versions to authenticated;
grant select, insert, update on public.resource_studio_publications to authenticated;

commit;
notify pgrst, 'reload schema';
