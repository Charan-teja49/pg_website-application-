import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { supabase } from '../lib/supabase';

export default function RecoveryForm({ portal }: { portal: 'admin' | 'student' }) {
  const [contact,setContact] = useState('');
  const [token,setToken] = useState('');
  const [password,setPassword] = useState('');
  const [stage,setStage] = useState<'contact'|'verify'|'done'>('contact');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const email = portal === 'admin';
  const inputClass = 'mt-1 w-full rounded border border-gray-400 p-2';
  const submit = async (action: 'request'|'verify') => {
    setBusy(true);
    setMessage('');
    try {
      const {data,error} = await supabase.functions.invoke('recover-access',{body:{
        portal,action,contact:email?contact.trim():'+91'+contact.trim(), ...(action==='verify'?{token,password}:{})
      }});
      if(error) {
        const detail=await error.context?.json?.().catch(()=>null);
        throw new Error(detail?.error || 'Recovery service unavailable. Try again later.');
      }
      if(action==='request' && data?.accepted) {
        setStage('verify');
        setMessage('If this channel is registered and eligible, check it for a code. Allow one minute before requesting another.');
      } else if(action==='verify' && data?.changed) {
        setPassword(''); setToken(''); setStage('done');
        await supabase.auth.signOut({scope:'local'});
      } else throw new Error('Recovery could not be confirmed.');
    } catch(e) { setMessage(e instanceof Error?e.message:'Recovery unavailable'); }
    finally { setBusy(false); }
  };
  const onSubmit=(e:FormEvent)=>{e.preventDefault(); void submit(stage==='verify'?'verify':'request');};
  return <main className="min-h-screen grid place-items-center bg-[#faf6ef] p-4">
    <section className="w-full max-w-md rounded-xl bg-white p-6 shadow">
      <h1 className="text-2xl font-bold">{stage==='done'?'Password changed':'Recover your password'}</h1>
      {stage==='done' ? <p className="my-4">Sign in with your new password.</p> :
        <form onSubmit={onSubmit} className="my-4 space-y-4">
          <label className="block">{email?'Staff login email':'Verified recovery mobile (India)'}
            <input className={inputClass} type={email?'email':'tel'} autoComplete={email?'email':'tel-national'}
              pattern={email?undefined:'[0-9]{10}'} maxLength={email?254:10} required value={contact}
              disabled={stage==='verify' || busy} onChange={e=>setContact(e.target.value)}/>
          </label>
          {stage==='verify' && <>
            <label className="block">One-time code<input className={inputClass} autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,10}" required value={token} onChange={e=>setToken(e.target.value)}/></label>
            <label className="block">New password (at least 12 characters)<input className={inputClass} type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></label>
          </>}
          <button disabled={busy} className="w-full rounded bg-[#0f766e] p-3 text-white">{busy?'Please wait…':stage==='contact'?'Request code':'Change password'}</button>
          {stage==='verify' && <div className="flex flex-wrap gap-4"><button type="button" disabled={busy} onClick={()=>submit('request')}>Request another code</button>
            <button type="button" disabled={busy} onClick={()=>{setStage('contact');setMessage('');setToken('');setPassword('');}}>Change contact</button></div>}
        </form>}
      <p role="status" className="my-3 text-sm">{message}</p>
      <Link className="underline" to={'/'+portal+'/login'}>Return to sign in</Link>
    </section>
  </main>;
}
