'use client';
import {Suspense,useCallback,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {useRouter,useSearchParams} from 'next/navigation';
import {Plus,Search,RefreshCw,Pencil,Trash2,Mail,Phone,StickyNote,Inbox} from 'lucide-react';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {CustomerDialog} from '@/components/dashboard/customer-dialog';
import {WorkStatusPill} from '@/components/dashboard/work-status-pill';
import {supabase} from '@/lib/supabase';
import {loadTeam,type TeamMember} from '@/lib/leads';
import {CUSTOMER_FIELDS,PLATFORMS,WORK_STATUSES,type Customer} from '@/lib/customers';

type Row=Customer&{crm_customer_notes:{count:number}[]};
const PAGE=25;
const when=(d:string)=>new Date(d).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});

export default function CustomersPage(){return <PermissionGate module="customers"><Suspense><Customers/></Suspense></PermissionGate>;}

function Customers(){
 const {can}=useDashboard();const router=useRouter();const params=useSearchParams();
 const [team,setTeam]=useState<TeamMember[]>([]),[platforms,setPlatforms]=useState<string[]>([]);
 const [search,setSearch]=useState(''),[debounced,setDebounced]=useState('');
 const [platform,setPlatform]=useState(params.get('platform')||''),[status,setStatus]=useState(params.get('status')||''),[member,setMember]=useState(params.get('member')||'');
 const [rows,setRows]=useState<Row[]>([]),[total,setTotal]=useState(0),[page,setPage]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[version,setVersion]=useState(0);
 const [editing,setEditing]=useState<Customer|null|'new'>(null),[busy,setBusy]=useState(false);
 const canCreate=can('customers','create'),canEdit=can('customers','edit'),canDelete=can('customers','delete');
 useEffect(()=>{const t=setTimeout(()=>setDebounced(search),300);return()=>clearTimeout(t);},[search]);
 useEffect(()=>{loadTeam().then(setTeam).catch(()=>{});},[]);
 useEffect(()=>{supabase.from('crm_customers').select('platform').limit(2000).then(({data})=>{
  const seen=new Map<string,string>();for(const p of [...PLATFORMS,...((data||[]) as {platform:string}[]).map(r=>r.platform)])if(!seen.has(p.toLowerCase()))seen.set(p.toLowerCase(),p);
  setPlatforms(Array.from(seen.values()));});},[version]);
 useEffect(()=>{setPage(0);},[debounced,platform,status,member]);
 const query=useCallback(()=>{
  let q=supabase.from('crm_customers').select(CUSTOMER_FIELDS+',crm_customer_notes(count)',{count:'exact'});
  const s=debounced.trim().replace(/[%,()*\\]/g,' ').trim();
  if(s)q=q.or(`name.ilike.%${s}%,email.ilike.%${s}%,phone.ilike.%${s}%,project_name.ilike.%${s}%,platform.ilike.%${s}%`);
  if(platform)q=q.ilike('platform',platform.replace(/[%_\\]/g,m=>'\\'+m));
  if(status==='active')q=q.in('work_status',['not_started','in_progress','in_review','on_hold']);else if(status)q=q.eq('work_status',status);
  if(member==='none')q=q.is('assigned_to',null);else if(member)q=q.eq('assigned_to',member);
  return q.order('updated_at',{ascending:false}).order('id');
 },[debounced,platform,status,member]);
 useEffect(()=>{let active=true;setLoading(true);setError('');
  query().range(page*PAGE,page*PAGE+PAGE-1).then(({data,count,error})=>{if(!active)return;
   if(error)setError(/relation|does not exist|schema cache/i.test(error.message)?'Run the latest database update to use Customers.':'Unable to load customers.');
   else{setRows((data||[]) as unknown as Row[]);setTotal(count||0);}
   setLoading(false);});
  return()=>{active=false;};
 },[query,page,version]);
 const memberName=useCallback((id:string|null)=>id?team.find(t=>t.id===id)?.name||'Former team member':'',[team]);
 const activeTeam=useMemo(()=>team.filter(t=>t.status==='active'),[team]);
 async function remove(c:Customer){
  if(!confirm(`Delete ${c.name}? Their progress notes are deleted too. This cannot be undone.`))return;
  setBusy(true);setError('');setNotice('');
  const {error,count}=await supabase.from('crm_customers').delete({count:'exact'}).eq('id',c.id);
  setBusy(false);
  if(error||!count){setError('Unable to delete this customer. You may not have permission.');return;}
  setNotice(`${c.name} deleted.`);setVersion(v=>v+1);
 }
 const pages=Math.max(1,Math.ceil(total/PAGE));
 const filtered=!!(debounced||platform||status||member);

 return <div className="space-y-5">
  <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">Customers</h2><p className="mt-1 text-sm text-gray-500">Existing clients from every platform, their projects and the full history of the work.</p></div>
   {canCreate&&<button className="crm-primary" onClick={()=>setEditing('new')}><Plus size={16}/>Add customer</button>}</div>
  <div className="crm-panel flex flex-wrap gap-3 p-4">
   <label className="relative min-w-[220px] flex-1"><Search size={16} className="absolute left-3 top-3 text-gray-400"/><input aria-label="Search customers" className="crm-input !pl-9" placeholder="Search name, email, phone or project..." value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <select aria-label="Platform" className="crm-input !w-auto" value={platform} onChange={e=>setPlatform(e.target.value)}><option value="">All platforms</option>{platforms.map(p=><option key={p} value={p}>{p}</option>)}</select>
   <select aria-label="Work status" className="crm-input !w-auto" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Any status</option><option value="active">Active (not finished)</option>{WORK_STATUSES.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select>
   {activeTeam.length>0&&<select aria-label="Team member" className="crm-input !w-auto" value={member} onChange={e=>setMember(e.target.value)}><option value="">Anyone</option><option value="none">Not assigned</option>{activeTeam.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}
   <button aria-label="Refresh" className="crm-secondary" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/></button>
  </div>
  {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  <div className="crm-panel overflow-x-auto"><table className="crm-table min-w-[900px]">
   <thead><tr><th>Customer</th><th>Platform</th><th>Project</th><th>Work status</th><th>Assigned to</th><th>Updated</th>{(canEdit||canDelete)&&<th className="w-24"><span className="sr-only">Actions</span></th>}</tr></thead>
   <tbody>
    {!loading&&rows.map(c=>{const notes=c.crm_customer_notes?.[0]?.count||0;return <tr key={c.id} className="cursor-pointer" onClick={()=>router.push('/dashboard/customers/'+c.id)}>
     <td><Link href={'/dashboard/customers/'+c.id} onClick={e=>e.stopPropagation()} className="block min-w-0"><span className="font-medium">{c.name}</span><span className="flex flex-wrap gap-x-3 text-xs text-gray-500">{c.email&&<span className="inline-flex items-center gap-1"><Mail size={11}/>{c.email}</span>}{c.phone&&<span className="inline-flex items-center gap-1"><Phone size={11}/>{c.phone}</span>}</span></Link></td>
     <td><span className="crm-chip">{c.platform}</span>{c.lead_id&&<span className="ml-1.5 inline-flex items-center gap-1 text-xs text-gray-500" title="Converted from a lead"><Inbox size={11}/>Lead</span>}</td>
     <td className="max-w-[240px]"><span className="block truncate">{c.project_name||<span className="text-gray-400">-</span>}</span>{notes>0&&<span className="inline-flex items-center gap-1 text-xs text-gray-500"><StickyNote size={11}/>{notes} note{notes>1?'s':''}</span>}</td>
     <td><WorkStatusPill status={c.work_status}/></td>
     <td className="text-gray-600 dark:text-gray-300">{memberName(c.assigned_to)||<span className="text-gray-400">Not assigned</span>}</td>
     <td className="whitespace-nowrap text-gray-500">{when(c.updated_at)}</td>
     {(canEdit||canDelete)&&<td onClick={e=>e.stopPropagation()}><div className="flex justify-end gap-1">
      {canEdit&&<button className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-zinc-800 dark:hover:text-white" aria-label={'Edit '+c.name} title="Edit" onClick={()=>setEditing(c)}><Pencil size={15}/></button>}
      {canDelete&&<button className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/40" aria-label={'Delete '+c.name} title="Delete" disabled={busy} onClick={()=>remove(c)}><Trash2 size={15}/></button>}
     </div></td>}
    </tr>;})}
    {(loading||!rows.length)&&<tr><td colSpan={7} className="p-10 text-center text-gray-500">{loading?'Loading customers...':error?'':filtered?'No customers match these filters.':canCreate?'No customers yet. Add your existing clients, or convert a lead from its page.':'No customers yet.'}</td></tr>}
   </tbody></table>
   <div className="flex items-center justify-between border-t px-5 py-3 text-sm dark:border-zinc-800"><span className="text-gray-500">{total.toLocaleString()} customer{total===1?'':'s'} · Page {page+1} of {pages}</span><div className="flex gap-2"><button className="crm-secondary !py-1.5" disabled={page===0||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="crm-secondary !py-1.5" disabled={page>=pages-1||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div></div>
  </div>
  {editing&&<CustomerDialog customer={editing==='new'?null:editing} team={team} onClose={()=>setEditing(null)} onSaved={c=>{const isNew=editing==='new';setEditing(null);setVersion(v=>v+1);if(isNew)router.push('/dashboard/customers/'+c.id);else setNotice(`${c.name} saved.`);}}/>}
 </div>;
}
