-- One-time additive schema. Set app.studio_owner locally to the verified owner
-- email with a bound parameter in the transaction before applying.
create table public.ai_studio_campaigns (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete restrict,
  folder_id uuid not null,
  title text not null check (btrim(title) <> '' and char_length(title) <= 160),
  revision integer not null check (revision > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object' and
    data ?& array['market','keywords'] and jsonb_typeof(data->'market') = 'string' and
    jsonb_typeof(data->'keywords') = 'array' and octet_length(data::text) <= 262144),
  unique (folder_id, title),
  foreign key (folder_id, owner_id) references public.ai_studio_cabinet_folders(id, owner_id) on delete restrict
);
create index ai_studio_campaigns_folder on public.ai_studio_campaigns(folder_id, owner_id, title, id);
alter table public.ai_studio_campaigns enable row level security;
revoke all on public.ai_studio_campaigns from public, anon, authenticated, service_role;
grant select on public.ai_studio_campaigns to authenticated;
grant insert (id, owner_id, folder_id, title, revision, data) on public.ai_studio_campaigns to authenticated;
grant update (revision, data) on public.ai_studio_campaigns to authenticated;

do $$
declare
  owner_email text := lower(btrim(current_setting('app.studio_owner', true)));
  studio_owner_id uuid;
begin
  if owner_email is null or owner_email = '' then
    raise exception 'Set app.studio_owner locally to the verified Studio owner.';
  end if;
  begin
    select id into strict studio_owner_id from auth.users where lower(email)=owner_email
      and email_confirmed_at is not null and deleted_at is null
      and raw_app_meta_data ->> 'ai_studio_role' = 'super_admin';
  exception when no_data_found or too_many_rows then
    raise exception 'The configured Studio owner must resolve to exactly one confirmed super-admin.';
  end;
  execute format($policy$create policy campaigns_owner_select on public.ai_studio_campaigns
    for select to authenticated using (owner_id = (select auth.uid()) and owner_id = %L::uuid and
      (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin' and
      coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true')$policy$,studio_owner_id);
  execute format($policy$create policy campaigns_owner_insert on public.ai_studio_campaigns
    for insert to authenticated with check (owner_id = (select auth.uid()) and owner_id = %L::uuid and
      (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin' and
      coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true' and revision = 1)$policy$,studio_owner_id);
  execute format($policy$create policy campaigns_owner_update on public.ai_studio_campaigns
    for update to authenticated using (owner_id = (select auth.uid()) and owner_id = %L::uuid and
      (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin' and
      coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true')
    with check (owner_id = (select auth.uid()) and owner_id = %L::uuid and
      (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin' and
      coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true')$policy$,studio_owner_id,studio_owner_id);
end $$;

create function public.ai_studio_campaign_guard_update() returns trigger language plpgsql
set search_path = pg_catalog as $$
begin
  if new.id is distinct from old.id or new.owner_id is distinct from old.owner_id or
     new.folder_id is distinct from old.folder_id or new.title is distinct from old.title or
     new.revision <> old.revision + 1 then
    raise exception using errcode = '42501', message = 'Campaign update is not allowed.';
  end if;
  return new;
end $$;
revoke all on function public.ai_studio_campaign_guard_update() from public, anon, authenticated, service_role;
create trigger ai_studio_campaign_guard before update on public.ai_studio_campaigns
  for each row execute function public.ai_studio_campaign_guard_update();

notify pgrst, 'reload schema';
