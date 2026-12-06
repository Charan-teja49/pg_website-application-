import { useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';

export default function RecoveryMobile() {
  const [phone,setPhone]=useState('');
  const [code,setCode]=useState('');
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  async function submit(event:FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const number='+91'+phone;
      const result=sent ? await supabase.auth.verifyOtp({phone:number,token:code,type:'phone_change'}) :
        await supabase.auth.updateUser({phone:number});
      if(result.error) throw result.error;
      setMessage(sent?'Your recovery mobile is verified.':'Check your phone for the verification code.');
      setSent(!sent); setCode('');
    } catch { setMessage('Verification failed. Check the number or code, or contact your operator if SMS is unavailable.'); }
    finally {setBusy(false);}
  }
  if (import.meta.env.VITE_SMS_RECOVERY !== 'yes') return <p>SMS recovery is unavailable. Contact the property operator.</p>;
  return <section className="max-w-md space-y-4">
    <h1 className="text-2xl font-bold">Recovery mobile</h1>
    <p>Verify a phone you control to recover this portal login by SMS.</p>
    <form onSubmit={submit} className="grid gap-4">
      <label>Indian mobile number<input className="block w-full border rounded p-2" type="tel" autoComplete="tel-national"
        required pattern="[0-9]{10}" maxLength={10} value={phone} disabled={sent || busy} onChange={e=>setPhone(e.target.value)}/></label>
      {sent && <label>Verification code<input className="block w-full border rounded p-2" inputMode="numeric" autoComplete="one-time-code"
        required pattern="[0-9]{6,10}" value={code} onChange={e=>setCode(e.target.value)}/></label>}
      <button className="bg-teal-700 text-white rounded p-2" disabled={busy}>{sent?'Verify mobile':'Request verification code'}</button>
      {sent && <button type="button" disabled={busy} onClick={()=>{setSent(false);setCode('');}}>Change number or request again</button>}
    </form>
    <p role="status">{message}</p>
  </section>;
}
