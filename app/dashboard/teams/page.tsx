'use client';
import {useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {Plus,Trash2,Pencil,UserPlus,X,AlertTriangle,ArrowRightLeft,Crown} from 'lucide-react';
import {useDashboard} from '@/components/dashboard/dashboard-context';
import {TransferDialog} from '@/components/dashboard/transfer-dialog';
import {supabase} from '@/lib/supabase';
import {loadTeam,type TeamMember} from '@/lib/leads';
import {errorText,loadTeams,type Team,type TeamMembership} from '@/lib/crm';
import {normalizePermissions,ROLES} from '@/lib/permissions';

type Access={id:string;is_super_admin:boolean;scope:string};

export default function TeamsPage(){
 const {can,isSuperAdmin}=useDashboard();
 const [teams,setTeams]=useState<Team[]>([]),[members,setMembers]=useState<TeamMembership[]>([]),[people,setPeople]=useState<TeamMember[]>([]),[access,setAccess]=useState<Record<string,Access>>({});
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [newName,setNewName]=useState(''),[editing,setEditing]=useState<string|null>(null),[draft,setDraft]=useState(''),[transferFrom,setTransferFrom]=useState<string|null>(null);
 const canManage=can('users','manage');
 const load=useCallback(async()=>{
  try{
   const [t,p,a]=await Promise.all([loadTeams(),loadTeam(),supabase.from('profiles').select('id,is_super_admin,permissions')]);
   setTeams(t.teams);setMembers(t.members);setPeople(p);
   const map:Record<string,Access>={};for(const r of (a.data||[]) as any[])map[r.id]={id:r.id,is_super_admin:!!r.is_super_admin,scope:normalizePermissions(r.permissions).leads.scope};setAccess(map);
   setError('');
  }catch{setError('Unable to load teams. If this is new, run the Phase 2 database update.');}
  setLoading(false);
 },[]);
 useEffect(()=>{void load();},[load]);
 async function run(action:PromiseLike<{error:any}>,ok:string){
  setBusy(true);setError('');setNotice('');const {error}=await action;setBusy(false);
  if(error){setError(errorText(error,'Unable to save. You may not have permission.'));return false;}
  setNotice(ok);void load();return true;
 }
 async function create(){const n=newName.trim();if(!n)return;if(await run(supabase.from('crm_teams').insert({name:n}),`Team "${n}" created.`))setNewName('');}
 async function rename(t:Team){const n=draft.trim();if(!n)return;if(await run(supabase.from('crm_teams').update({name:n}).eq('id',t.id),'Team renamed.'))setEditing(null);}
 async function remove(t:Team){if(!confirm(`Delete the team "${t.name}"? People and leads are not affected; only the grouping is removed.`))return;await run(supabase.from('crm_teams').delete().eq('id',t.id),'Team deleted.');}
 const name=(id:string|null)=>people.find(p=>p.id===id)?.name||'Former team member';
 const eligible=(id:string)=>{const p=people.find(x=>x.id===id);if(!p||p.status!=='active')return false;if(isSuperAdmin)return true;return p.role!=='admin'&&!access[id]?.is_super_admin;};
 return <div className="space-y-5">
  <div><h2 className="text-xl font-semibold">Sales teams</h2><p className="mt-1 text-sm text-gray-500">Group people into teams and give each team a manager. A manager whose lead access is &quot;their own leads and their team&apos;s leads&quot; sees every lead assigned to their team. Team performance is in Reports.</p></div>
  {notice&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}
  {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {canManage&&<div className="crm-panel flex flex-wrap gap-3 p-4"><input aria-label="New team name" className="crm-input flex-1" placeholder="New team name, e.g. Las Vegas sales" maxLength={80} value={newName} onChange={e=>setNewName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void create();}}/><button className="crm-primary" disabled={busy||!newName.trim()} onClick={create}><Plus size={16}/>Create team</button></div>}
  {loading?<p className="p-6 text-center text-sm text-gray-500">Loading teams...</p>:!teams.length&&!error?<div className="crm-panel p-10 text-center text-sm text-gray-500">No teams yet.{canManage?' Create the first one above.':''}</div>:null}
  <div className="grid gap-5 lg:grid-cols-2">
   {teams.map(t=>{const ids=members.filter(m=>m.team_id===t.id).map(m=>m.user_id);const mgr=t.manager_id?access[t.manager_id]:null;const addable=people.filter(p=>!ids.includes(p.id)&&eligible(p.id));
    return <div key={t.id} className="crm-panel">
     <div className="crm-panel-heading">{editing===t.id?<div className="flex flex-1 gap-2"><input autoFocus aria-label="Team name" className="crm-input !py-1.5" maxLength={80} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void rename(t);if(e.key==='Escape')setEditing(null);}}/><button className="crm-primary !py-1.5" onClick={()=>rename(t)}>Save</button></div>
      :<h3>{t.name} <span className="text-xs font-normal text-gray-500">{ids.length} member{ids.length===1?'':'s'}</span></h3>}
      {canManage&&editing!==t.id&&<div className="flex gap-1"><button aria-label="Rename team" className="rounded-lg p-1.5 text-gray-400 hover:text-gray-700" onClick={()=>{setEditing(t.id);setDraft(t.name);}}><Pencil size={14}/></button><button aria-label="Delete team" className="rounded-lg p-1.5 text-gray-400 hover:text-red-700" onClick={()=>remove(t)}><Trash2 size={14}/></button></div>}</div>
     <div className="space-y-4 p-5 text-sm">
      <label className="block"><span className="flex items-center gap-1.5 text-xs text-gray-500"><Crown size={13}/>Manager</span>
       {canManage?<select className="crm-input mt-1" disabled={busy} value={t.manager_id||''} onChange={e=>void run(supabase.from('crm_teams').update({manager_id:e.target.value||null}).eq('id',t.id),'Manager updated.')}><option value="">No manager</option>{people.filter(p=>p.id===t.manager_id||eligible(p.id)).map(p=><option key={p.id} value={p.id}>{p.name} · {ROLES[p.role as keyof typeof ROLES]||p.role}</option>)}</select>:<p className="mt-1 font-medium">{t.manager_id?name(t.manager_id):'No manager'}</p>}</label>
      {t.manager_id&&mgr&&!mgr.is_super_admin&&mgr.scope==='own'&&<p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900"><AlertTriangle size={14} className="shrink-0"/><span>{name(t.manager_id)} only sees leads assigned to them. To let them see this team&apos;s leads, open <Link className="underline" href={'/dashboard/users?edit='+t.manager_id}>their access</Link> and choose &quot;Their own leads and their team&apos;s leads&quot;.</span></p>}
      <div><p className="text-xs text-gray-500">Members</p>
       <ul className="mt-1 divide-y rounded-xl border dark:divide-zinc-800 dark:border-zinc-800">{ids.map(id=><li key={id} className="flex items-center justify-between gap-2 px-3 py-2"><span><span className="font-medium">{name(id)}</span><span className="block text-xs text-gray-500">{people.find(p=>p.id===id)?.email}</span></span>
        <span className="flex gap-1">{can('leads','assign')&&<button aria-label={'Transfer leads from '+name(id)} title="Transfer their leads" className="rounded-lg p-1.5 text-gray-400 hover:text-gray-700" onClick={()=>setTransferFrom(id)}><ArrowRightLeft size={14}/></button>}{canManage&&<button aria-label={'Remove '+name(id)} className="rounded-lg p-1.5 text-gray-400 hover:text-red-700" disabled={busy} onClick={()=>void run(supabase.from('crm_team_members').delete().eq('team_id',t.id).eq('user_id',id),'Member removed.')}><X size={14}/></button>}</span></li>)}
        {!ids.length&&<li className="px-3 py-3 text-gray-500">No members yet.</li>}</ul>
       {canManage&&addable.length>0&&<label className="mt-2 flex items-center gap-2"><UserPlus size={15} className="text-gray-400"/><select aria-label="Add member" className="crm-input !py-1.5" disabled={busy} value="" onChange={e=>{const v=e.target.value;if(v)void run(supabase.from('crm_team_members').insert({team_id:t.id,user_id:v}),`${name(v)} added.`);}}><option value="">Add a member...</option>{addable.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      </div>
     </div>
    </div>;})}
  </div>
  {transferFrom&&<TransferDialog team={people} from={transferFrom} onClose={()=>setTransferFrom(null)} onDone={msg=>{setTransferFrom(null);setNotice(msg);}}/>}
 </div>;
}
