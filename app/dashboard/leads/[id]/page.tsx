'use client';
import {use,useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {ArrowLeft,Mail,Phone,Globe,Trash2,Send,Tag,X,Clock,UserCheck,StickyNote,Pencil,Sparkles,BookUser,ShieldAlert,ShieldCheck,Briefcase,MapPin} from 'lucide-react';
import {CustomerDialog} from '@/components/dashboard/customer-dialog';
import {flagEmoji} from '@/lib/geo';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {StatusPill} from '@/components/dashboard/status-pill';
import {TasksPanel} from '@/components/dashboard/tasks-panel';
import {useLostReason} from '@/components/dashboard/lost-reason-dialog';
import {useAuth} from '@/lib/auth-context';
import {supabase} from '@/lib/supabase';
import {siteName} from '@/lib/dashboard-data';
import {LEAD_STATUSES,statusLabel} from '@/lib/permissions';
import {LEAD_FIELDS,leadFields,leadTitle,leadsChanged,loadTeam,type LeadRow,type TeamMember} from '@/lib/leads';

type Note={id:string;author_name:string;body:string;created_at:string};
type Activity={id:string;actor_name:string;kind:string;detail:Record<string,any>;created_at:string};
type Site={id:string;site_url:string};
type Dupe={id:string;contact_name:string|null;contact_email:string|null;contact_phone:string|null;type:'form'|'call';created_at:string;status:string};

export default function LeadPage({params}:{params:Promise<{id:string}>}){
 const {id}=use(params);
 return <PermissionGate module="leads"><Lead id={id}/></PermissionGate>;
}
const when=(d:string)=>new Date(d).toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});

function describe(a:Activity){
 switch(a.kind){
  case 'created':return a.actor_name==='Website'?'Lead received from the website':'Lead added';
  case 'status':return `Status changed from ${statusLabel(a.detail.from)} to ${statusLabel(a.detail.to)}`;
  case 'assigned':return a.detail.to?`Assigned to ${a.detail.to_name||'a team member'}`:'Unassigned';
  case 'note':return 'Note: '+(a.detail.preview||'');
  case 'updated':return 'Updated '+((a.detail.fields as string[]|undefined)||[]).join(', ');
  case 'spam':return a.detail.spam?'Marked as spam':'Restored from spam (not spam)';
  case 'customer':return 'Converted to customer'+(a.detail.name?': '+a.detail.name:'');
  default:return a.kind;
 }
}

