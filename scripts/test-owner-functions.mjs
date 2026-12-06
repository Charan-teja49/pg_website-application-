import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import ts from 'typescript';
import vm from 'node:vm';

// Run the repository handlers against a strict in-memory service adapter.
const owner = randomUUID();
const delegated = randomUUID();
const password = randomUUID();
async function invoke(name, role, target, options = {}) {
  let handler;
  const writes = [];
  const caller = role === 'owner' ? owner : delegated;
  const admin = {
    auth: { admin: {
      async createUser() { writes.push('create'); return { error: { status: 422, message: 'User already registered' } }; },
      async updateUserById(id) { writes.push(id); return {}; }
    } },
    from(table) {
      let field;
      return {
        select() { return this; }, eq(key) { field = key; return this; },
        async maybeSingle() {
          if (table === 'installation_owner') return {data: options.unassigned ? null : { auth_user_id: owner }};
          if (table === 'students') return {data: {id: 8, building_id: 1, mobile: 'fixture'}};
          if (field === 'id') return {data: {id: 7, auth_user_id: target}};
          return {data: role === 'resident' ? null : {id: 1, role: ['staff','inactive'].includes(role) ? 'building_staff' : 'super', is_active: role !== 'inactive', assigned_building_id: 1}};
        }
      };
    }
  };
  const code = await readFile(new URL('../supabase/functions/'+name+'/index.ts', import.meta.url),'utf8');
  const js = ts.transpile(code.replace(/^import .*?;$/gm,''),{target:ts.ScriptTarget.ES2022});
  vm.runInNewContext(js,{Response,Deno:{env:{get:key=>key}},serve:fn=>handler=fn,
    createClient:(_url,key)=>key==='SUPABASE_SERVICE_ROLE_KEY' ? admin : {auth:{getUser:async()=>({data:{user:{id:caller}}})}}});
  const response = await handler(new Request('http://localhost/',{method:'POST',headers:{authorization:'fixture'},body:JSON.stringify({
    admin_id:7,new_password:password,student_id:8,initial_password:password,name:'fixture',email:'fixture@example.invalid',role:'super',password
  })}));
  return [response.status,writes];
}
for(const role of ['owner','delegated','staff','inactive','resident']) {
  assert.deepEqual(await invoke('reset-admin-password',role,owner),[403,[]]);
}
assert.deepEqual(await invoke('reset-admin-password','delegated',delegated,{unassigned:true}),[403,[]]);
assert.deepEqual(await invoke('reset-admin-password','owner',delegated),[200,[delegated]]);
assert.deepEqual(await invoke('provision-admin','delegated',owner),[409,['create']]);
assert.deepEqual(await invoke('provision-admin','delegated',owner,{unassigned:true}),[403,[]]);
assert.deepEqual(await invoke('provision-student','staff',owner),[409,['create']]);
assert.deepEqual(await invoke('provision-student','inactive',owner),[403,[]]);
console.log('PASS: Edge handler authorization and duplicate-account checks');
