'use client';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {Button} from '@/components/ui/button';
import {Send,Link2} from 'lucide-react';
export function MeetingLinkSender({leadId}:{leadId:string}){
 const [url,setUrl]=useState(''),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function request(method:string,body?:object){
  const {data:{session}}=await supabase.auth.getSession();
  if(!session)throw new Error('Please sign in again.');
  const r=await fetch('/api/leads/'+leadId+'/meeting-link',{method,cache:'no-store',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const data=await r.json();if(!r.ok)throw new Error(data.error||'Unable to send meeting link.');return data;
 }
 useEffect(()=>{let active=true;request('GET').then(data=>{if(!active)return;setReady(true);setUrl(data.meetUrl||'');if(data.status==='sent')setMessage('Meeting link emailed to the customer and website receiving address.');if(data.status==='partial'||data.status==='failed')setMessage('Previous delivery was incomplete. Send again to retry missing emails.');}).catch(e=>{if(active)setMessage(e.message);});return()=>{active=false;};},[leadId]);
 return <div className="mt-5 rounded-xl border bg-white p-4 dark:bg-zinc-950"><h4 className="flex items-center gap-2 text-sm font-medium"><Link2 size={16}/>Send meeting link</h4><p className="mt-2 text-xs text-muted-foreground">Paste the meeting link to email it to this booking&apos;s customer and the website receiving address.</p>
 <form className="mt-3 flex flex-wrap gap-3" onSubmit={async e=>{e.preventDefault();setBusy(true);setMessage('');try{const data=await request('POST',{meetingLink:url});setMessage(data.alreadySent?'This link has already been emailed to both recipients.':'Meeting link emailed to the customer and website receiving address.');}catch(e){setMessage(e instanceof Error?e.message:'Unable to send.');}finally{setBusy(false);}}}>
 <input aria-label="Meeting link" type="url" required maxLength={2000} pattern="https://.*" placeholder="https://meet.google.com/..." value={url} onChange={e=>setUrl(e.target.value)} disabled={busy||!ready} className="min-w-[200px] flex-1 rounded-lg border bg-background px-3 py-2 text-sm"/>
 <Button disabled={busy||!ready} type="submit"><Send size={14} className="mr-2"/>{busy?'Sending...':'Send meeting link'}</Button>
 </form>{message&&<p role="status" className="mt-3 text-sm">{message}</p>}</div>;
}
