'use client';
import {Bar,BarChart,CartesianGrid,Cell,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {Clock,Gauge,Hourglass,Timer,Zap} from 'lucide-react';
import {siteName} from '@/lib/dashboard-data';
import {change,fmtHours,fmtPct} from '@/lib/report-data';
import {Card,CsvButton,DataTable,Empty,HBar,Kpi,LegendRow,TipBox,axisProps,csvExport,usePalette} from './chart-kit';
import type {TabProps} from './overview-tab';

const n=(v:number)=>v.toLocaleString();
const h1=(v:number|null)=>v==null?'':Math.round(v*10)/10;

export function ResponseTab({r,compareLabel,showPeople}:TabProps){
 const p=usePalette(),[c1,c2,c3,c4,c5]=p.series;
 const s=r.summary,prev=r.prev;
 const spark=(k:'avgResponse'|'medianResponse'|'noResponse')=>r.series.map(x=>({v:x[k]}));
 const within=(k:'within1h'|'within24h')=>s.responded?s[k]/s.responded*100:null;
 const prevWithin=(k:'within1h'|'within24h')=>prev&&prev.responded?prev[k]/prev.responded*100:null;
 const bands=r.responseBands;
 const hasResponses=s.responded>0;
 const exportSites=()=>csvExport('response-by-website',['Website','Leads','Answered','Avg first response (hours)','Median (hours)','Answered within 1 hour','Awaiting reply'],
  r.sites.map(x=>[siteName(x.url),x.leads,x.responded,h1(x.avgResponse),h1(x.medianResponse),x.within1h,x.noResponse]));
 const exportPeople=()=>csvExport('response-by-employee',['Name','Assigned leads','Answered','Avg first response (hours)','Median (hours)','Answered within 1 hour','Awaiting reply'],
  r.people.map(x=>[x.name,x.assigned,x.responded,h1(x.avgResponse),h1(x.medianResponse),x.within1h,x.noResponse]));
 return <div className="space-y-4">
  <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
   <Kpi icon={Timer} label="Avg first response" value={fmtHours(s.avgResponse)} change={change(s.avgResponse,prev?.avgResponse,'hours')} better="down" spark={spark('avgResponse')} color={c1} compareLabel={compareLabel||undefined}/>
   <Kpi icon={Gauge} label="Median first response" value={fmtHours(s.medianResponse)} sub="half were answered faster" change={change(s.medianResponse,prev?.medianResponse,'hours')} better="down" spark={spark('medianResponse')} color={c2} compareLabel={compareLabel||undefined}/>
   <Kpi icon={Zap} label="Answered within 1 hour" value={fmtPct(within('within1h'))} sub={`${n(s.within1h)} of ${n(s.responded)} answered`} change={change(within('within1h'),prevWithin('within1h'),'points')} color={c4} compareLabel={compareLabel||undefined}/>
   <Kpi icon={Clock} label="Answered within 24 hours" value={fmtPct(within('within24h'))} sub={`${n(s.within24h)} of ${n(s.responded)} answered`} change={change(within('within24h'),prevWithin('within24h'),'points')} color={c3} compareLabel={compareLabel||undefined}/>
   <Kpi icon={Hourglass} label="Awaiting first reply" value={n(s.noResponse)} sub="open leads, no reply yet" spark={spark('noResponse')} color={c5} better="down"/>
  </div>

  <div className="grid gap-4 xl:grid-cols-2">
   <Card title="Response time distribution" subtitle="How long each lead waited for its first status change or note"
    actions={<CsvButton onClick={()=>csvExport('response-distribution',['Waited','Leads','Share'],bands.map(b=>[b.label,b.value,fmtPct(s.leads?b.value/s.leads*100:null)]))} disabled={!s.leads}/>}>
    {s.leads?<div className="h-[260px]"><ResponsiveContainer width="100%" height="100%">
     <BarChart data={bands} margin={{top:8,right:8,bottom:0,left:-22}} barCategoryGap="20%">
      <CartesianGrid stroke={p.grid} vertical={false}/>
      <XAxis dataKey="label" {...axisProps(p.axis)} interval={0} angle={-25} textAnchor="end" height={50}/>
      <YAxis allowDecimals={false} {...axisProps(p.axis)}/>
      <Tooltip cursor={{fill:p.axis,fillOpacity:0.08}} content={<TipBox format={(v:number)=>`${n(v)} · ${fmtPct(v/s.leads*100)}`}/>}/>
      <Bar dataKey="value" name="Leads" radius={[4,4,0,0]} maxBarSize={36} isAnimationActive={false}>{bands.map(b=><Cell key={b.key} fill={b.key==='none'?p.other:p.brand}/>)}</Bar>
     </BarChart></ResponsiveContainer></div>:<Empty title="No leads in this period"/>}
    {s.leads>0&&!hasResponses&&<p className="mt-2 text-xs text-gray-500 dark:text-zinc-400">No lead in this period has a status change or note from the team yet, so every open lead is still waiting.</p>}
   </Card>
   <Card title="Response time trend" subtitle={`By the ${r.grain} the lead arrived`} legend={<LegendRow items={[{name:'Average',color:c1},{name:'Median',color:c2}]}/>}>
    {r.series.some(x=>x.avgResponse!=null)?<div className="h-[260px]"><ResponsiveContainer width="100%" height="100%">
     <LineChart data={r.series} margin={{top:8,right:8,bottom:0,left:-14}}>
      <CartesianGrid stroke={p.grid} vertical={false}/>
      <XAxis dataKey="label" {...axisProps(p.axis)} minTickGap={18}/>
      <YAxis unit="h" {...axisProps(p.axis)}/>
      <Tooltip cursor={{stroke:p.axis,strokeDasharray:'3 3'}} content={<TipBox format={(v:number,_n,row)=>`${fmtHours(v)}${row.responded?` (${row.responded} answered)`:''}`}/>}/>
      <Line type="monotone" dataKey="avgResponse" name="Average" stroke={c1} strokeWidth={2} dot={{r:2.5,fill:c1,strokeWidth:0}} activeDot={{r:4,strokeWidth:2,stroke:p.surface}} connectNulls isAnimationActive={false}/>
      <Line type="monotone" dataKey="medianResponse" name="Median" stroke={c2} strokeWidth={2} strokeDasharray="4 3" dot={{r:2.5,fill:c2,strokeWidth:0}} activeDot={{r:4,strokeWidth:2,stroke:p.surface}} connectNulls isAnimationActive={false}/>
     </LineChart></ResponsiveContainer></div>:<Empty icon={Timer} title="No replies recorded yet" hint="Response time is measured from when a lead arrives to the first status change or note by a team member."/>}
   </Card>
  </div>

  <div className={'grid gap-4 '+(showPeople?'xl:grid-cols-2':'')}>
   <Card title="Avg first response by website" subtitle="Lower is better">
    <HBar data={r.sites.map(x=>({name:siteName(x.url),value:x.avgResponse}))} color={c1} format={fmtHours} name="Average" emptyTitle="No replies recorded yet" emptyHint="Websites appear once one of their leads gets a reply."/>
   </Card>
   {showPeople&&<Card title="Avg first response by employee" subtitle="For leads they own · lower is better">
    <HBar data={r.people.map(x=>({name:x.name,value:x.avgResponse}))} color={c2} format={fmtHours} name="Average" emptyTitle="No replies by assigned owners yet" emptyHint="People appear once a lead they own gets a status change or note."/>
   </Card>}
  </div>

  <Card title="Response by website" bodyClass="" actions={<CsvButton onClick={exportSites} disabled={!r.sites.length}/>}>
   <DataTable minWidth={760} head={['Website','Leads','Answered','Average','Median','Within 1 hour','Awaiting reply']}
    rows={r.sites.map(x=>[<span key="w" className="font-medium">{siteName(x.url)}</span>,n(x.leads),n(x.responded),fmtHours(x.avgResponse),fmtHours(x.medianResponse),x.responded?fmtPct(x.within1h/x.responded*100,0):'–',n(x.noResponse)])}
    empty="No websites."/>
  </Card>
  {showPeople&&<Card title="Response by employee" bodyClass="" actions={<CsvButton onClick={exportPeople} disabled={!r.people.length}/>}>
   <DataTable minWidth={760} head={['Name','Assigned','Answered','Average','Median','Within 1 hour','Awaiting reply']}
    rows={r.people.map(x=>[<span key="n" className="font-medium">{x.name}</span>,n(x.assigned),n(x.responded),fmtHours(x.avgResponse),fmtHours(x.medianResponse),x.responded?fmtPct(x.within1h/x.responded*100,0):'–',n(x.noResponse)])}
    empty="Nobody owns leads from this period yet."/>
  </Card>}
 </div>;
}
