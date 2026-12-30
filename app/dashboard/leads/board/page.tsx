'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {List,Columns3,RefreshCw,Phone,FileText,Flame,GripVertical} from 'lucide-react';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {useLostReason} from '@/components/dashboard/lost-reason-dialog';
import {useAuth} from '@/lib/auth-context';
import {supabase} from '@/lib/supabase';
import {LeadLocationTag} from '@/components/dashboard/lead-location';
import {dashboardSites,siteName,type DashboardSite} from '@/lib/dashboard-data';
import {LEAD_STATUSES,statusLabel,type LeadStatus} from '@/lib/permissions';
import {LEAD_FIELDS,RANGES,leadTitle,leadsChanged,loadTeam,rangeBounds,type LeadRow,type RangeKey,type TeamMember} from '@/lib/leads';
import {markLost} from '@/lib/crm';

const STAGES=LEAD_STATUSES.filter(s=>s.key!=='archived');
const LIMIT=1000;
const TONE:Record<string,string>={new:'border-t-blue-400',contacted:'border-t-sky-400',qualified:'border-t-violet-400',proposal:'border-t-amber-400',negotiation:'border-t-orange-400',won:'border-t-emerald-500',lost:'border-t-gray-400'};
const pct=(a:number,b:number)=>b?Math.round(a/b*1000)/10+'%':'-';

export default function BoardPage(){return <PermissionGate module="leads"><Board/></PermissionGate>;}

