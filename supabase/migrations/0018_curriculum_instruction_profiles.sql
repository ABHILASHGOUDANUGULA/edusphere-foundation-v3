-- Board and class-band instruction profiles for curriculum-aware generation.
-- Additive migration: preserves all existing academic and resource data.
begin;

create table if not exists public.curriculum_instruction_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  board_name text not null,
  class_band text not null check (class_band in ('Classes 1-2','Classes 3-5','Classes 6-8','Classes 9-12','Custom')),
  competencies text not null default '',
  instructions text not null default '',
  updated_at timestamptz not null default now(),
  unique(owner_id, board_name, class_band)
);
alter table public.curriculum_instruction_profiles enable row level security;
revoke all on public.curriculum_instruction_profiles from public, anon, authenticated;
drop policy if exists curriculum_instruction_profiles_owner_all on public.curriculum_instruction_profiles;
create policy curriculum_instruction_profiles_owner_all
  on public.curriculum_instruction_profiles for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

grant select, insert, update, delete on public.curriculum_instruction_profiles to authenticated;

commit;
notify pgrst, 'reload schema';
