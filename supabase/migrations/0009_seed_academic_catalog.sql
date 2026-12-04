-- Seed the starter class/subject catalog used by the teacher workspace.
-- Idempotent and additive: existing class and subject records are preserved.
begin;

with class_seed(name, sort_order) as (
  values
    ('Balvatika', 0),
    ('Class 1', 1), ('Class 2', 2), ('Class 3', 3), ('Class 4', 4),
    ('Class 5', 5), ('Class 6', 6), ('Class 7', 7), ('Class 8', 8),
    ('Class 9', 9), ('Class 10', 10), ('Class 11', 11), ('Class 12', 12)
)
insert into public.academic_classes (name, sort_order)
select seed.name, seed.sort_order
from class_seed seed
where not exists (
  select 1 from public.academic_classes current_class
  where pg_catalog.lower(pg_catalog.btrim(current_class.name)) = pg_catalog.lower(seed.name)
);

with subject_group(class_names, subject_names) as (
  values
    (array['Balvatika', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5']::text[],
     array['English', 'Hindi', 'Mathematics', 'EVS']::text[]),
    (array['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10']::text[],
     array['English', 'Hindi', 'Mathematics', 'Science', 'Social Science', 'Computer Science']::text[]),
    (array['Class 11', 'Class 12']::text[],
     array['English', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'Computer Science',
           'Economics', 'History', 'Geography', 'Political Science', 'Accountancy', 'Business Studies']::text[])
), subject_seed as (
  select class_row.id as class_id, subject_name.name as subject_name
  from public.academic_classes class_row
  cross join subject_group group_row
  join lateral unnest(group_row.class_names) as seeded_class(name)
    on pg_catalog.lower(pg_catalog.btrim(class_row.name)) = pg_catalog.lower(seeded_class.name)
  cross join lateral unnest(group_row.subject_names) as subject_name(name)
)
insert into public.subjects (class_id, subjects)
select seed.class_id, seed.subject_name
from subject_seed seed
where not exists (
  select 1 from public.subjects current_subject
  where current_subject.class_id = seed.class_id
    and pg_catalog.lower(pg_catalog.btrim(current_subject.subjects)) = pg_catalog.lower(seed.subject_name)
);

commit;
notify pgrst, 'reload schema';
