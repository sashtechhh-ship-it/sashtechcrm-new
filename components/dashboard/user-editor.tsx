'use client';
import {useMemo,useState} from 'react';
import {Check,ChevronLeft,ChevronRight,Copy,X} from 'lucide-react';
import {api} from '@/lib/api-client';
import {ACTION_LABELS,MODULES,TEMPLATES,describeAccess,grantProblem,normalizePermissions,ROLES,type Action,type ModuleKey,type Permissions,type Profile,type Role} from '@/lib/permissions';
import {siteName,type DashboardSite} from '@/lib/dashboard-data';

export type DirectoryUser=Profile&{site_ids:string[];last_sign_in_at:string|null};
type Props={actor:Profile;actorSiteIds:string[];sites:DashboardSite[];users:DirectoryUser[];editing?:DirectoryUser|null;onClose:()=>void;onSaved:(message:string)=>void};
const STEPS=['Details','Role','Websites','Features','Lead access','Review'];

export function UserEditor({actor,actorSiteIds,sites,users,editing,onClose,onSaved}:Props){
 const creating=!editing;
 const [step,setStep]=useState(0);
 const [fullName,setFullName]=useState(editing?.full_name||''),[email,setEmail]=useState(editing?.email||''),[phone,setPhone]=useState(editing?.phone||''),[jobTitle,setJobTitle]=useState(editing?.job_title||'');
 const [role,setRole]=useState<Exclude<Role,'user'>>(editing&&editing.role!=='user'?editing.role:'sales');
 const [perm,setPerm]=useState<Permissions>(editing&&editing.role!=='user'?editing.permissions:TEMPLATES.find(t=>t.key==='sales')!.permissions());
 const [siteIds,setSiteIds]=useState<string[]>(editing?.site_ids||[]);
 const [template,setTemplate]=useState(creating?'sales':'');
 const [tagDraft,setTagDraft]=useState('');
 const [invite,setInvite]=useState(true),[password,setPassword]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const mine=actor.permissions;
 const allowedAction=(m:ModuleKey,a:Action)=>actor.is_super_admin||!!mine.modules[m]?.includes(a);
 const visibleSites=actor.is_super_admin||mine.sites==='all'?sites:sites.filter(s=>actorSiteIds.includes(s.id));
 const problem=useMemo(()=>grantProblem({profile:actor,siteIds:actorSiteIds},{permissions:normalizePermissions(perm),siteIds}),[actor,actorSiteIds,perm,siteIds]);
 const templates=TEMPLATES.filter(t=>t.role!=='admin'||actor.is_super_admin);

 function applyTemplate(key:string){const t=TEMPLATES.find(x=>x.key===key);if(!t)return;setTemplate(key);setRole(t.role);setPerm(t.permissions());}
 function copyFrom(id:string){const u=users.find(x=>x.id===id);if(!u)return;setTemplate('');setRole(u.role==='user'?'custom':u.is_super_admin?'admin':u.role);setPerm(u.is_super_admin?TEMPLATES[0].permissions():u.permissions);setSiteIds(u.site_ids);}
 function toggle(m:ModuleKey,a:Action){setPerm(p=>{const cur=new Set(p.modules[m]||[]);if(cur.has(a)){cur.delete(a);if(a==='view')cur.clear();}else{cur.add(a);if(a!=='view'&&(MODULES[m].actions as readonly string[]).includes('view'))cur.add('view');}const modules={...p.modules};if(cur.size)modules[m]=(MODULES[m].actions as readonly Action[]).filter(x=>cur.has(x));else delete modules[m];return {...p,modules};});}
 function addTag(){const t=tagDraft.trim();if(!t)return;setPerm(p=>({...p,leads:{...p.leads,tags:Array.from(new Set([...p.leads.tags,t])).slice(0,20)}}));setTagDraft('');}

 const stepError=():string=>{
  if(step===0){if(!fullName.trim())return 'Enter their full name.';if(creating&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))return 'Enter a valid email address.';}
  if(step===2&&perm.sites==='selected'&&!siteIds.length)return 'Choose at least one website, or All websites.';
  if(step===5){if(problem)return problem;if(creating&&!invite&&(password.length<12||password.length>128))return 'Starting passwords must be 12 to 128 characters.';}
  return '';
 };
 async function save(){
  const e=stepError();if(e){setError(e);return;}
  setBusy(true);setError('');
  try{
   const body={fullName:fullName.trim(),phone:phone.trim(),jobTitle:jobTitle.trim(),role,permissions:perm,siteIds:perm.sites==='all'?[]:siteIds};
   if(creating){
    const r=await api<{invited:boolean}>('/api/admin/users',{method:'POST',body:{...body,email:email.trim(),password:invite?'':password}});
    onSaved(r.invited?`Invitation sent to ${email.trim()}. They'll set a password, then two-factor login.`:`${fullName.trim()} was added. Share the starting password with them privately.`);
   }else{
    await api('/api/admin/users/'+editing!.id,{method:'PATCH',body:editing!.role==='user'?{...body,status:'active'}:body});
    onSaved(`${fullName.trim()}'s access was updated. It applies to their next action.`);
   }
  }catch(err){setError(err instanceof Error?err.message:'Unable to save.');}finally{setBusy(false);}
 }
 const next=()=>{const e=stepError();if(e){setError(e);return;}setError('');setStep(s=>Math.min(s+1,STEPS.length-1));};
 const label='mb-1.5 block text-sm font-medium';
 const siteNames=perm.sites==='all'?[]:sites.filter(s=>siteIds.includes(s.id)).map(s=>siteName(s.site_url));

 return <div role="dialog" aria-modal="true" aria-label={creating?'Add user':'Edit access'} className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8">
  <div className="w-full max-w-3xl rounded-2xl border bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
   <div className="flex items-center justify-between border-b px-6 py-4 dark:border-zinc-800"><div><h2 className="text-lg font-semibold">{creating?'Add user':`Edit ${editing?.full_name||editing?.email}`}</h2><p className="text-xs text-gray-500">Step {step+1} of {STEPS.length}: {STEPS[step]}</p></div><button aria-label="Close" className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-zinc-900" onClick={onClose}><X size={18}/></button></div>
   <ol className="flex gap-1 overflow-x-auto border-b px-6 py-3 text-xs dark:border-zinc-800">{STEPS.map((s,i)=><li key={s}><button type="button" disabled={i>step&&!!stepError()} onClick={()=>{if(i<=step||!stepError()){setError('');setStep(i);}}} className={'flex items-center gap-1.5 rounded-full px-3 py-1.5 '+(i===step?'bg-[#7954f7] text-white':i<step?'bg-[#f3efff] text-[#7954f7] dark:bg-zinc-800 dark:text-violet-200':'text-gray-500')}>{i<step?<Check size={12}/>:<span>{i+1}</span>}{s}</button></li>)}</ol>
   <div className="max-h-[62vh] overflow-y-auto px-6 py-5">
    {step===0&&<div className="grid gap-4 sm:grid-cols-2">
     <label className="sm:col-span-2"><span className={label}>Full name</span><input className="crm-input" value={fullName} onChange={e=>setFullName(e.target.value)} maxLength={100} autoFocus/></label>
     <label><span className={label}>Email address</span><input className="crm-input disabled:opacity-60" type="email" value={email} disabled={!creating} onChange={e=>setEmail(e.target.value)} maxLength={254}/>{!creating&&<span className="mt-1 block text-xs text-gray-500">Email can&apos;t be changed here.</span>}</label>
     <label><span className={label}>Phone (optional)</span><input className="crm-input" value={phone} onChange={e=>setPhone(e.target.value)} maxLength={40}/></label>
     <label className="sm:col-span-2"><span className={label}>Job title (optional)</span><input className="crm-input" value={jobTitle} onChange={e=>setJobTitle(e.target.value)} maxLength={100} placeholder="e.g. Sales Executive"/></label>
    </div>}
    {step===1&&<div className="space-y-4">
     <p className="text-sm text-gray-500">Pick a starting point. You can change every switch in the next steps.</p>
     <div className="grid gap-3 sm:grid-cols-2">{templates.map(t=><button key={t.key} type="button" onClick={()=>applyTemplate(t.key)} aria-pressed={template===t.key} className={'rounded-xl border p-4 text-left transition '+(template===t.key?'border-[#7954f7] ring-1 ring-[#7954f7]':'hover:border-gray-400 dark:border-zinc-800')}><p className="font-medium">{t.label}</p><p className="mt-1 text-xs text-gray-500">{t.description}</p></button>)}</div>
     {users.filter(u=>u.role!=='user'&&u.id!==editing?.id&&!u.is_super_admin).length>0&&<label className="block"><span className={label}><Copy size={14} className="mr-1 inline"/>Or copy access from someone</span><select className="crm-input" value="" onChange={e=>copyFrom(e.target.value)}><option value="">Choose a person...</option>{users.filter(u=>u.role!=='user'&&u.id!==editing?.id&&!u.is_super_admin).map(u=><option key={u.id} value={u.id}>{u.full_name||u.email} ({ROLES[u.role]})</option>)}</select></label>}
     <label className="block"><span className={label}>Role shown in the directory</span><select className="crm-input" value={role} onChange={e=>setRole(e.target.value as Exclude<Role,'user'>)}>{(Object.keys(ROLES) as Role[]).filter(r=>r!=='user'&&(r!=='admin'||actor.is_super_admin)).map(r=><option key={r} value={r}>{ROLES[r]}</option>)}</select><span className="mt-1 block text-xs text-gray-500">Only the Super Admin can manage Admins. What someone can do is set by the next steps, not the role name.</span></label>
    </div>}
    {step===2&&<div className="space-y-4">
     <div className="grid gap-3 sm:grid-cols-2">
      <button type="button" disabled={!actor.is_super_admin&&mine.sites!=='all'} onClick={()=>setPerm(p=>({...p,sites:'all'}))} aria-pressed={perm.sites==='all'} className={'rounded-xl border p-4 text-left disabled:opacity-40 '+(perm.sites==='all'?'border-[#7954f7] ring-1 ring-[#7954f7]':'dark:border-zinc-800')}><p className="font-medium">All websites</p><p className="mt-1 text-xs text-gray-500">Including websites added later.</p></button>
      <button type="button" onClick={()=>setPerm(p=>({...p,sites:'selected'}))} aria-pressed={perm.sites==='selected'} className={'rounded-xl border p-4 text-left '+(perm.sites==='selected'?'border-[#7954f7] ring-1 ring-[#7954f7]':'dark:border-zinc-800')}><p className="font-medium">Chosen websites</p><p className="mt-1 text-xs text-gray-500">They see data only from the ones you tick.</p></button>
     </div>
     {perm.sites==='selected'&&<div className="crm-panel divide-y dark:divide-zinc-800">{visibleSites.map(s=><label key={s.id} className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#7954f7]" checked={siteIds.includes(s.id)} onChange={e=>setSiteIds(ids=>e.target.checked?[...ids,s.id]:ids.filter(x=>x!==s.id))}/>{siteName(s.site_url)}</label>)}{!visibleSites.length&&<p className="p-4 text-sm text-gray-500">No websites yet.</p>}</div>}
    </div>}
    {step===3&&<div className="space-y-3">
     <p className="text-sm text-gray-500">Switch on what they need. Greyed-out switches are ones you don&apos;t have yourself.</p>
     {(Object.keys(MODULES) as ModuleKey[]).map(m=><div key={m} className="rounded-xl border p-4 dark:border-zinc-800"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-medium">{MODULES[m].label}</p><p className="text-xs text-gray-500">{MODULES[m].help}</p></div>
      <div className="flex flex-wrap gap-2">{(MODULES[m].actions as readonly Action[]).map(a=>{const on=!!perm.modules[m]?.includes(a);const ok=allowedAction(m,a);return <button key={a} type="button" disabled={!ok&&!on} onClick={()=>toggle(m,a)} aria-pressed={on} className={'rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-30 '+(on?'border-[#7954f7] bg-[#7954f7] text-white':'hover:border-gray-400 dark:border-zinc-700')}>{ACTION_LABELS[a]}</button>;})}</div></div></div>)}
    </div>}
    {step===4&&(!perm.modules.leads?<p className="rounded-xl border p-6 text-sm text-gray-500 dark:border-zinc-800">Leads are switched off for this person, so there&apos;s nothing to set here.</p>:<div className="space-y-4">
     <p className="text-sm text-gray-500">Having Leads switched on doesn&apos;t mean seeing every lead. Choose which ones, on their websites.</p>
     <div className="grid gap-3 sm:grid-cols-2">
      <button type="button" disabled={!actor.is_super_admin&&mine.leads.scope!=='all'} onClick={()=>setPerm(p=>({...p,leads:{...p.leads,scope:'all'}}))} aria-pressed={perm.leads.scope==='all'} className={'rounded-xl border p-4 text-left disabled:opacity-40 '+(perm.leads.scope==='all'?'border-[#7954f7] ring-1 ring-[#7954f7]':'dark:border-zinc-800')}><p className="font-medium">All leads</p><p className="mt-1 text-xs text-gray-500">Every lead on their websites.</p></button>
      <button type="button" onClick={()=>setPerm(p=>({...p,leads:{...p.leads,scope:'own'}}))} aria-pressed={perm.leads.scope==='own'} className={'rounded-xl border p-4 text-left '+(perm.leads.scope==='own'?'border-[#7954f7] ring-1 ring-[#7954f7]':'dark:border-zinc-800')}><p className="font-medium">Only leads assigned to them</p><p className="mt-1 text-xs text-gray-500">Plus anything you add below.</p></button>
      <button type="button" disabled={!actor.is_super_admin&&mine.leads.scope==='own'} onClick={()=>setPerm(p=>({...p,leads:{...p.leads,scope:'team'}}))} aria-pressed={perm.leads.scope==='team'} className={'rounded-xl border p-4 text-left disabled:opacity-40 sm:col-span-2 '+(perm.leads.scope==='team'?'border-[#7954f7] ring-1 ring-[#7954f7]':'dark:border-zinc-800')}><p className="font-medium">Their own leads and their team&apos;s leads</p><p className="mt-1 text-xs text-gray-500">For team managers: also every lead assigned to people in the teams they manage (Settings → Teams).</p></button>
     </div>
     {perm.leads.scope!=='all'&&<div className="space-y-4 rounded-xl border p-4 dark:border-zinc-800">
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-[#7954f7]" checked={perm.leads.unassigned} disabled={!actor.is_super_admin&&mine.leads.scope!=='all'&&!mine.leads.unassigned} onChange={e=>setPerm(p=>({...p,leads:{...p.leads,unassigned:e.target.checked}}))}/>Also see unassigned leads (so they can pick them up)</label>
      <div><p className="mb-1.5 text-sm font-medium">Also see leads with these tags</p><div className="flex gap-2"><input className="crm-input" placeholder="e.g. Hot" value={tagDraft} maxLength={40} onChange={e=>setTagDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addTag();}}}/><button type="button" className="crm-secondary" onClick={addTag}>Add</button></div>
       <div className="mt-2 flex flex-wrap gap-2">{perm.leads.tags.map(t=><span key={t} className="crm-chip">{t}<button type="button" aria-label={'Remove '+t} onClick={()=>setPerm(p=>({...p,leads:{...p.leads,tags:p.leads.tags.filter(x=>x!==t)}}))}><X size={12}/></button></span>)}</div></div>
     </div>}
    </div>)}
    {step===5&&<div className="space-y-4">
     <div className="rounded-xl border p-4 dark:border-zinc-800"><p className="font-medium">{fullName||'New user'} <span className="text-sm font-normal text-gray-500">· {email} · {ROLES[role]}</span></p>
      <ul className="mt-3 space-y-1.5 text-sm">{describeAccess(normalizePermissions(perm),siteNames).map(l=><li key={l} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-emerald-600"/>{l}</li>)}</ul>
      <p className="mt-3 text-xs text-gray-500">Everything not listed is off. Two-factor login is required for everyone.</p></div>
     {creating&&<div className="space-y-3 rounded-xl border p-4 dark:border-zinc-800"><p className="font-medium">How they sign in</p>
      <label className="flex items-start gap-3 text-sm"><input type="radio" name="signin" className="mt-1 accent-[#7954f7]" checked={invite} onChange={()=>setInvite(true)}/><span>Email them an invitation to set their own password <span className="block text-xs text-gray-500">Uses your Supabase email settings.</span></span></label>
      <label className="flex items-start gap-3 text-sm"><input type="radio" name="signin" className="mt-1 accent-[#7954f7]" checked={!invite} onChange={()=>setInvite(false)}/><span>Set a starting password now</span></label>
      {!invite&&<input className="crm-input" type="password" autoComplete="new-password" placeholder="At least 12 characters" value={password} onChange={e=>setPassword(e.target.value)}/>}
     </div>}
    </div>}
    {error&&<p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
   </div>
   <div className="flex items-center justify-between gap-3 border-t px-6 py-4 dark:border-zinc-800">
    <button type="button" className="crm-secondary" disabled={step===0||busy} onClick={()=>{setError('');setStep(s=>s-1);}}><ChevronLeft size={16}/>Back</button>
    {step<STEPS.length-1?<button type="button" className="crm-primary" onClick={next}>Next<ChevronRight size={16}/></button>:<button type="button" className="crm-primary" disabled={busy} onClick={save}>{busy?'Saving...':creating?'Create user':'Save access'}</button>}
   </div>
  </div>
 </div>;
}
