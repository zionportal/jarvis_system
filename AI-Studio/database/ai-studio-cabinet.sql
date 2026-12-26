-- One-time additive Cabinet schema. Apply in a transaction after setting
-- app.studio_owner locally to the verified Studio owner email with a bound
-- parameter. The owner UUID is embedded in new RLS policies; no folder or
-- client data is inserted here.
create table public.ai_studio_cabinet_folders (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete restrict,
  cabinet text not null check (btrim(cabinet) <> '' and char_length(cabinet) <= 80),
  title text not null check (btrim(title) <> '' and char_length(title) <= 160),
  summary text not null default '' check (char_length(summary) <= 500),
  unique (owner_id, cabinet, title),
  unique (id, owner_id)
);

create table public.ai_studio_cabinet_items (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete restrict,
  folder_id uuid not null,
  kind text not null check (kind in ('note','task','link')),
  title text not null check (btrim(title) <> '' and char_length(title) <= 160),
  body text not null default '' check (char_length(body) <= 10000),
  url text not null default '',
  done boolean not null default false,
  revision integer not null default 1 check (revision > 0),
  position integer not null default 100,
  created_at timestamptz not null default now(),
  constraint ai_studio_cabinet_items_folder_owner_fk
    foreign key (folder_id, owner_id)
    references public.ai_studio_cabinet_folders (id, owner_id)
    on delete restrict,
  constraint ai_studio_cabinet_items_url_kind_check check (
    (kind = 'link' and char_length(url) between 9 and 2048 and
      url ~* '^https://[^/@[:space:]]+([/?#][^[:space:]]*)?$') or
    (kind in ('note','task') and url = '')
  ),
  constraint ai_studio_cabinet_items_note_done_check check (kind <> 'note' or not done)
);

create index ai_studio_cabinet_folder_items on public.ai_studio_cabinet_items
  (folder_id, owner_id, position, created_at, id);

alter table public.ai_studio_cabinet_folders enable row level security;
alter table public.ai_studio_cabinet_items enable row level security;
revoke all on public.ai_studio_cabinet_folders from public, anon, authenticated, service_role;
revoke all on public.ai_studio_cabinet_items from public, anon, authenticated, service_role;
grant select on public.ai_studio_cabinet_folders to authenticated;
grant select on public.ai_studio_cabinet_items to authenticated;
grant insert (id, owner_id, folder_id, kind, title, body, done, revision, position)
  on public.ai_studio_cabinet_items to authenticated;
grant update (title, body, done, revision)
  on public.ai_studio_cabinet_items to authenticated;

-- Resolve the configured, confirmed super-admin once. Static owner UUID checks
-- keep every runtime read/write bound to this Studio owner even without a GUC.
do $$
declare
  owner_email text := lower(btrim(current_setting('app.studio_owner', true)));
  studio_owner_id uuid;
begin
  if owner_email is null or owner_email = '' then
    raise exception 'Set app.studio_owner locally to the verified Studio owner before applying this migration.';
  end if;
  begin
    select id into strict studio_owner_id
      from auth.users
      where lower(email) = owner_email
        and email_confirmed_at is not null
        and deleted_at is null
        and raw_app_meta_data ->> 'ai_studio_role' = 'super_admin';
  exception when no_data_found or too_many_rows then
    raise exception 'The configured Studio owner must resolve to exactly one confirmed super-admin.';
  end;

  execute format($policy$
    create policy cabinet_folders_owner_select on public.ai_studio_cabinet_folders
      for select to authenticated using (
        owner_id = (select auth.uid()) and owner_id = %L::uuid and
        (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin' and
        coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
      )$policy$, studio_owner_id);

  execute format($policy$
    create policy cabinet_items_owner_select on public.ai_studio_cabinet_items
      for select to authenticated using (
        owner_id = (select auth.uid()) and owner_id = %L::uuid and
        (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin' and
        coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
      )$policy$, studio_owner_id);

  execute format($policy$
    create policy cabinet_items_owner_insert on public.ai_studio_cabinet_items
      for insert to authenticated with check (
        owner_id = (select auth.uid()) and owner_id = %L::uuid and
        (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin' and
        coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true' and
        kind in ('note','task') and url = '' and done = false and revision = 1 and position = 100
      )$policy$, studio_owner_id);

  execute format($policy$
    create policy cabinet_items_owner_update on public.ai_studio_cabinet_items
      for update to authenticated using (
        owner_id = (select auth.uid()) and owner_id = %L::uuid and
        (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin' and
        coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true' and
        kind in ('note','task')
      ) with check (
        owner_id = (select auth.uid()) and owner_id = %L::uuid and
        (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin' and
        coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true' and
        kind in ('note','task')
      )$policy$, studio_owner_id, studio_owner_id);
end;
$$;

-- Keep immutable references and owner/folder placement fixed; enforce the
-- per-kind edit contract even for direct authenticated table requests.
create function public.ai_studio_cabinet_guard_update()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.id is distinct from old.id or
     new.owner_id is distinct from old.owner_id or
     new.folder_id is distinct from old.folder_id or
     new.kind is distinct from old.kind or
     new.url is distinct from old.url or
     new.position is distinct from old.position or
     new.created_at is distinct from old.created_at or
     new.revision <> old.revision + 1 then
    raise exception using errcode = '42501', message = 'Cabinet item update is not allowed.';
  end if;
  if old.kind = 'note' then
    if new.done is distinct from old.done then
      raise exception using errcode = '42501', message = 'Cabinet item update is not allowed.';
    end if;
  elsif old.kind = 'task' then
    if new.title is distinct from old.title or new.body is distinct from old.body then
      raise exception using errcode = '42501', message = 'Cabinet item update is not allowed.';
    end if;
  else
    raise exception using errcode = '42501', message = 'Cabinet item update is not allowed.';
  end if;
  return new;
end;
$$;
revoke all on function public.ai_studio_cabinet_guard_update() from public, anon, authenticated, service_role;
create trigger ai_studio_cabinet_guard_update
  before update on public.ai_studio_cabinet_items
  for each row execute function public.ai_studio_cabinet_guard_update();

notify pgrst, 'reload schema';
