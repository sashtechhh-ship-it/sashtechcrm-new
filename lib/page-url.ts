export function validPageUrl(value:unknown):string|null{
 if(typeof value!=='string'||value.length>4096)return null;
 try{const u=new URL(value);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return null;u.hash='';return u.href;}catch{return null;}
}
export function leadPageUrl(data:Record<string,any>|null|undefined):string|null{
 if(!data)return null;
 const fields=data.fields||{};
 const candidates=[data.url,data.page_url,data.pageUrl,data.source_url,data.sourceUrl,...Object.entries(fields).filter(([key])=>/^(?:crm[ _-]?)?(?:page[ _-]?url|source[ _-]?page[ _-]?url)$/i.test(key)).map(([,value])=>value&&typeof value==='object'&&'value' in value?(value as any).value:value)];
 for(const value of candidates){const url=validPageUrl(value);if(url)return url;}
 return null;
}
