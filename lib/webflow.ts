import {leadPageUrl} from './page-url';
import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'crypto';
function key(){const k=process.env.SMTP_ENCRYPTION_KEY;if(!k||!/^[a-f0-9]{64}$/i.test(k))throw new Error('Encryption key unavailable');return Buffer.from(k,'hex');}
export function encryptWebflowSecret(secret:string){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(),iv);const data=Buffer.concat([c.update(secret,'utf8'),c.final()]);return [iv.toString('hex'),c.getAuthTag().toString('hex'),data.toString('hex')].join('.');}
export function decryptWebflowSecret(value:string){const [iv,tag,data]=value.split('.'),d=createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'hex'));d.setAuthTag(Buffer.from(tag,'hex'));return Buffer.concat([d.update(Buffer.from(data,'hex')),d.final()]).toString('utf8');}
export function verifyWebflowSignature(secret:string,timestamp:string,signature:string,body:unknown,now=Date.now()){
 if(!/^\d{13}$/.test(timestamp)||Math.abs(now-Number(timestamp))>300000||!/^[a-f0-9]{64}$/i.test(signature))return false;
 const expected=createHmac('sha256',secret).update(timestamp+':'+JSON.stringify(body)).digest();
 return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
export function webflowLead(body:any,expectedSite:string){
 const p=body?.payload;
 if(body?.triggerType!=='form_submission'||p?.siteId!==expectedSite||typeof p?.id!=='string'||!p.id||p.id.length>100||!p.data||typeof p.data!=='object'||Array.isArray(p.data)||JSON.stringify(p.data).length>16000)throw new Error('Invalid form submission');
 const fields={...p.data};
 // Normalize direct contact labels without retaining duplicate aliases.
 const entries=Object.entries(p.data);
 const find=(pattern:RegExp)=>entries.find(([label])=>pattern.test(label.replace(/[-_]/g,' ').trim()))?.[1];
 if(!fields.email){const email=find(/^e?mail(?: address| \d+)?$/i);if(email!==undefined)fields.email=email;}
 if(!fields.name){const name=find(/^(?:full )?name$/i);const first=find(/^first name$/i),last=find(/^last name$/i);if(name!==undefined)fields.name=name;else if(first||last)fields.name=[first,last].filter(Boolean).join(' ');}
 // Remove only original direct labels copied into aliases. Other fields remain intact.
 for(const [label,value] of entries){
  const normalized=label.replace(/[-_]/g,' ').trim();
  if(label!=='email'&&/^e?mail(?: address| \d+)?$/i.test(normalized)&&value===fields.email)delete fields[label];
  if(label!=='name'&&/^(?:full )?name$/i.test(normalized)&&value===fields.name)delete fields[label];
 }
 return {source:'webflow-form',webflow_submission_id:p.id,data:{fields,url:leadPageUrl({fields})||undefined,form_name:typeof p.name==='string'?p.name.slice(0,200):'Webflow form',form_id:p.formId,webflow_site_id:p.siteId,submitted_at:p.submittedAt}};
}
