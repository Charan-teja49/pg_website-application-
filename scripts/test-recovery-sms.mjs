// Exercise the actual handler with an in-memory SMS provider. No messages leave the process.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID,randomInt} from 'node:crypto';
import vm from 'node:vm';
import ts from 'typescript';

const source=await readFile(new URL('../supabase/functions/recover-access/index.ts',import.meta.url),'utf8');
const js=ts.transpile(source.replace(/^import .*;$/gm,''),{target:ts.ScriptTarget.ES2022});
const account=randomUUID(),password=randomUUID(),token=String(randomInt(10000000,100000000));
const contact='+919000000001';
let eligible=true,consumed=false,updated=false,ended=false,requested=0,handler;
const auth={
 async signInWithOtp({phone,options}) {
  assert.equal(phone,contact);assert.equal(options.shouldCreateUser,false);requested++;return {};
 },
 async verifyOtp(input) {
  if(input.phone!==contact || input.type!=='sms' || input.token!==token || consumed) return {error:true};
  consumed=true;return {data:{user:{id:account},session:{}}};
 },
 async updateUser(value){assert.ok(consumed && value.password===password);updated=true;return {};},
 async signOut({scope}){assert.equal(scope,'global');ended=true;return {};}
};
vm.runInNewContext(js,{Response,console,Deno:{serve:fn=>handler=fn,env:{get:k=>k==='PG_RECOVERY_SMS'?'yes':k}},
 createClient:(_url,key)=>key==='SUPABASE_SERVICE_ROLE_KEY'?{rpc:async(_name,args)=>({data:eligible && args.p_contact===contact?account:null})}:{auth}});
async function invoke(action,code){
 return handler(new Request('http://localhost/',{method:'POST',body:JSON.stringify({portal:'student',contact,action,token:code,password})}));
}
eligible=false;
assert.equal((await invoke('request')).status,202);assert.equal(requested,0);
assert.equal((await invoke('verify',token)).status,400);
eligible=true;
assert.equal((await invoke('request')).status,202);assert.equal(requested,1);
assert.equal((await invoke('verify','00000000')).status,400);assert.equal(updated,false);
assert.equal((await invoke('verify',token)).status,200);assert.ok(updated && ended);
assert.equal((await invoke('verify',token)).status,400);
console.log('PASS SMS recovery handler with isolated provider adapter');
