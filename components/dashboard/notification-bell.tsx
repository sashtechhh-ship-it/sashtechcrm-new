'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {Bell,CheckCheck} from 'lucide-react';
import {supabase} from '@/lib/supabase';

type Note={id:string;kind:string;title:string;body:string;link:string;read_at:string|null;created_at:string};
type Alerts={unread:number;overdue:number;today:number};
const endOfToday=()=>{const d=new Date();d.setHours(24,0,0,0);return d.toISOString();};

/** In-CRM notifications only: nothing is emailed or texted. */
export function NotificationBell({pathname}:{pathname:string}){
 const [alerts,setAlerts]=useState<Alerts>({unread:0,overdue:0,today:0}),[open,setOpen]=useState(false),[items,setItems]=useState<Note[]>([]),[available,setAvailable]=useState(true);
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let active=true;
  const load=async()=>{if(document.visibilityState!=='visible')return;const {data,error}=await supabase.rpc('crm_my_alerts',{p_day_end:endOfToday()});if(!active)return;if(error){setAvailable(false);return;}setAvailable(true);setAlerts(data as Alerts);};
  void load();const timer=window.setInterval(load,60000);
  ['focus','crm:tasks-changed','crm:leads-changed'].forEach(e=>window.addEventListener(e,load));
  return()=>{active=false;clearInterval(timer);['focus','crm:tasks-changed','crm:leads-changed'].forEach(e=>window.removeEventListener(e,load));};
 },[pathname]);
 useEffect(()=>{setOpen(false);},[pathname]);
 useEffect(()=>{function dismiss(e:MouseEvent){if(ref.current&&!ref.current.contains(e.target as Node))setOpen(false);}document.addEventListener('mousedown',dismiss);return()=>document.removeEventListener('mousedown',dismiss);},[]);
 async function toggle(){
  const next=!open;setOpen(next);
  if(next){const {data}=await supabase.from('crm_notifications').select('id,kind,title,body,link,read_at,created_at').order('created_at',{ascending:false}).limit(15);setItems((data||[]) as Note[]);}
 }
 async function markAll(){
  await supabase.from('crm_notifications').update({read_at:new Date().toISOString()}).is('read_at',null);
  setItems(i=>i.map(n=>({...n,read_at:n.read_at||new Date().toISOString()})));setAlerts(a=>({...a,unread:0}));
 }
 async function read(n:Note){if(!n.read_at){await supabase.from('crm_notifications').update({read_at:new Date().toISOString()}).eq('id',n.id);setAlerts(a=>({...a,unread:Math.max(0,a.unread-1)}));}}
 if(!available)return null;
 const count=alerts.unread+alerts.overdue;
 return <div ref={ref} className="relative">
  <button className="relative rounded-xl p-2 hover:bg-gray-50 dark:hover:bg-zinc-900" aria-label={`Notifications${count?`: ${alerts.unread} unread, ${alerts.overdue} overdue tasks`:''}`} aria-expanded={open} onClick={toggle} onKeyDown={e=>{if(e.key==='Escape')setOpen(false);}}>
   <Bell size={19}/>{count>0&&<span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-[#7954f7] px-1 text-center text-[10px] font-semibold leading-[18px] text-white">{count>99?'99+':count}</span>}
  </button>
  {open&&<div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-950">
   <div className="flex items-center justify-between border-b px-4 py-3 text-sm font-semibold dark:border-zinc-800">Notifications{alerts.unread>0&&<button className="flex items-center gap-1 text-xs font-normal text-[#7954f7] dark:text-violet-200" onClick={markAll}><CheckCheck size={14}/>Mark all read</button>}</div>
   {(alerts.overdue>0||alerts.today>0)&&<Link href="/dashboard/tasks" className="block border-b bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-zinc-800 dark:bg-amber-950/40 dark:text-amber-200">{alerts.overdue>0&&<span className="font-semibold">{alerts.overdue} overdue task{alerts.overdue>1?'s':''}</span>}{alerts.overdue>0&&alerts.today>0&&' · '}{alerts.today>0&&`${alerts.today} due today`}</Link>}
   <div className="max-h-96 divide-y overflow-y-auto dark:divide-zinc-800">
    {items.map(n=><Link key={n.id} href={n.link||'/dashboard'} onClick={()=>void read(n)} className={'block px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-zinc-900 '+(n.read_at?'':'bg-[#7954f7]/5')}>
     <p className={n.read_at?'':'font-semibold'}>{n.title}</p>{n.body&&<p className="truncate text-xs text-gray-500">{n.body}</p>}<p className="mt-0.5 text-[11px] text-gray-400">{new Date(n.created_at).toLocaleString(undefined,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}</p></Link>)}
    {!items.length&&<p className="px-4 py-6 text-center text-sm text-gray-500">You&apos;re all caught up.</p>}
   </div>
  </div>}
 </div>;
}
