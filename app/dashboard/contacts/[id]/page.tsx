'use client';
import {use,useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {ArrowLeft,Mail,Phone,Building2,Pencil,Clock,UserCheck,StickyNote,Sparkles,Copy} from 'lucide-react';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {StatusPill} from '@/components/dashboard/status-pill';
import {TasksPanel} from '@/components/dashboard/tasks-panel';
import {supabase} from '@/lib/supabase';
import {dashboardSites,siteName,type DashboardSite} from '@/lib/dashboard-data';
import {statusLabel} from '@/lib/permissions';
import {loadTeam,leadTitle,type TeamMember} from '@/lib/leads';
import {CONTACT_FIELDS,contactTitle,errorText,type Contact} from '@/lib/crm';

type Lead={id:string;site_id:string;type:'form'|'call';source:string|null;status:string;assigned_to:string|null;is_spam:boolean;created_at:string;contact_name:string|null;contact_email:string|null;contact_phone:string|null;lost_reason:string|null};
type Activity={id:string;lead_id:string;actor_name:string;kind:string;detail:Record<string,any>;created_at:string};
const when=(d:string)=>new Date(d).toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});

export default function ContactPage({params}:{params:Promise<{id:string}>}){const {id}=use(params);return <PermissionGate module="leads"><ContactProfile id={id}/></PermissionGate>;}

function describe(a:Activity){
 switch(a.kind){
  case 'created':return a.actor_name==='Website'?'New enquiry from the website':'Lead added';
  case 'status':return `Status: ${statusLabel(a.detail.from)} → ${statusLabel(a.detail.to)}`;
  case 'assigned':return a.detail.to?`Assigned to ${a.detail.to_name||'a team member'}`:'Unassigned';
  case 'note':return 'Note: '+(a.detail.preview||'');
  case 'updated':return 'Updated '+((a.detail.fields as string[]|undefined)||[]).join(', ');
  default:return a.kind;
 }
}

