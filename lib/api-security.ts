import {hasVerifiedMfa} from './mfa-security';
import {NextResponse} from 'next/server';
import {serverSupabase} from './server-supabase';
import {createHash} from 'crypto';
import {can,normalizePermissions,type Action,type ModuleKey,type Profile} from './permissions';
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Db=NonNullable<ReturnType<typeof serverSupabase>>;
type Staff={db:Db;user:{id:string;email?:string};profile:Profile;error?:undefined}|{error:NextResponse;db?:undefined;user?:undefined;profile?:undefined};

/** Signed-in, two-factor verified, active team member. Every check is repeated on each request. */
export async function requireStaff(req:Request):Promise<Staff>{
 const db=serverSupabase();if(!db)return {error:NextResponse.json({error:'Service unavailable'},{status:503})};
 const token=req.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token)return {error:NextResponse.json({error:'Sign in required'},{status:401})};
 const {data:{user},error}=await db.auth.getUser(token);
 if(error||!user)return {error:NextResponse.json({error:'Invalid session'},{status:401})};
 if(!hasVerifiedMfa(token))return {error:NextResponse.json({error:'Complete two-factor authentication first'},{status:403})};
 const {data,error:roleError}=await db.from('profiles').select('id,email,full_name,role,status,is_super_admin,permissions').eq('id',user.id).maybeSingle();
 if(roleError){
  console.error('CRM profile lookup failed',{code:roleError.code,message:roleError.message});
  return {error:NextResponse.json({error:'Unable to verify your CRM profile. Check that SUPABASE_SERVICE_ROLE_KEY belongs to the same Supabase project as NEXT_PUBLIC_SUPABASE_URL and that Phase 1 is applied.'},{status:503})};
 }
 if(!data)return {error:NextResponse.json({error:'No CRM profile was found for this login. Ask the Super Admin to add or restore your account.'},{status:403})};
 const profile={...data,is_super_admin:data.is_super_admin===true,status:data.status==='suspended'?'suspended':'active',permissions:normalizePermissions(data.permissions)} as Profile;
 if(profile.status!=='active'||(profile.role==='user'&&!profile.is_super_admin))return {error:NextResponse.json({error:'Your access has been removed. Contact the Super Admin.'},{status:403})};
 return {db,user,profile};
}

/** Staff member allowed to do `action` in `module`. */
export async function requirePermission(req:Request,module:ModuleKey,action:Action){
 const a=await requireStaff(req);if(a.error)return a;
 if(!can(a.profile,module,action))return {error:NextResponse.json({error:'You do not have permission for this.'},{status:403})};
 return a;
}

/** Super Admin or an active Admin. */
export async function requireAdmin(req:Request){
 const a=await requireStaff(req);if(a.error)return a;
 if(!a.profile.is_super_admin&&a.profile.role!=='admin')return {error:NextResponse.json({error:'Admin access required'},{status:403})};
 return a;
}

/** Websites the staff member can see data for ('all' or a list of ids). */
export async function siteScope(db:Db,profile:Profile):Promise<'all'|string[]>{
 if(profile.is_super_admin||profile.permissions.sites==='all')return 'all';
 const {data,error}=await db.from('user_site_access').select('site_id').eq('user_id',profile.id);
 if(error)throw new Error('Unable to load website access');
 return (data||[]).map(r=>r.site_id as string);
}

export async function audit(db:Db,actor:{id:string;email?:string},action:string,target:{id?:string|null;email?:string|null},detail:Record<string,unknown>={}){
 await db.from('crm_audit_log').insert({actor_id:actor.id,actor_email:actor.email||'',action,target_id:target.id||null,target_email:target.email||'',detail});
}

export async function readJson(req:Request,limit=32768){
 const reader=req.body?.getReader();if(!reader)throw new Error('Invalid JSON');
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new Error('Payload too large');}chunks.push(value);}}finally{reader.releaseLock();}
 const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 if(!body||typeof body!=='object'||Array.isArray(body))throw new Error('Invalid JSON');
 return body;
}
export async function rateLimit(db:Db,key:string,limit:number){
 const {data,error}=await db.rpc('consume_api_rate_limit',{p_key:createHash('sha256').update(key).digest('hex'),p_limit:limit});
 if(error)return NextResponse.json({error:'Security controls unavailable'},{status:503});
 return data===true?null:NextResponse.json({error:'Too many requests. Please try again later.'},{status:429,headers:{'Retry-After':'60'}});
}
