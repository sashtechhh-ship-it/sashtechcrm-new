import {validPageUrl} from '@/lib/page-url';
import {readJson,rateLimit} from '@/lib/api-security';

import { bookingEmail } from '@/lib/email-template';
import { NextRequest, NextResponse, after } from 'next/server';
import {geoFromVercelHeaders} from '@/lib/geo';
import {locateLead,visitorColumns,type Visitor} from '@/lib/visitor';
import {clientIp} from '@/lib/client-ip';
import { serverSupabase } from '@/lib/server-supabase';
import { formatSlot, weekdaySlots } from '@/lib/booking';
import { siteEmailConfig, siteMailTransport } from '@/lib/site-email';
export const dynamic = 'force-dynamic';
const validId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
export async function GET(_req: NextRequest, { params: routeParams }: {params:Promise<{id:string}>}) {
 const params=await routeParams;
 if(!validId(params.id)) return NextResponse.json({error:'Booking page not found'},{status:404});
 const db=serverSupabase();
 if(!db) return NextResponse.json({error:'Booking service unavailable'},{status:503});
 const {data:page,error}=await db.from('booking_pages').select('id,title,description,logo_url,shadow_color,layout_style,duration_minutes,time_zone,show_timezone,slots').eq('id',params.id).eq('published',true).maybeSingle();
 if(error) return NextResponse.json({error:'Booking service unavailable'},{status:503});
 if(!page) return NextResponse.json({error:'Booking page not found'},{status:404});
 const {data:booked,error:slotError}=await db.from('booking_requests').select('starts_at').eq('page_id',params.id);
 if(slotError) return NextResponse.json({error:'Availability unavailable'},{status:503});
 const reserved=new Set((booked||[]).map(b=>new Date(b.starts_at).getTime()));
 page.slots=weekdaySlots(page.time_zone,page.duration_minutes);
 const bookedSlots=page.slots.filter((s:string)=>reserved.has(Date.parse(s)));
 return NextResponse.json({page,bookedSlots},{headers:{'Cache-Control':'no-store'}});
}
export async function POST(req: NextRequest,{params:routeParams}:{params:Promise<{id:string}>}) {
 const params=await routeParams;
 try {
  if(!validId(params.id)) return NextResponse.json({error:'Booking page not found'},{status:404});
  if(Number(req.headers.get('content-length')||0)>8192) return NextResponse.json({error:'Request too large'},{status:413});
  const body=await readJson(req,8192);
  const name=typeof body.name==='string'?body.name.trim():'';
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
  const notes=typeof body.notes==='string'?body.notes.trim():'';
  if(!name||name.length>120||email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||notes.length>2000||typeof body.startsAt!=='string'||!Number.isFinite(Date.parse(body.startsAt)))
   return NextResponse.json({error:'Please check your details.'},{status:400});
  if(body.website) return NextResponse.json({error:'Invalid request'},{status:400});
  const db=serverSupabase();
  if(!db) return NextResponse.json({error:'Booking service unavailable'},{status:503});
  const limited=await rateLimit(db,'booking:'+params.id,20);if(limited)return limited;
  const {data:page}=await db.from('booking_pages').select('title,time_zone,show_timezone,site_id,duration_minutes').eq('id',params.id).eq('published',true).maybeSingle();
  if(!page) return NextResponse.json({error:'Booking page unavailable'},{status:404});
  const timeZone=page.show_timezone&&typeof body.timeZone==='string'?body.timeZone:'UTC';
  try { new Intl.DateTimeFormat('en',{timeZone}); } catch { return NextResponse.json({error:'Invalid timezone'},{status:400}); }
  const {data:bookingId,error}=await db.rpc('submit_booking',{p_page_id:params.id,p_starts_at:body.startsAt,p_name:name,p_email:email,p_notes:notes,p_time_zone:timeZone});
  if(error) return NextResponse.json({error:error.message.includes('Too many')?'Please try again later.':'That slot is no longer available. Please select another time.'},{status:409});
  let emailSent=false;
  // Mark only CRM iframe bookings for the manual link workflow.
  const {data:request}=await db.from('booking_requests').select('lead_id').eq('id',bookingId).single();
  if(request){
   const {data:lead}=await db.from('leads').select('data').eq('id',request.lead_id).single();
   // The booking form posts straight from the visitor's browser, so this request's address is theirs.
   const visitor:Visitor={ip:clientIp(req.headers),userAgent:(req.headers.get('user-agent')||'').slice(0,500),known:geoFromVercelHeaders(req.headers)};
   if(lead)await db.from('leads').update({...visitorColumns(visitor),data:{...lead.data,booking_request_id:bookingId,...(validPageUrl(body.pageUrl)?{url:validPageUrl(body.pageUrl)}:{})}}).eq('id',request.lead_id);
   if(visitor.ip)after(()=>locateLead(db,request.lead_id,visitor));
  }
  try {
   const config=await siteEmailConfig(page.site_id);
   const mail=siteMailTransport(config);
   const appointment=formatSlot(body.startsAt,timeZone)+' ('+timeZone+')';
   const brand={name:config.senderName||page.title,logoUrl:config.logoUrl,logoData:config.logoData,primaryColor:config.primaryColor,footerColor:config.footerColor};
   const emailDetails={brand,meeting:page.title,name,email,appointment,notes};
   await Promise.all([
    mail.sendMail({from:{name:config.senderName,address:config.user},to:config.recipient,replyTo:email,subject:'New booking confirmed: '+page.title,text:['A new embedded meeting booking is confirmed.','Meeting: '+page.title,'Name: '+name,'Email: '+email,'Scheduled time: '+appointment,'Notes: '+notes,'Add the meeting link to this booking lead in CRM and send it to the customer.'].join('\n'),html:bookingEmail({...emailDetails,admin:true})}),
    mail.sendMail({from:{name:config.senderName,address:config.user},to:email,subject:'Your booking is confirmed: '+page.title,text:['Hi '+name+',','Your booking for '+page.title+' is confirmed.',appointment,'We will email your meeting link shortly.'].join('\n'),html:bookingEmail({...emailDetails,admin:false})})
   ]);
   emailSent=true;
  } catch { console.error('Booking saved, confirmation email delivery failed:',bookingId); }
  await db.from('booking_requests').update({email_status:emailSent?'sent':'failed',calendar_status:'manual'}).eq('id',bookingId);
  return NextResponse.json({success:true,emailSent},{status:201});
 } catch { return NextResponse.json({error:'Unable to submit. Please try again.'},{status:400}); }
}
