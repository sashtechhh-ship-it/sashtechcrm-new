'use client';
import {useEffect,useState} from 'react';
import {X} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {CUSTOMER_FIELDS,PLATFORMS,WORK_STATUSES,customerPayload,todayIso,type Customer,type CustomerDraft} from '@/lib/customers';
import type {TeamMember} from '@/lib/leads';

const CUSTOM='__custom__';

/** Add or edit a customer. With `lead`, the new customer is linked to (converted from) that lead. */
export function CustomerDialog({customer,initial,lead,team,onClose,onSaved}:{
 customer?:Customer|null;initial?:Partial<CustomerDraft>;lead?:{id:string;canMarkConverted:boolean}|null;team:TeamMember[];
 onClose:()=>void;onSaved:(c:Customer,info:{markedConverted:boolean})=>void;
}){
 const start:CustomerDraft={name:customer?.name||initial?.name||'',email:customer?.email||initial?.email||'',phone:customer?.phone||initial?.phone||'',
  platform:customer?.platform||initial?.platform||'Direct',project_name:customer?.project_name||initial?.project_name||'',
  work_status:customer?.work_status||initial?.work_status||'not_started',assigned_to:customer?.assigned_to??initial?.assigned_to??''};
 const [d,setD]=useState<CustomerDraft>(start);
 const preset=(PLATFORMS as readonly string[]).includes(start.platform);
 const [platformChoice,setPlatformChoice]=useState(preset?start.platform:CUSTOM),[customPlatform,setCustomPlatform]=useState(preset?'':start.platform);
 const [firstNote,setFirstNote]=useState(''),[markConverted,setMarkConverted]=useState(!!lead?.canMarkConverted);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[onClose]);
 const set=<K extends keyof CustomerDraft>(k:K,v:CustomerDraft[K])=>setD(x=>({...x,[k]:v}));
 const people=team.filter(t=>t.status==='active'||t.id===d.assigned_to);

 async function save(){
  setError('');
  const checked=customerPayload({...d,platform:platformChoice===CUSTOM?customPlatform:platformChoice});
  if('error' in checked)return setError(checked.error);
  setBusy(true);
  const q=customer
   ?supabase.from('crm_customers').update(checked.row).eq('id',customer.id).select(CUSTOMER_FIELDS).maybeSingle()
   :supabase.from('crm_customers').insert({...checked.row,lead_id:lead?.id||null}).select(CUSTOMER_FIELDS).single();
  const {data,error}=await q;
  if(error||!data){
   setBusy(false);
   if(error?.code==='23505')return setError('This lead is already a customer.');
   return setError(error?.message.includes('active team member')?error.message:customer&&!error?'Saved, but this customer is no longer visible to you.':'Unable to save. You may not have permission for this.');
  }
  const saved=data as Customer;
  if(!customer&&firstNote.trim())await supabase.from('crm_customer_notes').insert({customer_id:saved.id,note_date:todayIso(),body:firstNote.trim()});
  let converted=false;
  if(lead&&markConverted){const r=await supabase.from('leads').update({status:'won',lost_reason:null}).eq('id',lead.id);converted=!r.error;}
  setBusy(false);
  onSaved(saved,{markedConverted:converted});
 }

 const title=customer?'Edit customer':lead?'Convert lead to customer':'Add a customer';
 return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
  <div role="dialog" aria-modal="true" aria-labelledby="customer-dialog-title" className="crm-panel max-h-[90vh] w-full max-w-lg overflow-y-auto !overflow-x-hidden" onClick={e=>e.stopPropagation()}>
   <div className="crm-panel-heading"><h3 id="customer-dialog-title">{title}</h3><button aria-label="Close" onClick={onClose}><X size={18}/></button></div>
   <div className="space-y-4 p-5">
    <label className="block text-sm font-medium">Name<input className="crm-input mt-1" value={d.name} onChange={e=>set('name',e.target.value)} maxLength={200} autoFocus/></label>
    <div className="grid gap-4 sm:grid-cols-2">
     <label className="block text-sm font-medium">Email<input type="email" className="crm-input mt-1" value={d.email} onChange={e=>set('email',e.target.value)} maxLength={254}/></label>
     <label className="block text-sm font-medium">Phone number<input type="tel" className="crm-input mt-1" value={d.phone} onChange={e=>set('phone',e.target.value)} maxLength={60}/></label>
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
     <label className="block text-sm font-medium">Platform<select className="crm-input mt-1" value={platformChoice} onChange={e=>setPlatformChoice(e.target.value)}>{PLATFORMS.map(p=><option key={p} value={p}>{p}</option>)}<option value={CUSTOM}>Other platform...</option></select></label>
     {platformChoice===CUSTOM&&<label className="block text-sm font-medium">Platform name<input className="crm-input mt-1" placeholder="e.g. LinkedIn, Toptal, Referral" value={customPlatform} onChange={e=>setCustomPlatform(e.target.value)} maxLength={60}/></label>}
    </div>
    <label className="block text-sm font-medium">Project name<input className="crm-input mt-1" value={d.project_name} onChange={e=>set('project_name',e.target.value)} maxLength={200} placeholder="e.g. Website redesign"/></label>
    <div className="grid gap-4 sm:grid-cols-2">
     <label className="block text-sm font-medium">Work status<select className="crm-input mt-1" value={d.work_status} onChange={e=>set('work_status',e.target.value as CustomerDraft['work_status'])}>{WORK_STATUSES.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
     <label className="block text-sm font-medium">Assigned team member<select className="crm-input mt-1" value={d.assigned_to} onChange={e=>set('assigned_to',e.target.value)}><option value="">Nobody yet</option>{people.map(t=><option key={t.id} value={t.id}>{t.name}{t.status!=='active'?' (suspended)':''}</option>)}</select></label>
    </div>
    {!customer&&<label className="block text-sm font-medium">First progress note <span className="font-normal text-gray-500">(optional, dated today)</span><textarea className="crm-input mt-1 min-h-[80px]" value={firstNote} onChange={e=>setFirstNote(e.target.value)} maxLength={5000} placeholder="Where the work stands, what was agreed..."/></label>}
    {lead?.canMarkConverted&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#7954f7]" checked={markConverted} onChange={e=>setMarkConverted(e.target.checked)}/>Also mark the lead as Converted</label>}
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <div className="flex justify-end gap-2"><button className="crm-secondary" onClick={onClose}>Cancel</button><button className="crm-primary" disabled={busy} onClick={save}>{busy?'Saving...':customer?'Save changes':lead?'Create customer':'Add customer'}</button></div>
   </div>
  </div>
 </div>;
}
