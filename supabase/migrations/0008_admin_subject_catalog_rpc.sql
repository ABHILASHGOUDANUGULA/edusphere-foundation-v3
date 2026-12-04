-- Allow trusted academic administrators to add shared catalog subjects.
-- Teachers retain SELECT-only access to public.subjects.
-- Bootstrap the first admin through a trusted Supabase SQL Editor operation;
-- migration 0004 intentionally prevents users from promoting themselves.
-- Bootstrap example (replace the email, and run as the project owner):
-- insert into public.profiles (id, role)
-- select id, 'admin' from auth.users where lower(email) = lower('admin@example.com')
-- on conflict (id) do update set role = 'admin';
begin;

drop function if exists public.admin_add_subject(uuid, text);

create function public.admin_add_subject(p_class_id uuid, p_name text)
returns table(id uuid, class_id uuid, name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_user_id uuid := auth.uid();
  normalized_name text := nullif(pg_catalog.btrim(p_name), '');
  subject_row public.subjects%rowtype;
begin
  if request_user_id is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = request_user_id and p.role = 'admin'
  ) then
    raise exception 'Only academic administrators can add catalog subjects.'
      using errcode = '42501';
  end if;

  if p_class_id is null or normalized_name is null or pg_catalog.length(normalized_name) > 120 then
    raise exception 'Choose a class and provide a subject name up to 120 characters.'
      using errcode = '22023';
  end if;

  if not exists (select 1 from public.academic_classes c where c.id = p_class_id) then
    raise exception 'The selected class does not exist.' using errcode = '23503';
  end if;

  -- Serialize equivalent names in the same class to avoid concurrent duplicates.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_class_id::text || ':' || pg_catalog.lower(normalized_name), 0)
  );

  select s.* into subject_row
  from public.subjects s
  where s.class_id = p_class_id
    and pg_catalog.lower(pg_catalog.btrim(s.subjects)) = pg_catalog.lower(normalized_name)
  limit 1;

  if found then
    return query select subject_row.id, subject_row.class_id, subject_row.subjects;
    return;
  end if;

  insert into public.subjects (class_id, subjects)
  values (p_class_id, normalized_name)
  returning * into subject_row;

  return query select subject_row.id, subject_row.class_id, subject_row.subjects;
end;
$$;

revoke all on function public.admin_add_subject(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_add_subject(uuid, text) to authenticated;

commit;
notify pgrst, 'reload schema';
