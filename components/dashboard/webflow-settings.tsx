'use client';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {Card,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {ChevronRight,Webhook} from 'lucide-react';
export function WebflowSettings({siteId}:{siteId:string}){
 const [webflowSiteId,setId]=useState(''),[secret,setSecret]=useState(''),[saved,setSaved]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[url,setUrl]=useState('');
 async function request(method:string,body?:object){
  const {data:{session}}=await supabase.auth.getSession();
  const r=await fetch('/api/sites/'+siteId+'/webflow',{method,headers:{Authorization:'Bearer '+session?.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const result=await r.json();if(!r.ok)throw new Error(result.error);return result;
 }
 useEffect(()=>{setUrl(window.location.origin+'/api/webflow/'+siteId);setSaved(false);setId('');setSecret('');request('GET').then(r=>{if(r.config){setId(r.config.webflowSiteId);setSaved(true);}}).catch(e=>setMessage(e.message));},[siteId]);
 const tracking='<script defer src="'+url.split('/api/webflow/')[0]+'/crm-source.js"></script>';
 const input='mt-2 w-full rounded-lg border bg-background px-3 py-2 text-sm';
 return <Card><details className="group"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-6"><div className="flex items-center gap-3"><Webhook size={20}/><div><h3 className="text-lg font-semibold">Webflow native forms</h3><p className="mt-1 text-sm text-muted-foreground">{saved?'Webhook settings saved':'Connect Webflow form submissions to this website'}</p></div></div><ChevronRight className="h-5 w-5 transition-transform group-open:rotate-90"/></summary><CardContent className="space-y-4">
 <p className="text-sm text-muted-foreground">Create a Webflow webhook for <code>form_submission</code> using this destination. Then save its Webflow Site ID and signing secret below. The CRM API key is not needed.</p>
 <div className="flex flex-wrap gap-3"><code className="break-all rounded-lg bg-muted p-3 text-sm">{url}</code><Button variant="outline" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(url);setMessage('Webhook URL copied.');}catch{setMessage('Copy the URL above manually.');}}}>Copy webhook URL</Button></div>
 <div className="rounded-xl border p-4"><h4 className="text-sm font-medium">Capture source page URL</h4><p className="mt-2 text-xs text-muted-foreground">Add this once in Webflow Site Settings Custom Code, before the closing body tag, then publish the website. It adds the current page URL to native form submissions and embedded bookings.</p><textarea readOnly aria-label="Source URL tracking code" className={input} rows={2} value={tracking}/><Button type="button" variant="outline" className="mt-3" onClick={async()=>{try{await navigator.clipboard.writeText(tracking);setMessage('Tracking code copied. Add it to Webflow and publish.');}catch{setMessage('Copy the code above manually.');}}}>Copy tracking code</Button></div>
 <form className="grid gap-4 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();setBusy(true);setMessage('');try{await request('POST',{webflowSiteId,secret});setSaved(true);setSecret('');setMessage('Saved. Submit a test form on your published Webflow website to verify delivery.');}catch(e){setMessage(e instanceof Error?e.message:'Unable to save.');}finally{setBusy(false);}}}>
 <label className="text-sm">Webflow Site ID<input className={input} required pattern="[a-f0-9]{24}" maxLength={24} value={webflowSiteId} onChange={e=>setId(e.target.value.trim())}/></label>
 <label className="text-sm">Webhook signing secret<input className={input} type="password" autoComplete="new-password" required={!saved} maxLength={2000} value={secret} placeholder={saved?'Saved - leave blank to keep':'Secret from Webflow webhook creation'} onChange={e=>setSecret(e.target.value)}/></label>
 <div className="sm:col-span-2"><Button disabled={busy}>{busy?'Saving...':'Save Webflow settings'}</Button></div>
 </form><p className="text-xs text-muted-foreground">Every native form on this Webflow site is captured. Repeated webhook deliveries do not create duplicate leads.</p>
 {message&&<p role="status" className="text-sm">{message}</p>}
 </CardContent></details></Card>;
}
