import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

// A disposable in-memory PostgreSQL engine. The caller supplies its module path.
const { PGlite } = await import(process.argv.slice(2).find(arg=>!arg.startsWith('--')) || '@electric-sql/pglite');
const db = new PGlite();
let stage = 'platform fixtures';
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key, raw_app_meta_data jsonb, email text, email_confirmed_at timestamptz, phone text, phone_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;
    create table storage.objects(id uuid, bucket_id text);
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    alter default privileges in schema public grant all on tables to authenticated, service_role;
  `);
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const files = (await readdir(dir)).filter(f => f.endsWith('.sql')).sort();
  const ids = Array.from({length: 5}, () => randomUUID());
  async function fixtures() {
    for (const [i,id] of ids.entries()) {
      await db.query('insert into auth.users(id) values ($1)', [id]);
      if (i < 4) await db.query('insert into admins(auth_user_id, username, role, is_active) values ($1,$2,$3,$4)',
        [id, 'fixture-'+i, i < 2 ? 'super' : 'building_staff', i !== 3]);
    }
    await db.query("insert into students(auth_user_id,mobile,name) values ($1,'fictional-owner-test','Fixture')",[ids[4]]);
  }
  for (const file of files) {
    stage = file;
    if (file.startsWith('0012') && process.argv.includes('--upgrade')) await fixtures();
    const historical = process.argv.includes('--upgrade') && /^(0002|0004)_/.test(file);
    await db.exec(await readFile(new URL(historical ? '../demo/'+file : file,dir),'utf8'));
    if (file.startsWith('0012') && !process.argv.includes('--upgrade')) {
      assert.equal((await db.query('select count(*)::int n from students')).rows[0].n,0);
    }
  }
  if (!process.argv.includes('--upgrade')) await fixtures();
  async function actor(id) {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    await db.exec('set role authenticated');
  }
  stage = 'unassigned protections';
  await actor(ids[1]);
  await assert.rejects(db.query('delete from admins where auth_user_id=$1',[ids[0]]), {code:'42501'});
  await assert.rejects(db.query('insert into installation_owner(auth_user_id) values ($1)',[ids[1]]), {code:'42501'});
  await db.exec('reset role');
  await db.query('insert into installation_owner(auth_user_id) values ($1)',[ids[0]]);
  await assert.rejects(db.query('insert into installation_owner(auth_user_id) values ($1)',[ids[1]]), {code:'23505'});
  stage = 'assigned protections';
  for (const id of ids) {
    await actor(id);
    for (const sql of ['delete from admins', 'update admins set is_active=false', "update admins set role='building_staff'", 'update admins set auth_user_id=null']) {
      try {
        const result = await db.query(sql+' where auth_user_id=$1 returning id',[ids[0]]);
        assert.equal(result.rows.length,0);
      } catch (err) { assert.equal(err.code,'42501'); }
    }
  }
  await actor(ids[1]);
  assert.equal((await db.query('update admins set is_active=false where auth_user_id=$1 returning id',[ids[2]])).rows.length,1);
  await db.exec('reset role');
  const result = await db.query('select a.role,a.is_active from auth.users u join admins a on a.auth_user_id=u.id join installation_owner o on o.auth_user_id=u.id where u.id=$1',[ids[0]]);
  assert.deepEqual(result.rows,[{role:'super', is_active:true}]);
  console.log('PASS: owner database protections');
} catch (err) {
  console.error('Failed at',stage, 'code',err.code || err.name, 'message',String(err.message).split('\n')[0].slice(0,140));
  process.exitCode=1;
} finally { await db.close(); }
