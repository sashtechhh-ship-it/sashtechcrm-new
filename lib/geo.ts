// Visitor location helpers that run anywhere (browser, server and tests).

export type LeadGeo={
 country_name?:string;region?:string;region_code?:string;city?:string;postal?:string;
 latitude?:number;longitude?:number;timezone?:string;isp?:string;org?:string;asn?:string;connection?:string;
 source?:string;looked_up_at?:string;
};
export type LeadLocation={visitor_ip?:string|null;geo_country?:string|null;geo_country_name?:string|null;geo_region?:string|null;geo_city?:string|null;geo?:LeadGeo|null};

/** Country flag emoji from an ISO 3166-1 alpha-2 code ("US" -> regional indicators). */
export function flagEmoji(code:string|null|undefined):string{
 const c=(code||'').trim().toUpperCase();
 if(!/^[A-Z]{2}$/.test(c))return '';
 return String.fromCodePoint(...Array.from(c).map(ch=>0x1F1E6+ch.charCodeAt(0)-65));
}

/** Short location for tables: "Lahore, PK" style, best available. */
export function locationLabel(l:LeadLocation):string{
 const city=l.geo_city||'',region=l.geo_region||'',country=l.geo_country_name||l.geo_country||'';
 if(city)return city+(country?', '+(l.geo_country||country):'');
 if(region)return region+(country?', '+(l.geo_country||country):'');
 return country;
}

/** Strict IPv4 / IPv6 syntax check (no ports, no zone ids). */
export function ipVersion(ip:string):4|6|0{
 if(/^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(ip))return 4;
 if(ip.length<=45&&/^[0-9a-f:.]+$/i.test(ip)&&ip.includes(':')){
  const v4tail=ip.match(/:(\d+\.\d+\.\d+\.\d+)$/);
  if(v4tail&&ipVersion(v4tail[1])!==4)return 0;
  const head=v4tail?ip.slice(0,-v4tail[1].length)+'0:0':ip;
  const parts=head.split('::');
  if(parts.length>2)return 0;
  const groups=parts.flatMap(p=>p?p.split(':'):[]);
  if(groups.some(g=>!/^[0-9a-f]{1,4}$/i.test(g)))return 0;
  if(parts.length===1?groups.length!==8:groups.length>7)return 0;
  return 6;
 }
 return 0;
}

/** Cleans what a website sent ("1.2.3.4, 10.0.0.1", "[::1]", "1.2.3.4:5678") into one IP, or ''. */
export function cleanIp(raw:unknown):string{
 if(typeof raw!=='string')return '';
 let ip=raw.split(',')[0].trim();
 if(ip.startsWith('[')&&ip.includes(']'))ip=ip.slice(1,ip.indexOf(']'));
 else if(/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip))ip=ip.split(':')[0];
 if(/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip))ip=ip.slice(7);
 return ipVersion(ip)?ip.toLowerCase():'';
}

/** True for addresses on the public internet (the only ones worth locating). */
export function isPublicIp(ip:string):boolean{
 const v=ipVersion(ip);
 if(v===4){
  const [a,b]=ip.split('.').map(Number);
  if(a===0||a===10||a===127||a>=224)return false;
  if(a===100&&b>=64&&b<=127)return false;
  if(a===169&&b===254)return false;
  if(a===172&&b>=16&&b<=31)return false;
  if(a===192&&b===168)return false;
  if(a===192&&b===0)return false;
  if(a===198&&(b===18||b===19))return false;
  return true;
 }
 if(v===6){
  const x=ip.toLowerCase();
  if(x==='::'||x==='::1')return false;
  if(/^f[cd]/.test(x)||/^fe[89ab]/.test(x)||/^ff/.test(x)||x.startsWith('2001:db8'))return false;
  const mapped=x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if(mapped)return isPublicIp(mapped[1]);
  return true;
 }
 return false;
}

const text=(v:unknown,max=100)=>typeof v==='string'&&v.trim()?v.trim().slice(0,max):undefined;
const num=(v:unknown)=>{const n=typeof v==='string'?Number(v):v;return typeof n==='number'&&Number.isFinite(n)?n:undefined;};
const decode=(v:string|null)=>{if(!v)return undefined;try{return text(decodeURIComponent(v));}catch{return text(v);}};

