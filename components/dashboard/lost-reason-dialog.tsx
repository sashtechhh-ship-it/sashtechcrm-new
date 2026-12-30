'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {X} from 'lucide-react';
import {LOST_REASONS} from '@/lib/crm';

/**
 * Asking why a lead was lost is mandatory. `ask(count)` opens the dialog and
 * resolves with the reason, or null when the person cancels.
 */
export function useLostReason(){
 const [open,setOpen]=useState<{count:number}|null>(null);
 const resolver=useRef<((v:string|null)=>void)|null>(null);
 const ask=useCallback((count=1)=>new Promise<string|null>(resolve=>{resolver.current=resolve;setOpen({count});}),[]);
 const finish=(v:string|null)=>{resolver.current?.(v);resolver.current=null;setOpen(null);};
 const dialog=open?<LostReasonDialog count={open.count} onDone={finish}/>:null;
 return {ask,dialog};
}

function LostReasonDialog({count,onDone}:{count:number;onDone:(v:string|null)=>void}){
 const [choice,setChoice]=useState(''),[detail,setDetail]=useState(''),[error,setError]=useState('');
 const first=useRef<HTMLInputElement>(null);
 useEffect(()=>{first.current?.focus();const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')onDone(null);};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[onDone]);
 function save(){
  const d=detail.trim();
  if(!choice)return setError('Choose a reason.');
  if(choice==='Other'&&!d)return setError('Describe the reason.');
  onDone((choice==='Other'?d:d?`${choice}: ${d}`:choice).slice(0,500));
 }
 return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={()=>onDone(null)}>
  <div role="dialog" aria-modal="true" aria-labelledby="lost-title" className="crm-panel w-full max-w-md" onClick={e=>e.stopPropagation()}>
   <div className="crm-panel-heading"><h3 id="lost-title">Why {count>1?`were these ${count} leads`:'was this lead'} lost?</h3><button aria-label="Cancel" onClick={()=>onDone(null)}><X size={18}/></button></div>
   <div className="space-y-3 p-5 text-sm">
    <p className="text-gray-500">A reason is required. It shows in Reports so the team can see why deals are lost.</p>
    <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="sr-only">Reason</legend>
     {LOST_REASONS.map((r,i)=><label key={r} className={'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 '+(choice===r?'border-[#7954f7] ring-1 ring-[#7954f7]':'dark:border-zinc-800')}><input ref={i===0?first:undefined} type="radio" name="lost-reason" className="accent-[#7954f7]" checked={choice===r} onChange={()=>{setChoice(r);setError('');}}/>{r}</label>)}
    </fieldset>
    <label className="block"><span className="text-xs text-gray-500">{choice==='Other'?'Reason (required)':'Details (optional)'}</span><textarea className="crm-input mt-1 min-h-[70px]" maxLength={400} value={detail} onChange={e=>{setDetail(e.target.value);setError('');}}/></label>
    {error&&<p role="alert" className="text-red-700">{error}</p>}
    <div className="flex justify-end gap-2"><button className="crm-secondary" onClick={()=>onDone(null)}>Cancel</button><button className="crm-primary" onClick={save}>Mark as lost</button></div>
   </div>
  </div>
 </div>;
}
