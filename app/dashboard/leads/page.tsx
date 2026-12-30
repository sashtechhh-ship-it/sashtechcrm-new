'use client';
import {Suspense,useCallback,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {useRouter,useSearchParams} from 'next/navigation';
import {Plus,Download,Search,RefreshCw,Phone,FileText,Flame,X,List,Columns3,ArrowRightLeft,ShieldAlert,ShieldCheck} from 'lucide-react';
import {LeadLocationTag} from '@/components/dashboard/lead-location';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {NewLeadDialog} from '@/components/dashboard/new-lead-dialog';
import {StatusPill} from '@/components/dashboard/status-pill';
import {useLostReason} from '@/components/dashboard/lost-reason-dialog';
import {TransferDialog} from '@/components/dashboard/transfer-dialog';
import {markLost} from '@/lib/crm';
import {useAuth} from '@/lib/auth-context';
import {supabase} from '@/lib/supabase';
import {dashboardSites,siteName,type DashboardSite} from '@/lib/dashboard-data';
import {LEAD_STATUSES,statusLabel} from '@/lib/permissions';
import {LEAD_VIEWS,RANGES,download,leadQuery,leadTitle,leadsChanged,leadsCsv,loadTeam,rangeBounds,type LeadFilters,type LeadRow,type LeadView,type RangeKey,type TeamMember} from '@/lib/leads';

const PAGE=25;
export default function LeadsPage(){return <PermissionGate module="leads"><Suspense><Leads/></Suspense></PermissionGate>;}


function Leads(){
 const {can}=useDashboard();const {user}=useAuth();const router=useRouter();const params=useSearchParams();
 const [sites,setSites]=useState<DashboardSite[]>([]),[team,setTeam]=useState<TeamMember[]>([]);
 const [view,setView]=useState<LeadView>((params.get('view') as LeadView)||'open');
 const [site,setSite]=useState(params.get('site')||'all');
 const [range,setRange]=useState<RangeKey>((params.get('range') as RangeKey)||'all'),[customFrom,setCustomFrom]=useState(params.get('from')||''),[customTo,setCustomTo]=useState(params.get('to')||'');
 const [search,setSearch]=useState(''),[debounced,setDebounced]=useState(''),[tag,setTag]=useState(''),[owner,setOwner]=useState(params.get('owner')||'');
 const [rows,setRows]=useState<LeadRow[]>([]),[total,setTotal]=useState(0),[page,setPage]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[version,setVersion]=useState(0);
 const [selected,setSelected]=useState<Set<string>>(new Set()),[read,setRead]=useState<Set<string>>(new Set()),[adding,setAdding]=useState(false),[busy,setBusy]=useState(false);
 const canEdit=can('leads','edit'),canAssign=can('leads','assign');
 const {ask:askLost,dialog:lostDialog}=useLostReason();const [transferring,setTransferring]=useState(false);
 const [spamCount,setSpamCount]=useState<number|null>(null);const isSpamView=view==='spam';
 useEffect(()=>{const t=setTimeout(()=>setDebounced(search),300);return()=>clearTimeout(t);},[search]);
 useEffect(()=>{dashboardSites().then(setSites).catch(()=>{});loadTeam().then(setTeam).catch(()=>{});},[]);
 const bounds=useMemo(()=>rangeBounds(range,customFrom,customTo),[range,customFrom,customTo]);
 const filters:LeadFilters=useMemo(()=>({view,site,from:bounds.from,to:bounds.to,search:debounced,tag,owner}),[view,site,bounds,debounced,tag,owner]);
 useEffect(()=>{setPage(0);setSelected(new Set());},[filters]);
 useEffect(()=>{let active=true;setLoading(true);setError('');
  leadQuery(filters,user?.id).range(page*PAGE,page*PAGE+PAGE-1).then(async({data,count,error})=>{
   if(!active)return;
   if(error){setError(/column|does not exist/i.test(error.message)?'Run the Phase 1 database update to use Leads.':'Unable to load leads.');setLoading(false);return;}
   const list=(data||[]) as unknown as LeadRow[];setRows(list);setTotal(count||0);setLoading(false);
   if(list.length&&user){const r=await supabase.from('lead_read_receipts').select('lead_id').eq('user_id',user.id).in('lead_id',list.map(l=>l.id));if(active)setRead(new Set((r.data||[]).map(x=>x.lead_id)));}
  });
  return()=>{active=false;};
 },[filters,page,version,user?.id]);
 useEffect(()=>{let active=true;supabase.from('leads').select('id',{count:'exact',head:true}).eq('is_spam',true).then(({count,error})=>{if(active&&!error)setSpamCount(count||0);});return()=>{active=false;};},[version]);
 const siteLabel=useCallback((id:string)=>siteName(sites.find(s=>s.id===id)?.site_url||''),[sites]);
 const ownerName=useCallback((id:string|null)=>id?team.find(t=>t.id===id)?.name||'Former team member':'',[team]);
 const allTags=useMemo(()=>Array.from(new Set(rows.flatMap(r=>r.tags))).sort(),[rows]);
 const activeTeam=team.filter(t=>t.status==='active');

 async function update(ids:string[],patch:Partial<LeadRow>,message:string){
  setBusy(true);setError('');setNotice('');
  const {error}=await supabase.from('leads').update(patch).in('id',ids);
  setBusy(false);
  if(error){setError(error.message.includes('not allowed')||error.message.includes('active team member')?error.message:'Unable to update. You may not have permission for this.');return;}
  setNotice(message);setSelected(new Set());setVersion(v=>v+1);leadsChanged();
 }
 function setSpam(ids:string[],spam:boolean){
  return update(ids,{is_spam:spam} as Partial<LeadRow>,spam?`${ids.length} lead${ids.length>1?'s':''} moved to Spam.`:`${ids.length} lead${ids.length>1?'s':''} restored to Leads.`);
 }
 async function bulkStatus(status:LeadRow['status']){
  const ids=Array.from(selected);
  if(status!=='lost')return update(ids,{status,lost_reason:null},`Status changed to ${statusLabel(status)}.`);
  const reason=await askLost(ids.length);if(!reason||!user)return;
  setBusy(true);setError('');setNotice('');const e=await markLost(ids,reason,user.id);setBusy(false);
  if(e){setError('Unable to update. You may not have permission for this.');return;}
  setNotice(`${ids.length} lead${ids.length>1?'s':''} marked as lost: ${reason}`);setSelected(new Set());setVersion(v=>v+1);leadsChanged();
 }
 async function bulkTag(){const t=prompt('Tag to add to the selected leads:')?.trim();if(!t)return;const ids=Array.from(selected);setBusy(true);
  const {data}=await supabase.from('leads').select('id,tags').in('id',ids);let failed=0;
  for(const l of (data||[]) as {id:string;tags:string[]}[]){const {error}=await supabase.from('leads').update({tags:Array.from(new Set([...l.tags,t]))}).eq('id',l.id);if(error)failed++;}
  setBusy(false);setSelected(new Set());setVersion(v=>v+1);setNotice(failed?`Tag added to ${ids.length-failed} leads; ${failed} failed.`:`Tag "${t}" added to ${ids.length} leads.`);}
 async function exportCsv(){
  setBusy(true);setError('');const all:LeadRow[]=[];
  for(let from=0;from<10000;from+=1000){const {data,error}=await leadQuery(filters,user?.id,undefined,false).range(from,from+999);if(error){setError('Export failed.');setBusy(false);return;}all.push(...((data||[]) as unknown as LeadRow[]));if(!data||data.length<1000)break;}
  download(`leads-${new Date().toISOString().slice(0,10)}.csv`,leadsCsv(all,siteLabel));setBusy(false);
 }
 const pages=Math.max(1,Math.ceil(total/PAGE));
 const allChecked=rows.length>0&&rows.every(r=>selected.has(r.id));

 return <div className="space-y-5">
  <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">Leads</h2><p className="mt-1 text-sm text-gray-500">Every website lead in one place. You only see the leads you have access to.</p></div>
   <div className="flex flex-wrap gap-2"><div className="flex rounded-xl border p-0.5 dark:border-zinc-800"><span aria-current="page" className="flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-medium dark:bg-zinc-800"><List size={15}/>List</span><Link href="/dashboard/leads/board" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white"><Columns3 size={15}/>Pipeline</Link></div>{canAssign&&<button className="crm-secondary" onClick={()=>setTransferring(true)}><ArrowRightLeft size={16}/>Transfer leads</button>}{can('leads','export')&&<button className="crm-secondary" disabled={busy||!total} onClick={exportCsv}><Download size={16}/>Export</button>}{can('leads','create')&&<button className="crm-primary" onClick={()=>setAdding(true)}><Plus size={16}/>Add lead</button>}</div></div>
  <div className="overflow-x-auto border-b dark:border-zinc-800"><div className="flex min-w-max gap-1 pr-1">{LEAD_VIEWS.map(v=><button key={v.key} onClick={()=>setView(v.key)} aria-pressed={view===v.key} className={'border-b-2 px-3 py-2.5 text-sm font-medium '+(v.key==='spam'?'ml-auto inline-flex items-center gap-1.5 ':'')+(view===v.key?'border-[#7954f7] text-[#7954f7] dark:border-violet-300 dark:text-violet-200':'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white')}>{v.key==='spam'&&<ShieldAlert size={14}/>}{v.label}{v.key==='spam'&&!!spamCount&&<span className="rounded-full bg-gray-100 px-1.5 text-[11px] font-semibold text-gray-600 dark:bg-zinc-800 dark:text-gray-300">{spamCount}</span>}</button>)}</div></div>
  <div className="crm-panel flex flex-wrap gap-3 p-4">
   <label className="relative min-w-[220px] flex-1"><Search size={16} className="absolute left-3 top-3 text-gray-400"/><input aria-label="Search leads" className="crm-input !pl-9" placeholder="Search name, email, or phone..." value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <select aria-label="Website" className="crm-input !w-auto max-w-[220px]" value={site} onChange={e=>setSite(e.target.value)}><option value="all">All websites</option>{sites.map(s=><option key={s.id} value={s.id}>{siteName(s.site_url)}</option>)}</select>
   <select aria-label="Date" className="crm-input !w-auto" value={range} onChange={e=>setRange(e.target.value as RangeKey)}>{RANGES.map(r=><option key={r.key} value={r.key}>{r.label}</option>)}</select>
   {range==='custom'&&<><input aria-label="From" type="date" className="crm-input !w-auto" value={customFrom} onChange={e=>setCustomFrom(e.target.value)}/><input aria-label="To" type="date" className="crm-input !w-auto" value={customTo} onChange={e=>setCustomTo(e.target.value)}/></>}
   {activeTeam.length>1&&<select aria-label="Owner" className="crm-input !w-auto" value={owner} onChange={e=>setOwner(e.target.value)}><option value="">Any owner</option><option value="none">Unassigned</option>{activeTeam.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}
   {(allTags.length>0||tag)&&<select aria-label="Tag" className="crm-input !w-auto" value={tag} onChange={e=>setTag(e.target.value)}><option value="">Any tag</option>{Array.from(new Set([...allTags,...(tag?[tag]:[])])).map(t=><option key={t} value={t}>{t}</option>)}</select>}
   <button aria-label="Refresh" className="crm-secondary" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/></button>
  </div>
  {isSpamView&&<p className="rounded-xl border bg-gray-50 p-3 text-sm text-gray-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-gray-300">Spam leads are kept here and left out of every other tab, the pipeline, the overview and reports.{canEdit?' Select leads and choose "Not spam" to restore them.':''}</p>}
  {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {selected.size>0&&(canEdit||canAssign)&&<div className="crm-panel flex flex-wrap items-center gap-3 border-[#7954f7]/30 p-3 text-sm"><span className="font-medium">{selected.size} selected</span>
   {canEdit&&(isSpamView
    ?<button className="crm-secondary" disabled={busy} onClick={()=>setSpam(Array.from(selected),false)}><ShieldCheck size={16}/>Not spam</button>
    :<button className="crm-secondary" disabled={busy} onClick={()=>setSpam(Array.from(selected),true)}><ShieldAlert size={16}/>Mark as spam</button>)}
   {!isSpamView&&canAssign&&<select aria-label="Assign selected" className="crm-input !w-auto" disabled={busy} value="" onChange={e=>{const v=e.target.value;if(v)update(Array.from(selected),{assigned_to:v==='none'?null:v},v==='none'?'Leads unassigned.':`Assigned to ${ownerName(v)}.`);}}><option value="">Assign to...</option><option value="none">Nobody</option>{activeTeam.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>}
   {!isSpamView&&canEdit&&<select aria-label="Status for selected" className="crm-input !w-auto" disabled={busy} value="" onChange={e=>{const v=e.target.value;if(v)void bulkStatus(v as LeadRow['status']);}}><option value="">Change status...</option>{LEAD_STATUSES.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select>}
   {!isSpamView&&canEdit&&<button className="crm-secondary" disabled={busy} onClick={bulkTag}>Add tag</button>}
   <button className="ml-auto text-gray-500" aria-label="Clear selection" onClick={()=>setSelected(new Set())}><X size={16}/></button></div>}
  <div className="crm-panel overflow-x-auto"><table className="crm-table min-w-[980px]">
   <thead><tr>{(canEdit||canAssign)&&<th className="w-10"><input type="checkbox" aria-label="Select all on this page" className="h-4 w-4 accent-[#7954f7]" checked={allChecked} onChange={e=>setSelected(e.target.checked?new Set(rows.map(r=>r.id)):new Set())}/></th>}<th>Lead</th><th>Website</th><th>Status</th><th>Owner</th><th>Location</th><th>Received</th></tr></thead>
   <tbody>
    {!loading&&rows.map(l=>{const unread=!read.has(l.id);return <tr key={l.id} className="cursor-pointer" onClick={()=>router.push('/dashboard/leads/'+l.id)}>
     {(canEdit||canAssign)&&<td onClick={e=>e.stopPropagation()}><input type="checkbox" aria-label={'Select '+leadTitle(l)} className="h-4 w-4 accent-[#7954f7]" checked={selected.has(l.id)} onChange={e=>setSelected(s=>{const n=new Set(s);e.target.checked?n.add(l.id):n.delete(l.id);return n;})}/></td>}
     <td><Link href={'/dashboard/leads/'+l.id} onClick={e=>e.stopPropagation()} className="flex items-center gap-3"><span className="rounded-lg bg-gray-100 p-2 text-gray-600 dark:bg-zinc-800 dark:text-gray-300">{l.type==='call'?<Phone size={15}/>:<FileText size={15}/>}</span><span className="min-w-0"><span className={'flex items-center gap-1.5 '+(unread?'font-semibold':'font-medium')}>{unread&&<span className="h-2 w-2 rounded-full bg-[#7954f7]" aria-label="Unread"/>}{leadTitle(l)}{l.priority==='high'&&<Flame size={14} className="text-orange-600" aria-label="High priority"/>}</span><span className="block text-xs text-gray-500">{[l.contact_email,l.contact_phone].filter(Boolean).join(' · ')}</span>{l.tags.length>0&&<span className="mt-1 flex flex-wrap gap-1">{l.tags.slice(0,3).map(t=><span key={t} className="crm-chip !py-0 !text-[11px]">{t}</span>)}</span>}</span></Link></td>
     <td className="text-gray-600 dark:text-gray-300">{siteLabel(l.site_id)}</td><td><StatusPill status={l.status}/></td>
     <td className="text-gray-600 dark:text-gray-300">{ownerName(l.assigned_to)||<span className="text-amber-700">Unassigned</span>}</td>
     <td className="max-w-[180px] text-gray-600 dark:text-gray-300"><LeadLocationTag lead={l}/></td>
     <td className="whitespace-nowrap text-gray-500">{new Date(l.created_at).toLocaleString(undefined,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}</td>
    </tr>;})}
    {(loading||!rows.length)&&<tr><td colSpan={canEdit||canAssign?7:6} className="p-10 text-center text-gray-500">{loading?'Loading leads...':error?'':isSpamView?'No spam leads.':'No leads here. Try another tab or filter.'}</td></tr>}
   </tbody></table>
   <div className="flex items-center justify-between border-t px-5 py-3 text-sm dark:border-zinc-800"><span className="text-gray-500">{total.toLocaleString()} leads · Page {page+1} of {pages}</span><div className="flex gap-2"><button className="crm-secondary !py-1.5" disabled={page===0||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="crm-secondary !py-1.5" disabled={page>=pages-1||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div></div>
  </div>
  {lostDialog}
  {transferring&&<TransferDialog team={team} onClose={()=>setTransferring(false)} onDone={msg=>{setTransferring(false);setNotice(msg);setVersion(v=>v+1);leadsChanged();}}/>}
  {adding&&<NewLeadDialog sites={sites} team={activeTeam} canAssign={canAssign} selfId={user?.id} onClose={()=>setAdding(false)} onCreated={id=>{setAdding(false);leadsChanged();router.push('/dashboard/leads/'+id);}}/>}
 </div>;
}
