-- Recursive Google Drive catalog and chapter-linked resource artifacts.
begin;

alter table public.drive_sync_files
  add column if not exists folder_path text not null default '',
  add column if not exists drive_folder_id text,
  add column if not exists chapter_id uuid references public.chapters(id) on delete set null;

create index if not exists drive_sync_files_owner_chapter_idx
  on public.drive_sync_files(owner_id, chapter_id, status);

create table if not exists public.chapter_resource_artifacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  draft_id uuid references public.chapter_resource_drafts(id) on delete set null,
  resource_type text not null,
  file_name text not null,
  mime_type text not null,
  storage_path text not null unique,
  file_size bigint,
  created_at timestamptz not null default now(),
  constraint chapter_resource_artifacts_owner_path check (storage_path like (owner_id::text || '/%'))
);

create index if not exists chapter_resource_artifacts_owner_chapter_idx
  on public.chapter_resource_artifacts(owner_id, chapter_id, created_at desc);

alter table public.chapter_resource_artifacts enable row level security;
drop policy if exists chapter_resource_artifacts_owner_all on public.chapter_resource_artifacts;
create policy chapter_resource_artifacts_owner_all on public.chapter_resource_artifacts
  for all to authenticated
  using (owner_id = (select auth.uid()) and exists (
    select 1 from public.chapters c where c.id = chapter_resource_artifacts.chapter_id and c.owner_id = (select auth.uid())
  ))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.chapters c where c.id = chapter_resource_artifacts.chapter_id and c.owner_id = (select auth.uid())
  ));

grant select, insert, update, delete on public.chapter_resource_artifacts to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chapter-resources', 'chapter-resources', false, 52428800,
  array['application/vnd.openxmlformats-officedocument.presentationml.presentation','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = array['application/vnd.openxmlformats-officedocument.presentationml.presentation','application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('source-pdfs', 'source-pdfs', false, 20971520, array['application/pdf'])
on conflict (id) do update set
  public = false,
  file_size_limit = 20971520,
  allowed_mime_types = array['application/pdf'];

-- The existing PDF upload and Drive import flows both use this private bucket.
drop policy if exists source_pdfs_owner_read on storage.objects;
create policy source_pdfs_owner_read on storage.objects
  for select to authenticated using (
    bucket_id = 'source-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists source_pdfs_owner_insert on storage.objects;
create policy source_pdfs_owner_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'source-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists source_pdfs_owner_update on storage.objects;
create policy source_pdfs_owner_update on storage.objects
  for update to authenticated using (
    bucket_id = 'source-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text
  ) with check (
    bucket_id = 'source-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists source_pdfs_owner_delete on storage.objects;
create policy source_pdfs_owner_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'source-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists chapter_resources_owner_read on storage.objects;
create policy chapter_resources_owner_read on storage.objects
  for select to authenticated using (
    bucket_id = 'chapter-resources' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists chapter_resources_owner_insert on storage.objects;
create policy chapter_resources_owner_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'chapter-resources' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists chapter_resources_owner_update on storage.objects;
create policy chapter_resources_owner_update on storage.objects
  for update to authenticated using (
    bucket_id = 'chapter-resources' and (storage.foldername(name))[1] = (select auth.uid())::text
  ) with check (
    bucket_id = 'chapter-resources' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists chapter_resources_owner_delete on storage.objects;
create policy chapter_resources_owner_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'chapter-resources' and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
notify pgrst, 'reload schema';
