'use client';
import {useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {BarChart3,Clock3,LogIn,LogOut,RefreshCw} from 'lucide-react';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {useAuth} from '@/lib/auth-context';
import {api} from '@/lib/api-client';

type Entry={id:string;user_id:string;user_name:string;user_email:string;clock_in_at:string;clock_out_at:string|null};
type AttendanceResponse={entries:Entry[];canManage:boolean;truncated?:boolean};
const dateTime=(value:string)=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
function duration(entry:Entry,now:number){
 const minutes=Math.max(0,Math.floor((Date.parse(entry.clock_out_at||new Date(now).toISOString())-Date.parse(entry.clock_in_at))/60000));
 return `${Math.floor(minutes/60)}h ${minutes%60}m`;
}

export default function AttendancePage(){return <PermissionGate module="attendance"><Attendance/></PermissionGate>;}

function Attendance(){
 const {user}=useAuth();const {can}=useDashboard();
 const [entries,setEntries]=useState<Entry[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[truncated,setTruncated]=useState(false),[version,setVersion]=useState(0),[now,setNow]=useState(Date.now());
 const manage=can('attendance','manage');
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{const result=await api<AttendanceResponse>('/api/attendance');setEntries(result.entries);setTruncated(!!result.truncated);}
  catch(e){setError(e instanceof Error?e.message:'Unable to load attendance.');}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void load();},[load,version]);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>window.clearInterval(timer);},[]);
 const active=entries.find(entry=>entry.user_id===user?.id&&!entry.clock_out_at);

 async function punch(action:'clock_in'|'clock_out'){
  setBusy(true);setError('');setNotice('');
  try{await api('/api/attendance',{method:'POST',body:{action}});setNotice(action==='clock_in'?'Clocked in successfully.':'Clocked out successfully.');setVersion(v=>v+1);}
  catch(e){setError(e instanceof Error?e.message:'Unable to update your attendance.');}
  finally{setBusy(false);}
 }

 return <div className="space-y-5">
  <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">Attendance</h2><p className="mt-1 text-sm text-gray-500">Clock in when you start work and clock out when you finish.</p></div><div className="flex flex-wrap items-center gap-2">{manage&&can('overview')&&<Link href="/dashboard/reports#attendance" className="crm-secondary"><BarChart3 size={16}/>Attendance reports</Link>}<button aria-label="Refresh attendance" className="crm-secondary" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/>Refresh</button></div></div>
  {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {truncated&&<p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Showing the latest 500 entries. Use Reports for a full date-range attendance report.</p>}
  <section className="crm-panel flex flex-wrap items-center justify-between gap-5 p-6">
   <div className="flex items-start gap-4"><span className="rounded-xl bg-[#f3efff] p-3 text-[#7954f7] dark:bg-zinc-800 dark:text-violet-200"><Clock3 size={24}/></span><div><h3 className="font-semibold">{loading?'Checking your status...':active?'You are clocked in':'You are clocked out'}</h3><p className="mt-1 text-sm text-gray-500">{loading?'Loading your latest attendance.':active?`Started ${dateTime(active.clock_in_at)} · ${duration(active,now)} elapsed`:'Start your shift by clocking in.'} Times use your device&apos;s local timezone.</p></div></div>
   <button disabled={busy||loading} onClick={()=>void punch(active?'clock_out':'clock_in')} className={active?'crm-primary !bg-red-700 hover:!bg-red-800':'crm-primary'}>
    {active?<LogOut size={16}/>:<LogIn size={16}/>} {busy?'Saving...':active?'Clock out':'Clock in'}
   </button>
  </section>
  <section className="crm-panel overflow-x-auto">
   <div className="crm-panel-heading"><h3>{manage?'Team attendance':'My attendance'}</h3><span className="text-xs font-normal text-gray-500">Last 30 days</span></div>
   <table className="crm-table min-w-[680px]">
    <thead><tr>{manage&&<th>Seller</th>}<th>Clock in</th><th>Clock out</th><th>Time worked</th><th>Status</th></tr></thead>
    <tbody>
     {entries.map(entry=><tr key={entry.id}>{manage&&<td><p className="font-medium">{entry.user_name}</p><p className="text-xs text-gray-500">{entry.user_email}</p></td>}<td>{dateTime(entry.clock_in_at)}</td><td>{entry.clock_out_at?dateTime(entry.clock_out_at):'—'}</td><td>{duration(entry,now)}</td><td><span className={'crm-chip '+(entry.clock_out_at?'':'!bg-emerald-50 !text-emerald-700')}>{entry.clock_out_at?'Complete':'Clocked in'}</span></td></tr>)}
     {!loading&&!entries.length&&<tr><td colSpan={manage?5:4} className="p-10 text-center text-gray-500">No attendance entries in the last 30 days.</td></tr>}
     {loading&&<tr><td colSpan={manage?5:4} className="p-10 text-center text-gray-500">Loading attendance...</td></tr>}
    </tbody>
   </table>
  </section>
 </div>;
}
