'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {X} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {siteName,type DashboardSite} from '@/lib/dashboard-data';
import {leadTitle,type TeamMember} from '@/lib/leads';

type Dupe={id:string;contact_name:string|null;contact_email:string|null;contact_phone:string|null;type:'form'|'call'};
export function NewLeadDialog({sites,team,canAssign,selfId,onClose,onCreated}:{sites:DashboardSite[];team:TeamMember[];canAssign:boolean;selfId?:string;onClose:()=>void;onCreated:(id:string)=>void}){
 const [site,setSite]=useState(sites.length===1?sites[0].id:''),[name,setName]=useState(''),[email,setEmail]=useState(''),[phone,setPhone]=useState(''),[message,setMessage]=useState(''),[owner,setOwner]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[dupes,setDupes]=useState<Dupe[]>([]);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[onClose]);
 useEffect(()=>{
  const e=email.trim().toLowerCase(),p=phone.trim();
  if(!e&&p.length<6){setDupes([]);return;}
  const t=setTimeout(async()=>{
   const parts=[e&&/^[^\s@,()]+@[^\s@,()]+$/.test(e)?`contact_email.eq.${e}`:'',p.length>=6&&/^[\d\s+().-]+$/.test(p)?`contact_phone.eq.${p.replace(/[(),]/g,'')}`:''].filter(Boolean);
   if(!parts.length){setDupes([]);return;}
   const {data}=await supabase.from('leads').select('id,contact_name,contact_email,contact_phone,type').or(parts.join(',')).limit(5);
   setDupes((data||[]) as Dupe[]);
  },400);
  return()=>clearTimeout(t);
 },[email,phone]);
 async function save(){
  setError('');
  if(!site)return setError('Choose the website this lead came from.');
  if(!name.trim()&&!email.trim()&&!phone.trim())return setError('Enter a name, email or phone number.');
  if(email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))return setError('Enter a valid email address.');
  const fields:Record<string,string>={};
  if(name.trim())fields.Name=name.trim();if(email.trim())fields.Email=email.trim();if(phone.trim())fields.Phone=phone.trim();if(message.trim())fields.Message=message.trim();
  setBusy(true);
  const {data,error}=await supabase.from('leads').insert({site_id:site,type:'form',source:'manual',data:{fields,form_title:'Added manually'},assigned_to:canAssign?(owner||null):(selfId||null)}).select('id').single();
  setBusy(false);
  if(error||!data)return setError(error?.message.includes('not allowed')?error.message:'Unable to add this lead. You may not have access to that website.');
  onCreated(data.id);
 }
 return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
  <div role="dialog" aria-modal="true" aria-labelledby="new-lead-title" className="crm-panel max-h-[90vh] w-full max-w-lg overflow-y-auto !overflow-x-hidden" onClick={e=>e.stopPropagation()}>
   <div className="crm-panel-heading"><h3 id="new-lead-title">Add a lead</h3><button aria-label="Close" onClick={onClose}><X size={18}/></button></div>
   <div className="space-y-4 p-5">
    <label className="block text-sm font-medium">Website<select className="crm-input mt-1" value={site} onChange={e=>setSite(e.target.value)}><option value="">Choose a website...</option>{sites.map(s=><option key={s.id} value={s.id}>{siteName(s.site_url)}</option>)}</select></label>
    <label className="block text-sm font-medium">Name<input className="crm-input mt-1" value={name} onChange={e=>setName(e.target.value)} maxLength={200} autoFocus/></label>
    <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium">Email<input type="email" className="crm-input mt-1" value={email} onChange={e=>setEmail(e.target.value)} maxLength={320}/></label><label className="block text-sm font-medium">Phone<input type="tel" className="crm-input mt-1" value={phone} onChange={e=>setPhone(e.target.value)} maxLength={40}/></label></div>
    {dupes.length>0&&<div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><p className="font-medium">This contact may already exist:</p><ul className="mt-1 list-disc pl-5">{dupes.map(d=><li key={d.id}><Link className="underline" href={'/dashboard/leads/'+d.id}>{leadTitle(d)}</Link></li>)}</ul></div>}
    <label className="block text-sm font-medium">Notes or enquiry<textarea className="crm-input mt-1 min-h-[90px]" value={message} onChange={e=>setMessage(e.target.value)} maxLength={5000}/></label>
    <div className="grid gap-4 sm:grid-cols-2">
     {canAssign&&<label className="block text-sm font-medium">Owner<select className="crm-input mt-1" value={owner} onChange={e=>setOwner(e.target.value)}><option value="">Unassigned</option>{team.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
     {!canAssign&&<p className="text-xs text-gray-500 sm:col-span-2">Leads you add are assigned to you.</p>}
    </div>
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <div className="flex justify-end gap-2"><button className="crm-secondary" onClick={onClose}>Cancel</button><button className="crm-primary" disabled={busy} onClick={save}>{busy?'Adding...':'Add lead'}</button></div>
   </div>
  </div>
 </div>;
}
