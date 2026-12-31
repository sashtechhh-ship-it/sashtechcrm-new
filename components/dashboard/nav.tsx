'use client';
import Link from 'next/link';
import {usePathname,useRouter} from 'next/navigation';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {LayoutDashboard,Inbox,Briefcase,BookUser,ListTodo,BarChart3,Clock3,Settings,UserRound,ChevronDown,ChevronLeft,PanelLeftOpen,X,LogOut,KeyRound,type LucideIcon} from 'lucide-react';
import {useAuth} from '@/lib/auth-context';
import {supabase} from '@/lib/supabase';
import {useDashboard,AccountAvatar} from './dashboard-context';
import {isSettingsPath,SETTINGS_LINKS} from './settings-nav';
import {ThemeToggle} from '../theme-toggle';
import {NotificationBell} from './notification-bell';
import type {ModuleKey} from '@/lib/permissions';

type NavItem={href:string;label:string;icon:LucideIcon;module:ModuleKey;badge?:number};
// Daily work only. Everything administrative is under Settings.
const MAIN:NavItem[]=[
 {href:'/dashboard',label:'Overview',icon:LayoutDashboard,module:'overview'},
 {href:'/dashboard/leads',label:'Leads',icon:Inbox,module:'leads'},
 {href:'/dashboard/customers',label:'Customers',icon:Briefcase,module:'customers'},
 {href:'/dashboard/contacts',label:'Contacts',icon:BookUser,module:'leads'},
 {href:'/dashboard/tasks',label:'Tasks',icon:ListTodo,module:'leads'},
 {href:'/dashboard/attendance',label:'Attendance',icon:Clock3,module:'attendance'},
 {href:'/dashboard/reports',label:'Reports',icon:BarChart3,module:'overview'},
];

function useUnreadLeads(enabled:boolean,pathname:string){
 const [count,setCount]=useState(0);
 useEffect(()=>{
  if(!enabled){setCount(0);return;}
  let active=true;
  const load=async()=>{if(document.visibilityState!=='visible')return;const {data,error}=await supabase.rpc('crm_unread_leads');if(active&&!error&&typeof data==='number')setCount(data);};
  void load();const timer=window.setInterval(load,60000);window.addEventListener('focus',load);window.addEventListener('crm:leads-changed',load);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',load);window.removeEventListener('crm:leads-changed',load);};
 },[enabled,pathname]);
 return count;
}

