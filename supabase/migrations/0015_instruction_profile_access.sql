-- Permit teachers to save their own reusable and chapter-specific instructions.
-- This migration does not create, drop, or rewrite table data, and leaves the
-- instruction_profiles.resource_type CHECK constraint unchanged.
begin;

alter table public.instruction_profiles enable row level security;
alter table public.chapter_instructions enable row level security;

-- Permissive owner policies provide the intended operations when no equivalent
-- policy exists. Restrictive guards keep any pre-existing broad policies scoped
-- to the signed-in owner and, for chapter instructions, their own chapter.
drop policy if exists edusphere_instruction_profiles_owner_access
  on public.instruction_profiles;
create policy edusphere_instruction_profiles_owner_access
  on public.instruction_profiles for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists edusphere_instruction_profiles_owner_guard
  on public.instruction_profiles;
create policy edusphere_instruction_profiles_owner_guard
  on public.instruction_profiles as restrictive for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists edusphere_chapter_instructions_owner_access
  on public.chapter_instructions;
create policy edusphere_chapter_instructions_owner_access
  on public.chapter_instructions for all to authenticated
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

drop policy if exists edusphere_chapter_instructions_owner_guard
  on public.chapter_instructions;
create policy edusphere_chapter_instructions_owner_guard
  on public.chapter_instructions as restrictive for all to authenticated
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

-- The application reads, inserts and updates instructions; it has no delete UI.
revoke all on public.instruction_profiles from public, anon, authenticated;
revoke all on public.chapter_instructions from public, anon, authenticated;
grant select, insert, update on public.instruction_profiles to authenticated;
grant select, insert, update on public.chapter_instructions to authenticated;

commit;
notify pgrst, 'reload schema';
