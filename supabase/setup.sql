-- Project sync for Groove. Run it once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to run again. Every row and file belongs to one user, and only that user can reach it.

create table if not exists public.projects (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 200),
  name text not null check (length(name) <= 500),
  -- json, not jsonb: the order of the keys is kept, so equal projects are equal text. Null in a deleted project.
  data json check (octet_length(data::text) <= 5000000),
  deleted boolean not null default false,
  -- counted by the server; a client writes only over the revision it has seen
  rev bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create or replace function public.projects_rev() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.rev := case when tg_op = 'INSERT' then 1 else old.rev + 1 end;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists projects_rev on public.projects;
create trigger projects_rev before insert or update on public.projects
  for each row execute function public.projects_rev();

alter table public.projects enable row level security;
revoke all on public.projects from anon, authenticated;
grant select, insert, update on public.projects to authenticated;

drop policy if exists "own projects: read" on public.projects;
create policy "own projects: read" on public.projects for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "own projects: add" on public.projects;
create policy "own projects: add" on public.projects for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "own projects: change" on public.projects;
create policy "own projects: change" on public.projects for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- the audio of the Sampler: private files at <user id>/<sample id>, written once and never changed
insert into storage.buckets (id, name, public) values ('samples', 'samples', false) on conflict (id) do nothing;

drop policy if exists "own samples: read" on storage.objects;
create policy "own samples: read" on storage.objects for select to authenticated
  using (bucket_id = 'samples' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "own samples: add" on storage.objects;
create policy "own samples: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'samples' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Shared beats: a beat its author gave a link to, heard and remixed by anyone who has that link. There is no list of
-- them: visitors have no access to the table, only to the functions below, which want the id.
create table if not exists public.shared_beats (
  id text primary key default left(replace(gen_random_uuid()::text, '-', ''), 16),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- the author's project: it has one link, whichever device shares it again
  project_id text not null check (length(project_id) between 1 and 200),
  name text not null check (length(name) <= 200),
  author text not null default '' check (length(author) <= 60),
  data json not null check (octet_length(data::text) <= 5000000),
  -- the beat this one was made from
  parent_id text references public.shared_beats (id) on delete set null,
  -- rough numbers for the author: anyone who has the link can raise them
  plays bigint not null default 0,
  takes bigint not null default 0,
  -- false until its audio is all there
  ready boolean not null default false,
  -- set by hand in the dashboard, after a complaint
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, project_id)
);
create index if not exists shared_beats_parent on public.shared_beats (parent_id);

create or replace function public.shared_beats_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and (select count(*) from public.shared_beats b where b.user_id = new.user_id) >= 100 then
    raise exception 'too many shared beats' using errcode = 'P0100';
  end if;
  -- the beat it was made from may be gone by now
  if new.parent_id = new.id or not exists (select 1 from public.shared_beats b where b.id = new.parent_id) then
    new.parent_id := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.shared_beats_check() from public, anon, authenticated;

drop trigger if exists shared_beats_check on public.shared_beats;
create trigger shared_beats_check before insert or update of name, author, data, parent_id on public.shared_beats
  for each row execute function public.shared_beats_check();

alter table public.shared_beats enable row level security;
revoke all on public.shared_beats from anon, authenticated;
-- by column: the author can't write the numbers, nor show a hidden beat again
grant select, delete on public.shared_beats to authenticated;
grant insert (project_id, name, author, data, parent_id) on public.shared_beats to authenticated;
grant update (name, author, data, parent_id, ready) on public.shared_beats to authenticated;

drop policy if exists "own shared: read" on public.shared_beats;
create policy "own shared: read" on public.shared_beats for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "own shared: add" on public.shared_beats;
create policy "own shared: add" on public.shared_beats for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "own shared: change" on public.shared_beats;
create policy "own shared: change" on public.shared_beats for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "own shared: remove" on public.shared_beats;
create policy "own shared: remove" on public.shared_beats for delete to authenticated
  using ((select auth.uid()) = user_id);

