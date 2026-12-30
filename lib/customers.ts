// Customers: existing clients and the work done for them. Row-level security in the
// database decides who sees and changes what (see the spam/location/customers migration).

export type WorkStatus='not_started'|'in_progress'|'in_review'|'on_hold'|'completed'|'cancelled';
export type Customer={
 id:string;name:string;email:string|null;phone:string|null;platform:string;project_name:string|null;
 work_status:WorkStatus;assigned_to:string|null;lead_id:string|null;created_by:string|null;created_at:string;updated_at:string;
};
export type CustomerNote={id:string;customer_id:string;note_date:string;body:string;author_id:string|null;author_name:string;created_at:string;updated_at:string};
export const CUSTOMER_FIELDS='id,name,email,phone,platform,project_name,work_status,assigned_to,lead_id,created_by,created_at,updated_at';

export const PLATFORMS=['Upwork','Fiverr','WhatsApp','Direct','Website'] as const;
export const WORK_STATUSES:{key:WorkStatus;label:string;tone:string}[]=[
 {key:'not_started',label:'Not started',tone:'!bg-slate-100 !text-slate-700'},
 {key:'in_progress',label:'In progress',tone:'!bg-blue-50 !text-blue-700'},
 {key:'in_review',label:'In review',tone:'!bg-violet-50 !text-violet-700'},
 {key:'on_hold',label:'On hold',tone:'!bg-amber-50 !text-amber-800'},
 {key:'completed',label:'Completed',tone:'!bg-emerald-50 !text-emerald-700'},
 {key:'cancelled',label:'Cancelled',tone:'!bg-red-50 !text-red-700'},
];
export const workStatusLabel=(s:string)=>WORK_STATUSES.find(x=>x.key===s)?.label||s;

export type CustomerDraft={name:string;email:string;phone:string;platform:string;project_name:string;work_status:WorkStatus;assigned_to:string};

/** Checks and tidies a customer form. Returns the row to save or a message. */
export function customerPayload(d:CustomerDraft):{row:Omit<Customer,'id'|'lead_id'|'created_by'|'created_at'|'updated_at'>}|{error:string}{
 const name=d.name.trim(),email=d.email.trim().toLowerCase(),phone=d.phone.trim(),platform=d.platform.trim(),project=d.project_name.trim();
 if(!name)return {error:'Enter the customer\'s name.'};
 if(name.length>200)return {error:'The name is too long.'};
 if(email&&(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return {error:'Enter a valid email address or leave it empty.'};
 if(phone&&(phone.length>60||!/\d{3}/.test(phone)))return {error:'Enter a valid phone number or leave it empty.'};
 if(!platform)return {error:'Choose or type the platform.'};
 if(platform.length>60)return {error:'The platform name is too long.'};
 if(project.length>200)return {error:'The project name is too long.'};
 if(!WORK_STATUSES.some(s=>s.key===d.work_status))return {error:'Choose a work status.'};
 return {row:{name,email:email||null,phone:phone||null,platform,project_name:project||null,work_status:d.work_status,assigned_to:d.assigned_to||null}};
}

/** Today in the browser's time zone, as YYYY-MM-DD for date inputs. */
export function todayIso(now=new Date()){
 const p=(n:number)=>String(n).padStart(2,'0');
 return `${now.getFullYear()}-${p(now.getMonth()+1)}-${p(now.getDate())}`;
}
/** "12 Dec 2026" from a YYYY-MM-DD date, without time-zone drift. */
export function noteDate(d:string){
 const [y,m,day]=d.split('-').map(Number);
 return new Date(y,(m||1)-1,day||1).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'});
}
