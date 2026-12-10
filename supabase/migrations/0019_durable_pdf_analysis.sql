-- Durable, page-aware PDF analysis records and queue. Additive and safe to rerun.
begin;

alter table public.pdf_analysis_records
  add column if not exists chapter_id uuid references public.chapters(id) on delete set null,
  add column if not exists file_hash text,
  add column if not exists file_size_bytes bigint,
  add column if not exists processing_mode text not null default 'fast',
  add column if not exists ocr_languages text[] not null default array['eng'],
  add column if not exists visual_pages integer[] not null default '{}',
  add column if not exists processed_pages integer not null default 0,
  add column if not exists scanned_pages integer not null default 0,
  add column if not exists failed_pages integer not null default 0,
  add column if not exists visual_analysis_metadata jsonb not null default '{}'::jsonb,
  add column if not exists processing_duration_ms bigint,
  add column if not exists cancel_requested boolean not null default false,
  add column if not exists worker_id text,
  add column if not exists lease_expires_at timestamptz;

alter table public.pdf_analysis_records drop constraint if exists pdf_analysis_records_status_check;
alter table public.pdf_analysis_records add constraint pdf_analysis_records_status_check
  check (status in ('queued','extracting','identifying','ocr_processing','visual_analysis','saving','classifying','review_required','ready_for_generation','completed','failed','cancelled'));
alter table public.pdf_analysis_records drop constraint if exists pdf_analysis_records_processing_mode_check;
alter table public.pdf_analysis_records add constraint pdf_analysis_records_processing_mode_check
  check (processing_mode in ('fast','balanced','visual'));
create unique index if not exists pdf_analysis_owner_hash_chapter_uidx
  on public.pdf_analysis_records(owner_id, file_hash, chapter_id)
  where file_hash is not null and chapter_id is not null;
create index if not exists pdf_analysis_queue_idx
  on public.pdf_analysis_records(status, lease_expires_at, created_at)
  where status in ('queued','extracting','identifying','ocr_processing','visual_analysis','saving');

create table if not exists public.pdf_analysis_pages (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.pdf_analysis_records(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  classification text not null check (classification in ('digital_text','scanned_image','mixed','text_poor','extraction_failed')),
  extracted_text text not null default '',
  ocr_status text not null default 'not_needed' check (ocr_status in ('not_needed','completed','failed','skipped')),
  visual_status text not null default 'not_requested' check (visual_status in ('not_requested','completed','failed')),
  visual_text text not null default '',
  error_message text,
  updated_at timestamptz not null default now(),
  unique (analysis_id, page_number)
);
create index if not exists pdf_analysis_pages_owner_job_idx
  on public.pdf_analysis_pages(owner_id, analysis_id, page_number);
alter table public.pdf_analysis_pages enable row level security;
drop policy if exists pdf_analysis_pages_owner_read on public.pdf_analysis_pages;
create policy pdf_analysis_pages_owner_read on public.pdf_analysis_pages
  for select to authenticated using (
    owner_id = (select auth.uid()) and exists (
      select 1 from public.pdf_analysis_records r where r.id = pdf_analysis_pages.analysis_id and r.owner_id = (select auth.uid())
    )
  );
grant select on public.pdf_analysis_pages to authenticated;
grant select, insert, update, delete on public.pdf_analysis_pages to service_role;
grant select, insert, update, delete on public.pdf_analysis_records to service_role;

create or replace function public.claim_pdf_analysis_record(p_worker_id text)
returns setof public.pdf_analysis_records
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role required';
  end if;
  return query
  update public.pdf_analysis_records r
  set status = 'extracting',
      worker_id = left(p_worker_id, 120),
      lease_expires_at = now() + interval '10 minutes',
      started_at = coalesce(r.started_at, now()),
      updated_at = now()
  where r.id = (
    select candidate.id
    from public.pdf_analysis_records candidate
    where candidate.status = 'queued'
       or (candidate.status in ('extracting','identifying','ocr_processing','visual_analysis','saving') and candidate.lease_expires_at < now())
    order by candidate.created_at
    for update skip locked
    limit 1
  )
  returning r.*;
end;
$$;
revoke all on function public.claim_pdf_analysis_record(text) from public, anon, authenticated;
grant execute on function public.claim_pdf_analysis_record(text) to service_role;

commit;
notify pgrst, 'reload schema';
