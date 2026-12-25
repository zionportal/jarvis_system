-- TEMPLATE ONLY: Review and replace REPLACE_WITH_OWNER_EMAIL before use.
-- Applying this script replaces the named policies; do not run blindly on an existing database.
-- AI Studio Vibe conversation storage. Apply to the intended AI Studio Supabase project only.
create table if not exists public.ai_studio_vibe_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null check (length(content) between 1 and 5000),
  created_at timestamptz not null default now()
);
alter table public.ai_studio_vibe_messages enable row level security;
revoke all on public.ai_studio_vibe_messages from public, anon;
grant select, insert on public.ai_studio_vibe_messages to authenticated;
grant usage, select on sequence public.ai_studio_vibe_messages_id_seq to authenticated;
drop policy if exists vibe_owner_select on public.ai_studio_vibe_messages;
create policy vibe_owner_select on public.ai_studio_vibe_messages for select to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt()->>'email') = 'REPLACE_WITH_OWNER_EMAIL' and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
drop policy if exists vibe_owner_insert on public.ai_studio_vibe_messages;
create policy vibe_owner_insert on public.ai_studio_vibe_messages for insert to authenticated
  with check ((select auth.uid()) = user_id and (select auth.jwt()->>'email') = 'REPLACE_WITH_OWNER_EMAIL' and coalesce((select auth.jwt()->>'is_anonymous'),'false') <> 'true');
