import {NextRequest,NextResponse} from 'next/server';
import {requirePermission,readJson,rateLimit,audit,UUID} from '@/lib/api-security';
import {deny,loadProfile,manageProblem} from '@/lib/user-admin';
/** Set a new password for a team member (not for yourself: use Change password). */
export async function POST(req:NextRequest){
 const a=await requirePermission(req,'users','manage');if(a.error)return a.error;
 const limited=await rateLimit(a.db,'admin-password:'+a.user.id,10);if(limited)return limited;
 try{
  const {newPassword,userId}=await readJson(req,8192);
  if(typeof newPassword!=='string'||newPassword.length<12||newPassword.length>128||typeof userId!=='string'||!UUID.test(userId))return deny('Choose a user and a password of 12 to 128 characters.',400);
  if(userId===a.user.id)return deny('Use Change password for your own account.',400);
  const target=await loadProfile(a.db,userId);if(!target)return deny('User not found',404);
  const problem=manageProblem(a.profile,target,true);if(problem)return deny(problem);
  const result=await a.db.auth.admin.updateUserById(target.id,{password:newPassword});
  if(result.error)return deny('Unable to update the password',400);
  await audit(a.db,a.user,'user.password_reset',{id:target.id,email:target.email});
  return NextResponse.json({success:true,message:'Password updated.'});
 }catch{return deny('Invalid request',400);}
}
