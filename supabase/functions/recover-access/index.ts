import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Cache-Control': 'no-store',
};
const reply = (status: number, body: object) => Response.json(body, {status,headers});
const invalid = () => reply(400,{error:'Code invalid or expired. Request a new code after the resend interval.'});

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null,{headers});
  if (req.method !== 'POST') return reply(405,{error:'Use POST'});
  try {
    const {portal,contact,action,token,password} = await req.json();
    if (!['admin','student'].includes(portal) || !['request','verify'].includes(action) ||
      typeof contact !== 'string' || contact.length>254) return reply(400,{error:'Invalid recovery request'});
    const email = portal==='admin';
    if (Deno.env.get(email?'PG_RECOVERY_EMAIL':'PG_RECOVERY_SMS')!=='yes') {
      return reply(503,{error:'This recovery channel is unavailable. Contact the property operator.'});
    }
    const address = contact.trim().toLowerCase();
    if (!(email ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address) : /^\+91[0-9]{10}$/.test(address))) {
      return reply(400,{error:'Enter a valid registered recovery channel'});
    }
    if (action==='verify' && (typeof password!=='string' || password.length<12 || password.length>128 ||
      typeof token!=='string' || !/^\d{6,10}$/.test(token))) return invalid();
    const url=Deno.env.get('SUPABASE_URL')!;
    const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
    const service=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,options);
    const auth=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,options).auth;
    const {data:target,error}=await service.rpc('recovery_gate',{p_portal:portal,p_contact:address,p_action:action});
    if(error) return reply(503,{error:'Recovery unavailable. Try again later.'});
    if(action==='request') {
      if(target) {
        const result=email ? await auth.resetPasswordForEmail(address) :
          await auth.signInWithOtp({phone:address,options:{shouldCreateUser:false}});
        if(result.error) console.warn('Recovery delivery request failed',result.error.status);
      }
      return reply(202,{accepted:true});
    }
    if(!target) return invalid();
    const verified=await auth.verifyOtp(email?{email:address,token,type:'recovery'}:{phone:address,token,type:'sms'});
    if(verified.error || verified.data.user?.id!==target || !verified.data.session) return invalid();
    // Use the session that proved control of the channel. Never accept an actor
    // ID or update a password with Auth Admin privileges.
    const changed=await auth.updateUser({password,data:{must_change_password:false}});
    const ended=await auth.signOut({scope:'global'});
    if(changed.error) return reply(400,{error:'Password was rejected. Request another code and choose a different password.'});
    if(ended.error) return reply(503,{error:'Password changed. Session cleanup needs operator review.'});
    return reply(200,{changed:true});
  } catch { return reply(503,{error:'Recovery unavailable. Try again later.'}); }
});
