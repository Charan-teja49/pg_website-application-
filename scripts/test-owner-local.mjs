// Run only on a newly migrated, disposable local Supabase project.
// Supply its keys via the environment. The assignment intentionally survives this test.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const url = 'http://127.0.0.1:54321';
const { PG_TEST_ANON_KEY: anon, PG_TEST_SERVICE_KEY: service, PG_TEST_DATABASE_URL: database } = process.env;
if (!anon || !service || !database || process.env.PG_TEST_DISPOSABLE !== 'yes') {
  throw new Error('A disposable local stack, its test credentials and PG_TEST_DISPOSABLE=yes are required.');
}
const dbUrl = new URL(database);
assert.ok(['postgresql:', 'postgres:'].includes(dbUrl.protocol) && dbUrl.hostname === '127.0.0.1' && dbUrl.port === '54322' && !dbUrl.search);
const options = {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const root = createClient(url,service,options);
const password = randomUUID();
async function value(request) {
  const result = await request;
  assert.ok(!result.error,'Local service rejected fixture operation');
  return result.data;
}
async function login(email) {
  const client=createClient(url,anon,options);
  await value(client.auth.signInWithPassword({email,password}));
  return client;
}
async function main() {
  const {data:existing,error}=await root.auth.admin.listUsers({perPage:1});
  assert.ok(!error && existing.users.length===0,'Test requires an empty local Auth store');
  const accounts=[];
  for (const kind of ['owner','delegated','staff','inactive','resident']) {
    const email=randomUUID()+'@example.invalid';
    const {user}=await value(root.auth.admin.createUser({email,password,email_confirm:true}));
    const record=kind==='resident' ? await value(root.from('students').insert({name:'Fixture',mobile:randomUUID(),auth_user_id:user.id}).select('id').single())
      : await value(root.from('admins').insert({username:email,auth_user_id:user.id,role:['owner','delegated'].includes(kind)?'super':'building_staff',is_active:kind!=='inactive'}).select('id').single());
    accounts.push({auth:user.id,id:record.id,email,client:await login(email)});
  }
  const [owner,delegated,staff]=accounts;
  const reset=client=>client.functions.invoke('reset-admin-password',{body:{admin_id:owner.id,new_password:randomUUID()}});
  assert.equal((await reset(delegated.client)).error?.context?.status,403);
  const dbEnv={...process.env,PGHOST:'127.0.0.1',PGPORT:'54322',PGDATABASE:decodeURIComponent(dbUrl.pathname.slice(1)),PGUSER:decodeURIComponent(dbUrl.username),PGPASSWORD:decodeURIComponent(dbUrl.password)};
  assert.match(owner.auth,/^[a-f\d-]{36}$/i);
  const assignment=spawnSync('psql',['-X','-v','ON_ERROR_STOP=1'],{env:dbEnv,input:`insert into public.installation_owner(auth_user_id) values ('${owner.auth}');`,stdio:['pipe','ignore','ignore']});
  assert.equal(assignment.status,0,'Operator assignment requires local psql');
  for(const account of accounts) {
    const denied=await reset(account.client);
    assert.equal(denied.error?.context?.status,403);
    const update=await account.client.from('admins').update({is_active:false}).eq('id',owner.id).select('id');
    assert.ok(update.error || update.data?.length===0);
  }
  const duplicate=await delegated.client.functions.invoke('provision-admin',{body:{email:owner.email,password:randomUUID(),name:'Fixture',role:'super'}});
  assert.equal(duplicate.error?.context?.status,409);
  const changed=await value(delegated.client.from('admins').update({is_active:false}).eq('id',staff.id).select('id').single());
  assert.equal(changed.id,staff.id);
  const fresh=await login(owner.email);
  const profile=await value(fresh.from('admins').select('id,auth_user_id,is_active,role').eq('id',owner.id).single());
  assert.deepEqual(profile,{id:owner.id,auth_user_id:owner.auth,is_active:true,role:'super'});
  console.log('PASS: local Supabase Auth, profiles and privileged handlers');
}
main().catch(()=>{console.error('Local integration checks failed. Verify the disposable stack, deployed functions and psql.');process.exitCode=1;});