function Lead({id}:{id:string}){
 const {can}=useDashboard();const {user}=useAuth();const router=useRouter();
 const [lead,setLead]=useState<LeadRow|null>(null),[site,setSite]=useState<Site|null>(null),[team,setTeam]=useState<TeamMember[]>([]);
 const [notes,setNotes]=useState<Note[]>([]),[activity,setActivity]=useState<Activity[]>([]),[dupes,setDupes]=useState<Dupe[]>([]);
 const [loading,setLoading]=useState(true),[missing,setMissing]=useState(false),[error,setError]=useState(''),[saving,setSaving]=useState(false);
 const [contactId,setContactId]=useState<string|null>(null);const {ask:askLost,dialog:lostDialog}=useLostReason();
 const [note,setNote]=useState(''),[newTag,setNewTag]=useState('');
 const [customerId,setCustomerId]=useState<string|null>(null),[converting,setConverting]=useState(false);
 const canEdit=can('leads','edit'),canAssign=can('leads','assign');

 const load=useCallback(async()=>{
  const {data,error}=await supabase.from('leads').select(LEAD_FIELDS).eq('id',id).maybeSingle();
  if(error){setError('Unable to load this lead.');setLoading(false);return;}
  if(!data){setMissing(true);setLoading(false);return;}
  const l=data as unknown as LeadRow;setLead(l);
  const [s,n,a]=await Promise.all([
   supabase.from('site_dashboard').select('id,site_url').eq('id',l.site_id).maybeSingle(),
   supabase.from('crm_lead_notes').select('id,author_name,body,created_at').eq('lead_id',id).order('created_at',{ascending:false}).limit(200),
   supabase.from('crm_lead_activity').select('id,actor_name,kind,detail,created_at').eq('lead_id',id).order('created_at',{ascending:false}).limit(200),
  ]);
  supabase.from('crm_contact_leads').select('contact_id').eq('lead_id',id).maybeSingle().then(r=>setContactId(r.data?.contact_id||null));
  if(can('customers'))supabase.from('crm_customers').select('id').eq('lead_id',id).maybeSingle().then(r=>setCustomerId(r.data?.id||null));
  setSite((s.data as Site)||null);setNotes((n.data||[]) as Note[]);setActivity((a.data||[]) as Activity[]);
  const match=[l.contact_email?`contact_email.eq.${l.contact_email.replace(/[(),]/g,'')}`:'',l.contact_phone&&l.contact_phone.replace(/\D/g,'').length>=6?`contact_phone.eq.${l.contact_phone.replace(/[(),]/g,'')}`:''].filter(Boolean);
  if(match.length){const d=await supabase.from('leads').select('id,contact_name,contact_email,contact_phone,type,created_at,status').or(match.join(',')).neq('id',id).order('created_at',{ascending:false}).limit(10);setDupes((d.data||[]) as Dupe[]);}
  else setDupes([]);
  setLoading(false);
 },[id]);
 useEffect(()=>{setLoading(true);setMissing(false);void load();loadTeam().then(setTeam).catch(()=>{});},[load]);
 // Opening a lead marks it read for this person.
 useEffect(()=>{if(!lead||!user)return;supabase.from('lead_read_receipts').upsert({user_id:user.id,lead_id:lead.id},{onConflict:'user_id,lead_id',ignoreDuplicates:true}).then(()=>leadsChanged());},[lead?.id,user?.id]);

 async function patch(change:Partial<LeadRow>){
  if(!lead)return;setSaving(true);setError('');
  const {data,error}=await supabase.from('leads').update(change).eq('id',lead.id).select(LEAD_FIELDS).maybeSingle();
  setSaving(false);
  if(error){setError(/not allowed|active team member|at most 20/.test(error.message)?error.message:'Unable to save. You may not have permission for this change.');return;}
  if(!data){setError('Saved, but this lead is no longer visible to you.');setLead(null);setMissing(true);leadsChanged();return;}
  setLead(data as unknown as LeadRow);leadsChanged();
  const a=await supabase.from('crm_lead_activity').select('id,actor_name,kind,detail,created_at').eq('lead_id',lead.id).order('created_at',{ascending:false}).limit(200);setActivity((a.data||[]) as Activity[]);
 }
 async function changeStatus(status:LeadRow['status']){
  if(!lead||status===lead.status)return;
  if(status==='lost'){
   const reason=await askLost(1);if(!reason)return;
   await patch({status:'lost',lost_reason:reason});
   if(user)await supabase.from('crm_lead_notes').insert({lead_id:lead.id,author_id:user.id,body:'Lost reason: '+reason});
   void load();return;
  }
  await patch(lead.lost_reason?{status,lost_reason:null}:{status});
 }
 async function addNote(){
  if(!lead||!user||!note.trim())return;setSaving(true);setError('');
  const {error}=await supabase.from('crm_lead_notes').insert({lead_id:lead.id,author_id:user.id,body:note.trim()});
  setSaving(false);
  if(error){setError('Unable to add the note.');return;}
  setNote('');void load();
 }
 async function remove(){
  if(!lead||!confirm('Delete this lead permanently? Its notes and history are deleted too. This cannot be undone.'))return;
  setSaving(true);const {error,count}=await supabase.from('leads').delete({count:'exact'}).eq('id',lead.id);setSaving(false);
  if(error||!count){setError('Unable to delete this lead.');return;}
  leadsChanged();router.push('/dashboard/leads');
 }
 function addTag(){const t=newTag.trim();if(!lead||!t)return;setNewTag('');if(!lead.tags.includes(t))void patch({tags:[...lead.tags,t]});}

 if(loading)return <p className="p-10 text-center text-gray-500">Loading lead...</p>;
 if(missing||!lead)return <div className="crm-panel p-10 text-center"><p className="font-medium">This lead does not exist or you do not have access to it.</p><Link href="/dashboard/leads" className="mt-4 inline-block text-sm text-[#7954f7] underline">Back to leads</Link></div>;
 const owners=team.filter(t=>t.status==='active'||t.id===lead.assigned_to);
 const ownerName=team.find(t=>t.id===lead.assigned_to)?.name;
 const fields=leadFields(lead);
 const meta=lead.data||{};

 return <div className="space-y-5">
  <Link href="/dashboard/leads" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white"><ArrowLeft size={15}/>All leads</Link>
  <div className="flex flex-wrap items-start justify-between gap-4">
   <div><div className="flex flex-wrap items-center gap-3"><h2 className="text-xl font-semibold">{leadTitle(lead)}</h2><StatusPill status={lead.status}/>{lead.priority==='high'&&<span className="crm-chip !bg-orange-50 !text-orange-700">High priority</span>}</div>
    <p className="mt-1 text-sm text-gray-500">{lead.type==='call'?'Phone call':'Form submission'} from {site?siteName(site.site_url):'a website'} · {when(lead.created_at)}{lead.source?' · '+lead.source:''}</p></div>
   <div className="flex flex-wrap gap-2">
    {customerId?<Link href={'/dashboard/customers/'+customerId} className="crm-secondary"><Briefcase size={16}/>View customer</Link>
     :can('customers','create')&&!lead.is_spam&&<button className="crm-primary" disabled={saving} onClick={()=>setConverting(true)}><Briefcase size={16}/>Convert to customer</button>}
    {canEdit&&(lead.is_spam
     ?<button className="crm-secondary" disabled={saving} onClick={()=>patch({is_spam:false} as Partial<LeadRow>)}><ShieldCheck size={16}/>Not spam</button>
     :<button className="crm-secondary" disabled={saving} onClick={()=>patch({is_spam:true} as Partial<LeadRow>)}><ShieldAlert size={16}/>Mark as spam</button>)}
    {can('leads','delete')&&<button className="crm-secondary !text-red-700" disabled={saving} onClick={remove}><Trash2 size={16}/>Delete</button>}
   </div>
  </div>
  {lead.is_spam&&<p role="status" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"><ShieldAlert size={16} className="mt-0.5 shrink-0"/><span>This lead is in Spam{lead.spam_at?' since '+when(lead.spam_at):''}. It is left out of your leads, pipeline, overview and reports.{canEdit?' Choose "Not spam" to restore it.':''}</span></p>}
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  <div className="grid gap-5 xl:grid-cols-3">
   <div className="space-y-5 xl:col-span-2">
    <div className="crm-panel"><div className="crm-panel-heading"><h3>Contact</h3></div><div className="grid gap-4 p-5 sm:grid-cols-3 text-sm">
     <div><p className="text-xs text-gray-500">Name</p><p className="mt-1 font-medium">{lead.contact_name||'-'}</p></div>
     <div><p className="text-xs text-gray-500">Email</p>{lead.contact_email?<a className="mt-1 flex items-center gap-1.5 font-medium text-[#7954f7] dark:text-violet-200" href={'mailto:'+lead.contact_email}><Mail size={14}/>{lead.contact_email}</a>:<p className="mt-1">-</p>}</div>
     <div><p className="text-xs text-gray-500">Phone</p>{lead.contact_phone?<a className="mt-1 flex items-center gap-1.5 font-medium text-[#7954f7] dark:text-violet-200" href={'tel:'+lead.contact_phone.replace(/[^\d+]/g,'')}><Phone size={14}/>{lead.contact_phone}</a>:<p className="mt-1">-</p>}</div>
    </div></div>
    <div className="crm-panel"><div className="crm-panel-heading"><h3>What they submitted</h3>{typeof meta.form_title==='string'&&<span className="text-xs font-normal text-gray-500">{meta.form_title}</span>}</div>
     {fields.length?<dl className="divide-y text-sm dark:divide-zinc-800">{fields.map(([k,v],i)=><div key={k+i} className="grid gap-1 px-5 py-3 sm:grid-cols-3"><dt className="text-gray-500">{k}</dt><dd className="whitespace-pre-wrap break-words sm:col-span-2">{v}</dd></div>)}</dl>:<p className="p-5 text-sm text-gray-500">No form fields were sent with this lead.</p>}
     {typeof meta.crm_page_url==='string'&&<p className="flex items-center gap-1.5 border-t px-5 py-3 text-xs text-gray-500 dark:border-zinc-800"><Globe size={13}/>Submitted on <span className="break-all">{meta.crm_page_url}</span></p>}
    </div>
    <div className="crm-panel"><div className="crm-panel-heading"><h3>Notes</h3><span className="text-xs font-normal text-gray-500">Visible to everyone who can see this lead</span></div>
     {canEdit&&<div className="border-b p-5 dark:border-zinc-800"><textarea aria-label="New note" className="crm-input min-h-[80px]" placeholder="Add a note: call outcome, next step, what they need..." value={note} maxLength={5000} onChange={e=>setNote(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey))void addNote();}}/><div className="mt-2 flex justify-end"><button className="crm-primary" disabled={saving||!note.trim()} onClick={addNote}><Send size={15}/>Add note</button></div></div>}
     <div className="divide-y dark:divide-zinc-800">{notes.map(n=><div key={n.id} className="px-5 py-4"><p className="text-xs text-gray-500"><span className="font-medium text-gray-700 dark:text-gray-200">{n.author_name||'Team member'}</span> · {when(n.created_at)}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{n.body}</p></div>)}{!notes.length&&<p className="p-5 text-sm text-gray-500">No notes yet.</p>}</div>
    </div>
   </div>
   <div className="space-y-5">
    <div className="crm-panel"><div className="crm-panel-heading"><h3>Pipeline</h3></div><div className="space-y-4 p-5 text-sm">
     <label className="block"><span className="text-xs text-gray-500">Status</span>{canEdit?<select className="crm-input mt-1" disabled={saving} value={lead.status} onChange={e=>void changeStatus(e.target.value as LeadRow['status'])}>{LEAD_STATUSES.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select>:<p className="mt-1"><StatusPill status={lead.status}/></p>}</label>
     {lead.status==='lost'&&<p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-200"><span className="font-semibold">Lost reason:</span> {lead.lost_reason||'Not recorded'}{canEdit&&<button className="ml-2 underline" onClick={async()=>{const r=await askLost(1);if(r){await patch({lost_reason:r});if(user)await supabase.from('crm_lead_notes').insert({lead_id:lead.id,author_id:user.id,body:'Lost reason: '+r});void load();}}}>{lead.lost_reason?'Change':'Add'}</button>}</p>}
     <label className="block"><span className="text-xs text-gray-500">Owner</span>{canAssign?<select className="crm-input mt-1" disabled={saving} value={lead.assigned_to||''} onChange={e=>patch({assigned_to:e.target.value||null})}><option value="">Unassigned</option>{owners.map(t=><option key={t.id} value={t.id}>{t.name}{t.status!=='active'?' (suspended)':''}</option>)}</select>:<p className="mt-1 font-medium">{ownerName||(lead.assigned_to?'Team member':'Unassigned')}</p>}</label>
     <label className="block"><span className="text-xs text-gray-500">Priority</span>{canEdit?<select className="crm-input mt-1" disabled={saving} value={lead.priority} onChange={e=>patch({priority:e.target.value as LeadRow['priority']})}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select>:<p className="mt-1 font-medium capitalize">{lead.priority}</p>}</label>
     <div><span className="text-xs text-gray-500">Tags</span><div className="mt-1 flex flex-wrap gap-1.5">{lead.tags.map(t=><span key={t} className="crm-chip"><Tag size={11}/>{t}{canEdit&&<button aria-label={'Remove tag '+t} onClick={()=>patch({tags:lead.tags.filter(x=>x!==t)})}><X size={11}/></button>}</span>)}{!lead.tags.length&&<span className="text-gray-500">No tags</span>}</div>
      {canEdit&&<div className="mt-2 flex gap-2"><input aria-label="New tag" className="crm-input !py-1.5" placeholder="Add a tag" maxLength={40} value={newTag} onChange={e=>setNewTag(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')addTag();}}/><button className="crm-secondary !py-1.5" disabled={!newTag.trim()||saving} onClick={addTag}>Add</button></div>}</div>
    </div></div>
    <VisitorPanel lead={lead}/>
    <TasksPanel leadId={lead.id} team={team}/>
    {contactId&&<Link href={'/dashboard/contacts/'+contactId} className="crm-panel flex items-center gap-3 p-4 text-sm hover:border-[#7954f7]"><BookUser size={18} className="text-[#7954f7] dark:text-violet-200"/><span><span className="font-medium">Contact profile</span><span className="block text-xs text-gray-500">All their leads, history and follow-ups</span></span></Link>}
    {dupes.length>0&&<div className="crm-panel border-amber-200"><div className="crm-panel-heading"><h3>Same contact</h3><span className="text-xs font-normal text-gray-500">{dupes.length} other lead{dupes.length>1?'s':''}</span></div><div className="divide-y text-sm dark:divide-zinc-800">{dupes.map(d=><Link key={d.id} href={'/dashboard/leads/'+d.id} className="flex items-center justify-between gap-2 px-5 py-3 hover:bg-gray-50 dark:hover:bg-zinc-900"><span><span className="font-medium">{leadTitle(d)}</span><span className="block text-xs text-gray-500">{when(d.created_at)}</span></span><StatusPill status={d.status}/></Link>)}</div></div>}
    <div className="crm-panel"><div className="crm-panel-heading"><h3>History</h3></div><ol className="space-y-4 p-5">{activity.map(a=>{const Icon=a.kind==='created'?Sparkles:a.kind==='assigned'?UserCheck:a.kind==='note'?StickyNote:a.kind==='status'?Clock:Pencil;return <li key={a.id} className="flex gap-3 text-sm"><span className="mt-0.5 rounded-full bg-gray-100 p-1.5 text-gray-500 dark:bg-zinc-800"><Icon size={13}/></span><div className="min-w-0"><p className="break-words">{describe(a)}</p><p className="text-xs text-gray-500">{a.actor_name} · {when(a.created_at)}</p></div></li>;})}{!activity.length&&<li className="text-sm text-gray-500">No history yet.</li>}</ol></div>
    {can('websites','view')&&<Link href={'/dashboard/sites/'+lead.site_id} className="block text-sm text-gray-500 underline">Open website page</Link>}
   </div>
  </div>
  {lostDialog}
  {converting&&<CustomerDialog team={team} lead={{id:lead.id,canMarkConverted:canEdit&&lead.status!=='won'}}
   initial={{name:lead.contact_name||'',email:lead.contact_email||'',phone:lead.contact_phone||'',platform:'Website',assigned_to:lead.assigned_to||'',work_status:'not_started'}}
   onClose={()=>setConverting(false)} onSaved={c=>{setConverting(false);setCustomerId(c.id);leadsChanged();router.push('/dashboard/customers/'+c.id);}}/>}
 </div>;
}

/** Where the visitor was when they sent the lead. */
function VisitorPanel({lead}:{lead:LeadRow}){
 const g=lead.geo||{};
 const country=lead.geo_country_name||g.country_name||lead.geo_country;
 const rows:[string,string|undefined][]=[
  ['IP address',lead.visitor_ip||undefined],
  ['Country',country?`${flagEmoji(lead.geo_country)} ${country}${lead.geo_country&&country!==lead.geo_country?' ('+lead.geo_country+')':''}`.trim():undefined],
  ['Region',lead.geo_region||g.region||g.region_code],
  ['City',lead.geo_city||g.city],
  ['Postal code',g.postal],
  ['Time zone',g.timezone],
  ['Coordinates',typeof g.latitude==='number'&&typeof g.longitude==='number'?`${g.latitude.toFixed(4)}, ${g.longitude.toFixed(4)} (approximate)`:undefined],
  ['Network',[g.isp||g.org,g.asn?'AS'+String(g.asn).replace(/^AS/i,''):''].filter(Boolean).join(' · ')||undefined],
  ['Connection',g.connection?g.connection.charAt(0).toUpperCase()+g.connection.slice(1):undefined],
  ['Browser',lead.user_agent||undefined],
 ];
 const shown=rows.filter(([,v])=>v);
 return <div className="crm-panel"><div className="crm-panel-heading"><h3 className="flex items-center gap-2"><MapPin size={16}/>Visitor location</h3></div>
  {shown.length?<dl className="divide-y text-sm dark:divide-zinc-800">{shown.map(([k,v])=><div key={k} className="grid grid-cols-3 gap-2 px-5 py-2.5"><dt className="text-gray-500">{k}</dt><dd className={'col-span-2 break-words '+(k==='IP address'?'font-mono text-xs leading-5':'')}>{v}</dd></div>)}</dl>
   :<p className="p-5 text-sm text-gray-500">Unknown. The website did not send the visitor&apos;s IP address with this lead.</p>}
  {lead.visitor_ip&&!lead.geo_country&&<p className="border-t px-5 py-2.5 text-xs text-gray-500 dark:border-zinc-800">The location for this IP address could not be found (private network, or the lookup service did not answer).</p>}
  {g.source&&<p className="border-t px-5 py-2.5 text-xs text-gray-500 dark:border-zinc-800">Located by {g.source}{g.looked_up_at?' on '+when(g.looked_up_at):''}. IP locations are approximate.</p>}
 </div>;
}
