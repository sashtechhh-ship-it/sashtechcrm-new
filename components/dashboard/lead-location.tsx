import {Globe} from 'lucide-react';
import {flagEmoji,locationLabel,type LeadLocation} from '@/lib/geo';

/** Country flag and city for tables and cards. */
export function LeadLocationTag({lead,className=''}:{lead:LeadLocation;className?:string}){
 const label=locationLabel(lead),flag=flagEmoji(lead.geo_country);
 const title=[lead.geo_city,lead.geo_region,lead.geo_country_name||lead.geo_country].filter(Boolean).join(', ')+(lead.visitor_ip?` (IP ${lead.visitor_ip})`:'');
 if(!label)return <span className={'text-gray-400 '+className} title={lead.visitor_ip?`IP ${lead.visitor_ip}, location not found`:'The website did not send the visitor\'s IP address'}>{lead.visitor_ip?'Not found':'Unknown'}</span>;
 return <span className={'inline-flex min-w-0 items-center gap-1.5 '+className} title={title}>
  {flag?<span aria-hidden className="text-base leading-none">{flag}</span>:<Globe size={14} aria-hidden className="shrink-0 text-gray-400"/>}
  <span className="truncate">{label}</span>
 </span>;
}
