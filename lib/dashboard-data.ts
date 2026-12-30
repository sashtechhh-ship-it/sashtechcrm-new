import {supabase} from './supabase';
export type DashboardSite={id:string;site_url:string;created_at:string;platform?:string};
export type DashboardPerson={id:string;email:string;full_name?:string;role:'admin' | 'user' | 'manager'};
export async function dashboardSites():Promise<DashboardSite[]>{let rows:DashboardSite[]=[];for(let offset=0;;offset+=500){const {data,error}=await supabase.from('site_dashboard').select('id,site_url,created_at,platform').order('id').range(offset,offset+499);if(error)throw new Error('Unable to load websites.');rows=rows.concat(data||[]);if(!data||data.length<500)return rows;}}
export async function dashboardPeople():Promise<DashboardPerson[]>{let rows:DashboardPerson[]=[];for(let offset=0;;offset+=500){const {data,error}=await supabase.from('profiles').select('id,email,full_name,role').order('email').range(offset,offset+499);if(error)throw new Error('Unable to load users.');rows=rows.concat(data||[]);if(!data||data.length<500)return rows;}}
export function siteName(url:string){try{return new URL(url).hostname.replace(/^www\./,'');}catch{return url;}}
export function contactName(data:Record<string,any>){const entry=Object.entries(data?.fields||data||{}).find(([k])=>/^(full[ _-]?)?name$/i.test(k));const value=entry?.[1];return typeof value==='string'?value:value&&typeof value==='object'&&'value' in value&&typeof value.value==='string'?value.value:'Form submission';}
export const crmPermissions=[
 {label:'View website analytics & leads',admin:'All websites',client:'Assigned websites'},
 {label:'Manage websites, GA4 & API keys',admin:'Allowed',client:'Restricted'},
 {label:'Manage meetings & availability',admin:'Allowed',client:'Restricted'},
 {label:'Send meeting links & emails',admin:'Allowed',client:'Restricted'},
 {label:'Manage clients & website access',admin:'Allowed',client:'Restricted'},
 {label:'Read SMTP & integration credentials',admin:'Server API only',client:'Restricted'},
 {label:'Manage own profile & password',admin:'Allowed',client:'Allowed'},
 {label:'Mark leads as read',admin:'Own receipts',client:'Own receipts'},
];

export type OverviewLead={id:string;site_id:string;type:string;source:string;data:Record<string,any>;created_at:string};
export type OverviewMetric={site:DashboardSite;forms:number;calls:number;total:number};
export type OverviewErrors=Partial<Record<'sites'|'people'|'metrics'|'leads'|'meetings',string>>;
export async function dashboardOverview({isAdmin,selected='all',period='all'}:{isAdmin:boolean;selected?:string;period?:string}){
 const errors:OverviewErrors={};
 const [siteResult,peopleResult]=await Promise.allSettled([dashboardSites(),isAdmin?dashboardPeople():Promise.resolve([] as DashboardPerson[])]);
 const sites=siteResult.status==='fulfilled'?siteResult.value:[];
 const people=peopleResult.status==='fulfilled'?peopleResult.value:[];
 if(siteResult.status==='rejected')errors.sites='Unable to load websites.';
 if(peopleResult.status==='rejected')errors.people='Unable to load users.';
 const visibleSites=selected==='all'?sites:sites.filter(s=>s.id===selected);
 const since=period==='all'?null:new Date(Date.now()-Number(period)*86400000).toISOString();
 const [metricResult,leadResult,meetingResult]=await Promise.allSettled([
  (async()=>{
   if(errors.sites)throw new Error();
   return Promise.all(visibleSites.map(async site=>{
    let totalQuery=supabase.from('leads').select('id',{head:true,count:'exact'}).eq('site_id',site.id);
    let formQuery=supabase.from('leads').select('id',{head:true,count:'exact'}).eq('site_id',site.id).eq('type','form');
    let callQuery=supabase.from('leads').select('id',{head:true,count:'exact'}).eq('site_id',site.id).eq('type','call');
    if(since){totalQuery=totalQuery.gte('created_at',since);formQuery=formQuery.gte('created_at',since);callQuery=callQuery.gte('created_at',since);}
    const [total,forms,calls]=await Promise.all([totalQuery,formQuery,callQuery]);
    if(total.error||forms.error||calls.error)throw new Error();
    return {site,total:total.count||0,forms:forms.count||0,calls:calls.count||0};
   }));
  })(),
  (async()=>{
   // Only select columns in the existing lead schema; status is not required here.
   let query=supabase.from('leads').select('id,site_id,type,source,data,created_at').order('created_at',{ascending:false}).order('id').limit(6);
   if(selected!=='all')query=query.eq('site_id',selected);
   if(since)query=query.gte('created_at',since);
   const result=await query;if(result.error)throw new Error();return (result.data||[]) as OverviewLead[];
  })(),
  (async()=>{
   if(!isAdmin)return 0;
   let query=supabase.from('booking_requests').select('id',{head:true,count:'exact'});
   if(selected!=='all'){
    let ids:string[]=[];
    for(let offset=0;;offset+=500){const pages=await supabase.from('booking_pages').select('id').eq('site_id',selected).order('id').range(offset,offset+499);if(pages.error)throw new Error();ids=ids.concat((pages.data||[]).map(p=>p.id));if(!pages.data||pages.data.length<500)break;}
    if(!ids.length)return 0;
    query=query.in('page_id',ids);
   }
   if(since)query=query.gte('created_at',since);
   const result=await query;if(result.error)throw new Error();return result.count||0;
  })()
 ]);
 if(metricResult.status==='rejected')errors.metrics='Unable to load website performance.';
 if(leadResult.status==='rejected')errors.leads='Unable to load recent leads.';
 if(meetingResult.status==='rejected')errors.meetings='Unable to load meeting totals.';
 return {sites,people,errors,metrics:metricResult.status==='fulfilled'?metricResult.value:[],leads:leadResult.status==='fulfilled'?leadResult.value:[],meetingCount:meetingResult.status==='fulfilled'?meetingResult.value:0};
}
