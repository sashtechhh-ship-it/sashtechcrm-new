'use client';
import {supabase} from './supabase';
import {csvCell} from './csv';
import {type LeadStatus} from './permissions';
import {leadPageUrl} from './page-url';
import {locationLabel,type LeadGeo} from './geo';

export type LeadRow={
 id:string;site_id:string;type:'form'|'call';source:string|null;data:Record<string,any>;created_at:string;
 status:LeadStatus;assigned_to:string|null;priority:'low'|'normal'|'high';tags:string[];
 contact_name:string|null;contact_email:string|null;contact_phone:string|null;updated_at:string|null;status_changed_at:string|null;lost_reason?:string|null;
 is_spam:boolean;spam_at:string|null;spam_by:string|null;
 visitor_ip:string|null;user_agent:string|null;geo_country:string|null;geo_country_name:string|null;geo_region:string|null;geo_city:string|null;geo:LeadGeo|null;
};
export const LEAD_FIELDS='id,site_id,type,source,data,created_at,status,assigned_to,priority,tags,contact_name,contact_email,contact_phone,updated_at,status_changed_at,lost_reason,is_spam,spam_at,spam_by,visitor_ip,user_agent,geo_country,geo_country_name,geo_region,geo_city,geo';
export type TeamMember={id:string;name:string;email:string;role:string;status:string};

export async function loadTeam():Promise<TeamMember[]>{
 const {data,error}=await supabase.from('crm_team').select('id,name,email,role,status').order('name');
 if(error)throw new Error('Unable to load the team.');
 return (data||[]) as TeamMember[];
}

export type LeadView='all'|'open'|'new'|'unassigned'|'mine'|'contacted'|'qualified'|'proposal'|'negotiation'|'won'|'lost'|'archived'|'spam';
export const LEAD_VIEWS:{key:LeadView;label:string}[]=[
 {key:'open',label:'Open'},{key:'new',label:'New'},{key:'unassigned',label:'Unassigned'},{key:'mine',label:'Assigned to me'},
 {key:'contacted',label:'Contacted'},{key:'qualified',label:'Qualified'},{key:'proposal',label:'Proposal sent'},{key:'negotiation',label:'Negotiation'},
 {key:'won',label:'Converted'},{key:'lost',label:'Lost'},{key:'archived',label:'Archived'},{key:'all',label:'All'},{key:'spam',label:'Spam'},
];
export type LeadFilters={view:LeadView;site:string;from:string;to:string;search:string;tag:string;owner:string};

/** Builds the list query. The database only returns leads this person may see. Spam only shows in the Spam tab. */
export function leadQuery(f:LeadFilters,userId:string|undefined,select=LEAD_FIELDS,count=true){
 let q=supabase.from('leads').select(select,count?{count:'exact'}:undefined).eq('is_spam',f.view==='spam');
 if(f.view==='spam'){}
 else if(f.view==='open')q=q.not('status','in','(won,lost,archived)');
 else if(f.view==='unassigned')q=q.is('assigned_to',null).not('status','in','(won,lost,archived)');
 else if(f.view==='mine')q=q.eq('assigned_to',userId||'00000000-0000-0000-0000-000000000000').not('status','in','(won,lost,archived)');
 else if(f.view==='all')q=q.neq('status','archived');
 else q=q.eq('status',f.view);
 if(f.site!=='all')q=q.eq('site_id',f.site);
 if(f.from)q=q.gte('created_at',f.from);
 if(f.to)q=q.lt('created_at',f.to);
 if(f.tag)q=q.contains('tags',[f.tag]);
 if(f.owner==='none')q=q.is('assigned_to',null);else if(f.owner)q=q.eq('assigned_to',f.owner);
 const s=f.search.trim().replace(/[%,()*\\]/g,' ').trim();
 if(s)q=q.or(`contact_name.ilike.%${s}%,contact_email.ilike.%${s}%,contact_phone.ilike.%${s}%,source.ilike.%${s}%`);
 return q.order('created_at',{ascending:false}).order('id',{ascending:false});
}

