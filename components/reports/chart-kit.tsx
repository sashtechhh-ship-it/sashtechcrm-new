'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {useTheme} from 'next-themes';
import {Area,AreaChart,Bar,BarChart,Cell,LabelList,Pie,PieChart,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {ArrowDownRight,ArrowUpRight,BarChart3,Download,Minus,type LucideIcon} from 'lucide-react';
import {csvCell} from '@/lib/csv';
import {download} from '@/lib/leads';

/*
 Chart colours. Slot 1 is a lighter step of the CRM brand (#7954f7 stays for buttons and chrome).
 Both sets were checked for lightness, chroma, colour-blind separation of neighbours and contrast
 (light on #ffffff, dark on #111113). The order is fixed: colour follows the series, not its rank.
 Outcomes (received / converted / lost) have their own trio, checked as all pairs, so red and
 green stay apart for colour-blind readers. Pipeline stages are ordered, so they use one blue ramp.
*/
const OUTCOME_LIGHT={received:'#257de0',converted:'#008a17',lost:'#9e1b23'};
const OUTCOME_DARK={received:'#338ced',converted:'#34b29d',lost:'#d65a63'};
const STAGE_LIGHT=['#86b6f0','#5a9cea','#257de0','#1d64b5','#164c8a'];
const STAGE_DARK=['#1e4a7d','#2a64a6','#338ced','#66a9f2','#9cc8f7'];
const LIGHT=['#9e1b23','#257de0','#f2a600','#00b894','#f47230','#6a4ce2','#008a17','#ee7fac'];
const DARK=['#d65a63','#338ced','#d28e05','#00a888','#e76624','#9887ef','#0aac23','#e24d8b'];

export function usePalette(){
 const {resolvedTheme}=useTheme();
 const [mounted,setMounted]=useState(false);
 useEffect(()=>setMounted(true),[]);
 const dark=mounted&&resolvedTheme==='dark';
 return {dark,series:dark?DARK:LIGHT,outcome:dark?OUTCOME_DARK:OUTCOME_LIGHT,stages:dark?STAGE_DARK:STAGE_LIGHT,other:dark?'#52525b':'#9ca3af',grid:dark?'#27272a':'#eef0f3',axis:dark?'#a1a1aa':'#6b7280',surface:dark?'#111113':'#ffffff',
  brand:dark?'#d65a63':'#9e1b23'};
}

export const axisProps=(axis:string)=>({tick:{fill:axis,fontSize:11},tickLine:false,axisLine:false});

export function Card({title,subtitle,actions,legend,children,className='',bodyClass='p-4'}:{title:ReactNode;subtitle?:ReactNode;actions?:ReactNode;legend?:ReactNode;children:ReactNode;className?:string;bodyClass?:string}){
 return <section className={'crm-panel flex flex-col '+className}>
  <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-4 py-3 dark:border-zinc-800">
   <div className="min-w-0"><h3 className="text-sm font-semibold">{title}</h3>{subtitle&&<p className="mt-0.5 text-xs text-gray-500 dark:text-zinc-400">{subtitle}</p>}</div>
   {actions&&<div className="flex shrink-0 items-center gap-2">{actions}</div>}
  </header>
  <div className={'flex-1 '+bodyClass}>{legend&&<div className="mb-3">{legend}</div>}{children}</div>
 </section>;
}

export function Empty({title,hint,icon:Icon=BarChart3,className='h-full min-h-[180px]'}:{title:string;hint?:string;icon?:LucideIcon;className?:string}){
 return <div className={'flex flex-col items-center justify-center gap-1.5 px-6 text-center '+className}>
  <span className="grid h-9 w-9 place-items-center rounded-full bg-gray-100 text-gray-400 dark:bg-zinc-800 dark:text-zinc-500"><Icon size={18}/></span>
  <p className="text-sm font-medium text-gray-700 dark:text-zinc-300">{title}</p>
  {hint&&<p className="max-w-sm text-xs text-gray-500 dark:text-zinc-400">{hint}</p>}
 </div>;
}

/** Tooltip body for every chart: values in text colours, a colour key beside each. */
export function TipBox({active,payload,label,format=(v:any)=>String(v),labelFormat}:{active?:boolean;payload?:any[];label?:any;format?:(v:any,name:string,row:any)=>string;labelFormat?:(l:any,row:any)=>ReactNode}){
 if(!active||!payload?.length)return null;
 const row=payload[0]?.payload;
 return <div className="min-w-[150px] rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
  {(label!=null||labelFormat)&&<p className="mb-1.5 font-semibold text-gray-900 dark:text-zinc-100">{labelFormat?labelFormat(label,row):label}</p>}
  <div className="space-y-1">{payload.map((p:any)=><div key={p.dataKey+String(p.name)} className="flex items-center justify-between gap-4">
   <span className="flex items-center gap-1.5 text-gray-600 dark:text-zinc-300"><span className="h-2 w-2 rounded-sm" style={{background:p.color||p.payload?.fill}}/>{p.name}</span>
   <span className="font-semibold tabular-nums text-gray-900 dark:text-zinc-100">{p.value==null?'–':format(p.value,p.name,p.payload)}</span></div>)}</div>
 </div>;
}

export function LegendRow({items}:{items:{name:string;color:string;dashed?:boolean;hatched?:boolean}[]}){
 return <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-zinc-300">{items.map(i=><span key={i.name} className="flex items-center gap-1.5">
  <span className="h-2.5 w-2.5 rounded-sm" style={i.hatched?{background:`repeating-linear-gradient(45deg,${i.color} 0 2px,transparent 2px 5px)`,boxShadow:`inset 0 0 0 1px ${i.color}`}:{background:i.color}}/>{i.name}</span>)}</div>;
}

