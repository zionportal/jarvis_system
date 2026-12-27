-- Apply once after Cabinet and campaigns, in a short transaction. Adding the
-- columns before their defaults keeps all historical saves undated. Never
-- backfill a guessed edit time or change existing rows or access policies.
alter table public.ai_studio_campaigns add column saved_at timestamptz;
alter table public.ai_studio_campaigns alter column saved_at set default statement_timestamp();
alter table public.ai_studio_cabinet_items add column saved_at timestamptz;
alter table public.ai_studio_cabinet_items alter column saved_at set default statement_timestamp();

-- The existing column-level insert/update grants do not include saved_at.
create function public.ai_studio_stamp_save() returns trigger language plpgsql
set search_path = pg_catalog as $$
begin
  new.saved_at := statement_timestamp();
  return new;
end $$;
revoke all on function public.ai_studio_stamp_save() from public, anon, authenticated, service_role;
create trigger ai_studio_stamp_save before update on public.ai_studio_campaigns
  for each row execute function public.ai_studio_stamp_save();
create trigger ai_studio_stamp_save before update on public.ai_studio_cabinet_items
  for each row execute function public.ai_studio_stamp_save();
notify pgrst, 'reload schema';
