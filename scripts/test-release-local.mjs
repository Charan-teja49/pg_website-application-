// Run only on a fresh, explicitly disposable CLI stack, with migrations & functions served.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const env = process.env;
const project = env.PG_TEST_PROJECT;
if (env.PG_TEST_DISPOSABLE !== 'yes' || !/^pg-release-[a-z0-9-]+$/.test(project ?? '')) throw Error('A disposable pg-release project is required');
const container = 'supabase_db_' + project;
const port = execFileSync('docker',['port',container,'5432/tcp'],{encoding:'utf8'});
assert.match(port,/:54322\b/);
assert.match(execFileSync('docker',['port','supabase_kong_'+project,'8000/tcp'],{encoding:'utf8'}),/:54321\b/);
function sql(statement) {
  return execFileSync('docker',['exec','-i',container,'psql','-XqAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],
   {input:statement,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
}
const url='http://127.0.0.1:54321';
const client = key => createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const service=client(env.PG_TEST_SERVICE_KEY), anon=client(env.PG_TEST_ANON_KEY);
let stage='setup';
async function ok(request) {
  const {data,error}=await request;
  if(error) throw Error('Service request failed at '+stage+' ('+(error.code || error.context?.status || error.status || 'unknown')+')');
  return data;
}
async function denied(request) {
  const {data,error}=await request;
  assert.ok(error || (Array.isArray(data) && data.length===0),'Expected access restriction');
}
const password=randomUUID();
async function identity(_value,index) {
 const email=index===0?'owner@demo.example.invalid':randomUUID()+'@example.invalid';
 const {user}=await ok(service.auth.admin.createUser({email,password,email_confirm:true}));
 const session=client(env.PG_TEST_ANON_KEY);
 await ok(session.auth.signInWithPassword({email,password}));
 return {id:user.id,email,session};
}
async function insert(table,row) {return ok(service.from(table).insert(row).select().single());}
async function main() {
 assert.equal(sql('select count(*) from public.installation_owner'), '0', 'An unassigned disposable installation is required');
 let buildings=await ok(service.from('buildings').select('id').order('id').limit(2));
 if(!buildings.length) buildings=await ok(service.from('buildings').insert(['east','west'].map((v,i)=>({code:['stanza','villas'][i],name:v,short_name:v,yearly_fee:1000}))).select('id'));
 const [a,b]=buildings.map(r=>r.id);
 const people=await Promise.all(Array.from({length:7},identity));
 const [owner,delegated,staff1,staff2,inactive,r1,r2]=people;
 for(const [i,p] of people.slice(0,5).entries()) p.row=await insert('admins',{
   username:p.email,auth_user_id:p.id,role:i<2?'super':'building_staff',is_active:i!==4,assigned_building_id:i<2?null:i===3?b:a});
 stage='owner assignment';
 const reset=()=>delegated.session.functions.invoke('reset-admin-password',{body:{admin_id:owner.row.id,new_password:randomUUID()}});
 assert.equal((await reset()).error?.context?.status,403);
 assert.match(owner.id,/^[a-f0-9-]{36}$/);
 sql("insert into public.installation_owner(auth_user_id) values ('"+owner.id+"')");
 assert.equal((await reset()).error?.context?.status,403);
 await denied(delegated.session.from('admins').delete().eq('id',owner.row.id).select('id'));
 await ok(delegated.session.from('admins').update({is_active:false}).eq('id',inactive.row.id).select().single());
 const fresh=client(env.PG_TEST_ANON_KEY);
 await ok(fresh.auth.signInWithPassword({email:owner.email,password}));
 const profile=await ok(fresh.from('admins').select().eq('id',owner.row.id).single());
 assert.ok(profile.role==='super' && profile.is_active && profile.auth_user_id===owner.id);
 console.log('PASS owner assignment, protected Auth and delegated staff management');

 stage='section scope';
 for(const [p,section] of [[r1,a],[r2,b]]) p.row=await insert('students',{name:'Fixture',auth_user_id:p.id,mobile:randomUUID(),building_id:section});
 await denied(staff2.session.from('students').select().eq('id',r1.row.id));
 await denied(r2.session.from('students').select().eq('id',r1.row.id));
 await denied(inactive.session.from('students').select().eq('id',r1.row.id));
 await ok(staff1.session.from('students').select().eq('id',r1.row.id).single());
 const visitor={student_id:r1.row.id,building_id:a,visitor_name:'Fixture visitor'};
 await denied(r1.session.from('visitors').insert({...visitor,status:'Approved'}));
 const v=await ok(r1.session.from('visitors').insert(visitor).select().single());
 await ok(staff1.session.from('visitors').update({status:'Approved'}).eq('id',v.id).select().single());
 const withdraw=await ok(r1.session.from('visitors').insert(visitor).select().single());
 await ok(r1.session.from('visitors').delete().eq('id',withdraw.id).select().single());
 const room={student_id:r1.row.id,reason:'Fixture'};
 await denied(r1.session.from('room_change_requests').insert({...room,status:'Approved'}));
 await ok(r1.session.from('room_change_requests').insert(room).select().single());
 await ok(r1.session.from('complaints').insert({student_id:r1.row.id,building_id:a,category:'Others',description:'Fixture'}).select().single());
 stage='resident onboarding';
 const mobile='9'+String(Math.floor(Math.random()*1e9)).padStart(9,'0');
 const admission={name:'Fixture',building_id:a,mobile,status:'active'};
 await denied(staff1.session.rpc('admit_resident',{p_profile:admission,p_bed:-999}));
 const pending=await ok(staff1.session.rpc('admit_resident',{p_profile:admission,p_bed:null}).single());
 const onboard=c=>c.functions.invoke('provision-student',{body:{student_id:pending.id,initial_password:password}});
 await denied(onboard(staff2.session)); await ok(onboard(staff1.session)); await ok(onboard(staff1.session));
 await ok(client(env.PG_TEST_ANON_KEY).auth.signInWithPassword({email:mobile+'@pg.local',password}));
 console.log('PASS two-building scope, approvals, admission and resident sign-in');

 stage='payments';
 await insert('fee_structures',{student_id:r1.row.id,yearly_fee:1000,total_payable:1000,balance_amount:1000});
 const pay=(c,ref,amount,extra={})=>c.rpc('record_rent',{p_student:r1.row.id,p_ref:ref,p_amount:amount,p_mode:'Cash',p_method:null,p_date:'2026-01-01',p_note:null,...extra}).single();
 const ref=randomUUID();
 const first=await ok(pay(staff1.session,ref,120.25));
 assert.equal((await ok(pay(staff1.session,ref,120.25))).id,first.id);
 await Promise.all([ok(pay(staff1.session,randomUUID(),60)),ok(pay(delegated.session,randomUUID(),90))]);
 await denied(pay(staff2.session,randomUUID(),1)); await denied(pay(staff1.session,randomUUID(),0.001));
 await ok(pay(delegated.session,randomUUID(),-90,{p_reverses:(await ok(service.from('payments').select('id').eq('student_id',r1.row.id).eq('amount',90).single())).id,p_note:'Fixture correction'}));
 const fee=await ok(r1.session.from('fee_structures').select().eq('student_id',r1.row.id).single());
 assert.equal(fee.total_paid,180.25);assert.equal(fee.balance_amount,819.75);
 assert.equal((await ok(service.from('payments').select('id').eq('student_id',r1.row.id))).length,4);
 console.log('PASS duplicate and concurrent receipts, reversal, invalid amount and reconciled balance');

 stage='bed assignments';
 const unit=await insert('units',{building_id:a,type:'room',label:randomUUID()});
 const bed=await insert('beds',{unit_id:unit.id,label:'Fixture'});
 const place=(c,s,dest,expected,status)=>c.rpc('place_resident',{p_student:s,p_bed:dest,p_expected:expected,p_status:status??null});
 const race=await Promise.all([place(staff1.session,r1.row.id,bed.id,null),place(delegated.session,pending.id,bed.id,null)]);
 assert.equal(race.filter(r=>!r.error).length,1);
 const winner=race[0].error?pending.id:r1.row.id;
 await denied(place(staff1.session,winner,-999,bed.id));
 const state=()=>ok(anon.from('public_room_availability').select().eq('id',unit.id).single());
 assert.equal((await state()).occupied_count,1);
 await ok(place(staff1.session,winner,null,bed.id,'inactive'));
 assert.equal((await state()).occupied_count,0);
 assert.ok(!('notes' in await state()));
 await denied(anon.from('units').select().eq('id',unit.id));
 console.log('PASS contested bed, failed transfer, move-out and public vacancy');

 stage='documents';
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9YsRZ5kAAAAASUVORK5CYII=','base64');
 const doc=(c,action,body={})=>c.functions.invoke('resident-document?student='+r1.row.id+'&action='+action,{body});
 await ok(doc(staff1.session,'upload',new Blob([bytes],{type:'image/png'})));
 await denied(doc(staff2.session,'view')); await denied(doc(anon,'view'));
 const object=(await ok(service.from('students').select('aadhaar_image_url').eq('id',r1.row.id).single())).aadhaar_image_url;
 const signed=(await ok(doc(staff1.session,'view'))).url;
 const safe=new URL(signed);assert.ok(['127.0.0.1','localhost','kong'].includes(safe.hostname));
 const localSigned=url+safe.pathname+safe.search;
 assert.equal((await fetch(url+'/storage/v1/object/public/aadhaar/'+object)).ok,false);
 assert.deepEqual(Buffer.from(await (await fetch(localSigned)).arrayBuffer()),bytes);
 // Restore copied object bytes through the Storage API to a new private test bucket.
 const backup=await ok(service.storage.from('aadhaar').download(object));
 const restoreBucket='restore-'+randomUUID();
 await ok(service.storage.createBucket(restoreBucket,{public:false}));
 await ok(service.storage.from(restoreBucket).upload(object,backup,{contentType:'image/png'}));
 const restored=await ok(service.storage.from(restoreBucket).download(object));
 assert.deepEqual(Buffer.from(await restored.arrayBuffer()),bytes);
 console.log('PASS private file, authorized view, cross-building denial and byte-for-byte Storage restore');
 stage='signed link expiry';
 await new Promise(resolve=>setTimeout(resolve,65000));
 assert.equal((await fetch(localSigned)).ok,false);
 await ok(doc(staff1.session,'remove'));
 console.log('PASS expired document link and document removal');
}
main().catch(e=>{console.error('FAIL',stage,e.name,String(e.message).startsWith('Service request failed')?e.message:'assertion or local dependency failed');process.exitCode=1});
