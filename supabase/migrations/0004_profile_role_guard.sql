-- Ensure users cannot self-assign or modify privileged profile roles.
-- Safe to apply whether or not the original V2 profile policies were installed.
begin;

alter table public.profiles enable row level security;

drop policy if exists profiles_update_own on public.profiles;
drop policy if exists profiles_insert_own on public.profiles;

create policy profiles_insert_own on public.profiles
for insert to authenticated
with check (
  id = (select auth.uid())
  and role = 'teacher'
);

-- No authenticated UPDATE policy is intentionally created here.
-- Trusted administrative role changes must use a protected server-side workflow.

commit;
