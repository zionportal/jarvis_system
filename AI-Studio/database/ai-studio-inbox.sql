-- One-time, additive migration. Run inside a transaction with
-- app.studio_owner set locally to the verified Studio owner email.
-- An existing table or a missing/ambiguous owner aborts the transaction.
create table public.ai_studio_inbox (
  singleton boolean primary key default true check (singleton),
  owner_id uuid not null references auth.users(id) on delete cascade,
  checked bigint not null default 0,
  revision bigint not null default 0,
  box text not null default '',
  check (checked >= revision and revision >= 0),
  check ((box = '' and revision = 0) or
    (revision > 0 and octet_length(box) between 40 and 3600000))
);
alter table public.ai_studio_inbox enable row level security;
revoke all on public.ai_studio_inbox from public, anon, authenticated, service_role;
grant select on public.ai_studio_inbox to authenticated, service_role;
grant update (checked, revision, box) on public.ai_studio_inbox to service_role;
create policy studio_inbox_owner on public.ai_studio_inbox for select
  to authenticated using (
    owner_id = (select auth.uid()) and
    (select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin'
  );

insert into public.ai_studio_inbox (owner_id) values ((
  select id from auth.users
  where lower(email) = lower(current_setting('app.studio_owner'))
    and email_confirmed_at is not null and deleted_at is null
    and raw_app_meta_data ->> 'ai_studio_role' = 'super_admin'
));
notify pgrst, 'reload schema';
