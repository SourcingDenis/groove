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
