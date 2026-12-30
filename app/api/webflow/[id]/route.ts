import {readJson,rateLimit} from '@/lib/api-security';
import {NextRequest,NextResponse} from 'next/server';
import {serverSupabase} from '@/lib/server-supabase';
import {decryptWebflowSecret,verifyWebflowSignature,webflowLead} from '@/lib/webflow';
export const runtime='nodejs';
export async function POST(req:NextRequest,{params:routeParams}:{params:Promise<{id:string}>}){
 const params=await routeParams;
 if(!/^[0-9a-f-]{36}$/i.test(params.id))return NextResponse.json({error:'Invalid site'},{status:400});
 const db=serverSupabase();if(!db)return NextResponse.json({error:'Database unavailable'},{status:503});
 try{
  if(Number(req.headers.get('content-length')||0)>65536)return NextResponse.json({error:'Payload too large'},{status:413});
  let body;try{body=await readJson(req,65536);}catch{return NextResponse.json({error:'Invalid or oversized JSON'},{status:400});}
  const {data:config,error}=await db.from('site_webflow_settings').select('webflow_site_id,encrypted_secret').eq('site_id',params.id).maybeSingle();
  if(error)return NextResponse.json({error:'Integration unavailable'},{status:503});
  if(!config)return NextResponse.json({error:'Webflow integration not configured'},{status:404});
  if(!verifyWebflowSignature(decryptWebflowSecret(config.encrypted_secret),req.headers.get('x-webflow-timestamp')||'',req.headers.get('x-webflow-signature')||'',body))return NextResponse.json({error:'Invalid webhook signature'},{status:401});
  const limited=await rateLimit(db,'webflow:'+params.id,120);if(limited)return limited;
  let lead;try{lead=webflowLead(body,config.webflow_site_id);}catch{return NextResponse.json({error:'Invalid form submission or site mismatch'},{status:400});}
  const {error:insertError}=await db.from('leads').insert({site_id:params.id,type:'form',...lead});
  if(insertError&&insertError.code!=='23505')return NextResponse.json({error:'Unable to save lead'},{status:500});
  return NextResponse.json({success:true,duplicate:insertError?.code==='23505'});
 }catch{return NextResponse.json({error:'Webflow integration unavailable'},{status:503});}
}
