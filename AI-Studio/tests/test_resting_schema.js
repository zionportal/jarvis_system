'use strict';
// Static migration contract only. See verify_resting_postgres.cjs for the in-memory PostgreSQL exercise.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const {boxes} = require(path.join(root, 'resting-layout.js'));
const sql = fs.readFileSync(path.join(root, 'database/ai-studio-resting.sql'), 'utf8')
  .replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const allowed = sql.match(/widget_id in \(([^)]+)\)/)[1].split(',').map(s => s.trim());
assert.deepEqual(allowed.sort(), Object.keys(boxes).map(key => "'" + key + "'").sort());
assert.equal(allowed.length, 35);
assert.doesNotMatch(sql, /\b(?:drop|truncate|jsonb?|security definer|insert into|delete from)\b/);
assert.equal(sql.match(/\bcreate table\b/g).length, 2);
assert.equal(sql.match(/\bcreate policy\b/g).length, 2);
for (const table of ['sources','current']) {
  const name = 'public.ai_studio_resting_' + table;
  assert.ok(sql.includes("to_regclass('" + name + "') is not null"));
  assert.ok(sql.includes('alter table ' + name + ' enable row level security'));
  assert.ok(sql.includes('create policy resting_' + table + '_owner on ' + name + ' for select to authenticated'));
}
assert.ok(sql.indexOf('return;') > 0 && sql.indexOf('return;') < sql.indexOf('create table'));
assert.match(sql, /revoke all on public\.ai_studio_resting_sources, public\.ai_studio_resting_current from public, anon, authenticated, service_role/);
const tables = 'public.ai_studio_resting_sources, public.ai_studio_resting_current';
assert.deepEqual(sql.match(/\bgrant [^;]+;/g), [
  'grant select on ' + tables + ' to authenticated;',
  'grant select, insert on ' + tables + ' to service_role;',
  'grant update (status, checked_at) on public.ai_studio_resting_sources to service_role;',
  'grant update (checked_at, expires_at, headline, detail) on public.ai_studio_resting_current to service_role;'
]);
for (const clause of [
  'select id into strict studio_owner_id from auth.users', "current_setting('app.studio_owner', true)",
  'email_confirmed_at is not null and deleted_at is null', "raw_app_meta_data ->> 'ai_studio_role' = 'super_admin'",
  'resting_configured_owner check (owner_id = %l::uuid)', 'owner_id = (select auth.uid()) and owner_id = %l::uuid',
  "(select auth.jwt()) -> 'app_metadata' ->> 'ai_studio_role' = 'super_admin'",
  "coalesce((select auth.jwt()) ->> 'is_anonymous', 'false') <> 'true'",
  'foreign key (folder_id, owner_id) references public.ai_studio_cabinet_folders(id, owner_id)',
  '(owner_id, widget_id) where folder_id is null', '(owner_id, folder_id, widget_id) where folder_id is not null',
  'source_id uuid primary key references public.ai_studio_resting_sources(id) on delete cascade',
  'char_length(headline) between 1 and 120', 'char_length(detail) <= 320', '[[:cntrl:]<>@]',
  "expires_at > checked_at and expires_at <= checked_at + interval '24 hours'",
  'checked_at <= statement_timestamp() and expires_at > statement_timestamp()',
  'exists (select 1 from public.ai_studio_resting_sources s where s.id = ai_studio_resting_current.source_id',
  "s.status = 'ready' and s.checked_at = ai_studio_resting_current.checked_at"
]) assert.ok(sql.includes(clause), clause);

console.log('Static Resting SQL checks passed for 35 widgets, owner, scope, grants and freshness.');
