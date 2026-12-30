export type SmtpStage='request'|'storage'|'encryption'|'decryption'|'delivery';
export function smtpFailure(error:unknown,stage:SmtpStage){
 const value=error as {code?:unknown;responseCode?:unknown};
 const code=typeof value?.code==='string'?value.code:'';
 if(stage==='storage')return {status:503,error:'Email settings database unavailable. Check the site_email_settings migration and service-role permissions.'};
 if(stage==='encryption'||stage==='decryption')return {status:503,error:'Email settings encryption failed. Check the original SMTP_ENCRYPTION_KEY in this environment; do not replace it with a new key.'};
 if(stage==='request')return {status:400,error:'Invalid or oversized email settings request.'};
 if(code==='EAUTH')return {status:400,error:'SMTP login rejected. For Gmail, use an App Password created in the sender mailbox Google account, not the normal password or another account App Password. Check Workspace restrictions and whether this email is an alias.'};
 if(['ETIMEDOUT','ECONNECTION','ESOCKET','ECONNREFUSED','ENOTFOUND','EAI_AGAIN','EDNS'].includes(code))return {status:502,error:'Unable to connect to SMTP. Check the host and port. For Gmail try 587 with STARTTLS if 465 times out.'};
 if(['ETLS','CERT_HAS_EXPIRED','DEPTH_ZERO_SELF_SIGNED_CERT','ERR_TLS_CERT_ALTNAME_INVALID'].includes(code))return {status:502,error:'SMTP TLS certificate validation failed. Check the mail server settings; TLS verification remains enabled.'};
 if(code==='EENVELOPE')return {status:400,error:'SMTP rejected the sender or recipient. Check both addresses and the mailbox sending permissions.'};
 return {status:502,error:'SMTP could not deliver the test email. Check the mailbox sending policy and provider limits.'};
}
