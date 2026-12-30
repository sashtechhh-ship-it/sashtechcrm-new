'use client';
import {can,toProfile,PROFILE_FIELDS} from '@/lib/permissions';
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';
import {Card,CardHeader,CardTitle,CardContent} from '@/components/ui/card';
import {Button} from '@/components/ui/button';
import {ChevronRight, Mail} from 'lucide-react';
const empty={host:'',port:465,user:'',password:'',recipient:'',senderName:'',primaryColor:'#7C3AED',footerColor:'#0A0A0A',logoUrl:'',logoData:'',passwordConfigured:false};
export function SiteEmailSettings({siteId}:{siteId:string}){
 const [logoLoading,setLogoLoading]=useState(false);
 const [config,setConfig]=useState(empty);const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const [admin,setAdmin]=useState(false);
 async function request(method:string,body?:object){
  const {data:{session}}=await supabase.auth.getSession();
  const r=await fetch('/api/sites/'+siteId+'/smtp',{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+session?.access_token},...(body?{body:JSON.stringify(body)}:{})});
  const result=await r.json();if(!r.ok)throw new Error(result.error);return result;
 }
 useEffect(()=>{(async()=>{const {data:{user}}=await supabase.auth.getUser();if(!user)return;
  const {data:profile}=await supabase.from('profiles').select(PROFILE_FIELDS).eq('id',user.id).maybeSingle();if(!can(toProfile(profile),'websites','manage'))return;setAdmin(true);
  try{const result=await request('GET');if(result.config)setConfig({...empty,...result.config});}catch(e){setMessage(e instanceof Error?e.message:'Unable to load.');}
 })();},[siteId]);
 if(!admin)return null;
 const input='mt-2 w-full rounded-lg border bg-background px-3 py-2 text-sm';
 return <Card><details className="group"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-6"><div className="flex items-center gap-3"><span className="rounded-xl bg-slate-100 p-3 dark:bg-zinc-800"><Mail size={18}/></span><div><h3 className="text-lg font-semibold">Website email integration</h3><p className="mt-1 text-sm text-muted-foreground">{config.passwordConfigured?'SMTP configured · '+config.recipient:'Configure SMTP and email branding'}</p></div></div><ChevronRight className="h-5 w-5 shrink-0 transition-transform group-open:rotate-90"/></summary><CardContent><form className="grid gap-4 sm:grid-cols-2" onSubmit={async e=>{e.preventDefault();setBusy(true);setMessage('');try{await request('POST',config);setConfig({...config,password:'',passwordConfigured:true});setMessage('Saved. Send a test email to verify delivery.');}catch(e){setMessage(e instanceof Error?e.message:'Unable to save.');}finally{setBusy(false);}}}>
 <label className="text-sm">SMTP host<input className={input} value={config.host} required onChange={e=>setConfig({...config,host:e.target.value})} placeholder="mail.yourdomain.com"/></label>
 <label className="text-sm">Port<select className={input} value={config.port} onChange={e=>setConfig({...config,port:Number(e.target.value)})}><option value={465}>465 — SSL</option><option value={587}>587 — STARTTLS</option></select></label>
 <label className="text-sm">Sender email / SMTP username<input className={input} type="email" required value={config.user} onChange={e=>setConfig({...config,user:e.target.value})}/></label>
 <label className="text-sm">SMTP password<input className={input} type="password" autoComplete="new-password" required={!config.passwordConfigured} value={config.password} placeholder={config.passwordConfigured?'Saved — leave blank to keep':'Email account password'} onChange={e=>setConfig({...config,password:e.target.value})}/></label>
 <label className="text-sm">Receiving email<input className={input} type="email" required value={config.recipient} onChange={e=>setConfig({...config,recipient:e.target.value})}/></label>
 <label className="text-sm">Sender name<input className={input} maxLength={120} value={config.senderName} onChange={e=>setConfig({...config,senderName:e.target.value})}/></label>
 <fieldset className="rounded-xl border p-4 sm:col-span-2"><legend className="px-2 text-sm font-medium">Email template theme</legend><div className="grid gap-4 sm:grid-cols-2">
 <label className="text-sm">Accent color<input type="color" className="mt-2 h-10 w-full rounded border bg-background" value={config.primaryColor} onChange={e=>setConfig({...config,primaryColor:e.target.value})}/><span className="text-xs text-muted-foreground">{config.primaryColor}</span></label>
 <label className="text-sm">Footer background<input type="color" className="mt-2 h-10 w-full rounded border bg-background" value={config.footerColor} onChange={e=>setConfig({...config,footerColor:e.target.value})}/><span className="text-xs text-muted-foreground">{config.footerColor}</span></label>
 <label className="text-sm sm:col-span-2">Email logo URL<input type="url" className={input} placeholder="https://your-website.com/logo.png" value={config.logoUrl} onChange={e=>setConfig({...config,logoUrl:e.target.value,logoData:''})}/></label>
 <div className="space-y-3 sm:col-span-2"><label className="block text-sm">Upload custom logo<input type="file" accept="image/png,image/jpeg" disabled={busy||logoLoading} className="mt-2 block w-full rounded-lg border p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2" onChange={async e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file)return;
 if(!['image/png','image/jpeg'].includes(file.type)||file.size>200*1024){setMessage('Choose a PNG or JPG image up to 200 KB.');return;}
 setLogoLoading(true);
 try{const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error('Unable to read image.'));reader.readAsDataURL(file);});
 setConfig(current=>({...current,logoData:data,logoUrl:''}));setMessage('Logo selected. Save email settings to use it in emails.');
 }catch{setMessage('Unable to read image. Please try another file.');}finally{setLogoLoading(false);}
 }}/></label><p className="text-xs text-muted-foreground">PNG or JPG, maximum 200 KB. Uploaded logos are embedded in emails.</p>
 {(config.logoData||config.logoUrl)&&<div className="flex items-center gap-4 rounded-lg border bg-white p-4"><img src={config.logoData||config.logoUrl} alt="Email logo preview" className="max-h-16 max-w-[240px] object-contain"/><Button type="button" variant="outline" disabled={busy||logoLoading} onClick={()=>setConfig({...config,logoData:'',logoUrl:''})}>Remove logo</Button></div>}
 </div>
 </div><p className="mt-3 text-xs text-muted-foreground">Save the theme, then send a test email to preview it. Sender name is used as the brand name.</p></fieldset>
 <div className="flex flex-wrap gap-3 sm:col-span-2"><Button disabled={busy||logoLoading}>Save email settings</Button><Button type="button" variant="outline" disabled={busy||logoLoading||!config.passwordConfigured} onClick={async()=>{setBusy(true);try{await request('POST',{action:'test'});setMessage('Test email sent to the saved receiving address.');}catch(e){setMessage(e instanceof Error?e.message:'Test failed.');}finally{setBusy(false);}}}>Send test email</Button></div>
 {message&&<p className="text-sm sm:col-span-2" role="status">{message}</p>}
 </form></CardContent></details></Card>;
}
