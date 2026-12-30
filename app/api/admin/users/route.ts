import {NextRequest,NextResponse} from 'next/server';
import {requirePermission,readJson,rateLimit,audit} from '@/lib/api-security';
import {normalizePermissions,ROLES} from '@/lib/permissions';
import {cleanText,deny,parseAccess} from '@/lib/user-admin';
export const dynamic='force-dynamic';

/** User directory with each person's access, websites and last sign-in. */
export async function GET(req:NextRequest){
 const a=await requirePermission(req,'users','view');if(a.error)return a.error;
 const db=a.db;
 const [profiles,access]=await Promise.all([
  db.from('profiles').select('id,email,full_name,role,status,is_super_admin,permissions,phone,job_title,created_at').order('created_at',{ascending:true}).limit(2000),
  db.from('user_site_access').select('user_id,site_id').limit(20000),
 ]);
 if(profiles.error||access.error)return deny('Unable to load users. Has the Phase 1 database update been run?',503);
 const signIns=new Map<string,string|null>();
 for(let page=1;page<=20;page++){
  const {data,error}=await db.auth.admin.listUsers({page,perPage:1000});
  if(error)break;
  for(const u of data.users)signIns.set(u.id,u.last_sign_in_at||null);
  if(data.users.length<1000)break;
 }
 const users=(profiles.data||[]).map(p=>({
  ...p,is_super_admin:p.is_super_admin===true,permissions:normalizePermissions(p.permissions),
  site_ids:(access.data||[]).filter(x=>x.user_id===p.id).map(x=>x.site_id),
  last_sign_in_at:signIns.get(p.id)??null,
 }));
 return NextResponse.json({users},{headers:{'Cache-Control':'no-store'}});
}

/** Create a team member: sends an invitation email, or sets a starting password. */
export async function POST(req:NextRequest){
 const a=await requirePermission(req,'users','manage');if(a.error)return a.error;
 const limited=await rateLimit(a.db,'admin-create:'+a.user.id,10);if(limited)return limited;
 let body:Record<string,unknown>;try{body=await readJson(req,32768);}catch{return deny('Invalid request',400);}
 const email=cleanText(body.email,254).toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return deny('Enter a valid email address.',400);
 const fullName=cleanText(body.fullName,100);if(!fullName)return deny('Enter their full name.',400);
 const password=typeof body.password==='string'?body.password:'';
 if(password&&(password.length<12||password.length>128))return deny('Passwords must be 12 to 128 characters.',400);
 const access=await parseAccess(a.db,a.profile,body);if('error' in access)return deny(access.error,400);
 const existing=await a.db.from('profiles').select('id').eq('email',email).maybeSingle();
 if(existing.data)return deny('A user with this email already exists. Edit them instead.',409);

 const origin=req.headers.get('origin')||new URL(req.url).origin;
 const created=password
  ?await a.db.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:fullName}})
  :await a.db.auth.admin.inviteUserByEmail(email,{redirectTo:origin+'/reset-password',data:{full_name:fullName}});
 if(created.error||!created.data.user)return deny(password?'Unable to create the account. Check the email and password.':'Unable to send the invitation. Check the email address, or set a starting password instead.',400);
 const id=created.data.user.id;
 const profile=await a.db.from('profiles').upsert({id,email,full_name:fullName,role:access.role,status:'active',permissions:access.permissions,
  phone:cleanText(body.phone,40)||null,job_title:cleanText(body.jobTitle,100)||null},{onConflict:'id'});
 const sites=access.siteIds.length?await a.db.from('user_site_access').insert(access.siteIds.map(site_id=>({user_id:id,site_id}))):null;
 if(profile.error||sites?.error){await a.db.auth.admin.deleteUser(id);return deny('Unable to save their access. Nothing was created.',500);}
 await audit(a.db,a.user,'user.created',{id,email},{role:ROLES[access.role],invited:!password,sites:access.permissions.sites==='all'?'all':access.siteIds.length});
 return NextResponse.json({success:true,user:{id,email},invited:!password});
}