export function DashboardNav({children}:{children:ReactNode}){
 const pathname=usePathname(),router=useRouter();
 const {user,signOut}=useAuth();const {can,name,avatar,loading,error,refresh,roleName,needsMigration,isSuperAdmin}=useDashboard();
 const [collapsed,setCollapsed]=useState(false),[mobile,setMobile]=useState(false),[account,setAccount]=useState(false),[signingOut,setSigningOut]=useState(false),[signOutError,setSignOutError]=useState('');
 const accountRef=useRef<HTMLDivElement>(null),menuRef=useRef<HTMLElement>(null),mobileTrigger=useRef<HTMLButtonElement>(null);
 const unread=useUnreadLeads(!loading&&can('leads'),pathname);
 useEffect(()=>{try{setCollapsed(localStorage.getItem('crm-sidebar-collapsed')==='1');}catch{}},[]);
 useEffect(()=>{setMobile(false);setAccount(false);},[pathname]);
 useEffect(()=>{function dismiss(e:MouseEvent){if(accountRef.current&&!accountRef.current.contains(e.target as Node))setAccount(false);}document.addEventListener('mousedown',dismiss);return()=>document.removeEventListener('mousedown',dismiss);},[]);
 useEffect(()=>{if(!mobile)return;const old=document.body.style.overflow;document.body.style.overflow='hidden';menuRef.current?.querySelector<HTMLButtonElement>('button[data-close]')?.focus();function keys(e:KeyboardEvent){if(e.key==='Escape'){setMobile(false);mobileTrigger.current?.focus();}if(e.key==='Tab'&&menuRef.current){const items=Array.from(menuRef.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled])')).filter(el=>el.getClientRects().length);const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}}document.addEventListener('keydown',keys);return()=>{document.body.style.overflow=old;document.removeEventListener('keydown',keys);};},[mobile]);
 async function logout(){setSigningOut(true);setSignOutError('');try{await fetch('/api/social/session',{method:'DELETE'}).catch(()=>{});await signOut();router.replace('/login');}catch{setSignOutError('Unable to sign out. Please retry.');setSigningOut(false);}}
 function toggle(){const next=!collapsed;setCollapsed(next);try{localStorage.setItem('crm-sidebar-collapsed',next?'1':'0');}catch{}}
 const inSettings=isSettingsPath(pathname);
 const active=(href:string)=>href==='/dashboard'?pathname===href:pathname===href||pathname.startsWith(href+'/');
 const items=MAIN.filter(i=>can(i.module)).map(i=>i.href==='/dashboard/leads'?{...i,badge:unread}:i);
 const title=inSettings?'Settings':MAIN.find(i=>active(i.href))?.label||(pathname.startsWith('/dashboard/settings')?'Settings':'Overview');
 const link=(item:{href:string;label:string;icon:LucideIcon;badge?:number},on:boolean)=>{const Icon=item.icon;return <Link key={item.href} href={item.href} title={item.label} aria-current={on?'page':undefined} className={'crm-nav-link '+(on?'is-active':'')}><Icon size={19}/><span className="crm-sidebar-label flex-1">{item.label}</span>{!!item.badge&&<span aria-label={item.badge+' unread'} className={'crm-badge '+(on?'is-on':'')}>{item.badge>99?'99+':item.badge}</span>}</Link>;};
 return <div className={'crm-shell '+(collapsed?'crm-collapsed ':'')+(mobile?'crm-mobile-open':'')}>
 {mobile&&<button className="crm-overlay" aria-label="Close navigation" onClick={()=>{setMobile(false);mobileTrigger.current?.focus();}}/>}
 <aside ref={menuRef} className="crm-sidebar" aria-label="Dashboard navigation" onKeyDown={e=>{if(e.key==='Escape')setAccount(false);}}>
 <button type="button" className="crm-collapse" onClick={toggle} aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} aria-expanded={!collapsed}><ChevronLeft size={15}/></button>
 <div className="crm-brand"><Link href="/dashboard" className="crm-brand-link" aria-label="Sash Technologies home"><span className="crm-brand-art"><img src="/images/sash-tech-light-logo.png" alt="Sash Technologies" className="crm-brand-logo crm-brand-logo-light"/><img src="/images/sash-tech-dark-logo.png" alt="Sash Technologies" width={1372} height={365} className="crm-brand-logo crm-brand-logo-dark"/></span></Link><button data-close className="ml-auto rounded-lg border p-2 lg:hidden" aria-label="Close menu" onClick={()=>{setMobile(false);mobileTrigger.current?.focus();}}><X size={17}/></button></div>
 <nav className="crm-sidebar-nav flex flex-col gap-1">
  {loading?<p className="crm-sidebar-label px-4 py-2 text-xs text-gray-500">Loading...</p>:items.map(i=>link(i,active(i.href)&&!inSettings))}
 </nav>
 <div className="crm-sidebar-footer space-y-1">
  {link({href:'/dashboard/settings',label:'Settings',icon:Settings},inSettings)}
  <Link href="/dashboard/profile" title={name} className="flex items-center gap-3 overflow-hidden rounded-xl p-2 hover:bg-gray-50 dark:hover:bg-zinc-900"><AccountAvatar name={name} src={avatar}/><span className="crm-sidebar-label min-w-0"><span className="block truncate text-sm font-semibold">{name}</span><span className="block text-xs text-gray-500">{loading?'Loading...':roleName}</span></span></Link>
 </div>
 </aside>
 <div className="crm-workspace"><header className="crm-topbar"><div className="flex min-w-0 items-center gap-3"><button ref={mobileTrigger} className="rounded-lg border p-2 lg:hidden" aria-label="Open navigation" aria-expanded={mobile} onClick={()=>setMobile(true)}><PanelLeftOpen size={19}/></button><h1 className="truncate text-lg font-semibold">{title}</h1></div>
 <div className="flex items-center gap-2">{!loading&&can('leads')&&<NotificationBell pathname={pathname}/>}<ThemeToggle/><div ref={accountRef} className="relative"><button className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-zinc-900" aria-expanded={account} aria-controls="account-dropdown" onClick={()=>setAccount(!account)} onKeyDown={e=>{if(e.key==='Escape')setAccount(false);}}><span className="hidden text-right sm:block"><span className="block max-w-40 truncate text-sm font-semibold">{name}</span><span className="block text-xs text-gray-500">{loading?'Loading...':roleName}</span></span><AccountAvatar name={name} src={avatar}/><ChevronDown size={14}/></button>
 {account&&<div id="account-dropdown" className="absolute right-0 z-50 mt-2 w-64 rounded-xl border bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-zinc-950"><p className="truncate border-b px-3 py-2 text-xs text-gray-500 dark:border-zinc-800">{user?.email}</p><Link href="/dashboard/profile" className="crm-account-link"><UserRound size={16}/>My profile</Link><Link href="/dashboard/settings" className="crm-account-link"><Settings size={16}/>Settings</Link><Link href="/dashboard/resetpassword" className="crm-account-link"><KeyRound size={16}/>Change password</Link><button disabled={signingOut} className="crm-account-link w-full" onClick={logout}><LogOut size={16}/>{signingOut?'Signing out...':'Sign out'}</button></div>}</div></div></header>
 <main id="dashboard-content" className="crm-main">
  {(error||signOutError)&&<div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error||signOutError}{error&&<button className="ml-3 underline" onClick={()=>void refresh()}>Retry</button>}</div>}
  {needsMigration&&(isSuperAdmin||can('users','manage'))&&<div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">The database update for this version hasn&apos;t been run yet. Run <code>supabase/migrations/20261218_phase1_access_and_leads.sql</code> in the Supabase SQL Editor.</div>}
  {children}
 </main></div></div>;
}
export {SETTINGS_LINKS};