export function Sparkline({data,color,dataKey='v'}:{data:{v:number|null}[];color:string;dataKey?:string}){
 const id='spark-'+color.replace('#','');
 if(data.filter(d=>d.v!=null).length<2||!data.some(d=>d.v))return <div className="h-9 w-24"/>;
 return <div className="h-9 w-24" aria-hidden><ResponsiveContainer width="100%" height="100%"><AreaChart data={data} margin={{top:2,right:0,bottom:2,left:0}}>
  <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.28}/><stop offset="100%" stopColor={color} stopOpacity={0}/></linearGradient></defs>
  <Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={1.75} fill={`url(#${id})`} isAnimationActive={false} connectNulls dot={false}/>
 </AreaChart></ResponsiveContainer></div>;
}

export type Change={value:number;unit:'%'|'pt'}|null;
export function Kpi({icon:Icon,label,value,sub,change,better='up',spark,color,compareLabel}:{icon:LucideIcon;label:string;value:string;sub?:string;change?:Change;better?:'up'|'down';spark?:{v:number|null}[];color:string;compareLabel?:string}){
 let badge:ReactNode=null;
 if(change){
  const flat=Math.abs(change.value)<0.05,up=change.value>0,good=flat?null:(up===(better==='up'));
  const Arrow=flat?Minus:up?ArrowUpRight:ArrowDownRight;
  const tone=good==null?'bg-gray-100 text-gray-600 dark:bg-zinc-800 dark:text-zinc-300':good?'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300':'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300';
  const n=Math.abs(change.value);const txt=(n>=100?Math.round(n):Math.round(n*10)/10)+(change.unit==='%'?'%':' pt');
  badge=<span title={compareLabel} className={'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold '+tone}><Arrow size={12}/>{txt}</span>;
 }
 return <div className="crm-panel flex min-h-[104px] flex-col justify-between gap-2 p-3.5">
  <div className="flex items-center gap-2 text-xs font-medium text-gray-500 dark:text-zinc-400">
   <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#7954f7]/[.07] text-[#7954f7] dark:bg-rose-300/10 dark:text-violet-200"><Icon size={15}/></span>
   <span className="truncate">{label}</span>
  </div>
  <div className="flex items-end justify-between gap-2">
   <div className="min-w-0">
    <p className="text-xl font-semibold leading-none tabular-nums sm:text-2xl">{value}</p>
    <div className="mt-1.5 flex min-h-[20px] flex-wrap items-center gap-1.5">{badge}{sub&&<span className="truncate text-[11px] text-gray-500 dark:text-zinc-400">{sub}</span>}</div>
   </div>
   {spark&&<div className="hidden sm:block"><Sparkline data={spark} color={color}/></div>}
  </div>
 </div>;
}

