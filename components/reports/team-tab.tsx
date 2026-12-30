'use client';
import {Bar,BarChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {AlarmClock,CalendarClock,CheckCheck,ListTodo,Medal,UserX} from 'lucide-react';
import {ROLES} from '@/lib/permissions';
import {fmtHours,fmtPct} from '@/lib/report-data';
import {Card,CsvButton,DataTable,Donut,Empty,HBar,Kpi,LegendRow,TipBox,axisProps,csvExport,usePalette} from './chart-kit';
import type {TabProps} from './overview-tab';

const n=(v:number)=>v.toLocaleString();
const role=(r:string)=>ROLES[r as keyof typeof ROLES]||r;

export function TeamTab({r,periodLabel,showPeople}:TabProps){
 const p=usePalette(),o=p.outcome,[c1,c2,c3,,c5]=p.series;
 const t=r.tasks;
 const people=r.people.filter(x=>x.assigned>0);
 const peopleChart=people.slice(0,12).map(x=>({name:x.name,open:x.open,converted:x.converted,lost:x.lost,archived:x.assigned-x.open-x.converted-x.lost}));
 const exportBoard=()=>csvExport('team-leaderboard',['Rank','Name','Role','Assigned leads','Open','Converted','Lost','Conversion rate','Win rate','Avg first response (hours)','Tasks done in period','Open tasks','Overdue tasks'],
  r.people.map((x,i)=>[i+1,x.name,role(x.role),x.assigned,x.open,x.converted,x.lost,fmtPct(x.conversion),fmtPct(x.winRate),x.avgResponse==null?'':Math.round(x.avgResponse*10)/10,x.tasksDone,x.tasksOpen,x.tasksOverdue]));
 const exportTeams=()=>csvExport('team-performance',['Team','Members','Leads','Open','Converted','Lost','Conversion rate','Avg first response (hours)','Overdue tasks'],
  r.teams.map(x=>[x.name,x.members,x.leads,x.open,x.converted,x.lost,fmtPct(x.conversion),x.avgResponse==null?'':Math.round(x.avgResponse*10)/10,x.tasksOverdue]));
 const exportTasks=()=>csvExport('task-completion',['Period','Tasks created','Completed on time','Completed late'],t.trend.map(x=>[x.label,x.created,x.completed,x.late]));
 const onTimeRate=t.completed?t.onTime/t.completed*100:null;
 const dueColors=[o.lost,c3,c2,p.other];
 return <div className="space-y-4">
  {showPeople&&<>
   <div className="grid gap-4 xl:grid-cols-5">
    <Card className="xl:col-span-3" title="Leads by owner" subtitle={`Leads received ${periodLabel.toLowerCase()}, by their current owner and status`}
     legend={<LegendRow items={[{name:'Open',color:p.stages[2]},{name:'Converted',color:o.converted},{name:'Lost',color:o.lost},{name:'Archived',color:p.other}]}/>}>
     {peopleChart.length?<div style={{height:Math.max(180,peopleChart.length*38+30)}}><ResponsiveContainer width="100%" height="100%">
      <BarChart data={peopleChart} layout="vertical" margin={{top:0,right:16,bottom:0,left:0}} barCategoryGap={8}>
       <CartesianGrid stroke={p.grid} horizontal={false}/>
       <XAxis type="number" allowDecimals={false} {...axisProps(p.axis)}/>
       <YAxis type="category" dataKey="name" width={130} {...axisProps(p.axis)} tickFormatter={(s:string)=>s.length>18?s.slice(0,17)+'…':s}/>
       <Tooltip cursor={{fill:p.axis,fillOpacity:0.08}} content={<TipBox/>}/>
       <Bar dataKey="open" name="Open" stackId="a" fill={p.stages[2]} stroke={p.surface} strokeWidth={1} maxBarSize={20} isAnimationActive={false}/>
       <Bar dataKey="converted" name="Converted" stackId="a" fill={o.converted} stroke={p.surface} strokeWidth={1} maxBarSize={20} isAnimationActive={false}/>
       <Bar dataKey="lost" name="Lost" stackId="a" fill={o.lost} stroke={p.surface} strokeWidth={1} maxBarSize={20} isAnimationActive={false}/>
       <Bar dataKey="archived" name="Archived" stackId="a" fill={p.other} stroke={p.surface} strokeWidth={1} radius={[0,4,4,0]} maxBarSize={20} isAnimationActive={false}/>
      </BarChart></ResponsiveContainer></div>:<Empty icon={UserX} title="No leads are assigned yet" hint={r.unassigned?`${n(r.unassigned)} lead${r.unassigned===1?' is':'s are'} unassigned in this period. Assign leads from the Leads page to see performance by owner.`:'Assign leads from the Leads page to see performance by owner.'}/>}
     {peopleChart.length>0&&r.unassigned>0&&<p className="mt-2 text-xs text-gray-500 dark:text-zinc-400">{n(r.unassigned)} lead{r.unassigned===1?' is':'s are'} unassigned and not shown.</p>}
    </Card>
    <Card className="xl:col-span-2" title="Team performance" subtitle="Leads owned by each team's members" legend={<LegendRow items={[{name:'Leads',color:o.received},{name:'Converted',color:o.converted}]}/>}>
     {r.teams.length?(r.teams.some(x=>x.leads>0)?<div className="h-[260px]"><ResponsiveContainer width="100%" height="100%">
      <BarChart data={r.teams} margin={{top:8,right:8,bottom:0,left:-22}} barGap={2} barCategoryGap="24%">
       <CartesianGrid stroke={p.grid} vertical={false}/>
       <XAxis dataKey="name" {...axisProps(p.axis)} interval={0}/>
       <YAxis allowDecimals={false} {...axisProps(p.axis)}/>
       <Tooltip cursor={{fill:p.axis,fillOpacity:0.08}} content={<TipBox/>}/>
       <Bar dataKey="leads" name="Leads" fill={o.received} radius={[4,4,0,0]} maxBarSize={28} isAnimationActive={false}/>
       <Bar dataKey="converted" name="Converted" fill={o.converted} radius={[4,4,0,0]} maxBarSize={28} isAnimationActive={false}/>
      </BarChart></ResponsiveContainer></div>:<Empty title="No team-owned leads in this period" hint="Teams appear here once their members own leads."/>)
      :<Empty title="No teams yet" hint="Create teams in Settings › Teams to compare them here."/>}
    </Card>
   </div>

   <Card title={<span className="flex items-center gap-1.5"><Medal size={15} className="text-[#7954f7] dark:text-violet-200"/>Leaderboard</span>} subtitle="Ranked by converted leads, then conversion rate, then leads owned" bodyClass="" actions={<CsvButton onClick={exportBoard} disabled={!r.people.length}/>}>
    <DataTable minWidth={1040} head={['#','Name','Assigned','Open','Converted','Lost','Conversion','Win rate','Avg response','Tasks done','Open tasks','Overdue']}
     rows={r.people.map((x,i)=>[<span key="r" className="tabular-nums text-gray-500">{i+1}</span>,
      <span key="n"><span className="font-medium">{x.name}</span><span className="block text-xs text-gray-500">{role(x.role)}</span></span>,
      n(x.assigned),n(x.open),n(x.converted),n(x.lost),fmtPct(x.conversion),fmtPct(x.winRate),fmtHours(x.avgResponse),n(x.tasksDone),n(x.tasksOpen),
      <span key="o" className={x.tasksOverdue?'font-semibold text-red-700 dark:text-red-300':''}>{n(x.tasksOverdue)}</span>])}
     align={['l','l','r','r','r','r','r','r','r','r','r','r']}
     empty="Nobody owns leads or tasks in this period yet."/>
    <p className="border-t border-gray-100 px-4 py-2 text-[11px] text-gray-500 dark:border-zinc-800 dark:text-zinc-400">Lead counts are leads received {periodLabel.toLowerCase()}, by their current owner. Tasks done counts tasks completed in the period; open and overdue tasks are as of now.</p>
   </Card>

   {r.teams.length>0&&<Card title="Teams" bodyClass="" actions={<CsvButton onClick={exportTeams}/>}>
    <DataTable minWidth={760} head={['Team','Members','Leads','Open','Converted','Lost','Conversion','Avg response','Overdue tasks']}
     rows={r.teams.map(x=>[<span key="t" className="font-medium">{x.name}</span>,n(x.members),n(x.leads),n(x.open),n(x.converted),n(x.lost),fmtPct(x.conversion),fmtHours(x.avgResponse),n(x.tasksOverdue)])} empty="No teams."/>
   </Card>}
  </>}

  <div>
   <h3 className="mb-2 mt-1 text-sm font-semibold">Tasks</h3>
   <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
    <Kpi icon={ListTodo} label="Open tasks" value={n(t.open)} sub="as of now" color={c1}/>
    <Kpi icon={AlarmClock} label="Overdue" value={n(t.overdue)} sub={t.open?fmtPct(t.overdue/t.open*100,0)+' of open tasks':undefined} color={c5}/>
    <Kpi icon={CalendarClock} label="Due in the next 7 days" value={n(t.dueStatus[1].value)} color={c3}/>
    <Kpi icon={CheckCheck} label="Completed" value={n(t.completed)} sub={`in ${periodLabel.toLowerCase()}`} color={c2}/>
    <Kpi icon={CheckCheck} label="Completed on time" value={fmtPct(onTimeRate,0)} sub={t.completed?`${n(t.late)} late`:'none completed'} color={o.converted}/>
   </div>
  </div>
  <div className={'grid gap-4 '+(showPeople?'xl:grid-cols-3':'xl:grid-cols-2')}>
   <Card title="Task completion" subtitle={`Created and completed, per ${r.grain}`} legend={<LegendRow items={[{name:'Created',color:p.stages[1]},{name:'On time',color:o.converted},{name:'Late',color:o.lost}]}/>} actions={<CsvButton onClick={exportTasks} disabled={!t.total}/>}>
    {t.trend.some(x=>x.created||x.completed||x.late)?<div className="h-[240px]"><ResponsiveContainer width="100%" height="100%">
     <BarChart data={t.trend} margin={{top:8,right:8,bottom:0,left:-22}} barGap={2}>
      <CartesianGrid stroke={p.grid} vertical={false}/>
      <XAxis dataKey="label" {...axisProps(p.axis)} minTickGap={18}/>
      <YAxis allowDecimals={false} {...axisProps(p.axis)}/>
      <Tooltip cursor={{fill:p.axis,fillOpacity:0.08}} content={<TipBox/>}/>
      <Bar dataKey="created" name="Created" fill={p.stages[1]} radius={[4,4,0,0]} maxBarSize={18} isAnimationActive={false}/>
      <Bar dataKey="completed" name="On time" stackId="done" fill={o.converted} stroke={p.surface} strokeWidth={1} maxBarSize={18} isAnimationActive={false}/>
      <Bar dataKey="late" name="Late" stackId="done" fill={o.lost} stroke={p.surface} strokeWidth={1} radius={[4,4,0,0]} maxBarSize={18} isAnimationActive={false}/>
     </BarChart></ResponsiveContainer></div>:<Empty icon={ListTodo} title="No task activity in this period" hint="Tasks created or completed in the period appear here."/>}
   </Card>
   <Card title="Open tasks by due date" subtitle="As of now">
    <Donut data={t.dueStatus.map((d,i)=>({name:d.label,value:d.value,color:dueColors[i]}))} center={n(t.open)} centerLabel="open" emptyTitle="No open tasks" emptyHint="Nice. Everything visible to you is done."/>
   </Card>
   {showPeople&&<Card title="Overdue tasks by person">
    <HBar data={r.people.map(x=>({name:x.name,value:x.tasksOverdue}))} color={o.lost} name="Overdue" emptyTitle="No overdue tasks" emptyHint="Tasks past their deadline and not completed appear here."/>
   </Card>}
  </div>
 </div>;
}
