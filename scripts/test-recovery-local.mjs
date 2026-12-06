import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';

// Requires the local CLI mail catcher and an assigned fictional owner from test:local.
const project=process.env.PG_TEST_PROJECT;
if(process.env.PG_TEST_DISPOSABLE!=='yes' || !/^pg-release-[a-z0-9-]+$/.test(project??'')) throw Error('Disposable project required');
const container='supabase_db_'+project;
const run=(args,input)=>execFileSync('docker',args,{encoding:'utf8',input,stdio:['pipe','pipe','pipe']}).trim();
assert.match(run(['port',container,'5432/tcp']),/:54322\b/);
assert.match(run(['port','supabase_kong_'+project,'8000/tcp']),/:54321\b/);
assert.match(run(['port','supabase_inbucket_'+project,'8025/tcp']),/:54324\b/);
const url='http://127.0.0.1:54321';
const mail='http://127.0.0.1:54324/api/v1';
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const client=()=>createClient(url,process.env.PG_TEST_ANON_KEY,options);
const service=createClient(url,process.env.PG_TEST_SERVICE_KEY,options);
const sql=query=>run(['exec','-i',container,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],query);
const accepted={accepted:true};
let stage='fixture';
async function main(){
 const id=sql('select auth_user_id from installation_owner');
 assert.match(id,/^[a-f0-9-]{36}$/);
 const {data:{user}}=await service.auth.admin.getUserById(id);
 const contact=user.email;
 assert.ok(contact.endsWith('.example.invalid') || contact.endsWith('@example.invalid'));
 const password=randomUUID();
 const invoke=(action,fields={})=>client().functions.invoke('recover-access',{body:{portal:'admin',contact,action,...fields}});
 stage='unknown account';
 assert.deepEqual((await invoke('request',{contact:randomUUID()+'@example.invalid'})).data,accepted);
 assert.equal((await invoke('verify',{contact:randomUUID()+'@example.invalid',token:'00000000',password})).error?.context?.status,400);
 const messages=async()=>{const r=await fetch(mail+'/search?query='+encodeURIComponent('to:'+contact));assert.ok(r.ok);return (await r.json()).messages;};
 stage='local mailbox';
 const before=(await messages()).length;
 assert.deepEqual((await invoke('request')).data,accepted);
 let list=[];
 for(let i=0;i<20;i++){list=await messages();if(list.length>before)break;await new Promise(r=>setTimeout(r,250));}
 assert.ok(list.length>before,'No local email');
 const mime=await (await fetch(mail+'/message/'+list[0].ID)).json();
 const token=mime.HTML.match(/<strong>\s*(\d{6,10})\s*<\/strong>/i)?.[1];
 assert.ok(token,'Install the recovery email template');
 stage='resend throttle';
 const sendsBefore=sql("select sends from hostel_private.recovery_limits where account_id='"+id+"'");
 await invoke('request');
 assert.equal((await messages()).length,list.length);
 assert.equal(sql("select sends from hostel_private.recovery_limits where account_id='"+id+"'"),sendsBefore);
 stage='attempt throttle';
 const wrong=token==='00000000'?'11111111':'00000000';
 for(let i=0;i<5;i++)assert.equal((await invoke('verify',{token:wrong,password})).error?.context?.status,400);
 assert.equal((await invoke('verify',{token,password})).error?.context?.status,400);
 // Rewind only this test fixture's challenge state to exercise expiry deterministically.
 sql("update hostel_private.recovery_limits set attempts=0,sent_at=now()-interval '11 minutes' where account_id='"+id+"'");
 stage='expired challenge';
 assert.equal((await invoke('verify',{token,password})).error?.context?.status,400);
 // Reopen the same local challenge inside its lifetime. Provider token remains unused.
 sql("update hostel_private.recovery_limits set sent_at=now() where account_id='"+id+"'");
 stage='verified password change';
 assert.deepEqual((await invoke('verify',{token,password})).data,{changed:true});
 assert.equal((await invoke('verify',{token,password})).error?.context?.status,400);
 assert.equal(sql("select count(*) from auth.sessions where user_id='"+id+"'"),'0');
 const signed=client();
 assert.equal((await signed.auth.signInWithPassword({email:contact,password})).data.user?.id,id);
 stage='new staff mailbox confirmation';
 const staffEmail=randomUUID()+'@example.invalid', staffPassword=randomUUID();
 const provision=await signed.functions.invoke('provision-admin',{body:{name:'Fixture administrator',role:'super',email:staffEmail,password:staffPassword}});
 assert.equal(provision.error,null);
 assert.equal(provision.data.confirmation_requested,true);
 assert.ok((await client().auth.signInWithPassword({email:staffEmail,password:staffPassword})).error);
 let inbox=[];
 for(let i=0;i<20;i++){inbox=(await (await fetch(mail+'/search?query='+encodeURIComponent('to:'+staffEmail))).json()).messages;if(inbox.length)break;await new Promise(r=>setTimeout(r,250));}
 const letter=await (await fetch(mail+'/message/'+inbox[0].ID)).json();
 const link=new URL(letter.HTML.match(/href="([^"]*\/auth\/v1\/verify[^"]+)"/i)[1].replaceAll('&amp;','&'));
 assert.ok(['127.0.0.1','localhost'].includes(link.hostname) && link.port==='54321');
 await fetch(link,{redirect:'manual'});
 assert.ok((await client().auth.signInWithPassword({email:staffEmail,password:staffPassword})).data.user);
 assert.equal((await signed.auth.signOut()).error,null);
 console.log('PASS local email OTP delivery, unknown account, wrong/expired/reused code, limits, owner recovery, global logout and new-password login');
}
main().catch(()=>{console.error('FAIL recovery check at',stage);process.exitCode=1});
