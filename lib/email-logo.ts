const LIMIT=200*1024;
export function emailLogoAttachment(value:unknown){
 if(typeof value!=='string'||value.length>Math.ceil(LIMIT/3)*4+40)return null;
 const match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!match)return null;
 const content=Buffer.from(match[2],'base64');
 if(!content.length||content.length>LIMIT||content.toString('base64')!==match[2])return null;
 const valid=match[1]==='png'?content.length>=24&&content.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):content.length>=4&&content[0]===255&&content[1]===216&&content[2]===255&&content[content.length-2]===255&&content[content.length-1]===217;
 if(!valid)return null;
 return {filename:'website-logo.'+(match[1]==='png'?'png':'jpg'),content,contentType:'image/'+match[1],cid:'website-logo@crm'};
}
