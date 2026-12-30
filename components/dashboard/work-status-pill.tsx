import {WORK_STATUSES} from '@/lib/customers';

export function WorkStatusPill({status}:{status:string}){
 const s=WORK_STATUSES.find(x=>x.key===status);
 return <span className={'crm-chip whitespace-nowrap '+(s?.tone||'')}>{s?.label||status}</span>;
}
