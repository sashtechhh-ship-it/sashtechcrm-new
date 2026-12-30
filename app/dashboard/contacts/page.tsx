'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Search,Download,Upload,RefreshCw,Copy,X} from 'lucide-react';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {supabase} from '@/lib/supabase';
import {download} from '@/lib/leads';
import {CONTACT_FIELDS,contactTitle,contactsCsv,csvToContacts,parseCsv,type Contact,type ImportRow} from '@/lib/crm';

type Row=Contact&{crm_contact_leads:{count:number}[]};
const PAGE=25;
const when=(d:string)=>new Date(d).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
export default function ContactsPage(){return <PermissionGate module="leads"><Contacts/></PermissionGate>;}

function Contacts(){
 const {can}=useDashboard();const router=useRouter();
 const [tab,setTab]=useState<'all'|'dupes'>('all');
 const [search,setSearch]=useState(''),[debounced,setDebounced]=useState(''),[source,setSource]=useState('');
 const [rows,setRows]=useState<Row[]>([]),[total,setTotal]=useState(0),[page,setPage]=useState(0),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[version,setVersion]=useState(0),[busy,setBusy]=useState(false);
 const [importing,setImporting]=useState(false);
 useEffect(()=>{const t=setTimeout(()=>setDebounced(search),300);return()=>clearTimeout(t);},[search]);
 useEffect(()=>{setPage(0);},[debounced,source]);
 const query=useCallback((count=true)=>{
  let q=supabase.from('crm_contacts').select(CONTACT_FIELDS+',crm_contact_leads(count)',count?{count:'exact'}:undefined);
  const s=debounced.trim().replace(/[%,()*\\]/g,' ').trim();
  if(s)q=q.or(`name.ilike.%${s}%,email.ilike.%${s}%,phone.ilike.%${s}%,company.ilike.%${s}%`);
  if(source)q=q.eq('source',source);
  return q.order('updated_at',{ascending:false}).order('id');
 },[debounced,source]);
 useEffect(()=>{if(tab!=='all')return;let active=true;setLoading(true);setError('');
  query().range(page*PAGE,page*PAGE+PAGE-1).then(({data,count,error})=>{if(!active)return;
   if(error)setError(/relation|does not exist|schema cache/i.test(error.message)?'Run the Phase 2 database update to use Contacts.':'Unable to load contacts.');
   else{setRows((data||[]) as unknown as Row[]);setTotal(count||0);}
   setLoading(false);});
  return()=>{active=false;};
 },[query,page,version,tab]);
 async function exportCsv(){
  setBusy(true);setError('');const all:Row[]=[];
  for(let from=0;from<20000;from+=1000){const {data,error}=await query(false).range(from,from+999);if(error){setError('Export failed.');setBusy(false);return;}all.push(...((data||[]) as unknown as Row[]));if(!data||data.length<1000)break;}
  download(`contacts-${new Date().toISOString().slice(0,10)}.csv`,contactsCsv(all.map(c=>({...c,leads:c.crm_contact_leads?.[0]?.count??0}))));setBusy(false);
 }
 const pages=Math.max(1,Math.ceil(total/PAGE));
 return <div className="space-y-5">
  <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">Contacts</h2><p className="mt-1 text-sm text-gray-500">One profile per person, built from their leads by email (or phone). Records are never merged or deleted automatically.</p></div>
   <div className="flex gap-2">{can('leads','export')&&tab==='all'&&<button className="crm-secondary" disabled={busy||!total} onClick={exportCsv}><Download size={16}/>Export CSV</button>}{can('leads','create')&&<button className="crm-primary" onClick={()=>setImporting(true)}><Upload size={16}/>Import CSV</button>}</div></div>
  <div className="flex gap-1 border-b dark:border-zinc-800">{([['all','All contacts'],['dupes','Possible duplicates']] as const).map(([k,l])=><button key={k} aria-pressed={tab===k} onClick={()=>setTab(k)} className={'border-b-2 px-3 py-2.5 text-sm font-medium '+(tab===k?'border-[#7954f7] text-[#7954f7] dark:border-violet-300 dark:text-violet-200':'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white')}>{l}</button>)}</div>
  {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {tab==='dupes'?<Duplicates/>:<>
  <div className="crm-panel flex flex-wrap gap-3 p-4">
   <label className="relative min-w-[220px] flex-1"><Search size={16} className="absolute left-3 top-3 text-gray-400"/><input aria-label="Search contacts" className="crm-input !pl-9" placeholder="Search name, email, phone or company..." value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <select aria-label="Source" className="crm-input !w-auto" value={source} onChange={e=>setSource(e.target.value)}><option value="">All sources</option><option value="lead">From leads</option><option value="import">Imported</option></select>
   <button aria-label="Refresh" className="crm-secondary" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/></button>
  </div>
  <div className="crm-panel overflow-x-auto"><table className="crm-table min-w-[760px]">
   <thead><tr><th>Contact</th><th>Phone</th><th>Company</th><th>Leads</th><th>Source</th><th>Added</th></tr></thead>
   <tbody>
    {!loading&&rows.map(c=><tr key={c.id} className="cursor-pointer" onClick={()=>router.push('/dashboard/contacts/'+c.id)}>
     <td><Link href={'/dashboard/contacts/'+c.id} onClick={e=>e.stopPropagation()} className="font-medium">{contactTitle(c)}</Link>{c.email&&c.name&&<span className="block text-xs text-gray-500">{c.email}</span>}</td>
     <td className="text-gray-600 dark:text-gray-300">{c.phone||'-'}</td><td className="text-gray-600 dark:text-gray-300">{c.company||'-'}</td>
     <td>{c.crm_contact_leads?.[0]?.count??0}</td><td className="text-gray-500">{c.source==='import'?'Imported':c.source==='manual'?'Added':'Lead'}</td><td className="whitespace-nowrap text-gray-500">{when(c.created_at)}</td>
    </tr>)}
    {(loading||!rows.length)&&<tr><td colSpan={6} className="p-10 text-center text-gray-500">{loading?'Loading contacts...':error?'':'No contacts found.'}</td></tr>}
   </tbody></table>
   <div className="flex items-center justify-between border-t px-5 py-3 text-sm dark:border-zinc-800"><span className="text-gray-500">{total.toLocaleString()} contacts · Page {page+1} of {pages}</span><div className="flex gap-2"><button className="crm-secondary !py-1.5" disabled={page===0||loading} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="crm-secondary !py-1.5" disabled={page>=pages-1||loading} onClick={()=>setPage(p=>p+1)}>Next</button></div></div>
  </div></>}
  {importing&&<ImportDialog onClose={()=>setImporting(false)} onDone={msg=>{setImporting(false);setNotice(msg);setVersion(v=>v+1);}}/>}
 </div>;
}

type Pair={contact_a:string;contact_b:string;reason:string};
function Duplicates(){
 const [pairs,setPairs]=useState<Pair[]>([]),[contacts,setContacts]=useState<Record<string,Contact&{crm_contact_leads:{count:number}[]}>>({}),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{(async()=>{
  const {data,error}=await supabase.rpc('crm_contact_duplicates');
  if(error){setError('Unable to check for duplicates.');setLoading(false);return;}
  const list=(data||[]) as Pair[];setPairs(list);
  const ids=Array.from(new Set(list.flatMap(p=>[p.contact_a,p.contact_b])));
  const map:Record<string,any>={};
  for(let i=0;i<ids.length;i+=100){const {data:c}=await supabase.from('crm_contacts').select(CONTACT_FIELDS+',crm_contact_leads(count)').in('id',ids.slice(i,i+100));for(const x of (c||[]) as any[])map[x.id]=x;}
  setContacts(map);setLoading(false);
 })();},[]);
 const visible=pairs.filter(p=>contacts[p.contact_a]&&contacts[p.contact_b]);
 const card=(c:Contact&{crm_contact_leads:{count:number}[]})=><Link href={'/dashboard/contacts/'+c.id} className="block flex-1 rounded-xl border p-3 hover:border-[#7954f7] dark:border-zinc-800"><p className="font-medium">{contactTitle(c)}</p><p className="text-xs text-gray-500">{[c.email,c.phone,c.company].filter(Boolean).join(' · ')||'No details'}</p><p className="mt-1 text-xs text-gray-500">{c.crm_contact_leads?.[0]?.count??0} lead(s) · added {when(c.created_at)}</p></Link>;
 return <div className="space-y-3">
  <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">These contacts share a phone number or full name but have different email addresses. They may be the same person. Nothing is merged or deleted; open each profile to review.</p>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {loading?<p className="p-6 text-center text-sm text-gray-500">Checking...</p>:!visible.length?<div className="crm-panel p-10 text-center text-sm text-gray-500">No possible duplicates found.</div>:
   visible.map(p=><div key={p.contact_a+p.contact_b} className="crm-panel p-4"><p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-amber-800"><Copy size={13}/>{p.reason}</p><div className="flex flex-col gap-3 sm:flex-row">{card(contacts[p.contact_a])}{card(contacts[p.contact_b])}</div></div>)}
 </div>;
}

function ImportDialog({onClose,onDone}:{onClose:()=>void;onDone:(msg:string)=>void}){
 const [rows,setRows]=useState<ImportRow[]>([]),[columns,setColumns]=useState<string[]>([]),[file,setFile]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[progress,setProgress]=useState('');
 const input=useRef<HTMLInputElement>(null);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy)onClose();};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[onClose,busy]);
 async function pick(f:File|undefined){
  setError('');setRows([]);setColumns([]);if(!f)return;
  if(f.size>5*1024*1024)return setError('The file is larger than 5 MB.');
  setFile(f.name);
  const parsed=csvToContacts(parseCsv(await f.text()));
  if(!parsed.columns.some(c=>c==='name'||c==='email'||c==='phone'))return setError('No Name, Email or Phone column found. The first row must hold column names.');
  if(parsed.rows.length>20000)return setError('Import at most 20,000 contacts at a time.');
  setRows(parsed.rows);setColumns(parsed.columns);
 }
 async function run(){
  setBusy(true);setError('');let added=0,skipped=0,invalid=0;
  for(let i=0;i<rows.length;i+=1000){
   setProgress(`Importing ${Math.min(i+1000,rows.length).toLocaleString()} of ${rows.length.toLocaleString()}...`);
   const {data,error}=await supabase.rpc('crm_import_contacts',{p_rows:rows.slice(i,i+1000)});
   if(error){setBusy(false);setProgress('');return setError(`Import stopped after ${added} contacts: ${error.message.includes('not allowed')?error.message:'the server refused the file.'}`);}
   added+=data.added;skipped+=data.skipped;invalid+=data.invalid;
  }
  setBusy(false);
  onDone(`Imported ${added.toLocaleString()} contact${added===1?'':'s'}.`+(skipped?` ${skipped} skipped because the email already exists (existing records were not changed).`:'')+(invalid?` ${invalid} skipped as invalid.`:''));
 }
 return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={()=>!busy&&onClose()}>
  <div role="dialog" aria-modal="true" aria-labelledby="import-title" className="crm-panel w-full max-w-lg" onClick={e=>e.stopPropagation()}>
   <div className="crm-panel-heading"><h3 id="import-title">Import contacts</h3><button aria-label="Close" disabled={busy} onClick={onClose}><X size={18}/></button></div>
   <div className="space-y-4 p-5 text-sm">
    <p className="text-gray-500">Upload a CSV file with a header row. Recognised columns: <b>Name</b> (or First name + Last name), <b>Email</b>, <b>Phone</b>, <b>Company</b>. Contacts whose email already exists are skipped; existing records are never overwritten.</p>
    <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={e=>void pick(e.target.files?.[0])}/>
    <button className="crm-secondary w-full justify-center" disabled={busy} onClick={()=>input.current?.click()}><Upload size={16}/>{file||'Choose CSV file'}</button>
    {rows.length>0&&<div className="rounded-xl border p-3 dark:border-zinc-800"><p className="font-medium">{rows.length.toLocaleString()} contacts found</p><p className="text-xs text-gray-500">Columns: {columns.join(', ')}</p>
     <ul className="mt-2 space-y-1 text-xs text-gray-600 dark:text-gray-300">{rows.slice(0,3).map((r,i)=><li key={i} className="truncate">{[r.name,r.email,r.phone,r.company].filter(Boolean).join(' · ')}</li>)}{rows.length>3&&<li className="text-gray-400">...</li>}</ul></div>}
    {progress&&<p role="status" className="text-gray-500">{progress}</p>}
    {error&&<p role="alert" className="text-red-700">{error}</p>}
    <div className="flex justify-end gap-2"><button className="crm-secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="crm-primary" disabled={busy||!rows.length} onClick={run}>{busy?'Importing...':'Import'}</button></div>
   </div>
  </div>
 </div>;
}
