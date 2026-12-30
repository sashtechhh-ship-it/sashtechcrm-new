import {createCipheriv,createDecipheriv,randomBytes} from 'crypto';
import {serverSupabase} from './server-supabase';
function key(){const k=process.env.SMTP_ENCRYPTION_KEY;if(!k||!/^[a-f0-9]{64}$/i.test(k))throw Error('Encryption key missing');return Buffer.from(k,'hex');}
export function encryptGoogleToken(token:string){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(),iv);const data=Buffer.concat([c.update(token,'utf8'),c.final()]);return [iv.toString('hex'),c.getAuthTag().toString('hex'),data.toString('hex')].join('.');}
function decryptToken(value:string){const [iv,tag,data]=value.split('.');const c=createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'hex'));c.setAuthTag(Buffer.from(tag,'hex'));return Buffer.concat([c.update(Buffer.from(data,'hex')),c.final()]).toString('utf8');}
export function googleConfig(){const {GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET,GOOGLE_OAUTH_REDIRECT_URI}=process.env;if(!GOOGLE_CLIENT_ID||!GOOGLE_CLIENT_SECRET||!GOOGLE_OAUTH_REDIRECT_URI)throw Error('Google OAuth environment is not configured');return {clientId:GOOGLE_CLIENT_ID,clientSecret:GOOGLE_CLIENT_SECRET,redirectUri:GOOGLE_OAUTH_REDIRECT_URI};}
export async function exchangeGoogleToken(params:Record<string,string>){const c=googleConfig();const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,...params}),signal:AbortSignal.timeout(10000),cache:'no-store'});if(!r.ok)throw Error('Google authorization failed; reconnect the account');return r.json();}
export async function sharedAccessToken(){const db=serverSupabase();if(!db)throw Error('Database unavailable');const {data,error}=await db.from('google_calendar_connection').select('encrypted_token').eq('id','shared').maybeSingle();if(error||!data)throw Error('Google Calendar not connected');const result=await exchangeGoogleToken({grant_type:'refresh_token',refresh_token:decryptToken(data.encrypted_token)});return result.access_token as string;}
export function googleEventPayload(input:{bookingId:string;title:string;name:string;email:string;businessEmail:string;startsAt:string;duration:number;notes:string}){
 return {id:input.bookingId.replace(/-/g,''),summary:input.title,
 description:'Meeting with '+input.name+'\n'+input.notes,
 start:{dateTime:new Date(input.startsAt).toISOString()},end:{dateTime:new Date(Date.parse(input.startsAt)+input.duration*60000).toISOString()},
 attendees:Array.from(new Set([input.email.toLowerCase(),input.businessEmail.toLowerCase()])).map(email=>({email})),
 conferenceData:{createRequest:{requestId:input.bookingId,conferenceSolutionKey:{type:'hangoutsMeet'}}},
 guestsCanModify:false,guestsCanInviteOthers:false};
}
export async function createGoogleMeeting(input:Parameters<typeof googleEventPayload>[0]){
 const token=await sharedAccessToken();const base='https://www.googleapis.com/calendar/v3/calendars/primary/events';
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let r=await fetch(base+'?conferenceDataVersion=1&sendUpdates=all',{method:'POST',headers,body:JSON.stringify(googleEventPayload(input)),signal:AbortSignal.timeout(12000),cache:'no-store'});
 if(r.status===409)r=await fetch(base+'/'+input.bookingId.replace(/-/g,''),{headers,signal:AbortSignal.timeout(10000),cache:'no-store'});
 if(!r.ok)throw Error('Google Calendar event creation failed');
 let event=await r.json();
 for(let i=0;i<3&&!event.hangoutLink;i++){
  if(event.conferenceData?.createRequest?.status?.statusCode==='failure')break;
  await new Promise(resolve=>setTimeout(resolve,500));
  const poll=await fetch(base+'/'+event.id,{headers,signal:AbortSignal.timeout(8000),cache:'no-store'});
  if(!poll.ok)break;event=await poll.json();
 }
 const meetUrl=event.hangoutLink||event.conferenceData?.entryPoints?.find((p:{entryPointType:string})=>p.entryPointType==='video')?.uri;
 return {eventId:event.id as string,meetUrl:typeof meetUrl==='string'&&/^https:\/\/meet\.google\.com\//.test(meetUrl)?meetUrl:null};
}
