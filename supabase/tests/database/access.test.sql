-- Nobody can reach another user's rows (BE-3.2), and the rules the database
-- keeps for pages. Run with `npm run test:db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'ada@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'bob@example.com');

create function pg_temp.page(id text, name text default 'x') returns jsonb
language sql as $$ select jsonb_build_object('id', id, 'name', name) $$;

-- Acts as a signed-in user, the way the Data API does.
create function pg_temp.sign_in(id text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

/* ---------- Ada saves a page ---------- */
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000000');

select lives_ok(
  $$ insert into public.pages (id, page, sort_order, edited_at)
     values ('11111111-0000-4000-8000-000000000000', pg_temp.page('11111111-0000-4000-8000-000000000000', 'Ada'), 0, '2020-01-01') $$,
  'a user can add a page');
select results_eq(
  $$ select user_id::text, revision, format from public.pages $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000000', 1::bigint, 1) $$,
  'the page belongs to them, at revision 1');
select is((select edited_at from public.pages), '2020-01-01'::timestamptz, 'a past edit time is kept');
select lives_ok(
  $$ insert into public.user_settings (gallery_wall) values ('{"week":"2026-W52"}')
     on conflict (user_id) do update set gallery_wall = excluded.gallery_wall $$,
  'a user can add their settings');
select lives_ok(
  $$ insert into public.user_settings (gallery_wall) values ('{"week":"2026-W53"}')
     on conflict (user_id) do update set gallery_wall = excluded.gallery_wall $$,
  'and save them again');
select is((select gallery_wall ->> 'week' from public.user_settings), '2026-W53', 'the settings are the latest');

/* ---------- Bob can't reach any of it ---------- */
select pg_temp.sign_in('bbbbbbbb-0000-4000-8000-000000000000');

select is_empty($$ select 1 from public.pages $$, 'another user sees no pages');
select is_empty($$ select 1 from public.user_settings $$, 'another user sees no settings');
select is_empty(
  $$ update public.pages set sort_order = 9 where id = '11111111-0000-4000-8000-000000000000' returning 1 $$,
  'another user cannot change the page');
select is_empty($$ update public.user_settings set gallery_wall = null returning 1 $$, 'nor the settings');
select throws_ok(
  $$ insert into public.pages (user_id, id, page, sort_order, edited_at)
     values ('aaaaaaaa-0000-4000-8000-000000000000', '22222222-0000-4000-8000-000000000000', pg_temp.page('22222222-0000-4000-8000-000000000000'), 0, now()) $$,
  '42501', null, 'nobody can add a page as someone else');
select throws_ok(
  $$ insert into public.user_settings (user_id, gallery_wall) values ('aaaaaaaa-0000-4000-8000-000000000000', '{}') $$,
  '42501', null, 'nor settings as someone else');
select lives_ok(
  $$ insert into public.pages (id, page, sort_order, edited_at)
     values ('11111111-0000-4000-8000-000000000000', pg_temp.page('11111111-0000-4000-8000-000000000000', 'Bob'), 0, now()) $$,
  'the same page id can exist for two users, so ids reveal nothing');
select throws_ok(
  $$ update public.pages set user_id = 'aaaaaaaa-0000-4000-8000-000000000000' $$,
  '42501', null, 'a page cannot be given away');
select throws_ok($$ delete from public.pages $$, '42501', null, 'pages cannot be removed outright');
select throws_ok($$ truncate public.pages $$, '42501', null, 'the table cannot be emptied');
select throws_ok($$ truncate public.user_settings $$, '42501', null, 'nor the settings table');

/* ---------- Signed out ---------- */
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('role', 'anon', true);

select throws_ok($$ select 1 from public.pages $$, '42501', null, 'signed out: no reading pages');
select throws_ok($$ select 1 from public.user_settings $$, '42501', null, 'signed out: no reading settings');
select throws_ok(
  $$ insert into public.pages (id, page, sort_order, edited_at) values (gen_random_uuid(), '{}', 0, now()) $$,
  '42501', null, 'signed out: no adding pages');
select throws_ok($$ update public.pages set sort_order = 1 $$, '42501', null, 'signed out: no changing pages');
select throws_ok($$ truncate public.pages $$, '42501', null, 'signed out: no emptying the table');

/* ---------- A token with no user in it ---------- */
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select set_config('role', 'authenticated', true);
select is_empty($$ select 1 from public.pages $$, 'no user id: sees nothing');
select throws_ok(
  $$ insert into public.pages (id, page, sort_order, edited_at)
     values ('33333333-0000-4000-8000-000000000000', pg_temp.page('33333333-0000-4000-8000-000000000000'), 0, now()) $$,
  null, null, 'no user id: adds nothing');

/* ---------- Ada's data is as she left it; revisions ---------- */
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000000');

select results_eq(
  $$ select page ->> 'name', revision from public.pages $$, $$ values ('Ada', 1::bigint) $$,
  'the page is untouched by all of the above');
select results_eq(
  $$ update public.pages set sort_order = 1, edited_at = now() + interval '1 year' where revision = 1 returning revision $$,
  $$ values (2::bigint) $$, 'an update based on the current revision goes through');
select is_empty(
  $$ update public.pages set sort_order = 2 where revision = 1 returning 1 $$,
  'an update based on an old revision changes nothing (BE-4.4)');
select is((select edited_at from public.pages), now(), 'a future edit time becomes now');
select throws_ok($$ update public.pages set revision = 99 $$, '42501', null, 'the revision cannot be set');
select throws_ok($$ update public.pages set updated_at = now() $$, '42501', null, 'nor the save time');

/* ---------- What a page must look like ---------- */
select throws_ok(
  $$ insert into public.pages (id, page, sort_order, edited_at) values (gen_random_uuid(), '{"name":"x"}', 0, now()) $$,
  '23514', null, 'a page without an id is refused');
select throws_ok(
  $$ insert into public.pages (id, page, sort_order, edited_at) values (gen_random_uuid(), pg_temp.page('other'), 0, now()) $$,
  '23514', null, 'so is one whose id differs from its row');
select throws_ok(
  $$ update public.pages set page = pg_temp.page(id::text, repeat('x', 4000000)) $$,
  '23514', null, 'and one that is too big');
select lives_ok(
  $$ update public.pages set page = pg_temp.page(id::text, repeat('x', 3900000)) $$, 'a very big page still fits');
select throws_ok(
  $$ update public.user_settings set gallery_wall = to_jsonb(repeat('x', 10001)) $$,
  '23514', null, 'oversized settings are refused');

/* ---------- Deleting, and the page limit ---------- */
select lives_ok($$ update public.pages set deleted_at = now() $$, 'a page can be marked deleted');
select is(
  (select page from public.pages), '{"id":"11111111-0000-4000-8000-000000000000"}'::jsonb,
  'which clears its content');
select lives_ok(
  $$ insert into public.pages (id, page, sort_order, edited_at)
     select i, pg_temp.page(i::text), 0, now() from (select gen_random_uuid() i from generate_series(1, 50)) ids $$,
  'fifty pages fit; deleted ones do not count');
select throws_ok(
  $$ insert into public.pages (id, page, sort_order, edited_at)
     values ('44444444-0000-4000-8000-000000000000', pg_temp.page('44444444-0000-4000-8000-000000000000'), 0, now()) $$,
  '23514', 'page limit reached', 'the fifty-first is refused');
select throws_ok(
  $$ update public.pages set deleted_at = null where id = '11111111-0000-4000-8000-000000000000' $$,
  '23514', 'page limit reached', 'bringing back a deleted one is no way around it');
select lives_ok($$ update public.pages set sort_order = 5 where deleted_at is null $$, 'existing pages still save at the limit');

/* ---------- Deleting the account ---------- */
select set_config('role', 'postgres', true);
select ok(not has_function_privilege('anon', 'public.delete_account()', 'execute'), 'a visitor cannot call delete_account');
select ok(not has_function_privilege('authenticated', 'public.keep_alive()', 'execute'), 'only the daily job''s role can call keep_alive');
select set_config('request.jwt.claims', '{}', true);
select set_config('role', 'authenticated', true);
select throws_ok($$ select public.delete_account() $$, '42501', 'not signed in', 'delete_account needs a user');
select pg_temp.sign_in('aaaaaaaa-0000-4000-8000-000000000000');
select throws_ok($$ delete from auth.users $$, '42501', null, 'a user cannot delete accounts directly');
select lives_ok($$ select public.delete_account() $$, 'a user can delete their account');
select lives_ok($$ select public.delete_account() $$, 'and again, in case the first answer was lost');
select set_config('role', 'postgres', true);
select is((select array_agg(email::text) from auth.users), array['bob@example.com'], 'only their account is gone');
select is_empty(
  $$ select 1 from public.pages where user_id = 'aaaaaaaa-0000-4000-8000-000000000000' $$, 'deleting a user deletes their pages');
select is_empty(
  $$ select 1 from public.user_settings where user_id = 'aaaaaaaa-0000-4000-8000-000000000000' $$, 'and their settings');
select is((select count(*) from public.pages), 1::bigint, 'and nobody else''s');

select * from finish();
rollback;
