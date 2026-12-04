-- Restore the chapter/PDF permissions required by the teacher upload flow.
-- SQL privileges permit the operations; RLS keeps each teacher within their own rows.
begin;

alter table public.chapters enable row level security;
alter table public.chapter_files enable row level security;

drop policy if exists edusphere_chapters_owner_access on public.chapters;
create policy edusphere_chapters_owner_access
  on public.chapters for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists edusphere_chapters_owner_guard on public.chapters;
create policy edusphere_chapters_owner_guard
  on public.chapters as restrictive for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists edusphere_chapter_files_owner_access on public.chapter_files;
create policy edusphere_chapter_files_owner_access
  on public.chapter_files for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.chapters c
      where c.id = chapter_files.chapter_id
        and c.owner_id = (select auth.uid())
    )
  );

drop policy if exists edusphere_chapter_files_owner_guard on public.chapter_files;
create policy edusphere_chapter_files_owner_guard
  on public.chapter_files as restrictive for all to authenticated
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

grant select, insert, update, delete on public.chapters to authenticated;
grant select, insert, update, delete on public.chapter_files to authenticated;

commit;
notify pgrst, 'reload schema';
