-- Who may do what with shared beats. Stops at the first thing that is not so.
create function pg_temp.refused(q text) returns boolean language plpgsql as $$
begin execute q; return false; exception when insufficient_privilege then return true; end $$;
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.uid', case u when '' then '' else '00000000-0000-0000-0000-00000000000' || u end, false) $$;
create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;

set role authenticated; select pg_temp.as_user('a');
insert into public.shared_beats (project_id, name, author, data) values ('p1', 'First', 'Ann', '{"v":1}');
insert into t select 'a', id from public.shared_beats;
insert into storage.objects select 'shared', v || '/s1' from t where k = 'a';
do $$ declare a text := (select v from t where k = 'a'); begin
  assert length(a) = 16;
  assert public.get_shared(a) is null, 'not before its audio is there';
  update public.shared_beats set ready = true where id = a;
  assert public.get_shared(a) ->> 'author' = 'Ann';
  assert pg_temp.refused('update public.shared_beats set plays = 9'), 'plays';
  assert pg_temp.refused('update public.shared_beats set hidden = false'), 'hidden';
  assert pg_temp.refused('update public.shared_beats set user_id = user_id'), 'owner';
  assert pg_temp.refused('select * from public.shared_reports'), 'reports';
  perform public.note_shared(a, 'play');
  assert (select plays from public.shared_beats) = 0, 'own plays do not count';
end $$;

set role anon; select pg_temp.as_user('');
do $$ declare a text := (select v from t where k = 'a'); begin
  assert pg_temp.refused('select * from public.shared_beats'), 'a visitor reads no table';
  assert pg_temp.refused('select * from public.my_remixes()'), 'nor others'' remixes';
  assert (select count(*) from storage.objects) = 0, 'nor a list of files';
  assert pg_temp.refused(format('insert into storage.objects values (''shared'', %L)', a || '/x'));
  assert public.get_shared(a) ->> 'name' = 'First';
  assert not (public.get_shared(a)::text ~ '0000000a'), 'the account stays unknown';
  perform public.note_shared(a, 'play'), public.note_shared(a, 'take'), public.note_shared(a, 'other');
  for i in 1..60 loop perform public.report_shared(a, repeat('x', 900)); end loop;
end $$;

set role authenticated; select pg_temp.as_user('b');
do $$ declare a text := (select v from t where k = 'a'); n int; b text; begin
  assert (select count(*) from public.shared_beats) = 0;
  update public.shared_beats set name = 'Mine' where id = a; get diagnostics n = row_count; assert n = 0;
  delete from public.shared_beats where id = a; get diagnostics n = row_count; assert n = 0;
  delete from storage.objects; get diagnostics n = row_count; assert n = 0;
  assert pg_temp.refused(format('insert into storage.objects values (''shared'', %L)', a || '/x'));
  insert into public.shared_beats (project_id, name, data, parent_id) values ('p1', 'Remix', '{}', a) returning id into b;
  insert into t values ('b', b);
  update public.shared_beats set ready = true where id = b;
  assert public.get_shared(b) -> 'parent' ->> 'name' = 'First';
  insert into public.shared_beats (project_id, name, data, parent_id) values ('p2', 'Orphan', '{}', 'gone');
  assert (select parent_id is null from public.shared_beats where project_id = 'p2');
end $$;

select pg_temp.as_user('a');
do $$ begin
  assert (select count(*) from public.my_remixes()) = 1;
  assert (select of_name from public.my_remixes()) = 'First';
  assert (select plays = 1 and takes = 1 from public.shared_beats);
  begin
    for i in 1..100 loop insert into public.shared_beats (project_id, name, data) values ('x' || i, 'x', '{}'); end loop;
    assert false, 'no limit';
  exception when sqlstate 'P0100' then null; end;
end $$;

reset role;
do $$ declare a text := (select v from t where k = 'a'); b text := (select v from t where k = 'b'); begin
  assert (select count(*) = 50 and max(length(reason)) = 500 from public.shared_reports);
  update public.shared_beats set hidden = true where id = a;
  assert public.get_shared(a) is null, 'hidden';
  assert public.get_shared(b) ->> 'parent' is null, 'a hidden beat is not named by its remix';
  delete from public.shared_beats where id = a;
  assert public.get_shared(b) ->> 'name' = 'Remix', 'a remix outlives its original';
end $$;
select 'shared beats: ok';
