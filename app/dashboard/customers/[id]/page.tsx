'use client';
import {use,useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {ArrowLeft,Mail,Phone,Pencil,Trash2,Send,Inbox,CalendarDays,X,Check} from 'lucide-react';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {CustomerDialog} from '@/components/dashboard/customer-dialog';
import {WorkStatusPill} from '@/components/dashboard/work-status-pill';
import {useAuth} from '@/lib/auth-context';
import {supabase} from '@/lib/supabase';
import {loadTeam,type TeamMember} from '@/lib/leads';
import {CUSTOMER_FIELDS,WORK_STATUSES,noteDate,todayIso,type Customer,type CustomerNote,type WorkStatus} from '@/lib/customers';

export default function CustomerPage({params}:{params:Promise<{id:string}>}){
 const {id}=use(params);
 return <PermissionGate module="customers"><CustomerProfile id={id}/></PermissionGate>;
}
const when=(d:string)=>new Date(d).toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});

function CustomerProfile({id}:{id:string}){
 const {can,isSuperAdmin}=useDashboard();const {user}=useAuth();const router=useRouter();
 const [c,setC]=useState<Customer|null>(null),[notes,setNotes]=useState<CustomerNote[]>([]),[team,setTeam]=useState<TeamMember[]>([]);
 const [lead,setLead]=useState<{id:string;contact_name:string|null;contact_email:string|null}|null>(null);
 const [loading,setLoading]=useState(true),[missing,setMissing]=useState(false),[error,setError]=useState(''),[saving,setSaving]=useState(false),[editing,setEditing]=useState(false);
 const [body,setBody]=useState(''),[date,setDate]=useState(todayIso());
 const [noteEdit,setNoteEdit]=useState<{id:string;body:string;date:string}|null>(null);
 const canEdit=can('customers','edit'),canDelete=can('customers','delete');

 const loadNotes=useCallback(async()=>{
  const {data}=await supabase.from('crm_customer_notes').select('id,customer_id,note_date,body,author_id,author_name,created_at,updated_at').eq('customer_id',id).order('note_date',{ascending:false}).order('created_at',{ascending:false}).limit(500);
  setNotes((data||[]) as CustomerNote[]);
 },[id]);
 const load=useCallback(async()=>{
  const {data,error}=await supabase.from('crm_customers').select(CUSTOMER_FIELDS).eq('id',id).maybeSingle();
  if(error){setError('Unable to load this customer.');setLoading(false);return;}
  if(!data){setMissing(true);setLoading(false);return;}
  const row=data as Customer;setC(row);
  if(row.lead_id&&can('leads'))supabase.from('leads').select('id,contact_name,contact_email').eq('id',row.lead_id).maybeSingle().then(r=>setLead(r.data||null));else setLead(null);
  await loadNotes();setLoading(false);
 },[id,loadNotes]);
 useEffect(()=>{setLoading(true);void load();loadTeam().then(setTeam).catch(()=>{});},[load]);

 async function setStatus(work_status:WorkStatus){
  if(!c||work_status===c.work_status)return;setSaving(true);setError('');
  const {data,error}=await supabase.from('crm_customers').update({work_status}).eq('id',c.id).select(CUSTOMER_FIELDS).maybeSingle();
  setSaving(false);
  if(error||!data){setError('Unable to change the status. You may not have permission.');return;}
  setC(data as Customer);
 }
 async function addNote(){
  if(!c||!body.trim())return;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){setError('Choose a date for the note.');return;}
  setSaving(true);setError('');
  const {error}=await supabase.from('crm_customer_notes').insert({customer_id:c.id,note_date:date,body:body.trim()});
  setSaving(false);
  if(error){setError('Unable to add the note.');return;}
  setBody('');setDate(todayIso());await loadNotes();
  // Touch the customer so lists sort by latest work.
  const {data}=await supabase.from('crm_customers').update({work_status:c.work_status}).eq('id',c.id).select(CUSTOMER_FIELDS).maybeSingle();if(data)setC(data as Customer);
 }
 async function saveNote(){
  if(!noteEdit||!noteEdit.body.trim())return;setSaving(true);setError('');
  const {error,data}=await supabase.from('crm_customer_notes').update({body:noteEdit.body.trim(),note_date:noteEdit.date}).eq('id',noteEdit.id).select('id');
  setSaving(false);
  if(error||!data?.length){setError('Unable to save the note. Only its author can change it.');return;}
  setNoteEdit(null);await loadNotes();
 }
 async function deleteNote(n:CustomerNote){
  if(!confirm('Delete this note?'))return;setSaving(true);setError('');
  const {error,count}=await supabase.from('crm_customer_notes').delete({count:'exact'}).eq('id',n.id);
  setSaving(false);
  if(error||!count){setError('Unable to delete the note. You may not have permission.');return;}
  await loadNotes();
 }
 async function remove(){
  if(!c||!confirm(`Delete ${c.name}? Their progress notes are deleted too. This cannot be undone.`))return;
  setSaving(true);const {error,count}=await supabase.from('crm_customers').delete({count:'exact'}).eq('id',c.id);setSaving(false);
  if(error||!count){setError('Unable to delete this customer.');return;}
  router.push('/dashboard/customers');
 }

 if(loading)return <p className="p-10 text-center text-gray-500">Loading customer...</p>;
 if(missing||!c)return <div className="crm-panel p-10 text-center"><p className="font-medium">This customer does not exist or you do not have access to it.</p><Link href="/dashboard/customers" className="mt-4 inline-block text-sm text-[#7954f7] underline">Back to customers</Link></div>;
 const member=(uid:string|null)=>uid?team.find(t=>t.id===uid)?.name||'Former team member':'';
 const mayChangeNote=(n:CustomerNote)=>canEdit&&(n.author_id===user?.id||isSuperAdmin);
 const mayDeleteNote=(n:CustomerNote)=>canDelete||(canEdit&&n.author_id===user?.id);

 return <div className="space-y-5">
  <Link href="/dashboard/customers" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white"><ArrowLeft size={15}/>All customers</Link>
  <div className="flex flex-wrap items-start justify-between gap-4">
   <div><div className="flex flex-wrap items-center gap-3"><h2 className="text-xl font-semibold">{c.name}</h2><WorkStatusPill status={c.work_status}/></div>
    <p className="mt-1 text-sm text-gray-500">{c.project_name||'No project name'} · {c.platform} · Added {when(c.created_at)}</p></div>
   <div className="flex flex-wrap gap-2">
    {canEdit&&<button className="crm-secondary" disabled={saving} onClick={()=>setEditing(true)}><Pencil size={16}/>Edit</button>}
    {canDelete&&<button className="crm-secondary !text-red-700" disabled={saving} onClick={remove}><Trash2 size={16}/>Delete</button>}
   </div>
  </div>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  <div className="grid gap-5 xl:grid-cols-3">
   <div className="space-y-5 xl:col-span-2">
    <div className="crm-panel"><div className="crm-panel-heading"><h3>Work progress</h3><span className="text-xs font-normal text-gray-500">{notes.length} note{notes.length===1?'':'s'}, newest first</span></div>
     {canEdit&&<div className="border-b p-5 dark:border-zinc-800">
      <textarea aria-label="New progress note" className="crm-input min-h-[90px]" placeholder="What was done, what was agreed, what comes next..." value={body} maxLength={5000} onChange={e=>setBody(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey))void addNote();}}/>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-2 text-sm text-gray-500"><CalendarDays size={15}/>Date<input type="date" aria-label="Note date" className="crm-input !w-auto !py-1.5" value={date} max={todayIso(new Date(Date.now()+86400000*366))} onChange={e=>setDate(e.target.value)}/></label>
       <button className="crm-primary" disabled={saving||!body.trim()} onClick={addNote}><Send size={15}/>Add note</button></div>
     </div>}
     <ol className="divide-y dark:divide-zinc-800">{notes.map(n=><li key={n.id} className="px-5 py-4">
      {noteEdit?.id===n.id?<div className="space-y-2">
        <textarea aria-label="Edit note" className="crm-input min-h-[80px]" value={noteEdit.body} maxLength={5000} onChange={e=>setNoteEdit({...noteEdit,body:e.target.value})}/>
        <div className="flex flex-wrap items-center justify-between gap-2"><input type="date" aria-label="Note date" className="crm-input !w-auto !py-1.5" value={noteEdit.date} onChange={e=>setNoteEdit({...noteEdit,date:e.target.value})}/>
         <div className="flex gap-2"><button className="crm-secondary !py-1.5" onClick={()=>setNoteEdit(null)}><X size={14}/>Cancel</button><button className="crm-primary !py-1.5" disabled={saving||!noteEdit.body.trim()} onClick={saveNote}><Check size={14}/>Save</button></div></div>
       </div>
      :<div className="flex gap-4">
        <div className="w-24 shrink-0 text-sm font-semibold text-[#7954f7] dark:text-violet-200">{noteDate(n.note_date)}</div>
        <div className="min-w-0 flex-1"><p className="whitespace-pre-wrap break-words text-sm">{n.body}</p><p className="mt-1 text-xs text-gray-500">{n.author_name||'Team member'} · written {when(n.created_at)}{n.updated_at&&new Date(n.updated_at).getTime()-new Date(n.created_at).getTime()>60000?' · edited':''}</p></div>
        {(mayChangeNote(n)||mayDeleteNote(n))&&<div className="flex shrink-0 gap-1">
         {mayChangeNote(n)&&<button aria-label="Edit note" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-zinc-800" onClick={()=>setNoteEdit({id:n.id,body:n.body,date:n.note_date})}><Pencil size={14}/></button>}
         {mayDeleteNote(n)&&<button aria-label="Delete note" className="rounded-lg p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40" onClick={()=>deleteNote(n)}><Trash2 size={14}/></button>}
        </div>}
       </div>}
     </li>)}{!notes.length&&<li className="p-5 text-sm text-gray-500">No progress notes yet.{canEdit?' Add the first one above to start the work history.':''}</li>}</ol>
    </div>
   </div>
   <div className="space-y-5">
    <div className="crm-panel"><div className="crm-panel-heading"><h3>Details</h3></div><div className="space-y-4 p-5 text-sm">
     <div><p className="text-xs text-gray-500">Email</p>{c.email?<a className="mt-1 flex items-center gap-1.5 break-all font-medium text-[#7954f7] dark:text-violet-200" href={'mailto:'+c.email}><Mail size={14} className="shrink-0"/>{c.email}</a>:<p className="mt-1">-</p>}</div>
     <div><p className="text-xs text-gray-500">Phone number</p>{c.phone?<a className="mt-1 flex items-center gap-1.5 font-medium text-[#7954f7] dark:text-violet-200" href={'tel:'+c.phone.replace(/[^\d+]/g,'')}><Phone size={14}/>{c.phone}</a>:<p className="mt-1">-</p>}</div>
     <div><p className="text-xs text-gray-500">Platform</p><p className="mt-1"><span className="crm-chip">{c.platform}</span></p></div>
     <div><p className="text-xs text-gray-500">Project name</p><p className="mt-1 font-medium">{c.project_name||'-'}</p></div>
     <label className="block"><span className="text-xs text-gray-500">Work status</span>{canEdit?<select className="crm-input mt-1" disabled={saving} value={c.work_status} onChange={e=>void setStatus(e.target.value as WorkStatus)}>{WORK_STATUSES.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select>:<p className="mt-1"><WorkStatusPill status={c.work_status}/></p>}</label>
     <div><p className="text-xs text-gray-500">Assigned team member</p><p className="mt-1 font-medium">{member(c.assigned_to)||'Not assigned'}</p></div>
     {c.lead_id&&<div><p className="text-xs text-gray-500">Converted from</p>{lead?<Link href={'/dashboard/leads/'+lead.id} className="mt-1 flex items-center gap-1.5 font-medium text-[#7954f7] hover:underline dark:text-violet-200"><Inbox size={14}/>{lead.contact_name||lead.contact_email||'Website lead'}</Link>:<p className="mt-1 text-gray-500">A website lead</p>}</div>}
     <p className="border-t pt-3 text-xs text-gray-500 dark:border-zinc-800">Added by {member(c.created_by)||'a team member'} on {when(c.created_at)} · Last updated {when(c.updated_at)}</p>
    </div></div>
   </div>
  </div>
  {editing&&<CustomerDialog customer={c} team={team} onClose={()=>setEditing(false)} onSaved={saved=>{setEditing(false);setC(saved);}}/>}
 </div>;
}
