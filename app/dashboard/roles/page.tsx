'use client';
import Link from 'next/link';
import {ShieldCheck,Crown,Check,Minus} from 'lucide-react';
import {PermissionGate,useDashboard} from '@/components/dashboard/dashboard-context';
import {ACTION_LABELS,MODULES,TEMPLATES,type Action,type ModuleKey} from '@/lib/permissions';

export default function RolesPage(){
 return <PermissionGate module="users" action="view"><Roles/></PermissionGate>;
}
function Roles(){
 const {can}=useDashboard();
 const templates=TEMPLATES.map(t=>({...t,p:t.permissions()}));
 return <div className="space-y-6">
  <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-xl font-semibold">Roles & templates</h2><p className="mt-1 max-w-2xl text-sm text-gray-500">Templates are starting points when you add someone. After choosing one, every switch can be changed for that person on their own.</p></div>{can('users','manage')&&<Link href="/dashboard/users?add=1" className="crm-primary">Add user</Link>}</div>
  <div className="crm-panel p-5"><div className="flex gap-3"><Crown size={20} className="mt-0.5 shrink-0 text-[#7954f7] dark:text-violet-200"/><div className="text-sm"><p className="font-semibold">Super Admin</p><p className="mt-1 text-gray-500">Full access to everything and every website. Cannot be restricted, suspended, demoted or removed by anyone else. Only the Super Admin can create, change or remove Admins. Other people can never give more access than they have themselves. These rules are enforced by the database, not just the screens.</p></div></div></div>
  <div className="crm-panel overflow-x-auto">
   <table className="crm-table min-w-[860px]">
    <thead><tr><th>Permission</th>{templates.map(t=><th key={t.key}>{t.label}</th>)}</tr></thead>
    <tbody>
     <tr><td className="font-medium">Websites</td>{templates.map(t=><td key={t.key} className="text-gray-500">{t.p.sites==='all'?'All':'Chosen ones'}</td>)}</tr>
     <tr><td className="font-medium">Which leads</td>{templates.map(t=><td key={t.key} className="text-gray-500">{!t.p.modules.leads?'-':t.p.leads.scope==='all'?'All':t.p.leads.unassigned?'Own + unassigned':'Own only'}</td>)}</tr>
     {(Object.keys(MODULES) as ModuleKey[]).flatMap(m=>(MODULES[m].actions as readonly Action[]).map(a=><tr key={m+a}><td>{MODULES[m].label} <span className="text-gray-400">/ {ACTION_LABELS[a]}</span></td>{templates.map(t=><td key={t.key}>{t.p.modules[m]?.includes(a)?<Check size={16} className="text-emerald-600" aria-label="Yes"/>:<Minus size={16} className="text-gray-300" aria-label="No"/>}</td>)}</tr>))}
    </tbody>
   </table>
  </div>
  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{templates.map(t=><div key={t.key} className="crm-panel p-5"><div className="flex items-center gap-2"><ShieldCheck size={18}/><h3 className="font-semibold">{t.label}</h3></div><p className="mt-2 text-sm text-gray-500">{t.description}</p></div>)}</div>
 </div>;
}
