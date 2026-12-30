'use client';
import {supabase} from './supabase';

/*
 Reports & Analytics data.
 Everything is read with the signed-in person's own session, so row-level security decides
 which leads, activity and tasks are counted. The functions below the fetchers are pure, so
 the numbers can be tested without a database.

 Definitions (the same as the database's crm_reports function):
 - A lead belongs to the period it arrived in (created_at).
 - Converted = status 'won'. Conversion rate = converted / leads received.
 - Win rate = converted / (converted + lost).
 - First response = the first status change or note by a team member, minus the arrival time.
 - Stage reached = the furthest of the current status and every recorded status change.
*/

export type RLead={id:string;site_id:string;type:string;source:string|null;status:string;assigned_to:string|null;created_at:string;lost_reason:string|null};
export type RActivity={lead_id:string;actor_id:string|null;kind:string;detail:any;created_at:string};
export type RTask={id:string;assigned_to:string|null;due_at:string|null;completed_at:string|null;created_at:string};
export type RPerson={id:string;name:string;role:string;status:string};
export type RTeam={id:string;name:string};
export type RMembership={team_id:string;user_id:string};
export type RSite={id:string;site_url:string;platform?:string|null};

export const LEAD_SELECT='id,site_id,type,source,status,assigned_to,created_at,lost_reason';
const PAGE=1000;

async function paged<T>(make:(from:number,to:number)=>PromiseLike<{data:any;error:any}>):Promise<T[]>{
 let rows:T[]=[];
 for(let offset=0;;offset+=PAGE){
  const {data,error}=await make(offset,offset+PAGE-1);
  if(error)throw new Error(error.message||'Unable to load report data.');
  rows=rows.concat((data||[]) as T[]);
  if(!data||data.length<PAGE)return rows;
 }
}

/** Leads that arrived in [from, to). An empty bound is open. */
export function fetchLeads(from:string,to:string,site:string){
 return paged<RLead>((a,b)=>{
  let q=supabase.from('leads').select(LEAD_SELECT).eq('is_spam',false);
  if(from)q=q.gte('created_at',from);
  if(to)q=q.lt('created_at',to);
  if(site&&site!=='all')q=q.eq('site_id',site);
  return q.order('created_at').order('id').range(a,b);
 });
}
/** Status changes and notes for the given leads (used for response time and stage history). */
export async function fetchActivity(ids:string[]){
 const out:RActivity[]=[];
 for(let i=0;i<ids.length;i+=150){
  const chunk=ids.slice(i,i+150);
  out.push(...await paged<RActivity>((a,b)=>supabase.from('crm_lead_activity').select('lead_id,actor_id,kind,detail,created_at').in('lead_id',chunk).in('kind',['status','note']).order('created_at').order('id').range(a,b)));
 }
 return out;
}
export function fetchTasks(){
 return paged<RTask>((a,b)=>supabase.from('crm_tasks').select('id,assigned_to,due_at,completed_at,created_at').order('created_at').order('id').range(a,b));
}

// ---------- pure helpers ----------

export const STAGES=['new','contacted','qualified','proposal','negotiation','won'] as const;
export const OPEN_EXCLUDED=new Set(['won','lost','archived']);
export const stageRank=(s:string|null|undefined)=>{const i=STAGES.indexOf(s as any);return i<0?0:i+1;};
export const isOpen=(l:Pick<RLead,'status'>)=>!OPEN_EXCLUDED.has(l.status);

export type Filters={team:string;owner:string;source:string};
/** Team, employee and source filters. owner: '' = anyone, 'none' = unassigned. */
export function applyFilters(leads:RLead[],f:Filters,members:RMembership[]){
 const team=f.team?new Set(members.filter(m=>m.team_id===f.team).map(m=>m.user_id)):null;
 return leads.filter(l=>(!team||(l.assigned_to!=null&&team.has(l.assigned_to)))
  &&(!f.owner||(f.owner==='none'?l.assigned_to==null:l.assigned_to===f.owner))
  &&(!f.source||(l.source||'Unknown')===f.source));
}
export function taskFilter(tasks:RTask[],f:Pick<Filters,'team'|'owner'>,members:RMembership[]){
 const team=f.team?new Set(members.filter(m=>m.team_id===f.team).map(m=>m.user_id)):null;
 return tasks.filter(t=>(!team||(t.assigned_to!=null&&team.has(t.assigned_to)))&&(!f.owner||(f.owner==='none'?t.assigned_to==null:t.assigned_to===f.owner)));
}

