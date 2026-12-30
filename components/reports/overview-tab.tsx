'use client';
import {Area,AreaChart,Bar,BarChart,CartesianGrid,Line,LineChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {CheckCircle2,Hourglass,Inbox,Layers,Percent,Timer,Trophy,XCircle} from 'lucide-react';
import {statusLabel} from '@/lib/permissions';
import {siteName} from '@/lib/dashboard-data';
import {change,fmtHours,fmtPct,type Report} from '@/lib/report-data';
import {Card,CsvButton,DataTable,Donut,Empty,HBar,Kpi,LegendRow,TipBox,axisProps,csvExport,usePalette} from './chart-kit';

export type TabProps={r:Report;periodLabel:string;compareLabel:string|null;showPeople:boolean};
const n=(v:number)=>v.toLocaleString();

export function OverviewTab({r,compareLabel}:TabProps){
 const p=usePalette(),[,c2,c3,c4,c5,c6]=p.series,o=p.outcome;
 const s=r.summary,prev=r.prev;
 const spark=(k:keyof Report['series'][number])=>r.series.map(x=>({v:x[k] as number|null}));
 const winSpark=r.series.map(x=>({v:x.converted+x.lost?x.converted/(x.converted+x.lost)*100:null}));
 const hasTrend=r.series.some(x=>x.leads>0);
 const statusColors:Record<string,string>={new:p.stages[0],contacted:p.stages[1],qualified:p.stages[2],proposal:p.stages[3],negotiation:p.stages[4],won:o.converted,archived:p.other,lost:o.lost};
 const statusOrder=['new','contacted','qualified','proposal','negotiation','won','archived','lost'];
 return <div className="space-y-4">
  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
   <Kpi icon={Inbox} label="Leads received" value={n(s.leads)} change={change(s.leads,prev?.leads,'count')} spark={spark('leads')} color={o.received} compareLabel={compareLabel||undefined}/>
   <Kpi icon={CheckCircle2} label="Converted" value={n(s.converted)} change={change(s.converted,prev?.converted,'count')} spark={spark('converted')} color={o.converted} compareLabel={compareLabel||undefined}/>
   <Kpi icon={Percent} label="Conversion rate" value={fmtPct(s.conversion)} sub="converted ÷ received" change={change(s.conversion,prev?.conversion,'points')} spark={spark('conversion')} color={c2} compareLabel={compareLabel||undefined}/>
   <Kpi icon={XCircle} label="Lost" value={n(s.lost)} change={change(s.lost,prev?.lost,'count')} better="down" spark={spark('lost')} color={o.lost} compareLabel={compareLabel||undefined}/>
   <Kpi icon={Trophy} label="Win rate" value={fmtPct(s.winRate)} sub="converted ÷ closed" change={change(s.winRate,prev?.winRate,'points')} spark={winSpark} color={c4} compareLabel={compareLabel||undefined}/>
   <Kpi icon={Layers} label="Still open" value={n(s.open)} sub={s.leads?fmtPct(s.open/s.leads*100,0)+' of leads':undefined} spark={spark('open')} color={c6}/>
   <Kpi icon={Timer} label="Avg first response" value={fmtHours(s.avgResponse)} sub={s.responded?'median '+fmtHours(s.medianResponse):'no replies recorded'} change={change(s.avgResponse,prev?.avgResponse,'hours')} better="down" spark={spark('avgResponse')} color={c5} compareLabel={compareLabel||undefined}/>
   <Kpi icon={Hourglass} label="Awaiting first reply" value={n(s.noResponse)} sub="open, no status change or note" spark={spark('noResponse')} color={c3}/>
  </div>

  <div className="grid gap-4 xl:grid-cols-3">
   <Card className="xl:col-span-2" title="Lead and conversion trend" subtitle={`Leads by the ${r.grain} they arrived, with their current outcome`}
    legend={<LegendRow items={[{name:'Received',color:o.received},{name:'Converted',color:o.converted},{name:'Lost',color:o.lost}]}/>}>
    {hasTrend?<div className="h-[260px]"><ResponsiveContainer width="100%" height="100%">
     <AreaChart data={r.series} margin={{top:8,right:8,bottom:0,left:-18}}>
      <defs><linearGradient id="g-leads" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={o.received} stopOpacity={0.22}/><stop offset="100%" stopColor={o.received} stopOpacity={0}/></linearGradient></defs>
      <CartesianGrid stroke={p.grid} vertical={false}/>
      <XAxis dataKey="label" {...axisProps(p.axis)} minTickGap={18}/>
      <YAxis allowDecimals={false} {...axisProps(p.axis)}/>
      <Tooltip cursor={{stroke:p.axis,strokeDasharray:'3 3'}} content={<TipBox/>}/>
      <Area type="monotone" dataKey="leads" name="Received" stroke={o.received} strokeWidth={2} fill="url(#g-leads)" activeDot={{r:4,strokeWidth:2,stroke:p.surface}} isAnimationActive={false}/>
      <Area type="monotone" dataKey="converted" name="Converted" stroke={o.converted} strokeWidth={2} fill="transparent" activeDot={{r:4,strokeWidth:2,stroke:p.surface}} isAnimationActive={false}/>
      <Area type="monotone" dataKey="lost" name="Lost" stroke={o.lost} strokeWidth={2} strokeDasharray="4 3" fill="transparent" activeDot={{r:4,strokeWidth:2,stroke:p.surface}} isAnimationActive={false}/>
     </AreaChart></ResponsiveContainer></div>:<Empty title="No leads in this period" hint="Try a longer date range or clear a filter."/>}
   </Card>
   <Card title="Conversion rate" subtitle={`Converted ÷ received, per ${r.grain}`}>
    {r.series.some(x=>x.conversion!=null&&x.converted>0)?<div className="h-[260px]"><ResponsiveContainer width="100%" height="100%">
     <LineChart data={r.series} margin={{top:8,right:8,bottom:0,left:-18}}>
      <CartesianGrid stroke={p.grid} vertical={false}/>
      <XAxis dataKey="label" {...axisProps(p.axis)} minTickGap={18}/>
      <YAxis unit="%" domain={[0,(m:number)=>Math.min(100,Math.max(10,Math.ceil(m/10)*10))]} {...axisProps(p.axis)}/>
      <Tooltip cursor={{stroke:p.axis,strokeDasharray:'3 3'}} content={<TipBox format={(v:number,_n,row)=>`${v}% (${row.converted} of ${row.leads})`}/>}/>
      <Line type="monotone" dataKey="conversion" name="Conversion rate" stroke={c2} strokeWidth={2} dot={{r:2.5,fill:c2,strokeWidth:0}} activeDot={{r:4,strokeWidth:2,stroke:p.surface}} connectNulls isAnimationActive={false}/>
     </LineChart></ResponsiveContainer></div>:<Empty title="No conversions yet" hint="The rate appears once a lead in this period is marked Converted."/>}
   </Card>
  </div>

  <div className="grid gap-4 lg:grid-cols-2">
   <Card title="Lead sources" subtitle="The form or channel each lead came from" actions={<CsvButton onClick={()=>csvExport('lead-sources',['Source','Leads','Share'],r.allSources.map(x=>[x.name,x.value,fmtPct(x.value/r.summary.leads*100)]))} disabled={!r.allSources.length}/>}>
    <Donut data={r.sources.map((x,i)=>({name:x.name,value:x.value,color:x.name==='Other'?p.other:p.series[i%8]}))} center={n(s.leads)} centerLabel="leads" emptyTitle="No leads in this period"/>
   </Card>
   <Card title="Lead status" subtitle="Where this period's leads are now" actions={<CsvButton onClick={()=>csvExport('lead-status',['Status','Leads','Share'],r.statuses.map(x=>[statusLabel(x.status),x.value,fmtPct(s.leads?x.value/s.leads*100:null)]))} disabled={!s.leads}/>}>
    <Donut data={[...r.statuses].sort((a,b)=>statusOrder.indexOf(a.status)-statusOrder.indexOf(b.status)).filter(x=>x.value>0).map(x=>({name:statusLabel(x.status),value:x.value,color:statusColors[x.status]}))} center={n(s.leads)} centerLabel="leads" emptyTitle="No leads in this period"/>
   </Card>
  </div>
 </div>;
}

export function WebsiteTab({r}:TabProps){
 const p=usePalette(),o=p.outcome;
 const rows=r.sites.filter(x=>x.leads>0);
 const data=r.sites.map(x=>({name:siteName(x.url),leads:x.leads,converted:x.converted,lost:x.lost}));
 const exportSites=()=>csvExport('website-performance',['Website','Platform','Leads','Share of leads','Forms','Calls','Open','Converted','Lost','Conversion rate','Avg first response (hours)','Awaiting reply'],
  r.sites.map(x=>[siteName(x.url),x.platform,x.leads,fmtPct(r.summary.leads?x.leads/r.summary.leads*100:null),x.forms,x.calls,x.open,x.converted,x.lost,fmtPct(x.conversion),x.avgResponse==null?'':Math.round(x.avgResponse*10)/10,x.noResponse]));
 return <div className="space-y-4">
  <div className="grid gap-4 xl:grid-cols-3">
   <Card className="xl:col-span-2" title="Leads by website" subtitle="Received, converted and lost, by the website the lead came from"
    legend={<LegendRow items={[{name:'Received',color:o.received},{name:'Converted',color:o.converted},{name:'Lost',color:o.lost}]}/>}>
    {rows.length?<div className="h-[280px]"><ResponsiveContainer width="100%" height="100%">
     <BarChart data={data} margin={{top:8,right:8,bottom:0,left:-18}} barGap={2} barCategoryGap="22%">
      <CartesianGrid stroke={p.grid} vertical={false}/>
      <XAxis dataKey="name" {...axisProps(p.axis)} interval={0} tickFormatter={(t:string)=>t.length>18?t.slice(0,17)+'…':t}/>
      <YAxis allowDecimals={false} {...axisProps(p.axis)}/>
      <Tooltip cursor={{fill:p.axis,fillOpacity:0.08}} content={<TipBox/>}/>
      <Bar dataKey="leads" name="Received" fill={o.received} radius={[4,4,0,0]} maxBarSize={28} isAnimationActive={false}/>
      <Bar dataKey="converted" name="Converted" fill={o.converted} radius={[4,4,0,0]} maxBarSize={28} isAnimationActive={false}/>
      <Bar dataKey="lost" name="Lost" fill={o.lost} radius={[4,4,0,0]} maxBarSize={28} isAnimationActive={false}/>
     </BarChart></ResponsiveContainer></div>:<Empty title="No website leads in this period" hint="Leads appear here as soon as a website form or call comes in."/>}
   </Card>
   <Card title="Conversion rate by website" subtitle="Converted ÷ received">
    <HBar data={r.sites.map(x=>({name:siteName(x.url),value:x.conversion}))} color={o.converted} format={v=>fmtPct(v)} name="Conversion rate" emptyTitle="No conversions yet" emptyHint="Websites appear here once one of their leads is marked Converted."/>
   </Card>
  </div>
  <Card title="Website details" bodyClass="" actions={<CsvButton onClick={exportSites} disabled={!r.sites.length}/>}>
   <DataTable minWidth={920} head={['Website','Leads','Share','Forms','Calls','Open','Converted','Lost','Conversion','Avg response','Awaiting reply']}
    rows={r.sites.map(x=>[<span key="w"><span className="font-medium">{siteName(x.url)}</span>{x.platform&&<span className="ml-1.5 text-xs capitalize text-gray-500">{x.platform}</span>}</span>,
     n(x.leads),fmtPct(r.summary.leads?x.leads/r.summary.leads*100:null),n(x.forms),n(x.calls),n(x.open),n(x.converted),n(x.lost),fmtPct(x.conversion),fmtHours(x.avgResponse),n(x.noResponse)])}
    empty="No websites."/>
  </Card>
 </div>;
}
