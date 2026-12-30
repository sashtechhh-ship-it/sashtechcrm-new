import {NextRequest,NextResponse} from 'next/server';
import {requirePermission,readJson,rateLimit,audit,UUID} from '@/lib/api-security';
import {ROLES} from '@/lib/permissions';
import {cleanText,deny,loadProfile,manageProblem,parseAccess,siteIdsOf,syncSocialAccess} from '@/lib/user-admin';
export const dynamic='force-dynamic';
type Ctx={params:Promise<{id:string}>};

/** Change someone's details, access, websites or status. */
export async function PATCH(req:NextRequest,{params}:Ctx){
 const a=await requirePermission(req,'users','manage');if(a.error)return a.error;
 const limited=await rateLimit(a.db,'admin-update:'+a.user.id,30);if(limited)return limited;
 const {id}=await params;
 const target=await loadProfile(a.db,id);if(!target)return deny('User not found.',404);
 let body:Record<string,unknown>;try{body=await readJson(req,32768);}catch{return deny('Invalid request',400);}
 const changingAccess='role' in body||'permissions' in body||'siteIds' in body||'status' in body;
 const problem=manageProblem(a.profile,target,changingAccess);if(problem)return deny(problem);

 const update:Record<string,unknown>={};
 if('fullName' in body){const v=cleanText(body.fullName,100);if(!v)return deny('Enter their full name.',400);update.full_name=v;}
 if('phone' in body)update.phone=cleanText(body.phone,40)||null;
 if('jobTitle' in body)update.job_title=cleanText(body.jobTitle,100)||null;
 let siteIds:string[]|null=null;
 if('role' in body||'permissions' in body||'siteIds' in body){
  if(target.is_super_admin)return deny('The Super Admin always has full access.',400);
  const access=await parseAccess(a.db,a.profile,{role:body.role??target.role,permissions:body.permissions??target.permissions,siteIds:body.siteIds??await siteIdsOf(a.db,id)});
  if('error' in access)return deny(access.error,400);
  update.role=access.role;update.permissions=access.permissions;siteIds=access.siteIds;
 }
 if('status' in body){
  if(body.status!=='active'&&body.status!=='suspended')return deny('Invalid status.',400);
  if(id===a.user.id)return deny('You cannot suspend your own account.',400);
  if(target.role==='user'&&body.status==='active'&&!('role' in body))return deny('Choose a role for this former client before activating them.',400);
  update.status=body.status;
 }
 if(!Object.keys(update).length)return deny('Nothing to change.',400);

 const saved=await a.db.from('profiles').update(update).eq('id',id);
 if(saved.error)return deny(saved.error.message?.includes('Super Admin')?saved.error.message:'Unable to save changes.',400);
 if(siteIds){
  const removed=await a.db.from('user_site_access').delete().eq('user_id',id);
  const added=siteIds.length?await a.db.from('user_site_access').insert(siteIds.map(site_id=>({user_id:id,site_id}))):null;
  if(removed.error||added?.error)return deny('Access saved, but websites could not be updated. Try again.',500);
 }
 // Removing Social Posting access also closes their Social Posting account.
 if(update.permissions&&!(update.permissions as {modules:Record<string,string[]>}).modules.social?.includes('access'))await syncSocialAccess(id,false);
 if(update.status){
  // Blocks new sign-ins and token refreshes; the database already refuses every
  // request from a suspended account, so the change applies immediately.
  await a.db.auth.admin.updateUserById(id,{ban_duration:update.status==='suspended'?'876000h':'none'});
  if(update.status==='suspended')await syncSocialAccess(id,false);
 }
 const action=update.status==='suspended'?'user.suspended':update.status==='active'?'user.activated':update.permissions?'user.access_changed':'user.details_changed';
 await audit(a.db,a.user,action,{id,email:target.email},{
  ...(update.role?{role:ROLES[update.role as keyof typeof ROLES]}:{}),
  ...(update.permissions?{permissions:update.permissions,sites:siteIds}:{}),
  ...(update.permissions&&target.permissions?{previous_permissions:target.permissions}:{}),
 });
 return NextResponse.json({success:true});
}

/** Remove someone. Their leads, notes and history stay; leads can be handed to someone else. */
export async function DELETE(req:NextRequest,{params}:Ctx){
 const a=await requirePermission(req,'users','manage');if(a.error)return a.error;
 const limited=await rateLimit(a.db,'admin-delete:'+a.user.id,10);if(limited)return limited;
 const {id}=await params;
 if(id===a.user.id)return deny('You cannot remove your own account.',400);
 const target=await loadProfile(a.db,id);if(!target)return deny('User not found.',404);
 const problem=manageProblem(a.profile,target,true);if(problem)return deny(problem);
 const reassignTo=new URL(req.url).searchParams.get('reassignTo');
 let moved=0;
 if(reassignTo){
  if(!UUID.test(reassignTo)||reassignTo===id)return deny('Choose who should take over their leads.',400);
  const to=await loadProfile(a.db,reassignTo);
  if(!to||to.status!=='active'||to.role==='user')return deny('Leads can only go to an active team member.',400);
  const {data,error}=await a.db.from('leads').update({assigned_to:reassignTo}).eq('assigned_to',id).select('id');
  if(error)return deny('Unable to hand over their leads. Nothing was removed.',500);
  moved=data?.length||0;
 }
 await syncSocialAccess(id,false);
 const removed=await a.db.auth.admin.deleteUser(id);
 if(removed.error)return deny(removed.error.message?.includes('Super Admin')?removed.error.message:'Unable to remove this user.',400);
 await audit(a.db,a.user,'user.removed',{id,email:target.email},{role:ROLES[target.role],leads_reassigned:moved,reassigned_to:reassignTo||null});
 return NextResponse.json({success:true,reassigned:moved});
}
