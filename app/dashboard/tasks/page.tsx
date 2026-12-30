'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {CheckCircle2,Circle,Plus,AlertTriangle,RefreshCw} from 'lucide-react';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {TaskForm} from '@/components/dashboard/tasks-panel';
import {useAuth} from '@/lib/auth-context';
import {supabase} from '@/lib/supabase';
import {loadTeam,type TeamMember} from '@/lib/leads';
import {TASK_FIELDS,dueLabel,errorText,isOverdue,tasksChanged,type Task} from '@/lib/crm';

type Row=Task&{lead?:{id:string;contact_name:string|null;contact_email:string|null;contact_phone:string|null}|null;contact?:{id:string;name:string|null;email:string|null;phone:string|null}|null};
type View='mine'|'created'|'team'|'done';
export default function TasksPage(){return <PermissionGate module="leads"><Tasks/></PermissionGate>;}

function Tasks(){
 const {can}=useDashboard();const {user}=useAuth();
 const [view,setView]=useState<View>('mine'),[owner,setOwner]=useState('');
 const [rows,setRows]=useState<Row[]>([]),[team,setTeam]=useState<TeamMember[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[adding,setAdding]=useState(false),[version,setVersion]=useState(0);
 const canSeeTeam=can('leads','assign');
 useEffect(()=>{loadTeam().then(setTeam).catch(()=>{});},[]);
 const load=useCallback(async()=>{
  if(!user)return;setLoading(true);setError('');
  let q=supabase.from('crm_tasks').select(TASK_FIELDS+',lead:leads(id,contact_name,contact_email,contact_phone),contact:crm_contacts(id,name,email,phone)');
  if(view==='mine')q=q.eq('assigned_to',user.id).is('completed_at',null);
  else if(view==='created')q=q.eq('created_by',user.id).is('completed_at',null);
  else if(view==='team'){q=q.is('completed_at',null);if(owner==='none')q=q.is('assigned_to',null);else if(owner)q=q.eq('assigned_to',owner);}
  else q=q.not('completed_at','is',null);
  q=view==='done'?q.order('completed_at',{ascending:false}):q.order('due_at',{ascending:true,nullsFirst:false});
  const {data,error}=await q.limit(300);
  if(error)setError(/relation|does not exist|schema cache/i.test(error.message)?'Run the Phase 2 database update to use Tasks.':'Unable to load tasks.');
  else setRows((data||[]) as unknown as Row[]);
  setLoading(false);
 },[view,owner,user?.id]);
 useEffect(()=>{void load();},[load,version]);
 async function toggle(t:Row){
  const {error}=await supabase.from('crm_tasks').update({completed_at:t.completed_at?null:new Date().toISOString()}).eq('id',t.id);
  if(error)return setError(errorText(error,'Unable to update this task.'));
  tasksChanged();void load();
 }
 const name=(id:string|null)=>id?(id===user?.id?'You':team.find(t=>t.id===id)?.name||'Team member'):'Unassigned';
 const groups=useMemo(()=>{
  if(view==='done')return [{key:'done',label:'Completed',items:rows}];
  const end=new Date();end.setHours(24,0,0,0);const week=new Date(end);week.setDate(week.getDate()+6);
  const g={overdue:[] as Row[],today:[] as Row[],week:[] as Row[],later:[] as Row[],none:[] as Row[]};
  for(const t of rows){if(!t.due_at)g.none.push(t);else if(isOverdue(t))g.overdue.push(t);else{const d=new Date(t.due_at);if(d<end)g.today.push(t);else if(d<week)g.week.push(t);else g.later.push(t);}}
  return [{key:'overdue',label:'Overdue',items:g.overdue},{key:'today',label:'Due today',items:g.today},{key:'week',label:'Next 7 days',items:g.week},{key:'later',label:'Later',items:g.later},{key:'none',label:'No deadline',items:g.none}].filter(x=>x.items.length);
 },[rows,view]);
 const views:{key:View;label:string}[]=[{key:'mine',label:'My tasks'},{key:'created',label:'Created by me'},...(canSeeTeam?[{key:'team' as View,label:'Team tasks'}]:[]),{key:'done',label:'Completed'}];
 const active=team.filter(t=>t.status==='active');
 return <div className="space-y-5">
  <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">Tasks</h2><p className="mt-1 text-sm text-gray-500">Follow-ups with deadlines. Reminders show here and in the bell. Nothing is emailed or texted.</p></div>
   {can('leads','edit')&&<button className="crm-primary" onClick={()=>setAdding(true)}><Plus size={16}/>New task</button>}</div>
  <div className="flex flex-wrap items-center justify-between gap-3 border-b dark:border-zinc-800"><div className="flex gap-1 overflow-x-auto">{views.map(v=><button key={v.key} aria-pressed={view===v.key} onClick={()=>setView(v.key)} className={'border-b-2 px-3 py-2.5 text-sm font-medium '+(view===v.key?'border-[#7954f7] text-[#7954f7] dark:border-violet-300 dark:text-violet-200':'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white')}>{v.label}</button>)}</div>
   <div className="flex items-center gap-2 pb-2">{view==='team'&&<select aria-label="Assigned to" className="crm-input !w-auto !py-1.5" value={owner} onChange={e=>setOwner(e.target.value)}><option value="">Everyone</option><option value="none">Unassigned</option>{active.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}<button aria-label="Refresh" className="crm-secondary !py-1.5" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={15} className={loading?'animate-spin':''}/></button></div></div>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {adding&&<div className="crm-panel"><div className="crm-panel-heading"><h3>New task</h3></div><TaskForm team={team} canAssign={can('leads','assign')} selfId={user?.id} onCancel={()=>setAdding(false)} onSaved={()=>{setAdding(false);tasksChanged();void load();}}/></div>}
  {groups.map(g=><div key={g.key} className={'crm-panel '+(g.key==='overdue'?'border-red-200 dark:border-red-900':'')}><div className="crm-panel-heading"><h3 className={g.key==='overdue'?'text-red-700 dark:text-red-300':''}>{g.label}</h3><span className="text-xs font-normal text-gray-500">{g.items.length}</span></div>
   <ul className="divide-y text-sm dark:divide-zinc-800">{g.items.map(t=>{const late=isOverdue(t);const about=t.lead?{href:'/dashboard/leads/'+t.lead.id,label:t.lead.contact_name||t.lead.contact_email||t.lead.contact_phone||'Lead'}:t.contact?{href:'/dashboard/contacts/'+t.contact.id,label:t.contact.name||t.contact.email||t.contact.phone||'Contact'}:null;
    return <li key={t.id} className="flex items-start gap-3 px-5 py-3">
     <button disabled={!can('leads','edit')} aria-label={t.completed_at?'Mark as not done':'Mark as done'} onClick={()=>toggle(t)} className="mt-0.5 text-gray-400 hover:text-[#7954f7]">{t.completed_at?<CheckCircle2 size={18} className="text-emerald-600"/>:<Circle size={18}/>}</button>
     <div className="min-w-0 flex-1"><p className={'break-words '+(t.completed_at?'text-gray-400 line-through':'font-medium')}>{t.title}{t.priority==='high'&&!t.completed_at&&<span className="ml-2 crm-chip !bg-orange-50 !py-0 !text-[11px] !text-orange-700">High</span>}</p>
      {t.notes&&<p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-gray-500">{t.notes}</p>}
      <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-gray-500"><span className={late?'font-medium text-red-700':''}>{late&&<AlertTriangle size={12} className="mr-1 inline"/>}{t.completed_at?'Done '+dueLabel(t.completed_at):dueLabel(t.due_at)}</span>{view!=='mine'&&<span>· {name(t.assigned_to)}</span>}{about&&<span>· <Link className="text-[#7954f7] underline dark:text-violet-200" href={about.href}>{about.label}</Link></span>}</p></div>
    </li>;})}</ul></div>)}
  {!loading&&!error&&!rows.length&&<div className="crm-panel p-10 text-center text-sm text-gray-500">{view==='done'?'No completed tasks yet.':'Nothing to do here. Add follow-ups from a lead or with New task.'}</div>}
 </div>;
}
