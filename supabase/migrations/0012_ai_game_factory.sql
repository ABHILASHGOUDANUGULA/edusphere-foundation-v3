-- Chapter-derived AI Game Factory. Additive and safe to apply repeatedly.
begin;

create table if not exists public.game_factory_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  status text not null default 'planned' check (status in ('planned','generating','completed','failed')),
  chapter_analysis jsonb not null default '{}'::jsonb,
  ideas jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id, chapter_id)
);

create table if not exists public.game_factory_games (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  run_id uuid not null,
  idea_id text not null,
  title text not null,
  format text not null check (format in ('2d','3d')),
  status text not null default 'draft' check (status in ('draft','tested','approved','published','archived')),
  current_version integer not null default 1 check (current_version > 0),
  spec jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint game_factory_game_run_owner_fk foreign key (run_id, owner_id, chapter_id)
    references public.game_factory_runs(id, owner_id, chapter_id) on delete cascade,
  unique (run_id, idea_id, format)
);

create table if not exists public.game_factory_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  game_id uuid not null references public.game_factory_games(id) on delete cascade,
  version integer not null check (version > 0),
  spec jsonb not null,
  change_note text not null default 'Teacher edit',
  created_at timestamptz not null default now(),
  unique (game_id, version)
);

create index if not exists game_factory_runs_owner_chapter_idx
  on public.game_factory_runs(owner_id, chapter_id, created_at desc);
create index if not exists game_factory_games_owner_chapter_idx
  on public.game_factory_games(owner_id, chapter_id, updated_at desc);
create index if not exists game_factory_versions_game_idx
  on public.game_factory_versions(game_id, version desc);

alter table public.game_factory_runs enable row level security;
alter table public.game_factory_games enable row level security;
alter table public.game_factory_versions enable row level security;

drop policy if exists game_factory_runs_owner_all on public.game_factory_runs;
create policy game_factory_runs_owner_all on public.game_factory_runs
  for all to authenticated
  using (owner_id = (select auth.uid()) and exists (
    select 1 from public.chapters c where c.id = game_factory_runs.chapter_id and c.owner_id = (select auth.uid())
  ))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.chapters c where c.id = game_factory_runs.chapter_id and c.owner_id = (select auth.uid())
  ));

drop policy if exists game_factory_games_owner_all on public.game_factory_games;
create policy game_factory_games_owner_all on public.game_factory_games
  for all to authenticated
  using (owner_id = (select auth.uid()) and exists (
    select 1 from public.chapters c where c.id = game_factory_games.chapter_id and c.owner_id = (select auth.uid())
  ))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.chapters c where c.id = game_factory_games.chapter_id and c.owner_id = (select auth.uid())
  ));

drop policy if exists game_factory_versions_owner_all on public.game_factory_versions;
create policy game_factory_versions_owner_all on public.game_factory_versions
  for all to authenticated
  using (owner_id = (select auth.uid()) and exists (
    select 1 from public.game_factory_games g where g.id = game_id and g.owner_id = (select auth.uid())
  ))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.game_factory_games g where g.id = game_id and g.owner_id = (select auth.uid())
  ));

grant select, insert, update, delete on public.game_factory_runs to authenticated;
grant select, insert, update, delete on public.game_factory_games to authenticated;
grant select, insert, update, delete on public.game_factory_versions to authenticated;

commit;
notify pgrst, 'reload schema';
