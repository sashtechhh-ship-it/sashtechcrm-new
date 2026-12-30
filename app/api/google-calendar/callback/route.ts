import {can,toProfile,PROFILE_FIELDS} from '@/lib/permissions';
import {NextRequest,NextResponse} from 'next/server';
import {createHash} from 'crypto';
import {serverSupabase} from '@/lib/server-supabase';
import {googleConfig,exchangeGoogleToken,encryptGoogleToken} from '@/lib/google-calendar';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
 const target=new URL('/dashboard/bookings',process.env.GOOGLE_OAUTH_REDIRECT_URI || req.nextUrl.origin);
 const finish=(ok:boolean)=>{target.searchParams.set('google',ok?'connected':'failed');const r=NextResponse.redirect(target);r.cookies.set('google_oauth_state','',{httpOnly:true,maxAge:0,path:'/api/google-calendar'});return r;};
 try{
  const state=req.nextUrl.searchParams.get('state'),code=req.nextUrl.searchParams.get('code');
  if(!state||!code||state!==req.cookies.get('google_oauth_state')?.value)return finish(false);
  const db=serverSupabase();if(!db)return finish(false);
  const {data:states,error}=await db.from('google_oauth_states').delete().eq('state_hash',createHash('sha256').update(state).digest('hex')).gt('expires_at',new Date().toISOString()).select('admin_id');
  if(error||states?.length!==1)return finish(false);
  const {data:profile}=await db.from('profiles').select(PROFILE_FIELDS).eq('id',states[0].admin_id).maybeSingle();if(!can(toProfile(profile),'meetings','manage'))return finish(false);
  const tokens=await exchangeGoogleToken({grant_type:'authorization_code',code,redirect_uri:googleConfig().redirectUri});
  if(!tokens.refresh_token||!tokens.scope?.split(' ').includes('https://www.googleapis.com/auth/calendar.events'))return finish(false);
  const r=await fetch('https://www.googleapis.com/oauth2/v2/userinfo',{headers:{Authorization:'Bearer '+tokens.access_token},signal:AbortSignal.timeout(8000),cache:'no-store'});
  if(!r.ok)return finish(false);const identity=await r.json();if(!identity.email||!identity.verified_email)return finish(false);
  const saved=await db.from('google_calendar_connection').upsert({id:'shared',email:identity.email,encrypted_token:encryptGoogleToken(tokens.refresh_token),updated_at:new Date().toISOString()});
  return finish(!saved.error);
 }catch{console.error('Google OAuth connection failed');return finish(false);}
}