export type GeoResult={country?:string;country_name?:string;region?:string;city?:string;geo:LeadGeo};

/** Location from Vercel's request headers (only meaningful when the visitor's browser called us). */
export function geoFromVercelHeaders(h:{get(name:string):string|null}):GeoResult|null{
 const country=text(h.get('x-vercel-ip-country'),2)?.toUpperCase();
 if(!country||!/^[A-Z]{2}$/.test(country))return null;
 const region=decode(h.get('x-vercel-ip-country-region')),city=decode(h.get('x-vercel-ip-city'));
 const geo:LeadGeo={source:'vercel',region_code:region,city,latitude:num(h.get('x-vercel-ip-latitude')),longitude:num(h.get('x-vercel-ip-longitude')),
  timezone:text(h.get('x-vercel-ip-timezone')),postal:text(h.get('x-vercel-ip-postal-code'),20)};
 return {country,region,city,geo:prune(geo)};
}

/** Location a website already knew and sent along with the lead (optional). */
export function geoFromHints(v:any):GeoResult|null{
 if(!v||typeof v!=='object')return null;
 const country=text(v.country,2)?.toUpperCase();
 const city=text(v.city),region=text(v.region);
 if(!(country&&/^[A-Z]{2}$/.test(country))&&!city&&!region)return null;
 return {country:country&&/^[A-Z]{2}$/.test(country)?country:undefined,region,city,geo:prune({source:'website',city,region:region,timezone:text(v.timezone),latitude:num(v.latitude),longitude:num(v.longitude)})};
}

/** Normalises an ipwho.is answer. */
export function geoFromIpwhois(j:any):GeoResult|null{
 if(!j||j.success===false)return null;
 const country=text(j.country_code,2)?.toUpperCase();
 if(!country||!/^[A-Z]{2}$/.test(country))return null;
 const c=j.connection||{};
 return {country,country_name:text(j.country),region:text(j.region),city:text(j.city),geo:prune({
  source:'ipwho.is',country_name:text(j.country),region:text(j.region),region_code:text(j.region_code,10),city:text(j.city),postal:text(j.postal,20),
  latitude:num(j.latitude),longitude:num(j.longitude),timezone:text(j.timezone?.id),isp:text(c.isp,120),org:text(c.org,120),
  asn:c.asn?String(c.asn).slice(0,20):undefined,connection:text(c.type,30)})};
}

/** Normalises an ipapi.co answer. */
export function geoFromIpapi(j:any):GeoResult|null{
 if(!j||j.error)return null;
 const country=text(j.country_code,2)?.toUpperCase();
 if(!country||!/^[A-Z]{2}$/.test(country))return null;
 return {country,country_name:text(j.country_name),region:text(j.region),city:text(j.city),geo:prune({
  source:'ipapi.co',country_name:text(j.country_name),region:text(j.region),region_code:text(j.region_code,10),city:text(j.city),postal:text(j.postal,20),
  latitude:num(j.latitude),longitude:num(j.longitude),timezone:text(j.timezone),org:text(j.org,120),asn:text(j.asn,20)})};
}

function prune<T extends Record<string,any>>(o:T):T{
 const out:any={};for(const [k,v] of Object.entries(o))if(v!==undefined&&v!==null&&v!=='')out[k]=v;return out;
}

/** Merges results, earlier ones winning field by field. */
export function mergeGeo(...rs:(GeoResult|null|undefined)[]):GeoResult|null{
 const list=rs.filter(Boolean) as GeoResult[];
 if(!list.length)return null;
 const pick=<K extends keyof GeoResult>(k:K)=>list.find(r=>r[k])?.[k];
 const geo:LeadGeo={};
 for(const r of list.slice().reverse())Object.assign(geo,r.geo);
 geo.source=list.map(r=>r.geo.source).filter(Boolean).filter((s,i,a)=>a.indexOf(s)===i).join(', ')||undefined;
 return {country:pick('country') as string|undefined,country_name:pick('country_name') as string|undefined,region:pick('region') as string|undefined,city:pick('city') as string|undefined,geo:prune(geo)};
}