/** The previous period of the same length, or null when there is none (All time). */
export function previousRange(from:string,to:string){
 if(!from||!to)return null;
 const f=new Date(from).getTime(),t=new Date(to).getTime();
 if(!(t>f))return null;
 return {from:new Date(f-(t-f)).toISOString(),to:new Date(f).toISOString()};
}

export type Grain='day'|'week'|'month';
const DAY=86400000;
export function grainFor(from:Date,to:Date):Grain{const days=(to.getTime()-from.getTime())/DAY;return days<=31?'day':days<=180?'week':'month';}
function startOf(d:Date,g:Grain){
 const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());
 if(g==='week'){const dow=(x.getDay()+6)%7;x.setDate(x.getDate()-dow);}
 if(g==='month')x.setDate(1);
 return x;
}
function next(d:Date,g:Grain){const x=new Date(d);if(g==='day')x.setDate(x.getDate()+1);else if(g==='week')x.setDate(x.getDate()+7);else x.setMonth(x.getMonth()+1);return x;}
export type Bucket={start:number;end:number;label:string};
export function buckets(from:Date,to:Date,g:Grain):Bucket[]{
 const out:Bucket[]=[];
 for(let d=startOf(from,g);d.getTime()<to.getTime()&&out.length<400;d=next(d,g)){
  const label=g==='month'?d.toLocaleDateString(undefined,{month:'short',year:'numeric'}):d.toLocaleDateString(undefined,{month:'short',day:'numeric'});
  out.push({start:d.getTime(),end:next(d,g).getTime(),label});
 }
 return out;
}
function bucketOf(bs:Bucket[],iso:string){const t=new Date(iso).getTime();for(let i=0;i<bs.length;i++)if(t>=bs[i].start&&t<bs[i].end)return i;return -1;}

export const avg=(xs:number[])=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
export function median(xs:number[]){if(!xs.length)return null;const s=[...xs].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;}
export const rate=(a:number,b:number)=>b?a/b*100:null;

/** First team-member response per lead, in hours. */
export function firstResponse(activity:RActivity[]){
 const first=new Map<string,number>();
 for(const a of activity){
  if(!a.actor_id||(a.kind!=='status'&&a.kind!=='note'))continue;
  const t=new Date(a.created_at).getTime(),cur=first.get(a.lead_id);
  if(cur==null||t<cur)first.set(a.lead_id,t);
 }
 return first;
}
export function responseHours(lead:RLead,first:Map<string,number>){const t=first.get(lead.id);return t==null?null:Math.max(0,(t-new Date(lead.created_at).getTime())/3600000);}

/** Stages each lead reached, and which of them have a record (the rest are inferred). */
export function stageHistory(leads:RLead[],activity:RActivity[]){
 const seen=new Map<string,Set<string>>();
 for(const a of activity){
  if(a.kind!=='status')continue;
  const s=seen.get(a.lead_id)||new Set<string>();
  if(a.detail?.to)s.add(String(a.detail.to));
  if(a.detail?.from)s.add(String(a.detail.from));
  seen.set(a.lead_id,s);
 }
 return new Map(leads.map(l=>{
  const rec=new Set(Array.from(seen.get(l.id)||[]));rec.add(l.status);rec.add('new');
  let reached=Math.max(1,stageRank(l.status));
  rec.forEach(s=>{reached=Math.max(reached,stageRank(s));});
  return [l.id,{reached,recorded:rec}] as const;
 }));
}

export type FunnelRow={stage:string;reached:number;recorded:number;inferred:number};
export function funnel(leads:RLead[],activity:RActivity[]):FunnelRow[]{
 const h=stageHistory(leads,activity);
 return STAGES.map((stage,i)=>{
  let reached=0,recorded=0;
  for(const l of leads){const x=h.get(l.id)!;if(x.reached>=i+1){reached++;if(x.recorded.has(stage))recorded++;}}
  return {stage,reached,recorded,inferred:reached-recorded};
 });
}

