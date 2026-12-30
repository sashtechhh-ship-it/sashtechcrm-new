'use client';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {UserRound,KeyRound,Globe,CalendarDays,Users,UsersRound,ShieldCheck,Share2,History,LockKeyhole,type LucideIcon} from 'lucide-react';
import {useDashboard} from './dashboard-context';
import type {Action,ModuleKey} from '@/lib/permissions';

type SettingsLink={href:string;label:string;icon:LucideIcon;group:string;module?:ModuleKey;action?:Action;superAdmin?:boolean;match?:string[]};
// Everything administrative lives under Settings, away from daily work.
export const SETTINGS_LINKS:SettingsLink[]=[
 {href:'/dashboard/settings',label:'My profile',icon:UserRound,group:'Account',match:['/dashboard/profile']},
 {href:'/dashboard/resetpassword',label:'Password',icon:KeyRound,group:'Account'},
 {href:'/dashboard/sites',label:'Websites',icon:Globe,group:'Websites',module:'websites',action:'view'},
 {href:'/dashboard/bookings',label:'Meetings',icon:CalendarDays,group:'Websites',module:'meetings',action:'view'},
 {href:'/dashboard/users',label:'Users',icon:Users,group:'Users & access',module:'users',action:'view'},
 {href:'/dashboard/teams',label:'Teams',icon:UsersRound,group:'Users & access',module:'users',action:'view'},
 {href:'/dashboard/roles',label:'Roles & templates',icon:ShieldCheck,group:'Users & access',module:'users',action:'view',match:['/dashboard/capabilities']},
 {href:'/dashboard/social',label:'Social Posting',icon:Share2,group:'Marketing',module:'social',action:'access'},
 {href:'/dashboard/activity',label:'Activity log',icon:History,group:'Security',module:'activity',action:'view'},
 {href:'/dashboard/settings/security',label:'Security log',icon:LockKeyhole,group:'Security',superAdmin:true},
];
export const SETTINGS_PATHS=SETTINGS_LINKS.flatMap(l=>[l.href,...(l.match||[])]);
export function isSettingsPath(pathname:string){return SETTINGS_PATHS.some(p=>pathname===p||pathname.startsWith(p+'/'));}

export function useSettingsLinks(){
 const {can,isSuperAdmin}=useDashboard();
 return SETTINGS_LINKS.filter(l=>l.superAdmin?isSuperAdmin:l.module?can(l.module,l.action):true);
}

/** Tab bar shown at the top of every Settings page. */
export function SettingsTabs(){
 const pathname=usePathname();const links=useSettingsLinks();
 const current=links.filter(l=>[l.href,...(l.match||[])].some(p=>pathname===p||pathname.startsWith(p+'/'))).sort((a,b)=>b.href.length-a.href.length)[0];
 return <nav aria-label="Settings" className="mb-6 -mt-2 overflow-x-auto border-b dark:border-zinc-800">
  <div className="flex min-w-max gap-1">
   {links.map(l=>{const on=current?.href===l.href;return <Link key={l.href} href={l.href} aria-current={on?'page':undefined}
    className={'flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors '+(on?'border-[#7954f7] text-[#7954f7] dark:border-violet-300 dark:text-violet-200':'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-white')}>
    <l.icon size={15}/>{l.label}</Link>;})}
  </div>
 </nav>;
}
export function SettingsFrame({children}:{children:React.ReactNode}){return <><SettingsTabs/>{children}</>;}
