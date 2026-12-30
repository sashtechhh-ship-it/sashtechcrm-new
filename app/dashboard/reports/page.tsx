'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {BarChart3,Clock3,Globe2,Info,KanbanSquare,RefreshCw,RotateCcw,Timer,UsersRound} from 'lucide-react';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {dashboardSites,siteName,type DashboardSite} from '@/lib/dashboard-data';
import {RANGES,loadTeam,rangeBounds,type RangeKey} from '@/lib/leads';
import {loadTeams} from '@/lib/crm';
import {api} from '@/lib/api-client';
import {buildReport,fetchActivity,fetchLeads,fetchTasks,previousRange,sourceOptions,type RLead,type RMembership,type RPerson,type RTask,type RTeam} from '@/lib/report-data';
import {OverviewTab,WebsiteTab} from '@/components/reports/overview-tab';
import {PipelineTab} from '@/components/reports/pipeline-tab';
import {TeamTab} from '@/components/reports/team-tab';
import {ResponseTab} from '@/components/reports/response-tab';
import {AttendanceTab,type AttendanceEntry} from '@/components/reports/attendance-tab';

const TABS=[
 {key:'overview',label:'Overview',icon:BarChart3},
 {key:'websites',label:'Website Performance',icon:Globe2},
 {key:'pipeline',label:'Sales Pipeline',icon:KanbanSquare},
 {key:'team',label:'Team Performance',icon:UsersRound},
 {key:'response',label:'Response Analytics',icon:Timer},
 {key:'attendance',label:'Attendance',icon:Clock3},
] as const;
type TabKey=typeof TABS[number]['key'];

type Raw={leads:RLead[];prevLeads:RLead[]|null;activity:Awaited<ReturnType<typeof fetchActivity>>;tasks:RTask[];loadedAt:Date};
type AttendanceResponse={entries:AttendanceEntry[];canManage:boolean;truncated:boolean};

export default function ReportsPage(){return <PermissionGate module="overview"><Reports/></PermissionGate>;}

