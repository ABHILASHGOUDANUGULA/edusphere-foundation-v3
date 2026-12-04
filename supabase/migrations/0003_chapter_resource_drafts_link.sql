-- Link existing draft records to the canonical chapter UUID.
-- Existing rows are retained; chapter_id remains nullable for legacy drafts.
begin;

alter table public.chapter_resource_drafts
  add column if not exists chapter_id uuid
  references public.chapters(id) on delete cascade;

create index if not exists chapter_resource_drafts_owner_chapter_id_idx
  on public.chapter_resource_drafts(owner_id, chapter_id, updated_at desc);

-- Tighten chapter child ownership using RESTRICTIVE policies. Existing owner policies
-- remain in place; restrictive policies are ANDed with permissive policies.
drop policy if exists chapter_files_parent_owner_guard on public.chapter_files;
create policy chapter_files_parent_owner_guard
on public.chapter_files as restrictive
for all to authenticated
using (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.chapters c
    where c.id = chapter_files.chapter_id
      and c.owner_id = (select auth.uid())
  )
)
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.chapters c
    where c.id = chapter_files.chapter_id
      and c.owner_id = (select auth.uid())
  )
);

drop policy if exists chapter_instructions_parent_owner_guard on public.chapter_instructions;
create policy chapter_instructions_parent_owner_guard
on public.chapter_instructions as restrictive
for all to authenticated
using (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.chapters c
    where c.id = chapter_instructions.chapter_id
      and c.owner_id = (select auth.uid())
  )
)
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.chapters c
    where c.id = chapter_instructions.chapter_id
      and c.owner_id = (select auth.uid())
  )
);

drop policy if exists generated_resources_parent_owner_guard on public.generated_resources;
create policy generated_resources_parent_owner_guard
on public.generated_resources as restrictive
for all to authenticated
using (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.chapters c
    where c.id = generated_resources.chapter_id
      and c.owner_id = (select auth.uid())
  )
)
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.chapters c
    where c.id = generated_resources.chapter_id
      and c.owner_id = (select auth.uid())
  )
);

drop policy if exists generation_jobs_parent_owner_guard on public.generation_jobs;
create policy generation_jobs_parent_owner_guard
on public.generation_jobs as restrictive
for all to authenticated
using (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.chapters c
    where c.id = generation_jobs.chapter_id
      and c.owner_id = (select auth.uid())
  )
)
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1 from public.chapters c
    where c.id = generation_jobs.chapter_id
      and c.owner_id = (select auth.uid())
  )
);

-- The authenticated user may manage drafts only when they own the linked chapter.
drop policy if exists chapter_resource_drafts_parent_owner_guard on public.chapter_resource_drafts;
create policy chapter_resource_drafts_parent_owner_guard
on public.chapter_resource_drafts as restrictive
for all to authenticated
using (
  owner_id = (select auth.uid())
  and (
    chapter_id is null
    or exists (
      select 1 from public.chapters c
      where c.id = chapter_resource_drafts.chapter_id
        and c.owner_id = (select auth.uid())
    )
  )
)
with check (
  owner_id = (select auth.uid())
  and (
    chapter_id is null
    or exists (
      select 1 from public.chapters c
      where c.id = chapter_resource_drafts.chapter_id
        and c.owner_id = (select auth.uid())
    )
  )
);

commit;