-- One shared beat, for whoever has its link. Says nothing of the account behind it.
create or replace function public.get_shared(beat text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('id', b.id, 'name', b.name, 'author', b.author, 'data', b.data,
    'parent', case when p.id is null then null else json_build_object('id', p.id, 'name', p.name, 'author', p.author) end)
  from public.shared_beats b
  left join public.shared_beats p on p.id = b.parent_id and p.ready and not p.hidden
  where b.id = beat and b.ready and not b.hidden
$$;

-- It was played, or taken into a project. The author's own do not count.
create or replace function public.note_shared(beat text, what text) returns void
language sql security definer set search_path = '' as $$
  update public.shared_beats b
  set plays = b.plays + (what = 'play')::int, takes = b.takes + (what = 'take')::int
  where b.id = beat and b.ready and not b.hidden and what in ('play', 'take') and b.user_id is distinct from (select auth.uid())
$$;

-- What others made of my beats and shared in their turn.
create or replace function public.my_remixes() returns table (id text, name text, author text, created_at timestamptz, of_name text)
language sql stable security definer set search_path = '' as $$
  select b.id, b.name, b.author, b.created_at, p.name
  from public.shared_beats b join public.shared_beats p on p.id = b.parent_id
  where p.user_id = (select auth.uid()) and b.user_id <> p.user_id and b.ready and not b.hidden
  order by b.created_at desc limit 50
$$;

-- Complaints: read them in the dashboard. To take a beat down: set `hidden` in its row, delete its folder in the bucket.
create table if not exists public.shared_reports (
  id bigint generated always as identity primary key,
  beat_id text not null references public.shared_beats (id) on delete cascade,
  reason text not null check (length(reason) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists shared_reports_beat on public.shared_reports (beat_id);
alter table public.shared_reports enable row level security;
revoke all on public.shared_reports from anon, authenticated;

create or replace function public.report_shared(beat text, reason text) returns void
language sql security definer set search_path = '' as $$
  insert into public.shared_reports (beat_id, reason)
  select b.id, left(coalesce(report_shared.reason, ''), 500) from public.shared_beats b
  where b.id = beat and (select count(*) from public.shared_reports r where r.beat_id = beat) < 50
$$;

revoke all on function public.get_shared(text), public.note_shared(text, text), public.my_remixes(), public.report_shared(text, text) from public, anon, authenticated;
grant execute on function public.get_shared(text), public.note_shared(text, text), public.report_shared(text, text) to anon, authenticated;
grant execute on function public.my_remixes() to authenticated;

-- Their audio, at <beat id>/<sample id>. Public: read by address only. Nobody but the author can list a folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('shared', 'shared', true, 20971520, array['audio/*']) on conflict (id) do nothing;

-- May the caller put one more file into this beat's folder? A function, as a policy can't count its own table.
create or replace function public.shared_room(beat text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shared_beats b where b.id = beat and b.user_id = (select auth.uid()))
    and (select count(*) from storage.objects o where o.bucket_id = 'shared' and (storage.foldername(o.name))[1] = beat) < 128
$$;
revoke all on function public.shared_room(text) from public, anon, authenticated;
grant execute on function public.shared_room(text) to authenticated;

drop policy if exists "own shared audio: read" on storage.objects;
create policy "own shared audio: read" on storage.objects for select to authenticated
  using (bucket_id = 'shared' and exists (select 1 from public.shared_beats b where b.id = (storage.foldername(objects.name))[1] and b.user_id = (select auth.uid())));
drop policy if exists "own shared audio: add" on storage.objects;
create policy "own shared audio: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'shared' and public.shared_room((storage.foldername(objects.name))[1]));
drop policy if exists "own shared audio: remove" on storage.objects;
create policy "own shared audio: remove" on storage.objects for delete to authenticated
  using (bucket_id = 'shared' and exists (select 1 from public.shared_beats b where b.id = (storage.foldername(objects.name))[1] and b.user_id = (select auth.uid())));
