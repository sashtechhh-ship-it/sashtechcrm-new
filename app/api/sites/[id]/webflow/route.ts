import {can,toProfile,PROFILE_FIELDS} from '@/lib/permissions';
import {hasVerifiedMfa} from '@/lib/mfa-security';
import {readJson,rateLimit} from '@/lib/api-security';
import {NextRequest,NextResponse} from 'next/server';
import {serverSupabase} from '@/lib/server-supabase';
import {encryptWebflowSecret} from '@/lib/webflow';
export const dynamic='force-dynamic';
async function authorize(req:NextRequest,id:string){
 const db=serverSupabase();if(!db)return {error:NextResponse.json({error:'Database unavailable'},{status:503})};
 const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'');
 if(!token)return {error:NextResponse.json({error:'Sign in required'},{status:401})};
 const {data:{user}}=await db.auth.getUser(token);
 if(!user)return {error:NextResponse.json({error:'Invalid session'},{status:401})};
 if(!hasVerifiedMfa(token))return {error:NextResponse.json({error:'Complete two-factor authentication first'},{status:403})};
 const {data:p}=await db.from('profiles').select(PROFILE_FIELDS).eq('id',user.id).maybeSingle();
 if(!can(toProfile(p),'websites','manage'))return {error:NextResponse.json({error:'You do not have permission to manage websites.'},{status:403})};
 if(!/^[0-9a-f-]{36}$/i.test(id))return {error:NextResponse.json({error:'Invalid site'},{status:400})};
 const {data:site}=await db.from('sites').select('id').eq('id',id).maybeSingle();
 if(!site)return {error:NextResponse.json({error:'Site not found'},{status:404})};
 return {db};
}
export async function GET(req:NextRequest,{params:routeParams}:{params:Promise<{id:string}>}){
 const params=await routeParams;
 const auth=await authorize(req,params.id);if(auth.error)return auth.error;
 const {data,error}=await auth.db!.from('site_webflow_settings').select('webflow_site_id').eq('site_id',params.id).maybeSingle();
 if(error)return NextResponse.json({error:'Run the Webflow database migration first.'},{status:503});
 return NextResponse.json({config:data?{webflowSiteId:data.webflow_site_id,secretConfigured:true}:null},{headers:{'Cache-Control':'no-store'}});
}
export async function POST(req:NextRequest,{params:routeParams}:{params:Promise<{id:string}>}){
 const params=await routeParams;
 const auth=await authorize(req,params.id);if(auth.error)return auth.error;
 const limited=await rateLimit(auth.db!,'settings:'+params.id,10);if(limited)return limited;
 try{
  if(Number(req.headers.get('content-length')||0)>8192)return NextResponse.json({error:'Payload too large'},{status:413});
  const b=await readJson(req,8192);
  if(typeof b.webflowSiteId!=='string'||!/^[a-f0-9]{24}$/.test(b.webflowSiteId)||typeof b.secret!=='string'||b.secret.length>2000)return NextResponse.json({error:'Enter a valid Webflow Site ID and webhook signing secret.'},{status:400});
  const {data:old,error:loadError}=await auth.db!.from('site_webflow_settings').select('webflow_site_id,encrypted_secret').eq('site_id',params.id).maybeSingle();
  if(loadError)throw loadError;
  if(!b.secret&&(!old||old.webflow_site_id!==b.webflowSiteId))return NextResponse.json({error:'Webhook signing secret required for this site.'},{status:400});
  const {error}=await auth.db!.from('site_webflow_settings').upsert({site_id:params.id,webflow_site_id:b.webflowSiteId,encrypted_secret:b.secret?encryptWebflowSecret(b.secret):old!.encrypted_secret,updated_at:new Date().toISOString()});
  if(error)throw error;
  return NextResponse.json({success:true});
 }catch{return NextResponse.json({error:'Unable to save. Check Webflow migration and SMTP_ENCRYPTION_KEY.'},{status:503});}
}
