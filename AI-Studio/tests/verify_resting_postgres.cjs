// Optional offline exercise. Resolve @electric-sql/pglite from a test-only
// directory. No URLs, credentials or cloud database clients are accepted.
'use strict';
const {PGlite}=require('@electric-sql/pglite');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');

async function check(db) {
  const migration=name=>readFileSync(join(__dirname,'..','database','ai-studio-'+name+'.sql'),'utf8');
  const resting=migration('resting'), owner=randomUUID(), stranger=randomUUID(), folder=randomUUID();
  const general=randomUUID(), override=randomUUID(), other=randomUUID();
  const sql=q=>db.exec(q);
  const scalar=async q=>(await db.query(q)).rows[0].n;
  const blocked=(q,code)=>assert.rejects(sql(q),error=>error.code===code);
  await sql(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('spec.uid',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$
      select current_setting('spec.claims',true)::jsonb $$;
    create table auth.users(id uuid primary key, email text unique, email_confirmed_at timestamptz,
      deleted_at timestamptz, raw_app_meta_data jsonb);
    insert into auth.users values
      ('${owner}','test-owner',now(),null,'{"ai_studio_role":"super_admin"}'),
      ('${stranger}','other',now(),null,'{"ai_studio_role":"super_admin"}');
    set app.studio_owner = 'test-owner';
  `);
  await sql(migration('cabinet'));
  await sql(resting);
  await sql(resting);
  await sql('alter table ai_studio_resting_current disable row level security');
  await blocked(resting,'P0001');
  await sql('alter table ai_studio_resting_current enable row level security');
  await sql(`set app.studio_owner='other'`);
  await blocked(resting,'P0001');
  await sql(`
    set app.studio_owner='test-owner';
    insert into ai_studio_cabinet_folders(id,owner_id,cabinet,title) values
      ('${folder}','${owner}','Demo','Site'),('${other}','${stranger}','Demo','Other');
    set role service_role;
  `);
  const add=(id,ownerId,scope)=>`insert into ai_studio_resting_sources
    (id,owner_id,folder_id,widget_id,connector,status,checked_at)
    values ('${id}','${ownerId}',${scope? "'"+scope+"'" : 'null'},'events','agenda','ready',now()-interval '1 minute')`;
  await sql(add(general,owner));
  await sql(add(override,owner,folder));
  await blocked(add(randomUUID(),owner),'23505');
  await blocked(add(randomUUID(),owner,folder),'23505');
  await blocked(add(randomUUID(),stranger,other),'23514');
  await blocked(add(randomUUID(),owner,other),'23503');
  const publish=(id,headline,expiry)=>`insert into ai_studio_resting_current
     select id,checked_at,checked_at+interval '${expiry}','${headline}',''
     from ai_studio_resting_sources where id='${id}'`;
  await blocked(publish(general,'<bad>','1 hour'),'23514');
  await blocked(publish(general,'Delayed','25 hours'),'23514');
  await sql(publish(general,'One event','1 hour'));
  await sql(publish(override,'Expired','5 seconds'));
  await blocked(`update ai_studio_resting_sources set connector='other'`,'42501');
  await sql('reset role; set role anon');
  const count='select count(*)::int as n from ai_studio_resting_current';
  const sources='select count(*)::int as n from ai_studio_resting_sources';
  await blocked(count,'42501');
  await blocked(sources,'42501');
  await sql('reset role; set role authenticated');
  const session=async(uid,role,anonymous=false)=>{
    const claims={app_metadata:{ai_studio_role:role},is_anonymous:anonymous};
    await db.query("select set_config('spec.uid',$1,false),set_config('spec.claims',$2,false)",[uid,JSON.stringify(claims)]);
  };
  for(const args of [[stranger,'super_admin'],[owner,'member'],[owner,'super_admin',true]]){
    await session(...args);
    assert.equal(await scalar(sources),0);
    assert.equal(await scalar(count),0);
  }
  await session(owner,'super_admin');
  assert.equal(await scalar(sources),2);
  assert.equal(await scalar(count),1);
  assert.equal(await scalar("select headline as n from ai_studio_resting_current"),'One event');
  await blocked("update ai_studio_resting_sources set status='error'",'42501');
  await blocked("delete from ai_studio_resting_current",'42501');
  for(const condition of ["status='disabled'","status='error'","status='ready',checked_at=now()"]){
    await sql(`reset role; set role service_role;
      update ai_studio_resting_sources set ${condition} where id='${general}';
      reset role; set role authenticated;`);
    assert.equal(await scalar(count),0);
  }
  console.log('Isolated Postgres passed Cabinet, repeat apply, project isolation, grants, role and owner checks, invalid data, stale and expired rows.');
}
(async()=>{
  const db=new PGlite();
  try{await check(db);}finally{await db.close();}
})().catch(error=>{console.error(error.code,error.message);process.exitCode=1;});