function ContactProfile({id}:{id:string}){
 const {can}=useDashboard();
 const [contact,setContact]=useState<Contact|null>(null),[leads,setLeads]=useState<Lead[]>([]),[activity,setActivity]=useState<Activity[]>([]),[similar,setSimilar]=useState<Contact[]>([]);
 const [sites,setSites]=useState<DashboardSite[]>([]),[team,setTeam]=useState<TeamMember[]>([]);
 const [loading,setLoading]=useState(true),[missing,setMissing]=useState(false),[error,setError]=useState(''),[editing,setEditing]=useState(false),[draft,setDraft]=useState({name:'',phone:'',company:''}),[saving,setSaving]=useState(false);
 const load=useCallback(async()=>{
  const {data,error}=await supabase.from('crm_contacts').select(CONTACT_FIELDS+',phone_key').eq('id',id).maybeSingle();
  if(error){setError('Unable to load this contact.');setLoading(false);return;}
  if(!data){setMissing(true);setLoading(false);return;}
  const c=data as unknown as Contact&{phone_key:string|null};setContact(c);
  const links=await supabase.from('crm_contact_leads').select('lead_id').eq('contact_id',id);
  const ids=(links.data||[]).map(l=>l.lead_id);
  if(ids.length){
   const [l,a]=await Promise.all([
    supabase.from('leads').select('id,site_id,type,source,status,assigned_to,is_spam,created_at,contact_name,contact_email,contact_phone,lost_reason').in('id',ids).order('created_at',{ascending:false}),
    supabase.from('crm_lead_activity').select('id,lead_id,actor_name,kind,detail,created_at').in('lead_id',ids).order('created_at',{ascending:false}).limit(300),
   ]);
   setLeads((l.data||[]) as Lead[]);setActivity((a.data||[]) as Activity[]);
  }else{setLeads([]);setActivity([]);}
  const ors=[c.phone_key?`phone_key.eq.${c.phone_key}`:'',c.name&&c.name.trim().includes(' ')?`name.ilike."${c.name.trim().replace(/[%,()*\\_"]/g,'')}"`:''].filter(Boolean);
  if(ors.length){const s=await supabase.from('crm_contacts').select(CONTACT_FIELDS).or(ors.join(',')).neq('id',id).limit(10);setSimilar((s.data||[]) as Contact[]);}else setSimilar([]);
  setLoading(false);
 },[id]);
 useEffect(()=>{setLoading(true);void load();dashboardSites().then(setSites).catch(()=>{});loadTeam().then(setTeam).catch(()=>{});},[load]);
 async function save(){
  if(!contact)return;setSaving(true);setError('');
  const {error}=await supabase.from('crm_contacts').update({name:draft.name.trim()||null,phone:draft.phone.trim()||null,company:draft.company.trim()||null}).eq('id',contact.id);
  setSaving(false);if(error)return setError(errorText(error,'Unable to save. A contact needs a name, email or phone.'));
  setEditing(false);void load();
 }
 if(loading)return <p className="p-10 text-center text-gray-500">Loading contact...</p>;
 if(missing||!contact)return <div className="crm-panel p-10 text-center"><p className="font-medium">This contact does not exist or you do not have access to it.</p><Link href="/dashboard/contacts" className="mt-4 inline-block text-sm text-[#7954f7] underline">Back to contacts</Link></div>;
 const siteLabel=(sid:string)=>siteName(sites.find(s=>s.id===sid)?.site_url||'')||'Website';
 const owner=(uid:string|null)=>uid?team.find(t=>t.id===uid)?.name||'Team member':'Unassigned';
 const won=leads.filter(l=>l.status==='won').length,lost=leads.filter(l=>l.status==='lost').length,open=leads.filter(l=>!['won','lost','archived'].includes(l.status)).length;
 const websites=Array.from(new Set(leads.map(l=>l.site_id)));
 const leadName=(lid:string)=>{const l=leads.find(x=>x.id===lid);return l?siteLabel(l.site_id):'';};
 return <div className="space-y-5">
  <Link href="/dashboard/contacts" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white"><ArrowLeft size={15}/>All contacts</Link>
  <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-xl font-semibold">{contactTitle(contact)}</h2><p className="mt-1 text-sm text-gray-500">{contact.source==='import'?'Imported':'Created from a lead'} {when(contact.created_at)}{websites.length?` · ${websites.length} website${websites.length>1?'s':''}`:''}</p></div>
   {can('leads','edit')&&!editing&&<button className="crm-secondary" onClick={()=>{setDraft({name:contact.name||'',phone:contact.phone||'',company:contact.company||''});setEditing(true);}}><Pencil size={15}/>Edit</button>}</div>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  <div className="grid gap-5 xl:grid-cols-3">
   <div className="space-y-5 xl:col-span-2">
    <div className="crm-panel"><div className="crm-panel-heading"><h3>Profile</h3></div>
     {editing?<div className="grid gap-3 p-5 text-sm sm:grid-cols-3">
      <label><span className="text-xs text-gray-500">Name</span><input className="crm-input mt-1" maxLength={200} value={draft.name} onChange={e=>setDraft(d=>({...d,name:e.target.value}))}/></label>
      <label><span className="text-xs text-gray-500">Phone</span><input className="crm-input mt-1" maxLength={40} value={draft.phone} onChange={e=>setDraft(d=>({...d,phone:e.target.value}))}/></label>
      <label><span className="text-xs text-gray-500">Company</span><input className="crm-input mt-1" maxLength={200} value={draft.company} onChange={e=>setDraft(d=>({...d,company:e.target.value}))}/></label>
      <p className="text-xs text-gray-500 sm:col-span-3">The email address identifies this contact, so it can&apos;t be changed here. Editing the profile does not change the original leads.</p>
      <div className="flex justify-end gap-2 sm:col-span-3"><button className="crm-secondary" onClick={()=>setEditing(false)}>Cancel</button><button className="crm-primary" disabled={saving} onClick={save}>Save</button></div>
     </div>:<div className="grid gap-4 p-5 text-sm sm:grid-cols-3">
      <div><p className="text-xs text-gray-500">Email</p>{contact.email?<a className="mt-1 flex items-center gap-1.5 break-all font-medium text-[#7954f7] dark:text-violet-200" href={'mailto:'+contact.email}><Mail size={14}/>{contact.email}</a>:<p className="mt-1">-</p>}</div>
      <div><p className="text-xs text-gray-500">Phone</p>{contact.phone?<a className="mt-1 flex items-center gap-1.5 font-medium text-[#7954f7] dark:text-violet-200" href={'tel:'+contact.phone.replace(/[^\d+]/g,'')}><Phone size={14}/>{contact.phone}</a>:<p className="mt-1">-</p>}</div>
      <div><p className="text-xs text-gray-500">Company</p><p className="mt-1 flex items-center gap-1.5 font-medium">{contact.company?<><Building2 size={14}/>{contact.company}</>:'-'}</p></div>
     </div>}
     <div className="grid grid-cols-2 border-t text-center text-sm sm:grid-cols-4 dark:border-zinc-800">{[['Leads',leads.length],['Open',open],['Converted',won],['Lost',lost]].map(([k,v])=><div key={k} className="border-r p-3 last:border-r-0 dark:border-zinc-800"><p className="text-lg font-semibold">{v}</p><p className="text-xs text-gray-500">{k}</p></div>)}</div>
    </div>
    <div className="crm-panel"><div className="crm-panel-heading"><h3>Leads</h3><span className="text-xs font-normal text-gray-500">{leads.length} you can see</span></div>
     <div className="divide-y text-sm dark:divide-zinc-800">{leads.map(l=><Link key={l.id} href={'/dashboard/leads/'+l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-gray-50 dark:hover:bg-zinc-900"><span className="min-w-0"><span className="font-medium">{leadTitle(l)}</span><span className="block text-xs text-gray-500">{l.type==='call'?'Call':'Form'} · {siteLabel(l.site_id)}{l.source?' · '+l.source:''} · {when(l.created_at)} · {owner(l.assigned_to)}</span>{l.status==='lost'&&l.lost_reason&&<span className="block text-xs text-red-700">Lost: {l.lost_reason}</span>}</span>{l.is_spam?<span className="crm-chip">Spam</span>:<StatusPill status={l.status}/>}</Link>)}
      {!leads.length&&<p className="p-5 text-gray-500">No leads linked to this contact that you can see.</p>}</div></div>
    <div className="crm-panel"><div className="crm-panel-heading"><h3>Lead history</h3><span className="text-xs font-normal text-gray-500">Across all their leads</span></div><ol className="space-y-4 p-5">{activity.map(a=>{const Icon=a.kind==='created'?Sparkles:a.kind==='assigned'?UserCheck:a.kind==='note'?StickyNote:a.kind==='status'?Clock:Pencil;return <li key={a.id} className="flex gap-3 text-sm"><span className="mt-0.5 rounded-full bg-gray-100 p-1.5 text-gray-500 dark:bg-zinc-800"><Icon size={13}/></span><div className="min-w-0"><p className="break-words">{describe(a)}</p><p className="text-xs text-gray-500">{a.actor_name} · {when(a.created_at)} · <Link className="underline" href={'/dashboard/leads/'+a.lead_id}>{leadName(a.lead_id)} lead</Link></p></div></li>;})}{!activity.length&&<li className="text-sm text-gray-500">No history yet.</li>}</ol></div>
   </div>
   <div className="space-y-5">
    <TasksPanel contactId={contact.id} team={team}/>
    {similar.length>0&&<div className="crm-panel border-amber-200"><div className="crm-panel-heading"><h3 className="flex items-center gap-1.5"><Copy size={15}/>Possible duplicates</h3></div><p className="px-5 pt-3 text-xs text-gray-500">Same phone number or name, different email. Nothing is merged automatically.</p><div className="divide-y text-sm dark:divide-zinc-800">{similar.map(s=><Link key={s.id} href={'/dashboard/contacts/'+s.id} className="block px-5 py-3 hover:bg-gray-50 dark:hover:bg-zinc-900"><span className="font-medium">{contactTitle(s)}</span><span className="block text-xs text-gray-500">{[s.email,s.phone].filter(Boolean).join(' · ')}</span></Link>)}</div></div>}
   </div>
  </div>
 </div>;
}
