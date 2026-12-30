'use client';
import {useEffect,useState} from 'react';
import {RefreshCw} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {PermissionGate} from '@/components/dashboard/dashboard-context';

type Entry={id:string;actor_email:string;action:string;target_email:string;detail:Record<string,any>;created_at:string};
const ACTIONS:Record<string,string>={
 'user.created':'Added user','user.access_changed':'Changed access','user.details_changed':'Changed details',
 'user.suspended':'Suspended','user.activated':'Restored access','user.removed':'Removed user','user.password_reset':'Set new password',
};
function summary(e:Entry){
 const d=e.detail||{};
 if(e.action==='user.created')return [d.role,d.invited?'invitation sent':'password set',d.sites==='all'?'all websites':`${d.sites} website(s)`].filter(Boolean).join(' · ');
 if(e.action==='user.removed')return d.leads_reassigned?`${d.leads_reassigned} leads handed over`:'leads left unassigned';
 if(e.action==='user.access_changed')return [d.role,d.permissions?.sites==='all'?'all websites':Array.isArray(d.sites)?`${d.sites.length} website(s)`:''].filter(Boolean).join(' · ');
 return '';
}
export default function SecurityPage(){return <PermissionGate superAdmin><SecurityLog/></PermissionGate>;}
function SecurityLog(){
 const [rows,setRows]=useState<Entry[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[page,setPage]=useState(0),[version,setVersion]=useState(0);
 useEffect(()=>{let active=true;setLoading(true);setError('');supabase.from('crm_audit_log').select('id,actor_email,action,target_email,detail,created_at').order('created_at',{ascending:false}).range(page*50,page*50+49).then(({data,error})=>{if(!active)return;if(error)setError('Unable to load the security log. Has the Phase 1 database update been run?');else setRows((data||[]) as Entry[]);setLoading(false);});return()=>{active=false;};},[page,version]);
 return <div className="space-y-6">
  <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">Security log</h2><p className="mt-1 text-sm text-gray-500">Every change to users and access: who did it, to whom, and when. Only the Super Admin can see this.</p></div><button aria-label="Refresh" className="crm-secondary" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/></button></div>
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
  <div className="crm-panel overflow-x-auto"><table className="crm-table min-w-[760px]">
   <thead><tr><th>When</th><th>Who</th><th>Action</th><th>User affected</th><th>Details</th></tr></thead>
   <tbody>{!loading&&rows.map(r=><tr key={r.id}><td className="whitespace-nowrap text-gray-500">{new Date(r.created_at).toLocaleString()}</td><td>{r.actor_email||'System'}</td><td className="font-medium">{ACTIONS[r.action]||r.action}</td><td>{r.target_email}</td><td className="text-gray-500">{summary(r)}</td></tr>)}
    {(loading||!rows.length)&&<tr><td colSpan={5} className="p-10 text-center text-gray-500">{loading?'Loading...':'Nothing recorded yet.'}</td></tr>}</tbody>
  </table>
  <div className="flex items-center justify-between border-t px-5 py-3 text-sm dark:border-zinc-800"><span className="text-gray-500">Page {page+1}</span><div className="flex gap-2"><button className="crm-secondary !py-1.5" disabled={page===0||loading} onClick={()=>setPage(p=>p-1)}>Newer</button><button className="crm-secondary !py-1.5" disabled={rows.length<50||loading} onClick={()=>setPage(p=>p+1)}>Older</button></div></div></div>
 </div>;
}
