import {NextResponse} from 'next/server';
import {grantProblem,normalizePermissions,STAFF_ROLES,type Permissions,type Profile,type Role} from './permissions';
import {UUID} from './api-security';
import type {serverSupabase} from './server-supabase';
type Db=NonNullable<ReturnType<typeof serverSupabase>>;

export const deny=(error:string,status=403)=>NextResponse.json({error},{status});

/** Who may change whom. Returns a problem or null. Same rules as the database trigger. */
export function manageProblem(actor:Profile,target:Pick<Profile,'id'|'role'|'is_super_admin'>,changingAccess:boolean):string|null{
 if(actor.is_super_admin)return null;
 if(target.is_super_admin)return 'Only a Super Admin can change a Super Admin account.';
 if(target.role==='admin')return 'Only the Super Admin can manage Admin accounts.';
 if(changingAccess&&target.id===actor.id)return 'You cannot change your own access.';
 return null;
}

export async function loadProfile(db:Db,id:string):Promise<Profile|null>{
 if(!UUID.test(id))return null;
 const {data}=await db.from('profiles').select('id,email,full_name,role,status,is_super_admin,permissions,phone,job_title,created_at').eq('id',id).maybeSingle();
 if(!data)return null;
 return {...data,is_super_admin:data.is_super_admin===true,status:data.status==='suspended'?'suspended':'active',permissions:normalizePermissions(data.permissions)} as Profile;
}

export async function siteIdsOf(db:Db,userId:string){
 const {data,error}=await db.from('user_site_access').select('site_id').eq('user_id',userId);
 if(error)throw new Error('Unable to load website access');
 return (data||[]).map(r=>r.site_id as string);
}

/** Validates role, permissions and websites from a request body. */
export async function parseAccess(db:Db,actor:Profile,body:Record<string,unknown>):Promise<{role:Exclude<Role,'user'>;permissions:Permissions;siteIds:string[]}|{error:string}>{
 const role=body.role as Exclude<Role,'user'>;
 if(!STAFF_ROLES.includes(role))return {error:'Choose a role.'};
 if(role==='admin'&&!actor.is_super_admin)return {error:'Only the Super Admin can create or manage Admins.'};
 const permissions=normalizePermissions(body.permissions);
 const raw=Array.isArray(body.siteIds)?body.siteIds:[];
 if(raw.length>500||raw.some(id=>typeof id!=='string'||!UUID.test(id)))return {error:'Invalid website selection.'};
 const siteIds=permissions.sites==='all'?[]:Array.from(new Set(raw as string[]));
 if(siteIds.length){const {data,error}=await db.from('sites').select('id').in('id',siteIds);if(error||data?.length!==siteIds.length)return {error:'One of the selected websites no longer exists.'};}
 const problem=grantProblem({profile:actor,siteIds:actor.is_super_admin?[]:await siteIdsOf(db,actor.id)},{permissions,siteIds});
 if(problem)return {error:problem};
 return {role,permissions,siteIds};
}

export function cleanText(value:unknown,max:number){return typeof value==='string'?value.trim().slice(0,max):'';}

/** Turn Social Posting access off or back on to match the CRM account. */
export async function syncSocialAccess(userId:string,active:boolean){
 try{
  const {env}=await import('@/social/lib/env');if(!env.databaseConfigured)return;
  const {prisma}=await import('@/social/lib/db');
  if(!active)await prisma.user.updateMany({where:{crmUserId:userId},data:{active:false}});
 }catch{/* Social Posting is optional; CRM access is already enforced. */}
}
