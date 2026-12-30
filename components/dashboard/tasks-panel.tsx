'use client';
import {useCallback,useEffect,useState} from 'react';
import {CheckCircle2,Circle,Plus,Trash2,AlertTriangle} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {useAuth} from '@/lib/auth-context';
import {useDashboard} from './dashboard-context';
import {TASK_FIELDS,dueLabel,errorText,isOverdue,tasksChanged,toLocalInput,type Task} from '@/lib/crm';
import type {TeamMember} from '@/lib/leads';

/** Follow-up tasks for one lead or one contact. */
export function TasksPanel({leadId,contactId,team}:{leadId?:string;contactId?:string;team:TeamMember[]}){
 const {can,isSuperAdmin}=useDashboard();const {user}=useAuth();
 const [tasks,setTasks]=useState<Task[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[adding,setAdding]=useState(false),[busy,setBusy]=useState(false);
 const canEdit=can('leads','edit'),canAssign=can('leads','assign');
 const load=useCallback(async()=>{
  let q=supabase.from('crm_tasks').select(TASK_FIELDS);
  q=leadId?q.eq('lead_id',leadId):q.eq('contact_id',contactId!);
  const {data,error}=await q.order('completed_at',{ascending:false,nullsFirst:true}).order('due_at',{ascending:true,nullsFirst:false}).limit(100);
  if(error)setError('Unable to load tasks.');else setTasks((data||[]) as Task[]);
  setLoading(false);
 },[leadId,contactId]);
 useEffect(()=>{void load();},[load]);
 const name=(id:string|null)=>id?(id===user?.id?'You':team.find(t=>t.id===id)?.name||'Team member'):'Nobody';
 async function toggle(t:Task){
  setBusy(true);setError('');
  const {error}=await supabase.from('crm_tasks').update({completed_at:t.completed_at?null:new Date().toISOString()}).eq('id',t.id);
  setBusy(false);if(error)return setError(errorText(error,'Unable to update this task.'));
  tasksChanged();void load();
 }
 async function remove(t:Task){
  if(!confirm('Delete this task?'))return;
  const {error,count}=await supabase.from('crm_tasks').delete({count:'exact'}).eq('id',t.id);
  if(error||!count)return setError('Only the person who created a task can delete it.');
  tasksChanged();void load();
 }
 const open=tasks.filter(t=>!t.completed_at),done=tasks.filter(t=>t.completed_at);
 return <div className="crm-panel"><div className="crm-panel-heading"><h3>Follow-ups</h3>{canEdit&&!adding&&<button className="crm-secondary !py-1 !text-xs" onClick={()=>setAdding(true)}><Plus size={14}/>Add task</button>}</div>
  {adding&&<TaskForm team={team} canAssign={canAssign} selfId={user?.id} leadId={leadId} contactId={contactId} onCancel={()=>setAdding(false)} onSaved={()=>{setAdding(false);tasksChanged();void load();}}/>}
  {error&&<p role="alert" className="px-5 pt-3 text-sm text-red-700">{error}</p>}
  <ul className="divide-y text-sm dark:divide-zinc-800">
   {[...open,...done].map(t=>{const late=isOverdue(t);return <li key={t.id} className="flex items-start gap-3 px-5 py-3">
    <button disabled={busy||!canEdit} aria-label={t.completed_at?'Mark as not done':'Mark as done'} onClick={()=>toggle(t)} className="mt-0.5 text-gray-400 hover:text-[#7954f7] disabled:opacity-50">{t.completed_at?<CheckCircle2 size={18} className="text-emerald-600"/>:<Circle size={18}/>}</button>
    <div className="min-w-0 flex-1"><p className={'break-words '+(t.completed_at?'text-gray-400 line-through':'font-medium')}>{t.title}{t.priority==='high'&&!t.completed_at&&<span className="ml-2 crm-chip !bg-orange-50 !py-0 !text-[11px] !text-orange-700">High</span>}</p>
     {t.notes&&<p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-gray-500">{t.notes}</p>}
     <p className={'mt-0.5 text-xs '+(late?'font-medium text-red-700':'text-gray-500')}>{late&&<AlertTriangle size={12} className="mr-1 inline"/>}{late?'Overdue · ':''}{dueLabel(t.due_at)} · {name(t.assigned_to)}</p></div>
    {(t.created_by===user?.id||isSuperAdmin)&&<button aria-label="Delete task" className="text-gray-300 hover:text-red-700" onClick={()=>remove(t)}><Trash2 size={14}/></button>}
   </li>;})}
   {!loading&&!tasks.length&&!adding&&<li className="px-5 py-4 text-gray-500">No follow-ups yet.</li>}
   {loading&&<li className="px-5 py-4 text-gray-500">Loading...</li>}
  </ul>
 </div>;
}

export function TaskForm({team,canAssign,selfId,leadId,contactId,onCancel,onSaved}:{team:TeamMember[];canAssign:boolean;selfId?:string;leadId?:string;contactId?:string;onCancel:()=>void;onSaved:()=>void}){
 const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);tomorrow.setHours(10,0,0,0);
 const [title,setTitle]=useState(''),[notes,setNotes]=useState(''),[due,setDue]=useState(toLocalInput(tomorrow)),[owner,setOwner]=useState(selfId||''),[priority,setPriority]=useState<'low'|'normal'|'high'>('normal');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(){
  if(!title.trim())return setError('Enter what needs to be done.');
  const d=due?new Date(due):null;if(d&&!Number.isFinite(d.getTime()))return setError('Enter a valid deadline.');
  setBusy(true);setError('');
  const {error}=await supabase.from('crm_tasks').insert({title:title.trim(),notes:notes.trim()||null,due_at:d?d.toISOString():null,priority,assigned_to:owner||null,lead_id:leadId||null,contact_id:contactId||null});
  setBusy(false);
  if(error)return setError(errorText(error,'Unable to add this task. You may not have permission.'));
  onSaved();
 }
 const people=team.filter(t=>t.status==='active');
 return <div className="space-y-3 border-b p-5 text-sm dark:border-zinc-800">
  <input autoFocus aria-label="Task" className="crm-input" placeholder="e.g. Call back about the quote" maxLength={200} value={title} onChange={e=>setTitle(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void save();}}/>
  <div className="grid gap-3 sm:grid-cols-3">
   <label className="block"><span className="text-xs text-gray-500">Deadline</span><input type="datetime-local" className="crm-input mt-1" value={due} onChange={e=>setDue(e.target.value)}/></label>
   <label className="block"><span className="text-xs text-gray-500">Assigned to</span><select className="crm-input mt-1" value={owner} onChange={e=>setOwner(e.target.value)} disabled={!canAssign}>
    {canAssign&&<option value="">Nobody</option>}{(canAssign?people:people.filter(p=>p.id===selfId)).map(p=><option key={p.id} value={p.id}>{p.id===selfId?'Me':p.name}</option>)}{!canAssign&&!people.some(p=>p.id===selfId)&&<option value={selfId}>Me</option>}</select></label>
   <label className="block"><span className="text-xs text-gray-500">Priority</span><select className="crm-input mt-1" value={priority} onChange={e=>setPriority(e.target.value as typeof priority)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></label>
  </div>
  <textarea aria-label="Task notes" className="crm-input min-h-[60px]" placeholder="Notes (optional)" maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/>
  {error&&<p role="alert" className="text-red-700">{error}</p>}
  <div className="flex justify-end gap-2"><button className="crm-secondary" onClick={onCancel}>Cancel</button><button className="crm-primary" disabled={busy} onClick={save}>{busy?'Saving...':'Save task'}</button></div>
 </div>;
}
