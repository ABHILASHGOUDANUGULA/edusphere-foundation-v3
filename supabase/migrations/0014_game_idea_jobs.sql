-- Persist the independent status and retry history for each planned game idea.
begin;

create table if not exists public.game_factory_ideas (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  run_id uuid not null,
  idea_id text not null,
  format text not null check (format in ('2d','3d')),
  title text not null,
  mechanic text not null,
  status text not null default 'planned' check (status in ('planned','generating','failed','draft')),
  attempts integer not null default 0 check (attempts >= 0),
  error_message text,
  game_id uuid references public.game_factory_games(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_factory_ideas_run_owner_fk foreign key (run_id, owner_id, chapter_id)
    references public.game_factory_runs(id, owner_id, chapter_id) on delete cascade,
  unique (run_id, idea_id, format)
);

create index if not exists game_factory_ideas_owner_status_idx
  on public.game_factory_ideas(owner_id, chapter_id, format, status, updated_at desc);

alter table public.game_factory_ideas enable row level security;
drop policy if exists game_factory_ideas_owner_all on public.game_factory_ideas;
create policy game_factory_ideas_owner_all on public.game_factory_ideas
  for all to authenticated
  using (owner_id = (select auth.uid()) and exists (
    select 1 from public.chapters c where c.id = game_factory_ideas.chapter_id and c.owner_id = (select auth.uid())
  ))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.chapters c where c.id = game_factory_ideas.chapter_id and c.owner_id = (select auth.uid())
  ));

grant select, insert, update, delete on public.game_factory_ideas to authenticated;

commit;
notify pgrst, 'reload schema';