/** Donut with its legend and values beside it (so identity never rests on colour alone). */
export function Donut({data,center,centerLabel,format=(v:number)=>v.toLocaleString(),emptyTitle,emptyHint}:{data:{name:string;value:number;color:string}[];center:string;centerLabel:string;format?:(v:number)=>string;emptyTitle:string;emptyHint?:string}){
 const {surface}=usePalette();
 const total=data.reduce((a,b)=>a+b.value,0);
 if(!total)return <Empty title={emptyTitle} hint={emptyHint}/>;
 const shown=data.filter(d=>d.value>0);
 return <div className="grid items-center gap-4 sm:grid-cols-[180px_1fr]">
  <div className="relative mx-auto h-[180px] w-[180px]">
   <ResponsiveContainer width="100%" height="100%"><PieChart>
    <Pie data={shown} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} paddingAngle={shown.length>1?1.5:0} stroke={surface} strokeWidth={shown.length>1?2:0} isAnimationActive={false}>
     {shown.map(d=><Cell key={d.name} fill={d.color}/>)}
    </Pie>
    <Tooltip content={<TipBox format={(v:number)=>`${format(v)} · ${Math.round(v/total*1000)/10}%`}/>}/>
   </PieChart></ResponsiveContainer>
   <div className="pointer-events-none absolute inset-0 grid place-items-center text-center"><div><p className="text-xl font-semibold tabular-nums">{center}</p><p className="text-[11px] text-gray-500 dark:text-zinc-400">{centerLabel}</p></div></div>
  </div>
  <ul className="space-y-1.5 text-xs">{data.map(d=><li key={d.name} className="flex items-center gap-2">
   <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{background:d.color}}/>
   <span className="min-w-0 flex-1 truncate text-gray-700 dark:text-zinc-300" title={d.name}>{d.name}</span>
   <span className="tabular-nums font-medium">{format(d.value)}</span>
   <span className="w-11 text-right tabular-nums text-gray-500 dark:text-zinc-400">{total?Math.round(d.value/total*1000)/10:0}%</span>
  </li>)}</ul>
 </div>;
}

export function csvExport(name:string,head:string[],rows:(string|number|null|undefined)[][]){
 download(`${name}-${new Date().toISOString().slice(0,10)}.csv`,[head,...rows].map(r=>r.map(v=>csvCell(v??'')).join(',')).join('\r\n'));
}
export function CsvButton({onClick,disabled}:{onClick:()=>void;disabled?:boolean}){
 return <button type="button" className="crm-secondary !gap-1.5 !px-2.5 !py-1 !text-xs" onClick={onClick} disabled={disabled}><Download size={13}/>CSV</button>;
}

/** A compact table under a chart. */
export function DataTable({head,rows,empty,minWidth=640,align}:{head:string[];rows:ReactNode[][];empty:string;minWidth?:number;align?:('l'|'r')[]}){
 return <div className="overflow-x-auto"><table className="crm-table text-[13px]" style={{minWidth}}>
  <thead><tr>{head.map((h,i)=><th key={h} className={'!px-4 !py-2.5 '+((align?.[i]??(i?'r':'l'))==='r'?'text-right':'')}>{h}</th>)}</tr></thead>
  <tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j} className={'!px-4 !py-2.5 '+((align?.[j]??(j?'r':'l'))==='r'?'text-right tabular-nums':'')}>{c}</td>)}</tr>)}
   {!rows.length&&<tr><td colSpan={head.length} className="!py-6 text-center text-gray-500">{empty}</td></tr>}</tbody>
 </table></div>;
}

/** Horizontal bars for ranked lists (lost reasons, response by website, people). */
export function HBar({data,color,format=(v:number)=>v.toLocaleString(),name='Value',emptyTitle,emptyHint,labelWidth=150}:{data:{name:string;value:number|null}[];color:string;format?:(v:number)=>string;name?:string;emptyTitle:string;emptyHint?:string;labelWidth?:number}){
 const {axis}=usePalette();
 const rows=data.filter(d=>d.value!=null&&d.value>0);
 if(!rows.length)return <Empty title={emptyTitle} hint={emptyHint}/>;
 const cut=(t:string)=>t.length>22?t.slice(0,21)+'…':t;
 return <div style={{height:rows.length*34+12}}><ResponsiveContainer width="100%" height="100%">
  <BarChart data={rows} layout="vertical" margin={{top:0,right:56,bottom:0,left:0}} barCategoryGap={8}>
   <XAxis type="number" hide domain={[0,'dataMax']}/>
   <YAxis type="category" dataKey="name" width={labelWidth} {...axisProps(axis)} tickFormatter={cut}/>
   <Tooltip cursor={{fill:axis,fillOpacity:0.08}} content={<TipBox format={(v:number)=>format(v)}/>}/>
   <Bar dataKey="value" name={name} fill={color} radius={[0,4,4,0]} maxBarSize={18} isAnimationActive={false}>
    <LabelList dataKey="value" position="right" formatter={(v:any)=>format(Number(v))} style={{fill:axis,fontSize:11,fontWeight:600}}/>
   </Bar>
  </BarChart></ResponsiveContainer></div>;
}
