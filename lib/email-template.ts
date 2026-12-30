export function escapeHtml(value:string){return value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');}
export type EmailBrand={name:string;logoUrl?:string;logoData?:string;primaryColor?:string;footerColor?:string};
export function emailLayout(opts:{preheader:string;eyebrow:string;title:string;content:string;brand:EmailBrand}){
 const {brand}=opts;
 const accent=/^#[0-9a-f]{6}$/i.test(brand.primaryColor||'')?brand.primaryColor!:'#7C3AED';
 const footer=/^#[0-9a-f]{6}$/i.test(brand.footerColor||'')?brand.footerColor!:'#0A0A0A';
 const logoSource=brand.logoData?'cid:website-logo@crm':brand.logoUrl;
 const logo=logoSource&&(/^(https:\/\/)/i.test(logoSource)||logoSource==='cid:website-logo@crm')?'<img src="'+escapeHtml(logoSource)+'" alt="'+escapeHtml(brand.name)+'" height="44" style="display:block;height:44px;max-width:240px;border:0;object-fit:contain;" />':'<p style="margin:0;font-size:20px;font-weight:600;color:#0A0A0A;">'+escapeHtml(brand.name)+'</p>';
 return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${escapeHtml(opts.title)}</title><link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700;800&display=swap" rel="stylesheet"/></head><body style="margin:0;padding:0;background:#F6F6F9;font-family:'Poppins',Arial,Helvetica,sans-serif;">
 <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(opts.preheader)}</div>
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F6F9;padding:32px 12px;"><tr><td align="center">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E4E4E7;">
 <tr><td style="height:5px;background:${accent};font-size:0;line-height:0;">&nbsp;</td></tr>
 <tr><td style="padding:32px 40px 8px;">${logo}</td></tr>
 <tr><td style="padding:24px 40px 8px;"><p style="margin:0 0 10px;font-size:12px;font-weight:600;letter-spacing:2px;text-transform:uppercase;color:${accent};">${escapeHtml(opts.eyebrow)}</p><h1 style="margin:0;font-size:28px;line-height:1.25;font-weight:600;color:#0A0A0A;">${escapeHtml(opts.title)}</h1></td></tr>
 <tr><td style="padding:16px 40px 36px;color:#27272A;font-size:15px;line-height:1.7;">${opts.content}</td></tr>
 <tr><td style="background:${footer};padding:26px 40px;"><p style="margin:0;color:#FFFFFF;font-size:14px;font-weight:600;">${escapeHtml(brand.name)}</p></td></tr>
 </table></td></tr></table></body></html>`;
}
export function bookingEmail(opts:{brand:EmailBrand;meeting:string;name:string;email:string;appointment:string;notes:string;admin:boolean}){
 const {brand}=opts;
 const rows=[['Meeting',opts.meeting],['Name',opts.name],['Email',opts.email],['Scheduled time',opts.appointment]];
 const table='<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E4E4E7;border-radius:12px;">'+rows.map(([label,value])=>'<tr><td style="padding:12px 16px;font-size:12px;color:#71717A;border-bottom:1px solid #E4E4E7;">'+escapeHtml(label)+'</td><td style="padding:12px 16px;font-size:14px;color:#27272A;border-bottom:1px solid #E4E4E7;">'+escapeHtml(value)+'</td></tr>').join('')+'</table>';
 const content='<p>'+(opts.admin?'A new meeting booking is confirmed. Add the meeting link to this booking lead in CRM and send it to the customer.':'Hi '+escapeHtml(opts.name)+', your booking is confirmed. We will email your meeting link shortly.')+'</p>'+table+(opts.notes?'<p style="margin-top:24px;">'+escapeHtml(opts.notes).replace(/\n/g,'<br/>')+'</p>':'')+'<p style="margin-top:24px;">Regards,<br/><strong>'+escapeHtml(brand.name)+'</strong></p>';
 return emailLayout({brand,preheader:'Booking confirmed: '+opts.meeting,eyebrow:opts.admin?'New Booking':'Booking Confirmed',title:opts.admin?'New meeting booking':'Your booking is confirmed',content});
}
export function meetingLinkEmail(opts:{brand:EmailBrand;meeting:string;name:string;email:string;appointment:string;meetingLink:string;admin:boolean}){
 const rows=[['Meeting',opts.meeting],['Name',opts.name],['Email',opts.email],['Scheduled time',opts.appointment]];
 const table='<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #E4E4E7;border-radius:12px;">'+rows.map(([label,value])=>'<tr><td style="padding:12px 16px;font-size:12px;color:#71717A;border-bottom:1px solid #E4E4E7;">'+escapeHtml(label)+'</td><td style="padding:12px 16px;font-size:14px;color:#27272A;border-bottom:1px solid #E4E4E7;">'+escapeHtml(value)+'</td></tr>').join('')+'</table>';
 const link=/^https:\/\//i.test(opts.meetingLink)?'<p style="margin:24px 0;"><a href="'+escapeHtml(opts.meetingLink)+'" style="display:inline-block;background:#171717;color:#fff;padding:12px 24px;border-radius:9px;text-decoration:none;">Join meeting</a></p><p style="font-size:12px;word-break:break-all;">'+escapeHtml(opts.meetingLink)+'</p>':'';
 return emailLayout({brand:opts.brand,preheader:'Meeting link: '+opts.meeting,eyebrow:'Meeting Confirmed',title:'Your meeting link is ready',content:'<p>'+(opts.admin?'The meeting details for this booking are ready. The customer receives their own meeting-link email.':'Hi '+escapeHtml(opts.name)+', your meeting details are ready. Use the link below at your scheduled time.')+'</p>'+table+link+'<p>Regards,<br/><strong>'+escapeHtml(opts.brand.name)+'</strong></p>'});
}