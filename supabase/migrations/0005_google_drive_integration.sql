-- EDUSPHERE Google Drive integration: encrypted credentials and idempotent inbox.
-- Apply after migrations 0001-0004. Tokens are encrypted by the application before insert.
begin;

create table if not exists public.drive_oauth_credentials (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  encrypted_refresh_token text not null,
  scopes text not null default '',
  token_type text not null default 'Bearer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.drive_sync_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  drive_file_id text not null,
  file_name text not null,
  mime_type text not null default 'application/pdf',
  size_bytes bigint,
  modified_time timestamptz,
  web_view_link text,
  storage_path text,
  status text not null default 'discovered'
    check (status in ('discovered','importing','imported','processing','processed','ignored','failed')),
  error_message text,
  discovered_at timestamptz not null default now(),
  imported_at timestamptz,
  unique(owner_id, drive_file_id)
);

create index if not exists drive_sync_files_owner_status_idx
  on public.drive_sync_files(owner_id, status, discovered_at desc);

alter table public.drive_oauth_credentials enable row level security;
alter table public.drive_sync_files enable row level security;

drop policy if exists drive_oauth_credentials_owner_all on public.drive_oauth_credentials;
create policy drive_oauth_credentials_owner_all
on public.drive_oauth_credentials for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

drop policy if exists drive_sync_files_owner_all on public.drive_sync_files;
create policy drive_sync_files_owner_all
on public.drive_sync_files for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

grant select, insert, update, delete on public.drive_connections to authenticated;
grant select, insert, update, delete on public.drive_oauth_credentials to authenticated;
grant select, insert, update, delete on public.drive_sync_files to authenticated;

commit;

notify pgrst, 'reload schema';
