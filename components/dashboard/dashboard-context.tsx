'use client';
import {createContext,useContext,useEffect,useState,useCallback,useRef,type ReactNode} from 'react';
import {useAuth} from '@/lib/auth-context';
import {supabase} from '@/lib/supabase';
import {can as canDo,fullPermissions,roleLabel,toProfile,PROFILE_FIELDS,type Action,type ModuleKey,type Profile,type Role} from '@/lib/permissions';
type Identity={
 profile:Profile|null;role:Role|null;isSuperAdmin:boolean;roleName:string;
 can:(module:ModuleKey,action?:Action)=>boolean;
 name:string;avatar:string;designation:string;loading:boolean;error:string;needsMigration:boolean;refresh:()=>Promise<void>;
};
const Context=createContext<Identity|null>(null);
export function DashboardProvider({children}:{children:ReactNode}){
 const {user}=useAuth();
 const [profile,setProfile]=useState<Profile|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[loadedFor,setLoadedFor]=useState<string|null>(null),[needsMigration,setNeedsMigration]=useState(false);
 const requestVersion=useRef(0);
 const refresh=useCallback(async()=>{
  const version=++requestVersion.current;
  if(!user){setProfile(null);setLoading(false);return;}
  setError('');
  let {data,error}=await supabase.from('profiles').select(PROFILE_FIELDS).eq('id',user.id).maybeSingle();
  let legacy=false;
  if(error&&/column|does not exist/i.test(error.message||'')){
   // Database not updated yet: keep administrators working until it is.
   const old=await supabase.from('profiles').select('id,email,full_name,role').eq('id',user.id).maybeSingle();
   error=old.error;legacy=true;
   data=old.data?{...old.data,status:old.data.role==='admin'?'active':'suspended',is_super_admin:false,permissions:old.data.role==='admin'?fullPermissions():{}} as any:null;
  }
  if(version!==requestVersion.current)return;
  setNeedsMigration(legacy);
  if(error){setProfile(null);setError('Unable to load your access level. Refresh to retry.');}
  else setProfile(toProfile(data));
  setLoadedFor(user.id);setLoading(false);
 },[user?.id]);
 useEffect(()=>{setLoading(true);void refresh();},[refresh]);
 const meta=user?.user_metadata||{};
 const rawAvatar=typeof meta.crm_avatar==='string'?meta.crm_avatar:'';
 let avatar='';
 try{const url=new URL(rawAvatar),base=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL||'https://placeholder.supabase.co');if(url.origin===base.origin&&url.pathname.startsWith('/storage/v1/object/public/crm-avatars/'))avatar=url.href;}catch{}
 const current=loadedFor===user?.id?profile:null;
 const name=String(meta.full_name||current?.full_name||user?.email?.split('@')[0]||'My account');
 const value:Identity={
  profile:current,role:current?.role||null,isSuperAdmin:!!current?.is_super_admin&&current.status==='active',
  roleName:current?(current.status!=='active'?'Access removed':roleLabel(current)):'',
  can:(module,action='view')=>canDo(current,module,action),
  name,avatar,designation:String(meta.designation||current?.job_title||''),loading:loading||loadedFor!==user?.id,error,needsMigration,refresh,
 };
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useDashboard(){const value=useContext(Context);if(!value)throw new Error('DashboardProvider required');return value;}
export function AccountAvatar({name,src='',large=false}:{name:string;src?:string;large?:boolean}){
 const cls=(large?'h-24 w-24 text-2xl':'h-9 w-9 text-xs')+' flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#f3efff] font-semibold text-[#7954f7] ring-1 ring-black/5 dark:bg-zinc-800 dark:text-white';
 return <span className={cls}>{src?<img src={src} alt={name} className="h-full w-full object-cover"/>:name.trim().split(/\s+/).map(s=>s[0]).slice(0,2).join('').toUpperCase()}</span>;
}
/** Shows children only to people with this permission. The database enforces it too. */
export function PermissionGate({module,action='view',children,superAdmin=false}:{module?:ModuleKey;action?:Action;children:ReactNode;superAdmin?:boolean}){
 const {can,isSuperAdmin,loading,error}=useDashboard();
 if(loading)return <p role="status" className="text-sm text-gray-500">Checking access...</p>;
 const allowed=superAdmin?isSuperAdmin:module?can(module,action):true;
 if(!allowed)return <div role="alert" className="crm-panel p-8 text-center"><p className="font-medium">{error||"You don't have access to this page."}</p><p className="mt-2 text-sm text-gray-500">Ask the Super Admin if you need it.</p></div>;
 return <>{children}</>;
}
