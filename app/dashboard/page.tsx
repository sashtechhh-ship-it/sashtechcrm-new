'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {Inbox,UserX,Layers,Trophy,Briefcase,CalendarDays,RefreshCw,ArrowUpRight,AlertTriangle,Eye,CheckCircle2} from 'lucide-react';
import {useDashboard} from '@/components/dashboard/dashboard-context';
import {supabase} from '@/lib/supabase';
import {dashboardSites,siteName,type DashboardSite} from '@/lib/dashboard-data';
import {statusLabel} from '@/lib/permissions';
import {RANGES,rangeBounds,type RangeKey} from '@/lib/leads';

type Totals={new_leads:number;forms:number;calls:number;converted:number;lost:number;open_leads:number;unassigned:number;mine:number;stale_new:number;unread:number;spam?:number;meetings:number};
type SiteRow={site_id:string;site_url:string;platform:string|null;leads:number;forms:number;calls:number;converted:number;open:number;unassigned:number};
type TeamRow={user_id:string;name:string;open:number;assigned:number;converted:number};
type Overview={totals:Totals;sites:SiteRow[];team:TeamRow[]};
type Feed={id:string;lead_id:string;actor_name:string;kind:string;detail:Record<string,any>;created_at:string;leads:{contact_name:string|null;contact_email:string|null}|null};

const pct=(a:number,b:number)=>b?Math.round(a/b*100)+'%':'-';
function feedText(f:Feed){
 const who=f.leads?.contact_name||f.leads?.contact_email||'a lead';
 switch(f.kind){
  case 'created':return f.actor_name==='Website'?`New lead: ${who}`:`${f.actor_name} added ${who}`;
  case 'status':return `${f.actor_name} moved ${who} to ${statusLabel(f.detail.to)}`;
  case 'assigned':return f.detail.to?`${f.actor_name} assigned ${who} to ${f.detail.to_name||'a team member'}`:`${f.actor_name} unassigned ${who}`;
  case 'note':return `${f.actor_name} added a note on ${who}`;
  case 'customer':return `${f.actor_name} converted ${who} to a customer`;
  default:return `${f.actor_name} updated ${who}`;
 }
}
const ago=(d:string)=>{const m=Math.round((Date.now()-new Date(d).getTime())/60000);if(m<1)return 'just now';if(m<60)return m+'m ago';const h=Math.round(m/60);if(h<24)return h+'h ago';const days=Math.round(h/24);return days<30?days+'d ago':new Date(d).toLocaleDateString();};