function Board(){
 const {can}=useDashboard();const {user}=useAuth();
 const [sites,setSites]=useState<DashboardSite[]>([]),[team,setTeam]=useState<TeamMember[]>([]);
 const [site,setSite]=useState('all'),[owner,setOwner]=useState(''),[range,setRange]=useState<RangeKey>('30');
 const [rows,setRows]=useState<LeadRow[]>([]),[truncated,setTruncated]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[version,setVersion]=useState(0);
 const [dragging,setDragging]=useState<string|null>(null),[over,setOver]=useState<string|null>(null),[saving,setSaving]=useState<string|null>(null);
 const {ask,dialog}=useLostReason();
 const canEdit=can('leads','edit');
 useEffect(()=>{dashboardSites().then(setSites).catch(()=>{});loadTeam().then(setTeam).catch(()=>{});},[]);
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  const b=rangeBounds(range);
  let q=supabase.from('leads').select(LEAD_FIELDS).eq('is_spam',false).neq('status','archived');
  if(site!=='all')q=q.eq('site_id',site);
  if(owner==='none')q=q.is('assigned_to',null);else if(owner==='me')q=q.eq('assigned_to',user?.id||'');else if(owner)q=q.eq('assigned_to',owner);
  if(b.from)q=q.gte('created_at',b.from);if(b.to)q=q.lt('created_at',b.to);
  const {data,error}=await q.order('created_at',{ascending:false}).limit(LIMIT);
  if(error)setError('Unable to load the pipeline.');else{setRows((data||[]) as unknown as LeadRow[]);setTruncated((data||[]).length>=LIMIT);}
  setLoading(false);
 },[site,owner,range,user?.id]);
 useEffect(()=>{void load();},[load,version]);
 const columns=useMemo(()=>STAGES.map(s=>{const items=rows.filter(r=>r.status===s.key);return {...s,items};}),[rows]);
 const won=rows.filter(r=>r.status==='won').length,lost=rows.filter(r=>r.status==='lost').length,open=rows.length-won-lost;

 async function move(id:string,status:LeadStatus){
  const lead=rows.find(r=>r.id===id);if(!lead||lead.status===status||!canEdit)return;
  setError('');setNotice('');
  let reason:string|null=null;
  if(status==='lost'){reason=await ask(1);if(!reason)return;}
  const before=rows;
  setRows(rs=>rs.map(r=>r.id===id?{...r,status,lost_reason:reason}:r));setSaving(id);
  const e=status==='lost'&&user?await markLost([id],reason!,user.id):(await supabase.from('leads').update({status,...(lead.lost_reason?{lost_reason:null}:{})}).eq('id',id)).error;
  setSaving(null);
  if(e){setRows(before);setError('Unable to move this lead. You may not have permission.');return;}
  setNotice(`${leadTitle(lead)} moved to ${statusLabel(status)}.`);leadsChanged();
 }
 const people=team.filter(t=>t.status==='active');
 const ownerName=(id:string|null)=>id?team.find(t=>t.id===id)?.name||'Team member':'';
 return <div className="space-y-5">
  <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">Pipeline</h2><p className="mt-1 text-sm text-gray-500">Drag a lead to another stage{canEdit?'':' (you can view only)'}. Moving to Lost asks for a reason.</p></div>
   <div className="flex rounded-xl border p-0.5 dark:border-zinc-800"><Link href="/dashboard/leads" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white"><List size={15}/>List</Link><span aria-current="page" className="flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-medium dark:bg-zinc-800"><Columns3 size={15}/>Pipeline</span></div></div>
  <div className="crm-panel flex flex-wrap gap-3 p-4">
   <select aria-label="Website" className="crm-input !w-auto max-w-[220px]" value={site} onChange={e=>setSite(e.target.value)}><option value="all">All websites</option>{sites.map(s=><option key={s.id} value={s.id}>{siteName(s.site_url)}</option>)}</select>
   <select aria-label="Received" className="crm-input !w-auto" value={range} onChange={e=>setRange(e.target.value as RangeKey)}>{RANGES.filter(r=>r.key!=='custom').map(r=><option key={r.key} value={r.key}>{r.key==='all'?'All time':'Received: '+r.label}</option>)}</select>
   <select aria-label="Owner" className="crm-input !w-auto" value={owner} onChange={e=>setOwner(e.target.value)}><option value="">Any owner</option><option value="me">Assigned to me</option><option value="none">Unassigned</option>{people.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
   <button aria-label="Refresh" className="crm-secondary" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/></button>
  </div>
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{[['Leads',rows.length.toLocaleString()],['Open',open.toLocaleString()],['Converted',won.toLocaleString()],['Conversion rate',pct(won,rows.length)],['Win rate (closed)',pct(won,won+lost)]].map(([k,v])=><div key={k} className="crm-panel p-4"><p className="text-xs text-gray-500">{k}</p><p className="mt-1 text-xl font-semibold">{v}</p></div>)}</div>
  {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {truncated&&<p className="text-xs text-amber-700">Showing the newest {LIMIT.toLocaleString()} leads. Narrow the filters to see the rest.</p>}
  <div className="flex gap-3 overflow-x-auto pb-4">
   {columns.map(c=><section key={c.key} aria-label={c.label} onDragOver={e=>{if(dragging&&canEdit){e.preventDefault();setOver(c.key);}}} onDragLeave={()=>setOver(o=>o===c.key?null:o)} onDrop={e=>{e.preventDefault();const id=e.dataTransfer.getData('text/plain')||dragging;setOver(null);setDragging(null);if(id)void move(id,c.key);}}
    className={'flex w-72 shrink-0 flex-col rounded-2xl border-t-4 bg-gray-50 dark:bg-zinc-900/60 '+TONE[c.key]+(over===c.key?' ring-2 ring-[#7954f7]':'')}>
    <header className="flex items-center justify-between px-3 py-2.5"><h3 className="text-sm font-semibold">{c.label} <span className="font-normal text-gray-500">{c.items.length}</span></h3></header>
    <div className="flex max-h-[65vh] min-h-[120px] flex-col gap-2 overflow-y-auto px-2 pb-2">
     {c.items.map(l=><article key={l.id} draggable={canEdit} onDragStart={e=>{e.dataTransfer.setData('text/plain',l.id);e.dataTransfer.effectAllowed='move';setDragging(l.id);}} onDragEnd={()=>{setDragging(null);setOver(null);}}
      className={'rounded-xl border bg-white p-3 text-sm shadow-sm dark:border-zinc-800 dark:bg-zinc-950 '+(canEdit?'cursor-grab active:cursor-grabbing ':'')+(dragging===l.id||saving===l.id?'opacity-50':'')}>
      <div className="flex items-start gap-2">{canEdit&&<GripVertical size={14} className="mt-0.5 shrink-0 text-gray-300"/>}<div className="min-w-0 flex-1">
       <Link href={'/dashboard/leads/'+l.id} className="flex items-center gap-1.5 font-medium hover:underline">{l.type==='call'?<Phone size={13} className="shrink-0 text-gray-400"/>:<FileText size={13} className="shrink-0 text-gray-400"/>}<span className="truncate">{leadTitle(l)}</span>{l.priority==='high'&&<Flame size={13} className="shrink-0 text-orange-600" aria-label="High priority"/>}</Link>
       <p className="mt-1 truncate text-xs text-gray-500">{siteName(sites.find(s=>s.id===l.site_id)?.site_url||'')}{ownerName(l.assigned_to)?' · '+ownerName(l.assigned_to):' · Unassigned'}</p>
       {l.status==='lost'&&l.lost_reason&&<p className="mt-1 truncate text-xs text-red-700" title={l.lost_reason}>{l.lost_reason}</p>}
       <div className="mt-2 flex items-center justify-between gap-2"><LeadLocationTag lead={l} className="text-xs text-gray-500"/>
        {canEdit&&<select aria-label={'Move '+leadTitle(l)} className="rounded-md border bg-transparent px-1 py-0.5 text-[11px] text-gray-500 dark:border-zinc-700" value={l.status} onChange={e=>void move(l.id,e.target.value as LeadStatus)}>{STAGES.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select>}</div>
      </div></div>
     </article>)}
     {!c.items.length&&!loading&&<p className="px-2 py-6 text-center text-xs text-gray-400">No leads</p>}
    </div>
   </section>)}
  </div>
  {dialog}
 </div>;
}
