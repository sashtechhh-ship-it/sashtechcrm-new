export function visibleLeadFields(fields:Record<string,unknown>,isWebflow:boolean){
 const entries=Object.entries(fields).filter(([key,value])=>key!=='crm_page_url'&&value!==null&&value!==undefined&&value!=='');
 if(!isWebflow)return entries;
 // Older Webflow leads contain original labels plus generated lowercase aliases.
 // Hide only an alias that has an equivalent original contact field and value.
 return entries.filter(([key,value])=>{
  if(key!=='name'&&key!=='email')return true;
  const pattern=key==='name'?/^(?:full )?name$/i:/^e?mail(?: address| \d+)?$/i;
  return !entries.some(([other,original])=>other!==key&&pattern.test(other.replace(/[-_]/g,' ').trim())&&original===value);
 });
}