const METADATA=new Set(['form_type','form_id','form_title','url','ip_address','user_agent','crm_page_url']);
/** The submitted fields of a lead, whatever the website sent. */
export function leadFields(lead:Pick<LeadRow,'data'>):[string,string][]{
 const d=lead.data||{};
 const fields=d.fields&&typeof d.fields==='object'&&!Array.isArray(d.fields)?d.fields:d;
 return Object.entries(fields).filter(([k,v])=>!METADATA.has(k)&&v!==null&&v!==undefined&&v!=='').map(([k,v])=>[k,fieldText(v)] as [string,string]).filter(([,v])=>v!=='');
}
export function fieldText(v:any):string{
 if(v==null)return '';
 if(typeof v==='object'){if('value' in v)return fieldText(v.value);if(Array.isArray(v))return v.map(fieldText).join(', ');return Object.values(v).map(fieldText).filter(Boolean).join(', ');}
 return String(v);
}
export const leadTitle=(l:Pick<LeadRow,'contact_name'|'contact_email'|'contact_phone'|'type'>)=>l.contact_name||l.contact_email||l.contact_phone||(l.type==='call'?'Phone call':'Form submission');

/** CSV of leads (formula-safe cells). */
function singleLine(value: unknown) {
 return String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim();
}

export function leadsCsv(rows: LeadRow[], siteName: (id: string) => string) {
 const head = ['Name', 'Email', 'Phone', 'Website', 'Page URL', 'Location'];
 const lines = rows.map(lead => {
  return [
   lead.contact_name, lead.contact_email, lead.contact_phone,
   siteName(lead.site_id), leadPageUrl(lead.data), locationLabel(lead)
  ]
   .map(value => csvCell(singleLine(value))).join(',');
 });
 return [head.map(csvCell).join(','),...lines].join('\r\n');
}
export function download(name:string,text:string){
 const url=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

/** Date presets used by Overview and Leads. Returns ISO bounds in the browser's time zone. */
export type RangeKey='today'|'yesterday'|'7'|'30'|'month'|'lastmonth'|'all'|'custom';
export const RANGES:{key:RangeKey;label:string}[]=[
 {key:'today',label:'Today'},{key:'yesterday',label:'Yesterday'},{key:'7',label:'Last 7 days'},{key:'30',label:'Last 30 days'},
 {key:'month',label:'This month'},{key:'lastmonth',label:'Last month'},{key:'all',label:'All time'},{key:'custom',label:'Custom range'},
];
export function rangeBounds(key:RangeKey,customFrom='',customTo=''):{from:string;to:string}{
 const now=new Date();const day=(d:Date)=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
 const today=day(now),tomorrow=new Date(today.getTime());tomorrow.setDate(tomorrow.getDate()+1);
 const iso=(d:Date)=>d.toISOString();
 switch(key){
  case 'today':return {from:iso(today),to:iso(tomorrow)};
  case 'yesterday':{const y=new Date(today);y.setDate(y.getDate()-1);return {from:iso(y),to:iso(today)};}
  case '7':case '30':{const f=new Date(today);f.setDate(f.getDate()-(Number(key)-1));return {from:iso(f),to:iso(tomorrow)};}
  case 'month':return {from:iso(new Date(now.getFullYear(),now.getMonth(),1)),to:iso(tomorrow)};
  case 'lastmonth':return {from:iso(new Date(now.getFullYear(),now.getMonth()-1,1)),to:iso(new Date(now.getFullYear(),now.getMonth(),1))};
  case 'custom':{
   const f=customFrom?new Date(customFrom+'T00:00:00'):null,t=customTo?new Date(customTo+'T00:00:00'):null;if(t)t.setDate(t.getDate()+1);
   return {from:f&&Number.isFinite(f.getTime())?iso(f):'',to:t&&Number.isFinite(t.getTime())?iso(t):''};
  }
  default:return {from:'',to:''};
 }
}
export const leadsChanged=()=>window.dispatchEvent(new Event('crm:leads-changed'));
