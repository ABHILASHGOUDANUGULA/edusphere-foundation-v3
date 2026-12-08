begin;
select plan(9);

insert into auth.users (id, aud, role, email, encrypted_password, created_at, updated_at)
values
  ('11111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'profile-owner@example.test', 'test-password', now(), now()),
  ('22222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'profile-other@example.test', 'test-password', now(), now());

-- Unauthenticated visitors have no table privileges.
set local role anon;
select throws_ok(
  $$select * from public.curriculum_instruction_profiles$$,
  '42501', null,
  'anon cannot read curriculum instruction profiles'
);

-- The owner can create and read their own profile.
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select lives_ok(
  $$insert into public.curriculum_instruction_profiles (owner_id, board_name, class_band, competencies, instructions)
    values ('11111111-1111-4111-8111-111111111111', 'CBSE', 'Classes 3-5', 'NIPUN Bharat competencies', 'Use the school lesson-plan table')$$,
  'owner can create a curriculum profile'
);
select results_eq(
  $$select board_name from public.curriculum_instruction_profiles where owner_id = '11111111-1111-4111-8111-111111111111'$$,
  $$values ('CBSE'::text)$$,
  'owner can read their own curriculum profile'
);

-- A different signed-in user cannot read, update, delete or insert for the owner.
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
select is_empty(
  $$select id from public.curriculum_instruction_profiles where owner_id = '11111111-1111-4111-8111-111111111111'$$,
  'another user cannot read the owner profile'
);
select is_empty(
  $$update public.curriculum_instruction_profiles set instructions = 'unauthorised' where owner_id = '11111111-1111-4111-8111-111111111111' returning id$$,
  'another user cannot update the owner profile'
);
select is_empty(
  $$delete from public.curriculum_instruction_profiles where owner_id = '11111111-1111-4111-8111-111111111111' returning id$$,
  'another user cannot delete the owner profile'
);
select throws_ok(
  $$insert into public.curriculum_instruction_profiles (owner_id, board_name, class_band)
    values ('11111111-1111-4111-8111-111111111111', 'CISCE / ICSE', 'Classes 3-5')$$,
  '42501', null,
  'another user cannot create a profile for the owner'
);

-- The owner can still update and delete their own row.
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select results_eq(
  $$update public.curriculum_instruction_profiles set instructions = 'Updated school format' where owner_id = '11111111-1111-4111-8111-111111111111' returning instructions$$,
  $$values ('Updated school format'::text)$$,
  'owner can update their own profile'
);
select results_eq(
  $$delete from public.curriculum_instruction_profiles where owner_id = '11111111-1111-4111-8111-111111111111' returning board_name$$,
  $$values ('CBSE'::text)$$,
  'owner can delete their own profile'
);

select * from finish();
rollback;
