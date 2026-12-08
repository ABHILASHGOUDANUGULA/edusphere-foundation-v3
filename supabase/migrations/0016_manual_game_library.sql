-- Private, administrator-managed HTML games. Source is separated from public
-- catalogue metadata and is delivered only through the sandboxed play route.
begin;

create table if not exists public.educational_games (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 160),
  description text not null default '',
  board text not null,
  grade text not null,
  subject text not null,
  chapter text not null,
  topic text not null,
  learning_objectives text[] not null default '{}',
  difficulty text not null default 'medium' check (difficulty in ('easy','medium','hard')),
  game_type text not null default 'interactive',
  thumbnail_url text,
  version integer not null default 1 check (version > 0),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.educational_game_sources (
  game_id uuid primary key references public.educational_games(id) on delete cascade,
  html_source text not null check (length(html_source) between 20 and 2097152),
  updated_at timestamptz not null default now()
);

create table if not exists public.educational_game_versions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.educational_games(id) on delete cascade,
  version integer not null check (version > 0),
  html_source text not null,
  changed_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (game_id, version)
);

create index if not exists educational_games_catalog_idx
  on public.educational_games(status, board, grade, subject, chapter, topic);
create index if not exists educational_games_updated_idx
  on public.educational_games(updated_at desc);

alter table public.educational_games enable row level security;
alter table public.educational_game_sources enable row level security;
alter table public.educational_game_versions enable row level security;

drop policy if exists educational_games_published_read on public.educational_games;
create policy educational_games_published_read on public.educational_games
  for select to authenticated using (status = 'published');
drop policy if exists educational_games_admin_all on public.educational_games;
create policy educational_games_admin_all on public.educational_games
  for all to authenticated using (exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'
  )) with check (exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'
  ));

-- No direct client grants on source/history tables. Server routes verify admin
-- access before using a privileged server connection; game players receive only
-- an opaque-origin sandbox document.
revoke all on public.educational_game_sources, public.educational_game_versions from public, anon, authenticated;
revoke all on public.educational_games from public, anon;
grant select on public.educational_games to authenticated;
grant insert, update, delete on public.educational_games to authenticated;

commit;
notify pgrst, 'reload schema';
