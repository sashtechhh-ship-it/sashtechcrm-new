import {clientIp} from './client-ip';
import {cleanIp,geoFromIpapi,geoFromIpwhois,isPublicIp,mergeGeo,type GeoResult} from './geo';
import type {serverSupabase} from './server-supabase';

type Db=NonNullable<ReturnType<typeof serverSupabase>>;

/**
 * Looks up where a public IP address is. Set CRM_GEO_LOOKUP=off to never send visitor
 * IPs to a lookup service. IPWHOIS_KEY uses the paid ipwhois.pro plan instead of the free one.
 */
export async function lookupIp(ip:string):Promise<GeoResult|null>{
 if(process.env.CRM_GEO_LOOKUP==='off'||!isPublicIp(ip))return null;
 const get=async(url:string)=>{
  const res=await fetch(url,{signal:AbortSignal.timeout(3500),headers:{accept:'application/json'},cache:'no-store'});
  if(!res.ok)return null;return res.json();
 };
 const key=process.env.IPWHOIS_KEY;
 try{
  const r=geoFromIpwhois(await get(key?`https://ipwhois.pro/${encodeURIComponent(ip)}?key=${encodeURIComponent(key)}`:`https://ipwho.is/${encodeURIComponent(ip)}`));
  if(r)return r;
 }catch{}
 try{return geoFromIpapi(await get(`https://ipapi.co/${encodeURIComponent(ip)}/json/`));}catch{return null;}
}

export type Visitor={ip:string;userAgent:string;known:GeoResult|null};

/** The visitor details a website forwarded with a lead (header, top-level field or form metadata). */
export function forwardedVisitor(req:Request,body:any,data:any):Visitor{
 const v=body&&typeof body.visitor==='object'&&body.visitor?body.visitor:{};
 let ip=[req.headers.get('x-visitor-ip'),body?.visitor_ip,v.ip,data?.ip_address].map(cleanIp).find(Boolean)||'';
 // A form that posts straight from the visitor's browser (it sends Origin and Sec-Fetch-Mode, which a
 // website's server does not) is coming from the visitor, so this request's own address is theirs.
 if(!ip&&req.headers.get('origin')&&req.headers.get('sec-fetch-mode'))ip=clientIp(req.headers);
 const ua=[req.headers.get('x-visitor-user-agent'),body?.visitor_user_agent,v.user_agent,data?.user_agent].find(x=>typeof x==='string'&&x.trim()) as string|undefined;
 const hint={country:v.country??req.headers.get('x-visitor-country'),region:v.region??req.headers.get('x-visitor-region'),city:v.city??req.headers.get('x-visitor-city'),timezone:v.timezone??req.headers.get('x-visitor-timezone')};
 let known:GeoResult|null=null;
 const country=typeof hint.country==='string'?hint.country.trim().toUpperCase():'';
 const city=typeof hint.city==='string'?safeDecode(hint.city):'',region=typeof hint.region==='string'?safeDecode(hint.region):'';
 const timezone=typeof hint.timezone==='string'&&/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(safeDecode(hint.timezone))?safeDecode(hint.timezone):'';
 if(/^[A-Z]{2}$/.test(country)||city||region)known={country:/^[A-Z]{2}$/.test(country)?country:undefined,city:city||undefined,region:region||undefined,geo:{source:'website',...(city?{city}:{}),...(region?{region}:{}),...(timezone?{timezone}:{})}};
 return {ip,userAgent:(ua||'').trim().slice(0,500),known};
}
const safeDecode=(s:string)=>{try{return decodeURIComponent(s).trim().slice(0,100);}catch{return s.trim().slice(0,100);}};

/** Columns to store with a new lead from what is already known (no network call). */
export function visitorColumns(v:Visitor){
 const k=v.known;
 return {
  visitor_ip:v.ip||null,user_agent:v.userAgent||null,
  geo_country:k?.country||null,geo_country_name:k?.country_name||null,geo_region:k?.region||null,geo_city:k?.city||null,
  geo:k?{...k.geo,looked_up_at:new Date().toISOString()}:{},
 };
}

/** Fills in the full location after the lead is saved. Never throws. */
export async function locateLead(db:Db,leadId:string,v:Visitor){
 try{
  if(!v.ip||!isPublicIp(v.ip))return;
  const found=await lookupIp(v.ip);
  const g=mergeGeo(v.known?.geo.source==='vercel'?v.known:null,found,v.known);
  if(!g)return;
  await db.from('leads').update({
   geo_country:g.country||null,geo_country_name:g.country_name||null,geo_region:g.region||null,geo_city:g.city||null,
   geo:{...g.geo,looked_up_at:new Date().toISOString()},
  }).eq('id',leadId);
 }catch{}
}
