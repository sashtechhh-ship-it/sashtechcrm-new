export function validMeetingLink(value:unknown):string|null{
 if(typeof value!=='string'||value.length>2000||/[\r\n]/.test(value))return null;
 try{const u=new URL(value.trim());return u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