export const RESPONSE_BANDS=[
 {key:'15m',label:'Under 15 min',max:0.25},{key:'1h',label:'15–60 min',max:1},{key:'4h',label:'1–4 hours',max:4},
 {key:'24h',label:'4–24 hours',max:24},{key:'3d',label:'1–3 days',max:72},{key:'more',label:'Over 3 days',max:Infinity},
];

export type Summary={leads:number;converted:number;lost:number;open:number;archived:number;responded:number;noResponse:number;avgResponse:number|null;medianResponse:number|null;within1h:number;within24h:number;conversion:number|null;winRate:number|null};
export function summarize(leads:RLead[],first:Map<string,number>):Summary{
 const hrs:number[]=[];let noResponse=0;
 for(const l of leads){const h=responseHours(l,first);if(h!=null)hrs.push(h);else if(isOpen(l))noResponse++;}
 const converted=leads.filter(l=>l.status==='won').length,lost=leads.filter(l=>l.status==='lost').length;
 return {leads:leads.length,converted,lost,open:leads.filter(isOpen).length,archived:leads.filter(l=>l.status==='archived').length,
  responded:hrs.length,noResponse,avgResponse:avg(hrs),medianResponse:median(hrs),within1h:hrs.filter(h=>h<=1).length,within24h:hrs.filter(h=>h<=24).length,
  conversion:rate(converted,leads.length),winRate:rate(converted,converted+lost)};
}

/** Change from the previous period. Counts give a % change; rates give percentage points.
 Nothing is returned when there is no earlier period or nothing to compare with. */
export function change(cur:number|null,prev:number|null|undefined,kind:'count'|'points'|'hours'){
 if(prev==null||cur==null)return null;
 if(kind==='points')return {value:cur-prev,unit:'pt' as const};
 if(prev===0)return null;
 return {value:(cur-prev)/prev*100,unit:'%' as const};
}

type Group={leads:number;open:number;converted:number;lost:number;hours:number[];noResponse:number};
const empty=():Group=>({leads:0,open:0,converted:0,lost:0,hours:[],noResponse:0});
function add(g:Group,l:RLead,h:number|null){g.leads++;if(isOpen(l))g.open++;if(l.status==='won')g.converted++;if(l.status==='lost')g.lost++;if(h!=null)g.hours.push(h);else if(isOpen(l))g.noResponse++;}

export type Input={
 leads:RLead[];prevLeads:RLead[]|null;activity:RActivity[];tasks:RTask[];
 sites:RSite[];people:RPerson[];teams:RTeam[];members:RMembership[];
 from:string;to:string;now?:number;filters:Filters;
};

