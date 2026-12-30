import {can,toProfile,PROFILE_FIELDS} from '@/lib/permissions';
import {hasVerifiedMfa} from '@/lib/mfa-security';
import {smtpFailure,type SmtpStage} from '@/lib/smtp-errors';
import {emailLogoAttachment} from '@/lib/email-logo';
import {readJson,rateLimit} from '@/lib/api-security';
import { emailLayout } from '@/lib/email-template';
import { NextRequest,NextResponse } from 'next/server';
import { serverSupabase } from '@/lib/server-supabase';
import { decryptEmailConfig,encryptEmailConfig,SiteEmailConfig,siteMailTransport } from '@/lib/site-email';
export const dynamic='force-dynamic';
async function authorize(req:NextRequest,id:string){
 const db=serverSupabase();if(!db)return {error:NextResponse.json({error:'Database unavailable'},{status:503})};
 const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'');
 if(!token)return {error:NextResponse.json({error:'Sign in required'},{status:401})};
 const {data:{user}}=await db.auth.getUser(token);
 if(!user)return {error:NextResponse.json({error:'Sign in required'},{status:401})};
 if(!hasVerifiedMfa(token))return {error:NextResponse.json({error:'Complete two-factor authentication first'},{status:403})};
 const {data:profile}=await db.from('profiles').select(PROFILE_FIELDS).eq('id',user.id).maybeSingle();
 if(!can(toProfile(profile),'websites','manage'))return {error:NextResponse.json({error:'You do not have permission to manage websites.'},{status:403})};
 if(!/^[0-9a-f-]{36}$/i.test(id))return {error:NextResponse.json({error:'Invalid site'},{status:400})};
 const {data:site}=await db.from('sites').select('id').eq('id',id).maybeSingle();
 if(!site)return {error:NextResponse.json({error:'Site not found'},{status:404})};
 return {db};
}
export async function GET(req:NextRequest,{params:routeParams}:{params:Promise<{id:string}>}){
 const params=await routeParams;
 const auth=await authorize(req,params.id);if(auth.error)return auth.error;
 try{
  const {data,error}=await auth.db!.from('site_email_settings').select('encrypted_config').eq('site_id',params.id).maybeSingle();
  if(error)throw error;
  if(!data)return NextResponse.json({config:null},{headers:{'Cache-Control':'no-store'}});
  const {password,...config}=decryptEmailConfig(data.encrypted_config);
  return NextResponse.json({config:{...config,passwordConfigured:!!password}},{headers:{'Cache-Control':'no-store'}});
 }catch{return NextResponse.json({error:'Email settings unavailable. Check migration and encryption key.'},{status:503});}
}
export async function POST(req:NextRequest,{params:routeParams}:{params:Promise<{id:string}>}){
 const params=await routeParams;
 const auth=await authorize(req,params.id);if(auth.error)return auth.error;
 const limited=await rateLimit(auth.db!,'settings:'+params.id,10);if(limited)return limited;
 let stage:SmtpStage='request';
 try{
  const body=await readJson(req,300000);
  if(body.action==='test'){
   stage='storage';
   const {data,error}=await auth.db!.from('site_email_settings').select('encrypted_config').eq('site_id',params.id).maybeSingle();
   if(error)throw error;
   if(!data)return NextResponse.json({error:'Save email settings first.'},{status:400});
   stage='decryption';
   const config=decryptEmailConfig(data.encrypted_config);
   stage='delivery';
   await siteMailTransport(config).sendMail({from:{name:config.senderName,address:config.user},to:config.recipient,subject:'CRM website email test',text:'Your website SMTP integration is working.',html:emailLayout({brand:{name:config.senderName||'Your website',primaryColor:config.primaryColor,footerColor:config.footerColor,logoUrl:config.logoUrl,logoData:config.logoData},preheader:'Email integration test',eyebrow:'Email Connected',title:'Your email integration is working',content:'<p>This is a preview of your website’s booking email theme.</p>'})});
   return NextResponse.json({success:true});
  }
  const email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if(typeof body.host!=='string'||body.host.length>253||!/^[a-z0-9.-]+$/i.test(body.host)||!body.host||![465,587].includes(Number(body.port))||typeof body.user!=='string'||!email.test(body.user)||body.user.length>254||typeof body.recipient!=='string'||!email.test(body.recipient)||body.recipient.length>254||typeof body.senderName!=='string'||body.senderName.length>120||/[\r\n]/.test(body.senderName)||typeof body.password!=='string'||body.password.length>2000)
   return NextResponse.json({error:'Enter a valid SMTP host, port (465 or 587), sender and receiving email.'},{status:400});
  if((body.primaryColor!==undefined&&!/^#[0-9a-f]{6}$/i.test(body.primaryColor))||(body.footerColor!==undefined&&!/^#[0-9a-f]{6}$/i.test(body.footerColor))||(body.logoUrl!==undefined&&(typeof body.logoUrl!=='string'||body.logoUrl.length>2000||(body.logoUrl&&!/^https:\/\//i.test(body.logoUrl)))))
   return NextResponse.json({error:'Choose valid hex colors and an HTTPS logo URL.'},{status:400});
  if(body.logoData!==undefined&&(typeof body.logoData!=='string'||(body.logoData&&!emailLogoAttachment(body.logoData))))return NextResponse.json({error:'Upload a valid PNG or JPG logo up to 200 KB.'},{status:400});
  let password=body.password;
  if(!password){
   stage='storage';
   const {data,error}=await auth.db!.from('site_email_settings').select('encrypted_config').eq('site_id',params.id).maybeSingle();
   if(error)throw error;
   stage='decryption';
   if(data)password=decryptEmailConfig(data.encrypted_config).password;
  }
  if(!password)return NextResponse.json({error:'SMTP password required.'},{status:400});
  const config:SiteEmailConfig={host:body.host.trim(),port:Number(body.port),user:body.user.trim(),recipient:body.recipient.trim(),senderName:body.senderName.trim(),password,primaryColor:body.primaryColor||'#7C3AED',footerColor:body.footerColor||'#0A0A0A',logoUrl:body.logoUrl||'',logoData:body.logoData||''};
  stage='encryption';
  const encrypted=encryptEmailConfig(config);
  stage='storage';
  const {error}=await auth.db!.from('site_email_settings').upsert({site_id:params.id,encrypted_config:encrypted,updated_at:new Date().toISOString()});
  if(error)throw error;
  return NextResponse.json({success:true});
 }catch(error){const failure=smtpFailure(error,stage);return NextResponse.json({error:failure.error},{status:failure.status});}
}