function Reports(){
 const {can,isSuperAdmin}=useDashboard();
 const showPeople=isSuperAdmin||can('leads','assign');
 const showAttendance=can('attendance','manage');
 const visibleTabs=useMemo(()=>TABS.filter(t=>t.key!=='attendance'||showAttendance),[showAttendance]);
 const [tab,setTab]=useState<TabKey>('overview');
 const [sites,setSites]=useState<DashboardSite[]>([]),[teams,setTeams]=useState<RTeam[]>([]),[members,setMembers]=useState<RMembership[]>([]),[people,setPeople]=useState<RPerson[]>([]);
 const [range,setRange]=useState<RangeKey>('30'),[customFrom,setCustomFrom]=useState(''),[customTo,setCustomTo]=useState('');
 const [site,setSite]=useState('all'),[team,setTeam]=useState(''),[owner,setOwner]=useState(''),[source,setSource]=useState('');
 const [raw,setRaw]=useState<Raw|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[version,setVersion]=useState(0);
 const [attendance,setAttendance]=useState<AttendanceEntry[]>([]),[attendanceLoading,setAttendanceLoading]=useState(false),[attendanceError,setAttendanceError]=useState(''),[attendanceTruncated,setAttendanceTruncated]=useState(false);

 useEffect(()=>{
  const h=window.location.hash.slice(1);if(visibleTabs.some(t=>t.key===h))setTab(h as TabKey);
 },[visibleTabs]);
 useEffect(()=>{
  dashboardSites().then(setSites).catch(()=>{});
  loadTeams().then(t=>{setTeams(t.teams);setMembers(t.members);}).catch(()=>{});
  loadTeam().then(setPeople).catch(()=>{});
 },[]);
 const pickTab=(k:TabKey)=>{setTab(k);history.replaceState(null,'','#'+k);};

 const bounds=useMemo(()=>rangeBounds(range,customFrom,customTo),[range,customFrom,customTo]);
 const prevBounds=useMemo(()=>previousRange(bounds.from,bounds.to),[bounds]);
 const customIncomplete=range==='custom'&&(!bounds.from||!bounds.to);

 useEffect(()=>{
  if(customIncomplete)return;
  let active=true;setLoading(true);setError('');
  (async()=>{
   const [leads,prevLeads,tasks]=await Promise.all([
    fetchLeads(bounds.from,bounds.to,site),
    prevBounds?fetchLeads(prevBounds.from,prevBounds.to,site):Promise.resolve(null),
    fetchTasks().catch(()=>[] as RTask[]),
   ]);
   const activity=await fetchActivity([...leads,...(prevLeads||[])].map(l=>l.id));
   return {leads,prevLeads,activity,tasks,loadedAt:new Date()};
  })().then(r=>{if(active){setRaw(r);setLoading(false);}}).catch(()=>{if(active){setError('Unable to load reports. Check your connection and try again.');setLoading(false);}});
  return()=>{active=false;};
 },[bounds,prevBounds,site,version,customIncomplete]);

 useEffect(()=>{
  if(tab!=='attendance'||!showAttendance||customIncomplete)return;
  let active=true;setAttendanceLoading(true);setAttendanceError('');
  const params=new URLSearchParams();
  if(bounds.from&&bounds.to){params.set('from',bounds.from);params.set('to',bounds.to);}
  else params.set('all','1');
  api<AttendanceResponse>('/api/attendance?'+params.toString())
   .then(result=>{if(active){setAttendance(result.entries);setAttendanceTruncated(result.truncated);}})
   .catch(e=>{if(active){setAttendanceError(e instanceof Error?e.message:'Unable to load attendance report.');setAttendance([]);setAttendanceTruncated(false);}})
   .finally(()=>{if(active)setAttendanceLoading(false);});
  return()=>{active=false;};
 },[tab,showAttendance,customIncomplete,bounds.from,bounds.to,version]);

 const filters=useMemo(()=>({team,owner,source}),[team,owner,source]);
 const report=useMemo(()=>raw?buildReport({...raw,sites,people,teams,members,from:bounds.from,to:bounds.to,filters}):null,[raw,sites,people,teams,members,bounds,filters]);
 const sources=useMemo(()=>raw?sourceOptions(raw.leads):[],[raw]);
 const activeFilters=[site!=='all',!!team,!!owner,!!source].filter(Boolean).length;
 const reset=useCallback(()=>{setSite('all');setTeam('');setOwner('');setSource('');},[]);

 const rangeLabel=RANGES.find(r=>r.key===range)?.label||'';
 const periodLabel=range==='custom'&&bounds.from&&bounds.to?`${fmtDay(bounds.from)} – ${fmtDay(new Date(new Date(bounds.to).getTime()-1).toISOString())}`:rangeLabel;
 const compareLabel=prevBounds?`Compared with ${fmtDay(prevBounds.from)} – ${fmtDay(new Date(new Date(prevBounds.to).getTime()-1).toISOString())}, the period of the same length before`:null;
 const activePeople=people.filter(p=>p.status==='active'&&(!team||members.some(m=>m.team_id===team&&m.user_id===p.id)));
 const tabProps=report?{r:report,periodLabel,compareLabel,showPeople}:null;

 return <div className="space-y-4">
  <div className="flex flex-wrap items-end justify-between gap-3">
   <div>
    <h2 className="text-xl font-semibold">Reports &amp; Analytics</h2>
    <p className="mt-0.5 text-sm text-gray-500 dark:text-zinc-400">Lead and team performance; admins and managers can also review seller attendance.</p>
   </div>
   <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-zinc-400">
    {raw&&<span>Updated {raw.loadedAt.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</span>}
    <button type="button" aria-label="Refresh reports" className="crm-secondary !p-2" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={15} className={loading?'animate-spin':''}/></button>
   </div>
  </div>

  {/* Unified filter bar */}
  <div className="crm-panel flex flex-wrap items-center gap-2 p-2.5">
   <Field label="Date range"><select className="crm-input !w-auto !py-1.5 !text-[13px]" value={range} onChange={e=>setRange(e.target.value as RangeKey)}>{RANGES.map(r=><option key={r.key} value={r.key}>{r.label}</option>)}</select></Field>
   {range==='custom'&&<>
    <Field label="From"><input type="date" className="crm-input !w-auto !py-1.5 !text-[13px]" value={customFrom} max={customTo||undefined} onChange={e=>setCustomFrom(e.target.value)}/></Field>
    <Field label="To"><input type="date" className="crm-input !w-auto !py-1.5 !text-[13px]" value={customTo} min={customFrom||undefined} onChange={e=>setCustomTo(e.target.value)}/></Field>
   </>}
   <Divider/>
   <Field label="Website"><select className="crm-input !w-auto max-w-[200px] !py-1.5 !text-[13px]" value={site} onChange={e=>setSite(e.target.value)}><option value="all">All websites</option>{sites.map(x=><option key={x.id} value={x.id}>{siteName(x.site_url)}</option>)}</select></Field>
   {teams.length>0&&<Field label="Team"><select className="crm-input !w-auto max-w-[180px] !py-1.5 !text-[13px]" value={team} onChange={e=>{setTeam(e.target.value);setOwner('');}}><option value="">All teams</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
   {showPeople&&<Field label="Employee"><select className="crm-input !w-auto max-w-[190px] !py-1.5 !text-[13px]" value={owner} onChange={e=>setOwner(e.target.value)}><option value="">All employees</option>{!team&&<option value="none">Unassigned</option>}{activePeople.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
   <Field label="Source"><select className="crm-input !w-auto max-w-[200px] !py-1.5 !text-[13px]" value={source} onChange={e=>setSource(e.target.value)}><option value="">All sources</option>{source&&!sources.includes(source)&&<option value={source}>{source}</option>}{sources.map(s=><option key={s} value={s}>{s}</option>)}</select></Field>
   {activeFilters>0&&<button type="button" onClick={reset} className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-[#7954f7] hover:bg-[#7954f7]/5 dark:text-violet-200 dark:hover:bg-violet-300/10"><RotateCcw size={13}/>Clear {activeFilters} filter{activeFilters>1?'s':''}</button>}
  </div>

  {/* Tabs */}
  <div role="tablist" aria-label="Report sections" className="flex gap-1 overflow-x-auto border-b border-gray-200 dark:border-zinc-800">
   {visibleTabs.map(t=>{const on=tab===t.key;return <button key={t.key} role="tab" aria-selected={on} onClick={()=>pickTab(t.key)}
    className={'-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors '+(on?'border-[#7954f7] text-[#7954f7] dark:border-violet-300 dark:text-violet-200':'border-transparent text-gray-500 hover:text-gray-900 dark:text-zinc-400 dark:hover:text-zinc-100')}>
    <t.icon size={15}/>{t.label}</button>;})}
  </div>

  {error&&tab!=='attendance'&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">{error}</p>}
  {customIncomplete&&<p className="rounded-xl border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500 dark:border-zinc-700">Choose both a start and an end date.</p>}
  {!report&&loading&&!customIncomplete&&tab!=='attendance'&&<Skeleton/>}

  {tabProps&&!customIncomplete&&tab!=='attendance'&&<div role="tabpanel" className={'transition-opacity '+(loading?'opacity-60':'')}>
   {tab==='overview'&&<OverviewTab {...tabProps}/>}
   {tab==='websites'&&<WebsiteTab {...tabProps}/>}
   {tab==='pipeline'&&<PipelineTab {...tabProps}/>}
   {tab==='team'&&<TeamTab {...tabProps}/>}
   {tab==='response'&&<ResponseTab {...tabProps}/>}
  </div>}
  {tab==='attendance'&&showAttendance&&!customIncomplete&&<div role="tabpanel"><AttendanceTab entries={attendance} periodLabel={periodLabel} from={bounds.from} to={bounds.to}
   team={team} owner={owner} members={members} loading={attendanceLoading} error={attendanceError} truncated={attendanceTruncated}/></div>}

  {report&&tab!=='attendance'&&<p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-gray-500 dark:text-zinc-400"><Info size={13} className="mt-px shrink-0"/>
   <span>Leads are grouped by the date they arrived and counted at their current status. Conversion rate = converted ÷ received; win rate = converted ÷ (converted + lost).
   First response = time from arrival to the first status change or note by a team member.
   {compareLabel?' Changes compare with the previous period of the same length.':' No change is shown for All time, as there is no earlier period.'} No change is shown where the earlier period had nothing to compare with.
   Website and source filters do not apply to tasks.</span></p>}
 </div>;
}

function Field({label,children}:{label:string;children:React.ReactNode}){
 return <label className="flex items-center gap-1.5"><span className="hidden text-[11px] font-medium uppercase tracking-wide text-gray-400 dark:text-zinc-500 lg:inline">{label}</span><span className="sr-only lg:hidden">{label}</span>{children}</label>;
}
function Divider(){return <span aria-hidden className="mx-0.5 hidden h-6 w-px bg-gray-200 dark:bg-zinc-800 sm:block"/>;}
function Skeleton(){
 return <div className="space-y-4" aria-busy="true" aria-label="Loading reports">
  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{Array.from({length:8},(_,i)=><div key={i} className="crm-panel h-[104px] animate-pulse bg-gray-50 dark:bg-zinc-900"/>)}</div>
  <div className="grid gap-4 xl:grid-cols-3"><div className="crm-panel h-[320px] animate-pulse xl:col-span-2"/><div className="crm-panel h-[320px] animate-pulse"/></div>
 </div>;
}
function fmtDay(iso:string){return new Date(iso).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});}
