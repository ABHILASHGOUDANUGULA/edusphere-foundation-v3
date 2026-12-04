-- Enable the authenticated teacher resource-generation workflow.
-- Every write is constrained to a chapter owned by the signed-in user.
begin;

alter table public.generation_jobs enable row level security;
alter table public.chapter_resource_drafts enable row level security;

-- Keep the legacy chapter text field and add the nullable UUID link expected by the app.
alter table public.chapter_resource_drafts
  add column if not exists chapter_id uuid
  references public.chapters(id) on delete cascade;

create index if not exists chapter_resource_drafts_owner_chapter_id_idx
  on public.chapter_resource_drafts(owner_id, chapter_id, updated_at desc);

drop policy if exists edusphere_generation_jobs_owner_access on public.generation_jobs;
create policy edusphere_generation_jobs_owner_access
  on public.generation_jobs for all to authenticated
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

drop policy if exists edusphere_chapter_drafts_owner_access on public.chapter_resource_drafts;
create policy edusphere_chapter_drafts_owner_access
  on public.chapter_resource_drafts for all to authenticated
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

grant select, insert, update, delete on public.generation_jobs to authenticated;
grant select, insert, update, delete on public.chapter_resource_drafts to authenticated;

commit;
notify pgrst, 'reload schema';