export function buildReport(inp:Input){
 const now=inp.now??Date.now();
 const leads=applyFilters(inp.leads,inp.filters,inp.members);
 const prevLeads=inp.prevLeads?applyFilters(inp.prevLeads,inp.filters,inp.members):null;
 const first=firstResponse(inp.activity);
 const summary=summarize(leads,first),prev=prevLeads?summarize(prevLeads,first):null;

 // Time axis. "All time" runs from the first lead to today.
 const end=inp.to?new Date(inp.to):new Date(now+DAY);
 const earliest=leads.length?new Date(Math.min(...leads.map(l=>new Date(l.created_at).getTime()))):new Date(end.getTime()-30*DAY);
 const start=inp.from?new Date(inp.from):earliest;
 const grain=grainFor(start,end);
 const bs=buckets(start,end,grain);
 const trend=bs.map(b=>({label:b.label,start:b.start,leads:0,converted:0,lost:0,open:0,noResponse:0,hours:[] as number[]}));
 for(const l of leads){
  const i=bucketOf(bs,l.created_at);if(i<0)continue;
  const t=trend[i],h=responseHours(l,first);
  t.leads++;if(l.status==='won')t.converted++;if(l.status==='lost')t.lost++;if(isOpen(l))t.open++;
  if(h!=null)t.hours.push(h);else if(isOpen(l))t.noResponse++;
 }
 const series=trend.map(t=>({label:t.label,start:t.start,leads:t.leads,converted:t.converted,lost:t.lost,open:t.open,noResponse:t.noResponse,
  conversion:t.leads?Math.round(t.converted/t.leads*1000)/10:null,
  avgResponse:t.hours.length?Math.round(avg(t.hours)!*10)/10:null,medianResponse:t.hours.length?Math.round(median(t.hours)!*10)/10:null,responded:t.hours.length}));

 // Sources (top 7, the rest as Other) and statuses.
 const bySource=new Map<string,number>();
 for(const l of leads){const k=l.source||'Unknown';bySource.set(k,(bySource.get(k)||0)+1);}
 const sourceRows=Array.from(bySource.entries()).map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name));
 const sources=sourceRows.length>8?[...sourceRows.slice(0,7),{name:'Other',value:sourceRows.slice(7).reduce((a,b)=>a+b.value,0)}]:sourceRows;
 const statuses=[...STAGES,'lost','archived'].map(s=>({status:s,value:leads.filter(l=>l.status===s).length}));

 // Websites.
 const siteMap=new Map(inp.sites.map(s=>[s.id,{...empty(),forms:0,calls:0}]));
 for(const l of leads){let g=siteMap.get(l.site_id);if(!g){g={...empty(),forms:0,calls:0};siteMap.set(l.site_id,g);}add(g,l,responseHours(l,first));if(l.type==='call')g.calls++;else g.forms++;}
 const siteUrl=new Map(inp.sites.map(s=>[s.id,s]));
 const sites=Array.from(siteMap.entries()).map(([id,g])=>({id,url:siteUrl.get(id)?.site_url||'Unknown website',platform:siteUrl.get(id)?.platform||null,
  leads:g.leads,forms:g.forms,calls:g.calls,open:g.open,converted:g.converted,lost:g.lost,conversion:rate(g.converted,g.leads),
  avgResponse:avg(g.hours),medianResponse:median(g.hours),responded:g.hours.length,noResponse:g.noResponse,within1h:g.hours.filter(h=>h<=1).length}))
  .sort((a,b)=>b.leads-a.leads||a.url.localeCompare(b.url));

 // Lost reasons.
 const reasons=new Map<string,number>();
 for(const l of leads)if(l.status==='lost'){const r=(l.lost_reason||'').trim()||'Not recorded';reasons.set(r,(reasons.get(r)||0)+1);}
 const lostReasons=Array.from(reasons.entries()).map(([reason,count])=>({reason,count})).sort((a,b)=>b.count-a.count||a.reason.localeCompare(b.reason));

 // Tasks (team and employee filters apply; website and source do not).
 const tasks=taskFilter(inp.tasks,inp.filters,inp.members);
 const pFrom=inp.from?start.getTime():-Infinity,pTo=inp.to?end.getTime():Infinity;
 const inPeriod=(iso:string|null)=>{if(!iso)return false;const t=new Date(iso).getTime();return t>=pFrom&&t<pTo;};
 const openTasks=tasks.filter(t=>!t.completed_at);
 const overdue=openTasks.filter(t=>t.due_at&&new Date(t.due_at).getTime()<now);
 const done=tasks.filter(t=>inPeriod(t.completed_at));
 const onTime=done.filter(t=>!t.due_at||new Date(t.completed_at!).getTime()<=new Date(t.due_at).getTime()).length;
 const dueStatus=[
  {key:'overdue',label:'Overdue',value:overdue.length},
  {key:'week',label:'Due in 7 days',value:openTasks.filter(t=>t.due_at&&new Date(t.due_at).getTime()>=now&&new Date(t.due_at).getTime()<now+7*DAY).length},
  {key:'later',label:'Due later',value:openTasks.filter(t=>t.due_at&&new Date(t.due_at).getTime()>=now+7*DAY).length},
  {key:'none',label:'No deadline',value:openTasks.filter(t=>!t.due_at).length},
 ];
 const taskTrend=bs.map(b=>({label:b.label,created:0,completed:0,late:0}));
 for(const t of tasks){
  const c=bucketOf(bs,t.created_at);if(c>=0)taskTrend[c].created++;
  if(t.completed_at){const i=bucketOf(bs,t.completed_at);if(i>=0){if(t.due_at&&new Date(t.completed_at).getTime()>new Date(t.due_at).getTime())taskTrend[i].late++;else taskTrend[i].completed++;}}
 }

 // People and teams.
 const team=inp.filters.team?new Set(inp.members.filter(m=>m.team_id===inp.filters.team).map(m=>m.user_id)):null;
 const people=inp.people.filter(p=>p.status==='active'&&(!team||team.has(p.id))&&(!inp.filters.owner||inp.filters.owner===p.id)).map(p=>{
  const g=empty();for(const l of leads)if(l.assigned_to===p.id)add(g,l,responseHours(l,first));
  const mine=tasks.filter(t=>t.assigned_to===p.id);
  return {id:p.id,name:p.name,role:p.role,assigned:g.leads,open:g.open,converted:g.converted,lost:g.lost,conversion:rate(g.converted,g.leads),winRate:rate(g.converted,g.converted+g.lost),
   avgResponse:avg(g.hours),medianResponse:median(g.hours),responded:g.hours.length,noResponse:g.noResponse,within1h:g.hours.filter(h=>h<=1).length,
   tasksOpen:mine.filter(t=>!t.completed_at).length,tasksDone:mine.filter(t=>inPeriod(t.completed_at)).length,
   tasksOverdue:mine.filter(t=>!t.completed_at&&t.due_at&&new Date(t.due_at).getTime()<now).length};
 }).filter(p=>team||inp.filters.owner||p.assigned||p.tasksOpen||p.tasksDone||p.tasksOverdue)
  .sort((a,b)=>b.converted-a.converted||(b.conversion??-1)-(a.conversion??-1)||b.assigned-a.assigned||a.name.localeCompare(b.name));
 const unassigned=leads.filter(l=>!l.assigned_to).length;
 const teams=inp.teams.filter(t=>!inp.filters.team||t.id===inp.filters.team).map(t=>{
  const ids=new Set(inp.members.filter(m=>m.team_id===t.id).map(m=>m.user_id));
  const g=empty();for(const l of leads)if(l.assigned_to&&ids.has(l.assigned_to))add(g,l,responseHours(l,first));
  return {id:t.id,name:t.name,members:ids.size,leads:g.leads,open:g.open,converted:g.converted,lost:g.lost,conversion:rate(g.converted,g.leads),avgResponse:avg(g.hours),
   tasksOverdue:overdue.filter(x=>x.assigned_to&&ids.has(x.assigned_to)).length};
 });

 // Response time distribution.
 const hrs=leads.map(l=>responseHours(l,first)).filter((h):h is number=>h!=null);
 const responseBands=[...RESPONSE_BANDS.map((b,i)=>({key:b.key,label:b.label,value:hrs.filter(h=>h<=b.max&&(i===0||h>RESPONSE_BANDS[i-1].max)).length})),
  {key:'none',label:'No response yet',value:summary.noResponse}];

 return {
  summary,prev,grain,series,sources,allSources:sourceRows,statuses,sites,lostReasons,
  funnel:funnel(leads,inp.activity),people,teams,unassigned,responseBands,
  tasks:{total:tasks.length,open:openTasks.length,overdue:overdue.length,completed:done.length,onTime,late:done.length-onTime,dueStatus,trend:taskTrend},
  leadCount:leads.length,
 };
}
export type Report=ReturnType<typeof buildReport>;

/** Source names for the filter, from every lead in the period before the source filter. */
export function sourceOptions(leads:RLead[]){return Array.from(new Set(leads.map(l=>l.source||'Unknown'))).sort();}

export function fmtHours(h:number|null|undefined){
 if(h==null)return '–';
 if(h<1)return Math.max(1,Math.round(h*60))+' min';
 if(h<48)return (Math.round(h*10)/10)+' h';
 return (Math.round(h/24*10)/10)+' days';
}
export const fmtPct=(v:number|null|undefined,digits=1)=>v==null?'–':(Math.round(v*10**digits)/10**digits)+'%';
