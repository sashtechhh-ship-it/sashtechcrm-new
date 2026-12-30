'use client';
import {can,toProfile,PROFILE_FIELDS} from '@/lib/permissions';


import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { BookingPage, bookingZones, formatSlot, localSlotToUtc } from '@/lib/booking';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
const empty = {site_id:'',title:'30 Minute Discovery Call',description:'A relaxed conversation about your goals and project.',logo_url:'',shadow_color:'#8051d8',layout_style:'horizontal' as 'horizontal'|'vertical',duration_minutes:30,time_zone:'UTC',show_timezone:true,slots:[] as string[],published:true};
export default function BookingManager(){
 const [pages,setPages]=useState<BookingPage[]>([]);
 const [sites,setSites]=useState<{id:string;site_url:string}[]>([]);
 const [form,setForm]=useState< typeof empty & {id?:string}>(empty);
 const [local,setLocal]=useState('');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [deletingId,setDeletingId]=useState<string|null>(null);
 const [allowed,setAllowed]=useState(false);
 const [message,setMessage]=useState('');
 const [origin,setOrigin]=useState('');
 const [loading,setLoading]=useState(true);
 async function load(){
  const [p,s]=await Promise.all([supabase.from('booking_pages').select('*').order('created_at',{ascending:false}),supabase.from('site_dashboard').select('id,site_url')]);
  if(p.error||s.error)throw new Error('Booking tables unavailable. Run the booking migration in Supabase.');
  setPages(p.data||[]);setSites(s.data||[]);
 }
 useEffect(()=>{setOrigin(window.location.origin);(async()=>{
  try {const {data:{user}}=await supabase.auth.getUser();
   if(!user)throw new Error('Sign in required.');
   const {data:profile}=await supabase.from('profiles').select(PROFILE_FIELDS).eq('id',user.id).maybeSingle();
   if(!can(toProfile(profile),'meetings','view'))throw new Error("You don't have access to meetings.");
   setAllowed(true);await load();
  }catch(e){setError(e instanceof Error?e.message:'Unable to load.');}finally{setLoading(false);}
 })();},[]);
 const embed=(page:BookingPage)=>'<iframe src="'+origin+'/book/'+page.id+'" title="Meeting booking" width="100%" height="'+(page.layout_style==='vertical'?'1200':'800')+'" style="border:0;border-radius:16px" loading="lazy"></iframe>\n<script defer src="'+origin+'/crm-source.js"></script>';
 const input='mt-2 w-full rounded-lg border bg-background px-3 py-2 text-sm';
 if(loading)return <main className="container mx-auto p-8">Loading booking pages…</main>;
 if(!allowed)return <main className="container mx-auto p-8">{error}</main>;
 return <main className="container mx-auto space-y-8 px-4 py-10">
 <div><h1 className="text-3xl font-semibold">Meeting booking pages</h1><p className="mt-2 text-muted-foreground">Create a branded schedule and embed it on any website.</p></div>
 {error&&<p role="alert" className="text-red-600 dark:text-violet-300">{error}</p>}{message&&<p role="status">{message}</p>}

 <div className="grid gap-8 lg:grid-cols-2">
 <Card><CardHeader><CardTitle>{form.id?'Edit meeting':'Create meeting'}</CardTitle></CardHeader><CardContent>
 <form className="space-y-4" onSubmit={async e=>{
  e.preventDefault();setError('');setMessage('');setBusy(true);
  try {

   if(form.logo_url&&!/^https:\/\//.test(form.logo_url)&&!/^data:image\/(png|jpeg|webp);base64,/.test(form.logo_url))throw new Error('Use an HTTPS logo URL or upload an image.');
   if(!/^#[0-9a-f]{6}$/i.test(form.shadow_color))throw new Error('Enter a valid shadow color, for example #7954f7.');
   const payload={...form,title:form.title.trim(),slots:[...form.slots].sort()};
   const result=form.id?await supabase.from('booking_pages').update(payload).eq('id',form.id):await supabase.from('booking_pages').insert(payload);
   if(result.error)throw new Error(result.error.message);
   await load();setForm({...empty});setMessage('Meeting saved. Copy the embed code below.');
  }catch(e){setError(e instanceof Error?e.message:'Unable to save.');}finally{setBusy(false);}
 }}>
 <label className="block text-sm">Website<select className={input} required value={form.site_id} onChange={e=>setForm({...form,site_id:e.target.value})}><option value="">Choose a website</option>{sites.map(s=><option key={s.id} value={s.id}>{s.site_url}</option>)}</select></label>
 <label className="block text-sm">Form layout<select className={input} value={form.layout_style} onChange={e=>setForm({...form,layout_style:e.target.value as 'horizontal'|'vertical'})}><option value="horizontal">Horizontal (side by side)</option><option value="vertical">Vertical (stacked)</option></select><span className="mt-1 block text-xs text-muted-foreground">Vertical places meeting information above the calendar and form. Saving updates existing embeds too.</span></label>
 <label className="block text-sm">Meeting title<input className={input} required maxLength={120} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
 <label className="block text-sm">Description<textarea className={input} maxLength={2000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
 <label className="block text-sm">Logo image URL<input className={input} type="url" placeholder="https://your-website.com/logo.png" value={form.logo_url} onChange={e=>setForm({...form,logo_url:e.target.value})}/></label>
 <label className="block text-sm">Or upload your logo<input className={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
  const file=e.target.files?.[0];if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>200000){setError('Choose a PNG, JPG or WebP logo smaller than 200 KB.');return;}
  const reader=new FileReader();reader.onload=()=>{setForm(current=>({...current,logo_url:String(reader.result)}));setError('');};reader.readAsDataURL(file);
 }}/></label>
 <label className="block text-sm">Booking shadow / glow color<div className="mt-2 flex items-center gap-3"><input type="color" aria-label="Pick shadow color" className="h-10 w-14 rounded border" value={/^#[0-9a-f]{6}$/i.test(form.shadow_color)?form.shadow_color:'#8051d8'} onChange={e=>setForm({...form,shadow_color:e.target.value})}/><input className={input} maxLength={7} pattern="#[0-9a-fA-F]{6}" value={form.shadow_color} placeholder="#7954f7" onChange={e=>setForm({...form,shadow_color:e.target.value})}/></div></label>
 <label className="block text-sm">Duration (minutes)<input className={input} type="number" min={5} max={240} required value={form.duration_minutes} onChange={e=>setForm({...form,duration_minutes:Number(e.target.value)})}/></label>
 <label className="block text-sm">Schedule timezone<select className={input} value={form.time_zone} onChange={e=>setForm({...form,time_zone:e.target.value})}>{bookingZones.map(z=><option key={z}>{z}</option>)}</select></label>
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.show_timezone} onChange={e=>setForm({...form,show_timezone:e.target.checked})}/>Show timezone selector to visitors</label>
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.published} onChange={e=>setForm({...form,published:e.target.checked})}/>Publish booking page</label>
 <div className="rounded-xl border p-4 text-sm">Availability: Monday–Friday, 9:00 AM–9:00 PM in the schedule timezone. Slots follow the meeting duration. Booked times are disabled automatically.</div>
 <div className="flex gap-3"><Button disabled={busy}>{busy?'Saving…':'Save meeting'}</Button>{form.id&&<Button type="button" variant="outline" onClick={()=>setForm({...empty})}>Cancel editing</Button>}</div>
 </form></CardContent></Card>
 <div className="space-y-5">{pages.map(p=><Card key={p.id}><CardHeader><CardTitle>{p.title}</CardTitle><p className="break-all text-sm font-medium text-slate-700 dark:text-slate-200"><span className="mr-2 text-muted-foreground">Website:</span>{sites.find(site => site.id === p.site_id)?.site_url || 'Website unavailable'}</p><p className="text-sm text-muted-foreground">{p.published?'Published':'Unpublished'} · {p.duration_minutes} minutes</p></CardHeader><CardContent className="space-y-4">
 <a className="text-sm text-[#7954f7] dark:text-violet-300 underline" href={'/book/'+p.id} target="_blank" rel="noreferrer">Preview booking page ↗</a>
 <textarea readOnly aria-label="Iframe embed code" className={input} rows={4} value={embed(p)}/>
 <div className="flex gap-3"><Button variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(embed(p));setMessage('Embed code copied.');}catch{setError('Copy the embed code manually.');}}}>Copy embed</Button><Button variant="outline" onClick={()=>{setForm({...p,shadow_color:p.shadow_color||'#8051d8',layout_style:p.layout_style||'horizontal'});setError('');setMessage('');window.scrollTo({top:0,behavior:'smooth'});}}>Edit</Button><Button type="button" variant="destructive" disabled={busy||deletingId!==null} onClick={async()=>{
 if(!window.confirm('Delete "'+p.title+'"? This removes its booking page and reservations. Existing leads will remain, but the iframe link will stop working.'))return;
 setDeletingId(p.id);setError('');setMessage('');
 try{
  const {data,error}=await supabase.from('booking_pages').delete().eq('id',p.id).select('id');
  if(error)throw error;
  if(!data?.length)throw new Error('Delete was not allowed. Check admin access.');
  setPages(current=>current.filter(page=>page.id!==p.id));
  if(form.id===p.id)setForm({...empty});
  setMessage('Booking page deleted.');
 }catch(e){setError(e instanceof Error?e.message:'Unable to delete booking page.');}
 finally{setDeletingId(null);}
}}>{deletingId===p.id?'Deleting...':'Delete'}</Button></div>
 </CardContent></Card>)}{!pages.length&&<p className="text-muted-foreground">Your booking pages will appear here.</p>}</div></div></main>;
}
