import {emailLogoAttachment} from './email-logo';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import nodemailer from 'nodemailer';
import { serverSupabase } from './server-supabase';
export type SiteEmailConfig={host:string;port:number;user:string;password:string;recipient:string;senderName:string;primaryColor?:string;footerColor?:string;logoUrl?:string;logoData?:string};
function key(){
 const value=process.env.SMTP_ENCRYPTION_KEY;
 if(!value||!/^[a-f0-9]{64}$/i.test(value))throw new Error('SMTP encryption key is not configured');
 return Buffer.from(value,'hex');
}
export function encryptEmailConfig(config:SiteEmailConfig){
 const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key(),iv);
 const data=Buffer.concat([cipher.update(JSON.stringify(config),'utf8'),cipher.final()]);
 return [iv.toString('hex'),cipher.getAuthTag().toString('hex'),data.toString('hex')].join('.');
}
export function decryptEmailConfig(value:string):SiteEmailConfig{
 const [iv,tag,data]=value.split('.');
 const decipher=createDecipheriv('aes-256-gcm',key(),Buffer.from(iv,'hex'));
 decipher.setAuthTag(Buffer.from(tag,'hex'));
 return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data,'hex')),decipher.final()]).toString('utf8'));
}
export async function siteEmailConfig(siteId:string){
 const db=serverSupabase();if(!db)throw new Error('Database unavailable');
 const {data,error}=await db.from('site_email_settings').select('encrypted_config').eq('site_id',siteId).maybeSingle();
 if(error||!data)throw new Error('Website SMTP is not configured');
 return decryptEmailConfig(data.encrypted_config);
}
export function siteMailTransport(config:SiteEmailConfig){
 const logo=emailLogoAttachment(config.logoData);
 return nodemailer.createTransport({host:config.host,port:config.port,secure:config.port===465,requireTLS:config.port!==465,auth:{user:config.user,pass:config.password},connectionTimeout:8000,socketTimeout:10000},{attachments:logo?[logo]:[]});
}
