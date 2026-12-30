import {NextRequest,NextResponse} from 'next/server';
import {requirePermission,readJson,rateLimit,UUID} from '@/lib/api-security';
import {validMeetingLink} from '@/lib/meeting-link';
import {meetingLinkEmail} from '@/lib/email-template';
import {siteEmailConfig,siteMailTransport} from '@/lib/site-email';
import {formatSlot} from '@/lib/booking';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 const a=await requirePermission(req,'meetings','manage');if(a.error)return a.error;
 const {id}=await params;if(!UUID.test(id))return NextResponse.json({error:'Invalid lead'},{status:400});
 const {data,error}=await a.db!.from('booking_requests').select('meet_url,manual_link_status').eq('lead_id',id).maybeSingle();
 if(error)return NextResponse.json({error:'Run the manual meeting-link migration first.'},{status:503});
 if(!data)return NextResponse.json({error:'Only embedded booking leads support meeting emails.'},{status:404});
 return NextResponse.json({meetUrl:data.meet_url,status:data.manual_link_status});
}
export async function POST(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 const a=await requirePermission(req,'meetings','manage');if(a.error)return a.error;
 const {id}=await params;if(!UUID.test(id))return NextResponse.json({error:'Invalid lead'},{status:400});
 const limited=await rateLimit(a.db!,'meeting-link:'+a.user!.id,10);if(limited)return limited;
 let bookingId:string|undefined;
 try{
  const body=await readJson(req,4096),url=validMeetingLink(body.meetingLink);
  if(!url)return NextResponse.json({error:'Enter a valid HTTPS meeting link.'},{status:400});
  const {data:booking,error}=await a.db!.from('booking_requests').select('*').eq('lead_id',id).maybeSingle();
  if(error)return NextResponse.json({error:'Run the manual meeting-link migration first.'},{status:503});
  if(!booking)return NextResponse.json({error:'Only embedded booking leads support meeting emails.'},{status:404});
  const {data:page}=await a.db!.from('booking_pages').select('site_id,title,time_zone').eq('id',booking.page_id).single();
  const {data:lead}=await a.db!.from('leads').select('site_id,data').eq('id',id).single();
  if(!page||!lead||page.site_id!==lead.site_id)return NextResponse.json({error:'Booking website mismatch'},{status:409});
  if(booking.meet_url===url&&booking.manual_link_status==='sent')return NextResponse.json({success:true,alreadySent:true});
  const config=await siteEmailConfig(page.site_id);
  if(typeof booking.email!=='string'||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(booking.email))return NextResponse.json({error:'Booking customer email is invalid'},{status:400});
  const now=new Date().toISOString(),expiry=new Date(Date.now()-300000).toISOString();
  const {data:locked,error:lockError}=await a.db!.from('booking_requests').update({manual_link_status:'sending',manual_link_locked_at:now}).eq('id',booking.id).or('manual_link_locked_at.is.null,manual_link_locked_at.lt.'+expiry).select('*').maybeSingle();
  if(lockError)throw lockError;
  if(!locked)return NextResponse.json({error:'This booking email is already being sent. Please wait.'},{status:409});
  bookingId=booking.id;
  const same=locked.meet_url===url;
  let customerSent=same?locked.manual_link_customer_sent_at:null,adminSent=same?locked.manual_link_admin_sent_at:null;
  const saved=await a.db!.from('booking_requests').update({meet_url:url,calendar_status:'manual',manual_link_customer_sent_at:customerSent,manual_link_admin_sent_at:adminSent}).eq('id',booking.id);
  if(saved.error)throw saved.error;
  const fields=lead.data?.fields||{};
  const leadSaved=await a.db!.from('leads').update({data:{...lead.data,booking_request_id:booking.id,fields:{...fields,meetingLink:url}}}).eq('id',id);
  if(leadSaved.error)throw leadSaved.error;
  let zone=typeof fields.timeZone==='string'?fields.timeZone:'UTC';
  try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{zone='UTC';}
  const appointment=formatSlot(booking.starts_at,zone)+' ('+zone+')';
  const brand={name:config.senderName||page.title,logoUrl:config.logoUrl,logoData:config.logoData,primaryColor:config.primaryColor,footerColor:config.footerColor};
  const name=typeof fields.name==='string'?fields.name:'Guest';
  const mail=siteMailTransport(config);
  const send=async(admin:boolean)=>{
   if(admin?adminSent:customerSent)return;
   await mail.sendMail({from:{name:config.senderName,address:config.user},to:admin?config.recipient:booking.email,subject:'Meeting confirmed: '+page.title,text:['Meeting confirmed: '+page.title,'Name: '+name,'Scheduled time: '+appointment,'Join meeting: '+url].join('\n'),html:meetingLinkEmail({brand,meeting:page.title,name,email:booking.email,appointment,meetingLink:url,admin})});
   const at=new Date().toISOString();
   const result=await a.db!.from('booking_requests').update(admin?{manual_link_admin_sent_at:at}:{manual_link_customer_sent_at:at}).eq('id',booking.id);
   if(result.error)throw result.error;
   if(admin)adminSent=at;else customerSent=at;
  };
  await Promise.allSettled([send(false),send(true)]);
  const status=customerSent&&adminSent?'sent':customerSent||adminSent?'partial':'failed';
  const finished=await a.db!.from('booking_requests').update({manual_link_status:status,manual_link_locked_at:null}).eq('id',booking.id);
  if(finished.error)throw finished.error;
  bookingId=undefined;
  if(status!=='sent')return NextResponse.json({error:status==='partial'?'One email was sent. Send again to retry the remaining recipient.':'Unable to deliver emails. Check this website SMTP settings and try again.'},{status:502});
  return NextResponse.json({success:true});
 }catch{
  if(bookingId)await a.db!.from('booking_requests').update({manual_link_status:'failed',manual_link_locked_at:null}).eq('id',bookingId);
  return NextResponse.json({error:'Unable to send meeting link. Check the website SMTP settings.'},{status:503});
 }
}
