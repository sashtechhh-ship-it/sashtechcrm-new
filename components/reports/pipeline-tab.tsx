'use client';
import {useState} from 'react';
import {Bar,BarChart,CartesianGrid,Cell,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {Info} from 'lucide-react';
import {statusLabel} from '@/lib/permissions';
import {fmtPct,type Report} from '@/lib/report-data';
import {Card,CsvButton,DataTable,Empty,HBar,LegendRow,TipBox,axisProps,csvExport,usePalette} from './chart-kit';
import type {TabProps} from './overview-tab';

const n=(v:number)=>v.toLocaleString();

/** Funnel: solid = the lead has a recorded status at this stage; hatched = it is past this
 stage but skipped it or reached it before history was kept, so the stage is inferred. */
function Funnel({rows,total}:{rows:Report['funnel'];total:number}){
 const p=usePalette();
 const [hover,setHover]=useState<number|null>(null);
 const max=Math.max(1,...rows.map(r=>r.reached));
 const hatch=`repeating-linear-gradient(135deg,${p.brand} 0 2px,transparent 2px 6px)`;
 return <div className="space-y-1.5" onMouseLeave={()=>setHover(null)}>
  {rows.map((r,i)=>{
   const w=r.reached/max*100,rec=r.reached?r.recorded/r.reached*100:0,prevReached=i?rows[i-1].reached:null;
   return <div key={r.stage} className={'grid grid-cols-[96px_1fr_118px] items-center gap-3 rounded-lg px-1 py-1 sm:grid-cols-[120px_1fr_150px] '+(hover===i?'bg-gray-50 dark:bg-zinc-800/60':'')}
    onMouseEnter={()=>setHover(i)} tabIndex={0} onFocus={()=>setHover(i)}
    aria-label={`${statusLabel(r.stage)}: ${r.reached} reached, ${r.recorded} recorded, ${r.inferred} inferred`}>
    <span className="truncate text-xs font-medium text-gray-700 dark:text-zinc-300">{statusLabel(r.stage)}</span>
    <div className="flex h-8 items-center justify-center">
     {r.reached>0?<div className="flex h-full overflow-hidden rounded-md" style={{width:Math.max(1.5,w)+'%'}}>
      <div style={{width:rec+'%',background:p.brand}}/>
      {r.inferred>0&&<div style={{width:(100-rec)+'%',background:hatch,boxShadow:`inset 0 0 0 1px ${p.brand}`}} className="rounded-r-md"/>}
     </div>:<div className="h-px w-full" style={{background:p.grid}}/>}
    </div>
    <div className="text-right text-xs tabular-nums">
     <span className="font-semibold text-gray-900 dark:text-zinc-100">{n(r.reached)}</span>
     <span className="ml-1.5 text-gray-500 dark:text-zinc-400">{fmtPct(total?r.reached/total*100:null,0)}</span>
     {prevReached!=null&&<span className="ml-1.5 text-gray-400 dark:text-zinc-500" title="Kept from the stage above">{prevReached?'↓'+fmtPct(r.reached/prevReached*100,0):''}</span>}
    </div>
    {hover===i&&<p className="col-span-3 -mt-0.5 pl-1 text-[11px] text-gray-600 dark:text-zinc-400">
     <b className="font-semibold text-gray-800 dark:text-zinc-200">{n(r.recorded)}</b> recorded at this stage{r.inferred>0&&<> · <b className="font-semibold text-gray-800 dark:text-zinc-200">{n(r.inferred)}</b> inferred (they are past it, but no record shows them at it)</>}
     {prevReached?<> · {fmtPct(r.reached/prevReached*100)} of the previous stage</>:null}
    </p>}
   </div>;
  })}
 </div>;
}

export function PipelineTab({r}:TabProps){
 const p=usePalette(),o=p.outcome;
 const total=r.summary.leads;
 const anyInferred=r.funnel.some(f=>f.inferred>0);
 const pipeline=r.statuses.map(s=>({name:statusLabel(s.status),status:s.status,value:s.value}));
 const stageColor=(s:string)=>({new:p.stages[0],contacted:p.stages[1],qualified:p.stages[2],proposal:p.stages[3],negotiation:p.stages[4],won:o.converted,lost:o.lost} as Record<string,string>)[s]||p.other;
 const exportFunnel=()=>csvExport('sales-funnel',['Stage','Leads that reached it','Recorded at this stage','Inferred (past it, no record)','% of leads','% of previous stage'],
  r.funnel.map((f,i)=>[statusLabel(f.stage),f.reached,f.recorded,f.inferred,fmtPct(total?f.reached/total*100:null),i&&r.funnel[i-1].reached?fmtPct(f.reached/r.funnel[i-1].reached*100):'']));
 return <div className="space-y-4">
  <div className="grid gap-4 xl:grid-cols-5">
   <Card className="xl:col-span-3" title="Sales conversion funnel" subtitle="Leads received in the period, by the furthest stage they reached"
    legend={<LegendRow items={[{name:'Recorded',color:p.brand},{name:'Inferred',color:p.brand,hatched:true}]}/>} actions={<CsvButton onClick={exportFunnel} disabled={!total}/>}>
    {total?<>
     <Funnel rows={r.funnel} total={total}/>
     <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-gray-50 px-3 py-2 text-[11px] leading-relaxed text-gray-600 dark:bg-zinc-900 dark:text-zinc-400"><Info size={13} className="mt-px shrink-0"/>
      <span><b className="font-semibold">Recorded</b> means the lead&apos;s current status, or a saved status change, shows it at that stage. Every lead is recorded as New when it arrives.
      {' '}<b className="font-semibold">Inferred</b> means the lead is at a later stage but skipped this one, or moved before history was kept, so the stage is assumed.
      {!anyInferred&&' Nothing is inferred for this period.'} Lost and archived leads count up to the last stage they reached.</span></p>
    </>:<Empty title="No leads in this period" hint="The funnel fills in as leads arrive and move through the pipeline."/>}
   </Card>
   <Card className="xl:col-span-2" title="Current status" subtitle="Where this period's leads are now">
    {total?<div className="h-[290px]"><ResponsiveContainer width="100%" height="100%">
     <BarChart data={pipeline} margin={{top:8,right:8,bottom:0,left:-22}} barCategoryGap="24%">
      <CartesianGrid stroke={p.grid} vertical={false}/>
      <XAxis dataKey="name" {...axisProps(p.axis)} interval={0} angle={-30} textAnchor="end" height={54}/>
      <YAxis allowDecimals={false} {...axisProps(p.axis)}/>
      <Tooltip cursor={{fill:p.axis,fillOpacity:0.08}} content={<TipBox format={(v:number)=>`${n(v)} · ${fmtPct(v/total*100)}`}/>}/>
      <Bar dataKey="value" name="Leads" radius={[4,4,0,0]} maxBarSize={30} isAnimationActive={false}>{pipeline.map(x=><Cell key={x.status} fill={stageColor(x.status)}/>)}</Bar>
     </BarChart></ResponsiveContainer></div>:<Empty title="No leads in this period"/>}
   </Card>
  </div>

  <div className="grid gap-4 xl:grid-cols-5">
   <Card className="xl:col-span-3" title="Why leads were lost" subtitle={r.summary.lost?`${n(r.summary.lost)} lost lead${r.summary.lost===1?'':'s'} in this period`:'Reasons chosen when a lead is marked Lost'}
    actions={<CsvButton onClick={()=>csvExport('lost-reasons',['Reason','Leads','Share of lost leads'],r.lostReasons.map(x=>[x.reason,x.count,fmtPct(x.count/r.summary.lost*100)]))} disabled={!r.lostReasons.length}/>}>
    <HBar data={r.lostReasons.map(x=>({name:x.reason,value:x.count}))} color={o.lost} name="Lost leads" labelWidth={170}
     emptyTitle="No lost leads in this period" emptyHint="When a lead is marked Lost, the reason chosen appears here."/>
   </Card>
   <Card className="xl:col-span-2" title="Lost reasons detail" bodyClass="">
    <DataTable minWidth={320} head={['Reason','Leads','Share']} rows={r.lostReasons.map(x=>[x.reason,n(x.count),fmtPct(x.count/r.summary.lost*100)])} empty="No lost leads in this period."/>
   </Card>
  </div>

  <Card title="Funnel detail" bodyClass="" actions={<CsvButton onClick={exportFunnel} disabled={!total}/>}>
   <DataTable minWidth={680} head={['Stage','Reached','Recorded','Inferred','% of leads','% of previous stage']}
    rows={r.funnel.map((f,i)=>[<span key="s" className="font-medium">{statusLabel(f.stage)}</span>,n(f.reached),n(f.recorded),f.inferred?n(f.inferred):'0',fmtPct(total?f.reached/total*100:null),i&&r.funnel[i-1].reached?fmtPct(f.reached/r.funnel[i-1].reached*100):'–'])}
    empty="No leads in this period."/>
  </Card>
 </div>;
}
