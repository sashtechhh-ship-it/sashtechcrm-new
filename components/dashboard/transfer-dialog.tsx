'use client';
import {useEffect,useState} from 'react';
import {X,ArrowRight} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {errorText} from '@/lib/crm';
import type {TeamMember} from '@/lib/leads';

/** Moves every lead (and optionally open task) from one person to another, e.g. when someone leaves. */
export function TransferDialog({team,onClose,onDone,from:initialFrom=''}:{team:TeamMember[];onClose:()=>void;onDone:(msg:string)=>void;from?:string}){
 const [from,setFrom]=useState(initialFrom),[to,setTo]=useState(''),[onlyOpen,setOnlyOpen]=useState(true),[tasks,setTasks]=useState(true);
 const [count,setCount]=useState<number|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy)onClose();};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[onClose,busy]);
 useEffect(()=>{
  setCount(null);if(!from)return;
  let q=supabase.from('leads').select('id',{count:'exact',head:true}).eq('assigned_to',from);
  if(onlyOpen)q=q.not('status','in','(won,lost,archived)');
  q.then(({count})=>setCount(count??0));
 },[from,onlyOpen]);
 async function run(){
  if(!from||!to)return setError('Choose both people.');
  if(from===to)return setError('Choose two different people.');
  setBusy(true);setError('');
  const {data,error}=await supabase.rpc('crm_transfer_leads',{p_from:from,p_to:to,p_only_open:onlyOpen,p_tasks:tasks});
  setBusy(false);
  if(error)return setError(errorText(error,'Unable to transfer. You may not have permission.'));
  const name=(id:string)=>team.find(t=>t.id===id)?.name||'team member';
  onDone(`Moved ${data.leads} lead${data.leads===1?'':'s'}${tasks?` and ${data.tasks} open task${data.tasks===1?'':'s'}`:''} from ${name(from)} to ${name(to)}.`);
 }
 const people=team.filter(t=>t.status==='active');
 return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={()=>!busy&&onClose()}>
  <div role="dialog" aria-modal="true" aria-labelledby="transfer-title" className="crm-panel w-full max-w-lg" onClick={e=>e.stopPropagation()}>
   <div className="crm-panel-heading"><h3 id="transfer-title">Transfer leads</h3><button aria-label="Close" disabled={busy} onClick={onClose}><X size={18}/></button></div>
   <div className="space-y-4 p-5 text-sm">
    <p className="text-gray-500">Move leads from one person to another, for example when someone is away or leaves. Each change is recorded in the lead&apos;s history.</p>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
     <label className="flex-1"><span className="text-xs text-gray-500">From</span><select className="crm-input mt-1" value={from} onChange={e=>setFrom(e.target.value)}><option value="">Choose...</option>{team.map(t=><option key={t.id} value={t.id}>{t.name}{t.status!=='active'?' (suspended)':''}</option>)}</select></label>
     <ArrowRight size={18} className="mx-auto mb-2.5 hidden text-gray-400 sm:block"/>
     <label className="flex-1"><span className="text-xs text-gray-500">To</span><select className="crm-input mt-1" value={to} onChange={e=>setTo(e.target.value)}><option value="">Choose...</option>{people.filter(t=>t.id!==from).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
    </div>
    <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#7954f7]" checked={onlyOpen} onChange={e=>setOnlyOpen(e.target.checked)}/>Only open leads (leave converted, lost and archived leads where they are)</label>
    <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#7954f7]" checked={tasks} onChange={e=>setTasks(e.target.checked)}/>Also move their open follow-up tasks</label>
    {from&&<p className="rounded-lg bg-gray-50 px-3 py-2 dark:bg-zinc-900">{count===null?'Counting...':`${count} lead${count===1?'':'s'} you can see will move.`}</p>}
    {error&&<p role="alert" className="text-red-700">{error}</p>}
    <div className="flex justify-end gap-2"><button className="crm-secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="crm-primary" disabled={busy||!from||!to||count===0} onClick={run}>{busy?'Moving...':'Transfer'}</button></div>
   </div>
  </div>
 </div>;
}
