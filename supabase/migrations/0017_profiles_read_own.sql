-- Restore the intended self-read access for profile/role checks.
-- The existing owner-only SELECT policy is retained; no role write access is added.
begin;

alter table public.profiles enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

revoke all on public.profiles from public, anon;
grant select on public.profiles to authenticated;

commit;
notify pgrst, 'reload schema';
