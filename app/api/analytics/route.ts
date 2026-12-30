import {toProfile,PROFILE_FIELDS} from '@/lib/permissions';
import {hasVerifiedMfa} from '@/lib/mfa-security';
import {analyticsRange,analyticsRequests,analyticsResponse} from '@/lib/ga4-report';
import {NextResponse} from 'next/server';
import {BetaAnalyticsDataClient} from '@google-analytics/data';
import {serverSupabase} from '@/lib/server-supabase';
import {readJson,rateLimit} from '@/lib/api-security';
export async function POST(req:Request){
 const db=serverSupabase();if(!db)return NextResponse.json({error:'Service unavailable'},{status:503});
 const token=req.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
 if(!token)return NextResponse.json({error:'Sign in required'},{status:401});
 const {data:{user},error}=await db.auth.getUser(token);if(error||!user)return NextResponse.json({error:'Invalid session'},{status:401});
 if(!hasVerifiedMfa(token))return NextResponse.json({error:'Complete two-factor authentication first'},{status:403});
 try{
 const {propertyId,startDate,endDate}=await readJson(req,4096);
 let range;try{range=analyticsRange(startDate,endDate);}catch{return NextResponse.json({error:'Select valid start/end dates, up to 366 days.'},{status:400});}
 if(typeof propertyId!=='string'||!/^\d{1,20}$/.test(propertyId))return NextResponse.json({error:'Invalid property'},{status:400});
 const profile=toProfile((await db.from('profiles').select(PROFILE_FIELDS).eq('id',user.id).maybeSingle()).data);
 if(!profile||profile.status!=='active'||(profile.role==='user'&&!profile.is_super_admin))return NextResponse.json({error:'Property access denied'},{status:403});
 const {data:sites}=await db.from('sites').select('id').eq('ga4_property_id',propertyId);
 let allowed=(profile.is_super_admin||profile.permissions.sites==='all')&&!!sites?.length;
 if(!allowed&&sites?.length){const {data:access}=await db.from('user_site_access').select('id').eq('user_id',user.id).in('site_id',sites.map(s=>s.id)).limit(1);allowed=!!access?.length;}
 if(!allowed)return NextResponse.json({error:'Property access denied'},{status:403});
 const limited=await rateLimit(db,'analytics:'+user.id,20);if(limited)return limited;
 const email=process.env.GA4_CLIENT_EMAIL,privateKey=process.env.GA4_PRIVATE_KEY?.replace(/\\n/g,'\n');
 if(!email||!privateKey)return NextResponse.json({error:'GA4 credentials are not configured. Add GA4_CLIENT_EMAIL and GA4_PRIVATE_KEY.'},{status:503});
 const analytics=new BetaAnalyticsDataClient({credentials:{client_email:email,private_key:privateKey}});
 const [daily,totals,organic]=await Promise.all(analyticsRequests(propertyId,range).map(request=>analytics.runReport(request,{timeout:10000}).then(([report])=>report)));
 return NextResponse.json(analyticsResponse(daily,totals,organic,range));
 }catch(error:unknown){
 const code=(error as {code?:number})?.code;
 return NextResponse.json({error:code===7?'Google access denied. Enable Analytics Data API and grant the service account Viewer access to this GA4 property.':code===16?'Google credentials were rejected. Check the service account email and private key.':'Unable to load GA4 reports. Check the property ID, API access and date range.'},{status:code===7?403:502});
}
}
