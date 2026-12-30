'use client';
import {supabase} from './supabase';
import {csvCell} from './csv';

// ---------- Contacts ----------
export type Contact={id:string;name:string|null;email:string|null;phone:string|null;company:string|null;source:'lead'|'import'|'manual';created_at:string;updated_at:string};
export const CONTACT_FIELDS='id,name,email,phone,company,source,created_at,updated_at';
export const contactTitle=(c:Pick<Contact,'name'|'email'|'phone'>)=>c.name||c.email||c.phone||'Unnamed contact';

export function contactsCsv(rows:(Contact&{leads?:number;last_lead?:string|null})[]){
 const head=['Name','Email','Phone','Company','Leads','Last lead','Added','Source'];
 const lines=rows.map(c=>[c.name,c.email,c.phone,c.company,c.leads??'',c.last_lead?new Date(c.last_lead).toISOString():'',new Date(c.created_at).toISOString(),c.source].map(csvCell).join(','));
 return [head.map(csvCell).join(','),...lines].join('\r\n');
}

/** Parses CSV text (quotes, commas and line breaks inside quotes). */
export function parseCsv(text:string):string[][]{
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
 const src=text.replace(/^\ufeff/,'');
 for(let i=0;i<src.length;i++){
  const ch=src[i];
  if(quoted){if(ch==='"'){if(src[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=ch;continue;}
  if(ch==='"')quoted=true;
  else if(ch===',')row.push(cell),cell='';
  else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&src[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}
  else cell+=ch;
 }
 if(cell!==''||row.length){row.push(cell);rows.push(row);}
 return rows.filter(r=>r.some(c=>c.trim()!==''));
}

const HEADERS:Record<'name'|'email'|'phone'|'company',RegExp>={
 name:/^(full ?name|name|contact( name)?|first ?name)$/i,
 email:/^(e-?mail( address)?)$/i,
 phone:/^(phone( number)?|mobile|tel(ephone)?|cell)$/i,
 company:/^(company|business|organi[sz]ation)( name)?$/i,
};
export type ImportRow={name:string;email:string;phone:string;company:string};
/** Maps the CSV header row to contact fields. Last name is joined to the name when both exist. */
export function csvToContacts(rows:string[][]):{rows:ImportRow[];columns:string[]}{
 if(rows.length<2)return {rows:[],columns:[]};
 const head=rows[0].map(h=>h.trim());
 const find=(re:RegExp)=>head.findIndex(h=>re.test(h));
 const idx={name:find(HEADERS.name),email:find(HEADERS.email),phone:find(HEADERS.phone),company:find(HEADERS.company)};
 const last=head.findIndex(h=>/^last ?name$/i.test(h));
 const columns=(Object.keys(idx) as (keyof typeof idx)[]).filter(k=>idx[k]>=0);
 const out=rows.slice(1).map(r=>{
  const get=(i:number)=>i>=0?(r[i]||'').trim():'';
  return {name:[get(idx.name),get(last)].filter(Boolean).join(' '),email:get(idx.email),phone:get(idx.phone),company:get(idx.company)};
 }).filter(r=>r.name||r.email||r.phone);
 return {rows:out,columns};
}

// ---------- Tasks ----------
export type Task={id:string;title:string;notes:string|null;due_at:string|null;priority:'low'|'normal'|'high';lead_id:string|null;contact_id:string|null;assigned_to:string|null;created_by:string|null;completed_at:string|null;created_at:string};
export const TASK_FIELDS='id,title,notes,due_at,priority,lead_id,contact_id,assigned_to,created_by,completed_at,created_at';
export const isOverdue=(t:Pick<Task,'due_at'|'completed_at'>)=>!t.completed_at&&!!t.due_at&&new Date(t.due_at).getTime()<Date.now();
export function dueLabel(d:string|null){
 if(!d)return 'No deadline';
 const due=new Date(d),now=new Date();
 const day=(x:Date)=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime();
 const diff=Math.round((day(due)-day(now))/86400000);
 const time=due.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
 if(diff===0)return 'Today '+time;
 if(diff===1)return 'Tomorrow '+time;
 if(diff===-1)return 'Yesterday '+time;
 return due.toLocaleDateString(undefined,{day:'numeric',month:'short',year:due.getFullYear()===now.getFullYear()?undefined:'numeric'})+' '+time;
}
/** Value for a datetime-local input, in the browser's time zone. */
export function toLocalInput(d:Date){const p=(n:number)=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;}
export const tasksChanged=()=>window.dispatchEvent(new Event('crm:tasks-changed'));

// ---------- Lost reasons ----------
export const LOST_REASONS=['Price too high','Chose a competitor','No response','Not a good fit','Timing / not ready','Spam or invalid enquiry','Other'];

/** Moves leads to Lost with a reason, and records the reason as a note on each lead. */
export async function markLost(ids:string[],reason:string,authorId:string){
 const {error}=await supabase.from('leads').update({status:'lost',lost_reason:reason}).in('id',ids);
 if(error)return error;
 await supabase.from('crm_lead_notes').insert(ids.map(id=>({lead_id:id,author_id:authorId,body:'Lost reason: '+reason})));
 return null;
}

// ---------- Teams ----------
export type Team={id:string;name:string;manager_id:string|null;created_at:string};
export type TeamMembership={team_id:string;user_id:string};
export async function loadTeams(){
 const [t,m]=await Promise.all([supabase.from('crm_teams').select('id,name,manager_id,created_at').order('name'),supabase.from('crm_team_members').select('team_id,user_id')]);
 if(t.error||m.error)throw new Error('Unable to load teams.');
 return {teams:(t.data||[]) as Team[],members:(m.data||[]) as TeamMembership[]};
}

export function errorText(e:{message?:string}|null|undefined,fallback:string){
 const m=e?.message||'';
 return /not allowed|only|cannot|choose|active team member|at most|already exists|duplicate key/i.test(m)?(m.includes('duplicate key')?'That name is already used.':m):fallback;
}
