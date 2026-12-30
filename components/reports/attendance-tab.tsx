'use client';
import {Clock3,LogIn,Timer,UsersRound} from 'lucide-react';
import {fmtHours} from '@/lib/report-data';
import {Card,CsvButton,DataTable,Empty,Kpi,csvExport,usePalette} from './chart-kit';
import type {RMembership} from '@/lib/report-data';

export type AttendanceEntry={id:string;user_id:string;user_name:string;user_email:string;clock_in_at:string;clock_out_at:string|null};
type StaffSummary={user_id:string;user_name:string;user_email:string;shifts:number;hours:number;active:number};
type Props={entries:AttendanceEntry[];periodLabel:string;from:string;to:string;team:string;owner:string;members:RMembership[];loading:boolean;error:string;truncated:boolean};
const number=(value:number)=>value.toLocaleString();
const localTime=(value:string|null)=>value?new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'—';
const hoursLabel=(value:number)=>value<=0?'0 min':fmtHours(value);

export function AttendanceTab({entries,periodLabel,from,to,team,owner,members,loading,error,truncated}:Props){
 const palette=usePalette(),now=Date.now();
 const teamIds=team?new Set(members.filter(member=>member.team_id===team).map(member=>member.user_id)):null;
 const filtered=entries.filter(entry=>
  (!teamIds||teamIds.has(entry.user_id))&&(!owner||owner==='none'||entry.user_id===owner));
 const fromMs=from?Date.parse(from):Number.NEGATIVE_INFINITY,toMs=to?Date.parse(to):Number.POSITIVE_INFINITY;
 const hoursInPeriod=(entry:AttendanceEntry)=>{
  const start=Math.max(Date.parse(entry.clock_in_at),fromMs);
  const finish=Math.min(entry.clock_out_at?Date.parse(entry.clock_out_at):now,toMs,now);
  return Math.max(0,finish-start)/3600000;
 };
 const summaries=new Map<string,StaffSummary>();
 for(const entry of filtered){
  const current=summaries.get(entry.user_id)||{user_id:entry.user_id,user_name:entry.user_name,user_email:entry.user_email,shifts:0,hours:0,active:0};
  current.shifts++;current.hours+=hoursInPeriod(entry);if(!entry.clock_out_at)current.active++;
  summaries.set(entry.user_id,current);
 }
 const staff=Array.from(summaries.values()).sort((a,b)=>b.hours-a.hours||a.user_name.localeCompare(b.user_name));
 const totalHours=staff.reduce((sum,person)=>sum+person.hours,0);
 const activeCount=staff.filter(person=>person.active>0).length;
 const exportSummary=()=>csvExport('attendance-summary',['Employee','Email','Shifts','Hours in period','Average hours per shift','Currently clocked in'],
  staff.map(person=>[person.user_name,person.user_email,person.shifts,Math.round(person.hours*100)/100,Math.round(person.hours/person.shifts*100)/100,person.active?'Yes':'No']));
 const exportDetails=()=>csvExport('attendance-shifts',['Employee','Email','Clock in','Clock out','Hours in period','Status'],
  filtered.map(entry=>[entry.user_name,entry.user_email,localTime(entry.clock_in_at),localTime(entry.clock_out_at),Math.round(hoursInPeriod(entry)*100)/100,entry.clock_out_at?'Complete':'Clocked in']));
 const [c1,c2,c3,c4]=palette.series;

 return <div className="space-y-4">
  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
   <Kpi icon={Timer} label="Hours in period" value={hoursLabel(totalHours)} sub="includes time from an active shift" color={c1}/>
   <Kpi icon={LogIn} label="Shifts" value={number(filtered.length)} sub={periodLabel} color={c2}/>
   <Kpi icon={Clock3} label="Clocked in now" value={number(activeCount)} sub="sellers with an open shift" color={c3}/>
   <Kpi icon={UsersRound} label="Employees" value={number(staff.length)} sub="with attendance in this period" color={c4}/>
  </div>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {truncated&&<p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">The report reached its 10,000-shift limit. Narrow the date range for complete results.</p>}
  {loading&&<p role="status" className="text-sm text-gray-500">Loading attendance report...</p>}
  {!loading&&!error&&<Card title="Attendance by employee" subtitle={`Time in ${periodLabel.toLowerCase()}; open shifts are counted through now.`}
   actions={<CsvButton onClick={exportSummary} disabled={!staff.length}/>}>
   <DataTable minWidth={760} head={['Employee','Shifts','Hours','Average shift','Clocked in now']}
    rows={staff.map(person=>[<span key="name"><span className="font-medium">{person.user_name}</span><span className="block text-xs text-gray-500">{person.user_email}</span></span>,
     number(person.shifts),hoursLabel(person.hours),hoursLabel(person.hours/person.shifts),person.active?'Yes':'No'])}
    align={['l','r','r','r','r']} empty="No attendance shifts match this date range and team filter."/>
  </Card>}
  {!loading&&!error&&<Card title="Shift details" subtitle="Hours are clipped to the selected report period."
   actions={<CsvButton onClick={exportDetails} disabled={!filtered.length}/>}>
   {filtered.length?<>
    <DataTable minWidth={900} head={['Employee','Clock in','Clock out','Hours in period','Status']}
    rows={filtered.slice(0,500).map(entry=>[<span key="name"><span className="font-medium">{entry.user_name}</span><span className="block text-xs text-gray-500">{entry.user_email}</span></span>,
     localTime(entry.clock_in_at),localTime(entry.clock_out_at),hoursLabel(hoursInPeriod(entry)),entry.clock_out_at?'Complete':'Clocked in'])}
    align={['l','l','l','r','l']} empty="No shifts."/>
    {filtered.length>500&&<p className="border-t border-gray-100 px-4 py-2 text-[11px] text-gray-500 dark:border-zinc-800">Showing the latest 500 shifts here. CSV includes all {number(filtered.length)}.</p>}
   </>:<Empty title="No attendance shifts in this period" hint="Try another date range or clear the employee/team filter."/>}
  </Card>}
  <p className="text-[11px] leading-relaxed text-gray-500 dark:text-zinc-400">Website and source filters do not apply to attendance. Time is shown in your device&apos;s local timezone; recorded timestamps are stored in UTC.</p>
 </div>;
}