export default function OverviewPage(){
 const {can,isSuperAdmin,name,loading:identityLoading}=useDashboard();
 const allowed=can('overview');
 const [sites,setSites]=useState<DashboardSite[]>([]),[site,setSite]=useState('all');
 const [range,setRange]=useState<RangeKey>('30'),[customFrom,setCustomFrom]=useState(''),[customTo,setCustomTo]=useState('');
 const [data,setData]=useState<Overview|null>(null),[feed,setFeed]=useState<Feed[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[version,setVersion]=useState(0);
 const generation=useRef(0);
 const [tasks,setTasks]=useState<{overdue:number;today:number}|null>(null),[activeCustomers,setActiveCustomers]=useState<number|null>(null);
 const bounds=useMemo(()=>rangeBounds(range,customFrom,customTo),[range,customFrom,customTo]);
 useEffect(()=>{if(allowed)dashboardSites().then(setSites).catch(()=>{});},[allowed]);
 useEffect(()=>{
  if(identityLoading||!allowed)return;const run=++generation.current;const canLeadsNow=can('leads');setLoading(true);setError('');
  const far=new Date();far.setDate(far.getDate()+1);
  const from=bounds.from||'1970-01-01T00:00:00Z',to=bounds.to||far.toISOString();
  Promise.all([
   supabase.rpc('crm_overview',{p_site:site==='all'?null:site,p_from:from,p_to:to}),
   (()=>{let q=supabase.from('crm_lead_activity').select('id,lead_id,actor_name,kind,detail,created_at,leads!inner(contact_name,contact_email,is_spam)').eq('leads.is_spam',false).neq('kind','spam').order('created_at',{ascending:false}).limit(15);if(site!=='all')q=q.eq('site_id',site);return q;})(),
   can('customers')?supabase.from('crm_customers').select('id',{count:'exact',head:true}).in('work_status',['not_started','in_progress','in_review','on_hold']):Promise.resolve({count:null,error:null}),
   canLeadsNow?supabase.rpc('crm_my_alerts',{p_day_end:(()=>{const d=new Date();d.setHours(24,0,0,0);return d.toISOString();})()}):Promise.resolve({data:null,error:null}),
  ]).then(([o,f,c,a])=>{
   setActiveCustomers(c.error?null:c.count);
   setTasks(a.error||!a.data?null:a.data as {overdue:number;today:number});
   if(run!==generation.current)return;
   if(o.error){setError(/function|does not exist|schema cache/i.test(o.error.message)?'Run the Phase 1 database update to see the new overview.':'Unable to load the overview.');setData(null);}
   else setData(o.data as Overview);
   setFeed(((f.data||[]) as unknown as Feed[]));setLoading(false);
  });
 },[identityLoading,allowed,site,bounds,version]);
 useEffect(()=>{const refresh=()=>{if(document.visibilityState==='visible')setVersion(v=>v+1);};const timer=window.setInterval(refresh,60000);window.addEventListener('focus',refresh);window.addEventListener('crm:leads-changed',refresh);window.addEventListener('crm:tasks-changed',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('crm:leads-changed',refresh);window.removeEventListener('crm:tasks-changed',refresh);};},[]);

 if(identityLoading)return <p className="p-10 text-center text-gray-500">Loading...</p>;
 if(!allowed)return <div className="crm-panel p-10 text-center"><h2 className="text-lg font-semibold">Welcome, {name.split(' ')[0]}</h2><p className="mt-2 text-sm text-gray-500">Your account does not include the overview.</p>{can('leads')&&<Link href="/dashboard/leads" className="crm-primary mt-5">Go to leads</Link>}</div>;

 const t=data?.totals;const v=(n:number|undefined)=>loading?'...':n==null?'--':n.toLocaleString();
 const siteQ=site==='all'?'':'&site='+site;
 const rangeQ=range==='all'?'':range==='custom'?`&range=custom&from=${customFrom}&to=${customTo}`:'&range='+range;
 const canLeads=can('leads');
 const cards=[
  {label:'New leads',value:v(t?.new_leads),sub:t?`${t.forms} forms · ${t.calls} calls`:'',icon:Inbox,href:'/dashboard/leads?view=all'+siteQ+rangeQ},
  {label:'Unassigned',value:v(t?.unassigned),sub:'Open leads without an owner',icon:UserX,href:'/dashboard/leads?view=unassigned'+siteQ,warn:!!t?.unassigned},
  {label:'Open leads',value:v(t?.open_leads),sub:t&&t.mine?`${t.mine} assigned to you`:'Across every stage',icon:Layers,href:'/dashboard/leads?view=open'+siteQ},
  {label:'Converted',value:v(t?.converted),sub:t?`${pct(t.converted,t.converted+t.lost)} win rate · ${t.lost} lost`:'',icon:Trophy,href:'/dashboard/leads?view=won'+siteQ},
  can('customers')?{label:'Active customers',value:activeCustomers==null?'--':activeCustomers.toLocaleString(),sub:'Projects not yet completed',icon:Briefcase,href:'/dashboard/customers'}:{label:'Lost',value:v(t?.lost),sub:'Closed as lost in this period',icon:UserX,href:'/dashboard/leads?view=lost'+siteQ},
  can('meetings')?{label:'Meetings booked',value:v(t?.meetings),sub:'In this period',icon:CalendarDays,href:'/dashboard/bookings'}:{label:'Unread',value:v(t?.unread),sub:'Leads you have not opened',icon:Eye,href:'/dashboard/leads?view=open'+siteQ},
 ];
 const attention=t?[
  t.unassigned&&{text:`${t.unassigned} open lead${t.unassigned>1?'s have':' has'} no owner`,href:'/dashboard/leads?view=unassigned'+siteQ},
  t.stale_new&&{text:`${t.stale_new} lead${t.stale_new>1?'s have':' has'} been waiting more than 24 hours in New`,href:'/dashboard/leads?view=new'+siteQ},
  tasks?.overdue&&{text:`${tasks.overdue} of your follow-up task${tasks.overdue>1?'s are':' is'} overdue`,href:'/dashboard/tasks'},
  tasks?.today&&{text:`${tasks.today} follow-up task${tasks.today>1?'s are':' is'} due today`,href:'/dashboard/tasks'},
  t.unread&&{text:`${t.unread} open lead${t.unread>1?'s':''} you have not opened yet`,href:'/dashboard/leads?view=open'+siteQ},
 ].filter(Boolean) as {text:string;href:string}[]:[];
 const showTeam=(isSuperAdmin||can('leads','assign'))&&!!data?.team.length;

 return <div className="space-y-6">
  <div className="flex flex-wrap items-end justify-between gap-4">
   <div><h2 className="text-xl font-semibold">Welcome back, {name.split(' ')[0]}</h2><p className="mt-1 text-sm text-gray-500">{isSuperAdmin?'Everything across all websites, in one place.':'Your websites and leads at a glance.'}</p></div>
   <div className="flex flex-wrap items-center gap-2">
    <select aria-label="Website" className="crm-input !w-auto max-w-[220px]" value={site} onChange={e=>setSite(e.target.value)}><option value="all">All websites</option>{sites.map(s=><option key={s.id} value={s.id}>{siteName(s.site_url)}</option>)}</select>
    <select aria-label="Date range" className="crm-input !w-auto" value={range} onChange={e=>setRange(e.target.value as RangeKey)}>{RANGES.map(r=><option key={r.key} value={r.key}>{r.label}</option>)}</select>
    {range==='custom'&&<><input aria-label="From" type="date" className="crm-input !w-auto" value={customFrom} onChange={e=>setCustomFrom(e.target.value)}/><input aria-label="To" type="date" className="crm-input !w-auto" value={customTo} onChange={e=>setCustomTo(e.target.value)}/></>}
    <button disabled={loading} className="crm-secondary" aria-label="Refresh" onClick={()=>setVersion(x=>x+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/></button>
   </div>
  </div>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error} <button className="underline" onClick={()=>setVersion(x=>x+1)}>Retry</button></p>}
  <div aria-busy={loading} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">{cards.map(c=>{const body=<><div className="flex items-center justify-between"><p className="text-sm text-gray-500">{c.label}</p><c.icon size={18} className={'warn' in c&&c.warn?'text-amber-600':'text-gray-400'}/></div><p className="mt-2 text-3xl font-bold">{c.value}</p><p className="mt-1 truncate text-xs text-gray-500">{c.sub}</p></>;
   return canLeads||c.href.startsWith('/dashboard/bookings')||c.href.startsWith('/dashboard/customers')?<Link key={c.label} href={c.href} className="crm-panel p-5 transition-shadow hover:shadow-sm">{body}</Link>:<div key={c.label} className="crm-panel p-5">{body}</div>;})}</div>
  <div className="grid gap-6 xl:grid-cols-3">
   <div className="crm-panel"><div className="crm-panel-heading"><h3>Needs attention</h3></div>
    <div className="divide-y dark:divide-zinc-800">{!loading&&attention.map(a=><Link key={a.text} href={a.href} className="flex items-center gap-3 px-5 py-4 text-sm hover:bg-gray-50 dark:hover:bg-zinc-900"><AlertTriangle size={16} className="shrink-0 text-amber-600"/><span className="flex-1">{a.text}</span><ArrowUpRight size={15} className="text-gray-400"/></Link>)}
     {!loading&&!attention.length&&!error&&<p className="flex items-center gap-2 px-5 py-6 text-sm text-gray-500"><CheckCircle2 size={16} className="text-emerald-600"/>All caught up. Nothing waiting on you.</p>}
     {loading&&<p className="px-5 py-6 text-sm text-gray-500">Checking...</p>}</div></div>
   <div className="crm-panel xl:col-span-2"><div className="crm-panel-heading"><h3>Recent activity</h3>{canLeads&&<Link href="/dashboard/leads" className="text-sm font-medium text-[#7954f7] dark:text-violet-200">All leads</Link>}</div>
    <ul className="divide-y dark:divide-zinc-800">{feed.map(f=><li key={f.id}><Link href={'/dashboard/leads/'+f.lead_id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-gray-50 dark:hover:bg-zinc-900"><span className="min-w-0 truncate">{feedText(f)}</span><time className="shrink-0 text-xs text-gray-500" dateTime={f.created_at}>{ago(f.created_at)}</time></Link></li>)}
     {!feed.length&&<li className="px-5 py-6 text-sm text-gray-500">{loading?'Loading...':'No activity yet.'}</li>}</ul></div>
  </div>
  <div className="crm-panel"><div className="crm-panel-heading"><div><h3>Website performance</h3><p className="mt-1 text-xs font-normal text-gray-500">Leads received in the selected period, by website</p></div>{can('websites')&&<Link href="/dashboard/sites" className="text-sm font-medium text-[#7954f7] dark:text-violet-200">Manage websites</Link>}</div>
   <div className="overflow-x-auto"><table className="crm-table min-w-[700px]"><thead><tr><th>Website</th><th>Leads</th><th>Forms</th><th>Calls</th><th>Open</th><th>Unassigned</th><th>Converted</th><th>Conversion</th></tr></thead>
    <tbody>{!loading&&data?.sites.map(s=><tr key={s.site_id}><td className="font-medium">{canLeads?<Link href={'/dashboard/leads?view=all&site='+s.site_id+rangeQ} className="hover:underline">{siteName(s.site_url)}</Link>:siteName(s.site_url)}<span className="block text-xs font-normal text-gray-500">{s.platform||'Custom website'}</span></td><td>{s.leads}</td><td>{s.forms}</td><td>{s.calls}</td><td>{s.open}</td><td className={s.unassigned?'text-amber-700':''}>{s.unassigned}</td><td>{s.converted}</td><td>{pct(s.converted,s.leads)}</td></tr>)}
     {(loading||!data?.sites.length)&&<tr><td colSpan={8} className="p-8 text-center text-gray-500">{loading?'Loading websites...':error?'':'No websites yet.'}</td></tr>}</tbody></table></div></div>
  {showTeam&&<div className="crm-panel"><div className="crm-panel-heading"><div><h3>Team</h3><p className="mt-1 text-xs font-normal text-gray-500">Open leads per person, and leads assigned and converted in this period</p></div></div>
   <div className="overflow-x-auto"><table className="crm-table min-w-[560px]"><thead><tr><th>Person</th><th>Open leads</th><th>Assigned</th><th>Converted</th></tr></thead>
    <tbody>{data!.team.map(m=><tr key={m.user_id}><td className="font-medium">{canLeads?<Link href={'/dashboard/leads?view=open&owner='+m.user_id} className="hover:underline">{m.name}</Link>:m.name}</td><td>{m.open}</td><td>{m.assigned}</td><td>{m.converted}</td></tr>)}</tbody></table></div></div>}
 </div>;
}
