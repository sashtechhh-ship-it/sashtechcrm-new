'use client';
import {Suspense,useCallback,useEffect,useMemo,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {Plus,Search,RefreshCw,Crown,ShieldAlert} from 'lucide-react';
import {ActionMenu} from '@/components/dashboard/action-menu';
import {AccountAvatar,PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {UserEditor,type DirectoryUser} from '@/components/dashboard/user-editor';
import {dashboardSites,siteName,type DashboardSite} from '@/lib/dashboard-data';
import {api} from '@/lib/api-client';
import {ROLES,roleLabel,type Role} from '@/lib/permissions';

export default function UsersPage(){return <PermissionGate module="users" action="view"><Suspense><Users/></Suspense></PermissionGate>;}

const when=(v?:string|null)=>v?new Date(v).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):'Never';

function Users(){
 const {profile,can,isSuperAdmin}=useDashboard();
 const params=useSearchParams();
 const [users,setUsers]=useState<DirectoryUser[]>([]),[sites,setSites]=useState<DashboardSite[]>([]);
 const [query,setQuery]=useState(''),[roleFilter,setRoleFilter]=useState('all'),[statusFilter,setStatusFilter]=useState('all');
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[version,setVersion]=useState(0);
 const [editor,setEditor]=useState<{user:DirectoryUser|null}|null>(null);
 const [removing,setRemoving]=useState<DirectoryUser|null>(null),[reassignTo,setReassignTo]=useState(''),[pwFor,setPwFor]=useState<DirectoryUser|null>(null),[newPw,setNewPw]=useState(''),[busy,setBusy]=useState(false),[dialogError,setDialogError]=useState('');
 const manage=can('users','manage');
 useEffect(()=>{if(params.get('add')==='1'&&manage)setEditor({user:null});},[params,manage]);
 useEffect(()=>{let active=true;setLoading(true);setError('');(async()=>{try{const [u,s]=await Promise.all([api<{users:DirectoryUser[]}>('/api/admin/users'),dashboardSites()]);if(active){setUsers(u.users);setSites(s);}}catch(e){if(active)setError(e instanceof Error?e.message:'Unable to load users.');}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[version]);
 const me=users.find(u=>u.id===profile?.id);
 const rows=useMemo(()=>users.filter(u=>(roleFilter==='all'||(roleFilter==='super'?u.is_super_admin:u.role===roleFilter&&!u.is_super_admin))&&(statusFilter==='all'||u.status===statusFilter)&&((u.full_name||'')+' '+u.email+' '+(u.job_title||'')).toLowerCase().includes(query.toLowerCase())),[users,roleFilter,statusFilter,query]);
 // Same rules as the server: only the Super Admin touches Admins and Super Admins; nobody edits their own access.
 const canEdit=(u:DirectoryUser)=>manage&&u.id!==profile?.id&&!u.is_super_admin&&(isSuperAdmin||u.role!=='admin');
 // Opened from Teams: ?edit=<user id> opens that person's access.
 useEffect(()=>{const id=params.get('edit');if(!id||loading)return;const u=users.find(x=>x.id===id);if(u&&canEdit(u))setEditor({user:u});},[params,loading,users]);
 const saved=useCallback((msg:string)=>{setEditor(null);setNotice(msg);setVersion(v=>v+1);},[]);
 async function setStatus(u:DirectoryUser,status:'active'|'suspended'){setNotice('');setError('');
  if(status==='suspended'&&!confirm(`Suspend ${u.full_name||u.email}? They lose access immediately. Their leads and history stay.`))return;
  try{await api('/api/admin/users/'+u.id,{method:'PATCH',body:{status}});setNotice(status==='suspended'?`${u.full_name||u.email} was suspended.`:`${u.full_name||u.email} can sign in again.`);setVersion(v=>v+1);}catch(e){setError(e instanceof Error?e.message:'Unable to change status.');}}
 async function remove(){if(!removing)return;setBusy(true);setDialogError('');try{const r=await api<{reassigned:number}>('/api/admin/users/'+removing.id+(reassignTo?'?reassignTo='+reassignTo:''),{method:'DELETE'});setNotice(`${removing.full_name||removing.email} was removed.`+(r.reassigned?` ${r.reassigned} leads were handed over.`:' Their leads are now unassigned.'));setRemoving(null);setVersion(v=>v+1);}catch(e){setDialogError(e instanceof Error?e.message:'Unable to remove.');}finally{setBusy(false);}}
 async function password(){if(!pwFor)return;setBusy(true);setDialogError('');try{await api('/api/admin/users/password',{method:'POST',body:{userId:pwFor.id,newPassword:newPw}});setNotice(`New password set for ${pwFor.full_name||pwFor.email}. Share it with them privately.`);setPwFor(null);setNewPw('');}catch(e){setDialogError(e instanceof Error?e.message:'Unable to set password.');}finally{setBusy(false);}}
 const staff=users.filter(u=>u.status==='active'&&u.role!=='user');
 const formerClients=users.filter(u=>u.role==='user').length;

 return <div className="space-y-6">
  <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">Users</h2><p className="mt-1 text-sm text-gray-500">Your team, what they can see and what they can do.</p></div>{manage&&<button className="crm-primary" onClick={()=>{setNotice('');setEditor({user:null});}}><Plus size={16}/>Add user</button>}</div>
  {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
  {isSuperAdmin&&formerClients>0&&<p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><ShieldAlert size={18} className="shrink-0"/>{formerClients} former client {formerClients===1?'account is':'accounts are'} suspended (client access was retired). Remove them, or edit one to turn it into a team member.</p>}
  <div className="crm-panel flex flex-wrap gap-3 p-4">
   <label className="relative min-w-[220px] flex-1"><Search size={16} className="absolute left-3 top-3 text-gray-400"/><input aria-label="Search users" className="crm-input !pl-9" placeholder="Search name, email or job title..." value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <select className="crm-input !w-auto" aria-label="Filter by role" value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}><option value="all">All roles</option><option value="super">Super Admin</option>{(Object.keys(ROLES) as Role[]).map(r=><option key={r} value={r}>{ROLES[r]}</option>)}</select>
   <select className="crm-input !w-auto" aria-label="Filter by status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option></select>
   <button aria-label="Refresh users" className="crm-secondary" onClick={()=>setVersion(v=>v+1)}><RefreshCw size={16} className={loading?'animate-spin':''}/></button>
  </div>
  <div className="crm-panel overflow-x-auto"><table className="crm-table min-w-[900px]">
   <thead><tr><th>User</th><th>Role</th><th>Websites</th><th>Status</th><th>Last sign-in</th><th>Added</th><th className="text-right">Actions</th></tr></thead>
   <tbody>
    {!loading&&rows.map(u=>{const assigned=u.is_super_admin||u.permissions.sites==='all'?null:sites.filter(s=>u.site_ids.includes(s.id));return <tr key={u.id} className={u.status==='suspended'?'opacity-60':''}>
     <td><div className="flex items-center gap-3"><AccountAvatar name={u.full_name||u.email}/><div className="min-w-0"><p className="font-medium">{u.full_name||u.email.split('@')[0]}{u.id===profile?.id&&<span className="ml-2 text-xs text-gray-400">(you)</span>}</p><p className="text-xs text-gray-500">{u.email}{u.job_title?' · '+u.job_title:''}</p></div></div></td>
     <td><span className={'crm-chip '+(u.is_super_admin?'!bg-[#7954f7] !text-white':u.role==='admin'?'!bg-[#f3efff] !text-[#7954f7]':'')}>{u.is_super_admin&&<Crown size={12}/>}{roleLabel(u)}</span></td>
     <td><div className="flex max-w-xs flex-wrap gap-1">{assigned===null?<span className="text-xs text-gray-500">All websites</span>:assigned.length?assigned.slice(0,3).map(s=><span key={s.id} className="crm-chip">{siteName(s.site_url)}</span>):<span className="text-xs text-gray-400">None</span>}{assigned&&assigned.length>3&&<span className="crm-chip">+{assigned.length-3}</span>}</div></td>
     <td><span className={'crm-chip '+(u.status==='active'?'!bg-emerald-50 !text-emerald-700':'!bg-gray-100 !text-gray-500')}>{u.status==='active'?'Active':'Suspended'}</span></td>
     <td className="text-gray-500">{when(u.last_sign_in_at)}</td><td className="text-gray-500">{when(u.created_at)}</td>
     <td className="text-right">
      {canEdit(u)?<ActionMenu label={'Actions for '+(u.full_name||u.email)}>{close=><>
       <button role="menuitem" className="crm-account-link w-full" onClick={()=>{close();setNotice('');setEditor({user:u});}}>{u.role==='user'?'Make team member':'Edit details & access'}</button>
       <button role="menuitem" className="crm-account-link w-full" onClick={()=>{close();setDialogError('');setNewPw('');setPwFor(u);}}>Set new password</button>
       {u.status==='active'?<button role="menuitem" className="crm-account-link w-full" onClick={()=>{close();void setStatus(u,'suspended');}}>Suspend access</button>:u.role!=='user'&&<button role="menuitem" className="crm-account-link w-full" onClick={()=>{close();void setStatus(u,'active');}}>Restore access</button>}
       <button role="menuitem" className="crm-account-link w-full text-red-700" onClick={()=>{close();setDialogError('');setReassignTo('');setRemoving(u);}}>Remove user</button>
      </>}</ActionMenu>:<span className="text-xs text-gray-400">{u.is_super_admin?'Protected':u.id===profile?.id?'Your account':'Super Admin only'}</span>}
     </td>
    </tr>;})}
    {(loading||!rows.length)&&<tr><td colSpan={7} className="p-10 text-center text-gray-500">{loading?'Loading users...':error?'Unable to load users.':'No users match.'}</td></tr>}
   </tbody></table></div>

  {editor&&profile&&<UserEditor actor={profile} actorSiteIds={me?.site_ids||[]} sites={sites} users={users} editing={editor.user} onClose={()=>setEditor(null)} onSaved={saved}/>}

  {removing&&<div role="dialog" aria-modal="true" aria-label="Remove user" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><div className="w-full max-w-md rounded-2xl border bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
   <h3 className="text-lg font-semibold">Remove {removing.full_name||removing.email}?</h3>
   <p className="mt-2 text-sm text-gray-500">Their account is deleted and they lose access immediately. Leads, notes and history are kept; their name stays on past activity.</p>
   <label className="mt-4 block text-sm"><span className="mb-1.5 block font-medium">Hand their leads to</span><select className="crm-input" value={reassignTo} onChange={e=>setReassignTo(e.target.value)}><option value="">Nobody (leave them unassigned)</option>{staff.filter(s=>s.id!==removing.id).map(s=><option key={s.id} value={s.id}>{s.full_name||s.email}</option>)}</select></label>
   {dialogError&&<p role="alert" className="mt-3 text-sm text-red-700">{dialogError}</p>}
   <div className="mt-6 flex justify-end gap-2"><button className="crm-secondary" onClick={()=>setRemoving(null)}>Cancel</button><button className="crm-primary !bg-red-700" disabled={busy} onClick={remove}>{busy?'Removing...':'Remove user'}</button></div>
  </div></div>}

  {pwFor&&<div role="dialog" aria-modal="true" aria-label="Set password" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><div className="w-full max-w-md rounded-2xl border bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
   <h3 className="text-lg font-semibold">New password for {pwFor.full_name||pwFor.email}</h3>
   <input className="crm-input mt-4" type="password" autoComplete="new-password" placeholder="At least 12 characters" value={newPw} onChange={e=>setNewPw(e.target.value)}/>
   {dialogError&&<p role="alert" className="mt-3 text-sm text-red-700">{dialogError}</p>}
   <div className="mt-6 flex justify-end gap-2"><button className="crm-secondary" onClick={()=>setPwFor(null)}>Cancel</button><button className="crm-primary" disabled={busy||newPw.length<12} onClick={password}>{busy?'Saving...':'Set password'}</button></div>
  </div></div>}
 </div>;
}
