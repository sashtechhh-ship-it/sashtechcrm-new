import {can,toProfile,PROFILE_FIELDS} from '@/lib/permissions';
import {hasVerifiedMfa} from '@/lib/mfa-security';
import {rateLimit} from '@/lib/api-security';
import {NextRequest,NextResponse} from 'next/server';
import {randomBytes,createHash} from 'crypto';
import {serverSupabase} from '@/lib/server-supabase';
import {googleConfig} from '@/lib/google-calendar';
export const dynamic='force-dynamic';
async function admin(req:NextRequest){const db=serverSupabase();if(!db)return null;const token=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'');if(!token)return null;const {data:{user}}=await db.auth.getUser(token);if(!user||!hasVerifiedMfa(token))return null;const {data}=await db.from('profiles').select(PROFILE_FIELDS).eq('id',user.id).maybeSingle();return can(toProfile(data),'meetings','manage')?{db,user}:null;}
export async function GET(req:NextRequest){const a=await admin(req);if(!a)return NextResponse.json({error:'Admin access required'},{status:403});try{const {data,error}=await a.db.from('google_calendar_connection').select('email,updated_at').eq('id','shared').maybeSingle();if(error)throw error;let configured=true;try{googleConfig();}catch{configured=false;}return NextResponse.json({connection:data,configured},{headers:{'Cache-Control':'no-store'}});}catch{return NextResponse.json({error:'Run the Google Calendar migration first.'},{status:503});}}
export async function POST(req:NextRequest){const a=await admin(req);if(!a)return NextResponse.json({error:'Admin access required'},{status:403});const limited=await rateLimit(a.db,'google-connect:'+a.user.id,10);if(limited)return limited;try{
 const c=googleConfig();const state=randomBytes(32).toString('hex');
 await a.db.from('google_oauth_states').delete().lt('expires_at',new Date().toISOString());
 const {error}=await a.db.from('google_oauth_states').insert({state_hash:createHash('sha256').update(state).digest('hex'),admin_id:a.user.id,expires_at:new Date(Date.now()+600000).toISOString()});if(error)throw error;
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 url.search=new URLSearchParams({client_id:c.clientId,redirect_uri:c.redirectUri,response_type:'code',scope:'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email',access_type:'offline',prompt:'consent select_account',state}).toString();
 const response=NextResponse.json({url:url.toString()});response.cookies.set('google_oauth_state',state,{httpOnly:true,secure:new URL(c.redirectUri).protocol==='https:',sameSite:'lax',maxAge:600,path:'/api/google-calendar'});return response;
 }catch{return NextResponse.json({error:'Configure Google OAuth environment, encryption key and SQL migration before connecting.'},{status:503});}}
