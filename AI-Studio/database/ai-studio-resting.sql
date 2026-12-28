-- Optional. Apply after Cabinet, in a transaction with app.studio_owner
-- set locally from the same verified owner email. No credentials or seed rows.
-- A trusted server chooses the connector alias and projects only approved
-- plain display text. Keep provider responses and private records at source.
do $migration$
declare
  studio_owner_id uuid;
begin
  select id into strict studio_owner_id from auth.users
    where lower(email) = nullif(lower(btrim(current_setting('app.studio_owner', true))), '')
      and email_confirmed_at is not null and deleted_at is null
      and raw_app_meta_data ->> 'ai_studio_role' = 'super_admin';

  -- The entire migration is atomic. Never adopt a partial installation or
  -- rewrite an existing owner's policies when applying the same file again.
  if to_regclass('public.ai_studio_resting_sources') is not null or
     to_regclass('public.ai_studio_resting_current') is not null then
    if (select count(*) from pg_catalog.pg_class
          where oid in (to_regclass('public.ai_studio_resting_sources'),
                        to_regclass('public.ai_studio_resting_current')) and relrowsecurity) <> 2 or
       not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public'
      and tablename = 'ai_studio_resting_sources' and policyname = 'resting_sources_owner'
      and position(studio_owner_id::text in qual) > 0) or
       not exists (select 1 from pg_catalog.pg_policies where schemaname = 'public'
      and tablename = 'ai_studio_resting_current' and policyname = 'resting_current_owner') then
      raise exception 'Review the existing Resting tables or owner before applying.';
    end if;
    return;
  end if;

  create table public.ai_studio_resting_sources (
    id uuid primary key,
    owner_id uuid not null references auth.users(id) on delete restrict,
    folder_id uuid,
    foreign key (folder_id, owner_id)
      references public.ai_studio_cabinet_folders(id, owner_id) on delete cascade,
    widget_id text not null check (widget_id in (
      'events','calendar','news','weather','latest','keywords','gallery','video',
      'tasks','email','youtube','notes','comments','journal','finance','maps',
      'travel','clock','recipes','contacts','slides','stocks','upwork','etsy',
      'reminders','activity','traffic','rankings','leads','content','notifications',
      'camera','subs','scripture','train'
    )),
    connector text not null check (connector ~ '^[a-z][a-z0-9_-]{0,39}$'),
    status text not null default 'pending'
      check (status in ('pending','ready','unavailable','error','disabled')),
    checked_at timestamptz,
    check (status = 'pending' or (checked_at is not null and isfinite(checked_at)))
  );
  -- The service role bypasses RLS. Pin its insert scope to this owner too.
  execute format('alter table public.ai_studio_resting_sources
    add constraint resting_configured_owner check (owner_id = %L::uuid)', studio_owner_id);

  -- NULL means general. Pick an exact folder override first, never another
  -- folder's row. An explicit disabled override stays disabled.
  create unique index resting_general_source on public.ai_studio_resting_sources
    (owner_id, widget_id) where folder_id is null;
  create unique index resting_project_source on public.ai_studio_resting_sources
    (owner_id, folder_id, widget_id) where folder_id is not null;

  -- One current summary, no history. Publish with the same checked_at on
  -- both rows. Failed or interrupted refreshes cannot revive an older value.
  create table public.ai_studio_resting_current (
    source_id uuid primary key references public.ai_studio_resting_sources(id) on delete cascade,
    checked_at timestamptz not null,
    expires_at timestamptz not null,
    headline text not null check (char_length(headline) between 1 and 120 and btrim(headline) <> ''),
    detail text not null default '' check (char_length(detail) <= 320),
    check ((headline || ' ' || detail) !~* '[[:cntrl:]<>@]|://|www[.]|bearer[[:space:]]'),
    check (isfinite(checked_at) and isfinite(expires_at) and
      expires_at > checked_at and expires_at <= checked_at + interval '24 hours')
  );

  alter table public.ai_studio_resting_sources enable row level security;
  alter table public.ai_studio_resting_current enable row level security;
  revoke all on public.ai_studio_resting_sources, public.ai_studio_resting_current
    from public, anon, authenticated, service_role;
  grant select on public.ai_studio_resting_sources, public.ai_studio_resting_current to authenticated;
  grant select, insert on public.ai_studio_resting_sources, public.ai_studio_resting_current to service_role;
  grant update (status, checked_at) on public.ai_studio_resting_sources to service_role;
  grant update (checked_at, expires_at, headline, detail) on public.ai_studio_resting_current to service_role;

  execute format($policy$
    create policy resting_sources_owner on public.ai_studio_resting_sources
      for select to authenticated using (
        owner_id = (select auth.uid()) and owner_id = %L::uuid and
        (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin' and
        coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'
      )$policy$, studio_owner_id);

  -- Query with the verified owner's session. The source lookup also runs
  -- under its owner policy. Missing current data is never a zero reading.
  create policy resting_current_owner on public.ai_studio_resting_current
    for select to authenticated using (
      checked_at <= statement_timestamp() and expires_at > statement_timestamp()
      and exists (select 1 from public.ai_studio_resting_sources s
        where s.id = ai_studio_resting_current.source_id
          and s.status = 'ready' and s.checked_at = ai_studio_resting_current.checked_at)
    );
  notify pgrst, 'reload schema';
end;
$migration$;
