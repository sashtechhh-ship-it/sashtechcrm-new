'use client';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';
export default function MfaPage(){
 const router=useRouter(),started=useRef(false);
 const [factor,setFactor]=useState(''),[qr,setQr]=useState(''),[secret,setSecret]=useState(''),[code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(true);
 useEffect(()=>{if(started.current)return;started.current=true;
 (async()=>{try{
 const {data:session,error:sessionError}=await supabase.auth.getSession();if(sessionError)throw sessionError;if(!session.session){router.replace('/login');return;}
 const {data:aal,error:aalError}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();if(aalError)throw aalError;if(aal.currentLevel==='aal2'){router.replace('/dashboard');return;}
 const {data:factors,error:factorError}=await supabase.auth.mfa.listFactors();if(factorError)throw factorError;
 const existing=factors.totp.find(f=>f.status==='verified');if(existing){setFactor(existing.id);return;}
 // Discard abandoned enrollments; a fresh QR is needed after reload.
 for(const f of factors.all.filter(f=>f.factor_type==='totp'&&f.status==='unverified')){const {error}=await supabase.auth.mfa.unenroll({factorId:f.id});if(error)throw error;}
 const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp',issuer:'Sash Tech Digital CRM'});if(error)throw error;
 setFactor(data.id);setQr(data.totp.qr_code.startsWith('data:')?data.totp.qr_code:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(data.totp.qr_code));setSecret(data.totp.secret);
 }catch{setError('Unable to prepare two-factor authentication. Reload to retry or contact your administrator.');}finally{setBusy(false);}})();
 },[router]);
 async function verify(e:React.FormEvent){e.preventDefault();if(busy||!factor)return;setBusy(true);setError('');try{const {error}=await supabase.auth.mfa.challengeAndVerify({factorId:factor,code});if(error){setError('Code could not be verified. Use the latest six-digit code and try again.');setCode('');return;}setSecret('');setQr('');router.replace('/dashboard');router.refresh();}catch{setError('Verification unavailable. Please try again.');}finally{setBusy(false);}}
 return <main className="flex min-h-screen items-center justify-center bg-[#7954f7] px-4 py-10"><section className="w-full max-w-md space-y-5 rounded-2xl bg-white p-8 text-slate-900"><h1 className="text-2xl font-semibold">{qr?'Set up two-factor authentication':'Two-factor authentication'}</h1><p className="text-sm text-slate-600">{qr?'In Google Authenticator or Microsoft Authenticator, add an account and scan this QR. Then enter its six-digit code to finish setup.':'Enter the six-digit code from your authenticator app to continue.'}</p>{busy&&!factor&&<p role="status">Preparing secure sign-in...</p>}{qr&&<><img src={qr} alt="Scan with your authenticator app" className="mx-auto h-56 w-56"/><details><summary>Cannot scan? Enter setup key manually</summary><p className="mt-2 break-all font-mono text-sm">{secret}</p></details></>}{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<form onSubmit={verify} className="space-y-4"><label htmlFor="mfa-code" className="block text-sm font-medium">Authenticator code</label><input id="mfa-code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))} required disabled={busy||!factor} className="w-full rounded-lg border p-3 text-center text-xl tracking-widest"/><button disabled={busy||!factor||code.length!==6} className="w-full rounded-lg bg-[#7954f7] p-3 text-white disabled:opacity-50">{busy?'Please wait...':qr?'Verify and finish setup':'Verify and sign in'}</button></form><p className="text-xs text-slate-500">Lost access to your authenticator? Contact your administrator to verify your identity and reset 2FA.</p><button className="text-sm underline" disabled={busy} onClick={async()=>{const {error}=await supabase.auth.signOut();if(error){setError('Unable to sign out. Try again.');return;}router.replace('/login');}}>Sign out</button></section></main>;
}
