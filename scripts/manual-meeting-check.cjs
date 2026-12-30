const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(path,deps={}){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:m,exports:m.exports,require:n=>n in deps?deps[n]:require(n),Buffer,process,Request,Response,URL,Date,Intl,Promise,console});return m.exports;}
const {validMeetingLink}=load('lib/meeting-link.ts'),templates=load('lib/email-template.ts');
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const booking={id:'cccccccc-cccc-cccc-cccc-cccccccccccc',lead_id:id,page_id:id,email:'customer@example.com',starts_at:'2026-10-30T10:00:00Z',meet_url:null,manual_link_status:'pending',manual_link_locked_at:null,manual_link_customer_sent_at:null,manual_link_admin_sent_at:null};
const page={site_id:id,title:'Discovery',time_zone:'UTC',show_timezone:false,duration_minutes:30};
const lead={site_id:id,data:{fields:{name:'<Test>',email:booking.email,timeZone:'UTC'}}};
class Query{
 constructor(table){this.table=table;this.filters=[];this.patch=null;this.lock=false;}
 select(){return this;}eq(key,value){this.filters.push([key,value]);return this;}
 or(){this.lock=true;return this;}update(patch){this.patch=patch;return this;}
 result(){let row=this.table==='booking_requests'?booking:this.table==='booking_pages'?page:lead;
 if(this.filters.some(([key,value])=>row[key]!==undefined&&row[key]!==value))return {data:null,error:null};
 if(this.lock&&booking.manual_link_locked_at&&Date.parse(booking.manual_link_locked_at)>Date.now()-300000)return {data:null,error:null};
 if(this.patch)Object.assign(row,this.patch);return {data:{...row},error:null};}
 async single(){return this.result();}async maybeSingle(){return this.result();}then(resolve,reject){return Promise.resolve(this.result()).then(resolve,reject);}
}
const db={from:table=>new Query(table),rpc:async()=>({data:booking.id,error:null})};
let denied=false,failAdmin=false;const deliveries=[];
const guards={UUID:/^[0-9a-f-]{36}$/i,requireAdmin:async()=>denied?{error:Response.json({error:'Denied'},{status:401})}:{db,user:{id}},readJson:async req=>req.json(),rateLimit:async()=>null};
const config={host:'smtp.example.com',port:465,user:'sender@example.com',recipient:'admin@example.com',senderName:'Brand'};
const email={siteEmailConfig:async()=>config,siteMailTransport:()=>({sendMail:async message=>{deliveries.push(message);if(failAdmin&&message.to===config.recipient)throw new Error('SMTP failure');}})};
const deps={'@/lib/page-url':load('lib/page-url.ts'),'next/server':{NextResponse:{json:(data,opts)=>Response.json(data,opts)}},'@/lib/api-security':guards,'@/lib/meeting-link':{validMeetingLink},'@/lib/email-template':templates,'@/lib/site-email':email,'@/lib/booking':{formatSlot:()=> '10:00 AM UTC',weekdaySlots:()=>[]},'@/lib/server-supabase':{serverSupabase:()=>db}};
const manual=load('app/api/leads/[id]/meeting-link/route.ts',deps),initial=load('app/api/bookings/[id]/route.ts',deps);
const request=(meetingLink='https://meet.google.com/abc-defg-hij')=>new Request('https://crm.test',{method:'POST',body:JSON.stringify({meetingLink,email:'attacker@example.com'})});
const params={params:Promise.resolve({id})};
async function main(){
 assert.equal(validMeetingLink('javascript:alert(1)'),null);assert.equal(validMeetingLink('https://user:pass@example.com'),null);assert.equal(validMeetingLink('http://example.com'),null);
 denied=true;assert.equal((await manual.POST(request(),params)).status,401);assert.equal(deliveries.length,0);denied=false;
 assert.equal((await manual.POST(request('javascript:alert(1)'),params)).status,400);
 assert.equal((await manual.POST(request(),{params:Promise.resolve({id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'})})).status,404);
 assert.equal(deliveries.length,0);
 failAdmin=true;
 assert.equal((await manual.POST(request(),params)).status,502);assert.equal(booking.manual_link_status,'partial');assert(booking.manual_link_customer_sent_at);assert.equal(booking.manual_link_admin_sent_at,null);
 failAdmin=false;assert.equal((await manual.POST(request(),params)).status,200);assert.equal(booking.manual_link_status,'sent');
 assert.equal(deliveries.filter(m=>m.to===booking.email).length,1);
 assert.equal(deliveries.filter(m=>m.to===config.recipient).length,2);
 assert(deliveries[0].html.includes('&lt;Test&gt;'));assert(!deliveries.some(m=>m.to==='attacker@example.com'));
 const count=deliveries.length;assert.equal((await (await manual.POST(request(),params)).json()).alreadySent,true);assert.equal(deliveries.length,count);
 booking.manual_link_locked_at=new Date().toISOString();assert.equal((await manual.POST(request('https://zoom.us/j/123'),params)).status,409);booking.manual_link_locked_at=null;
 deliveries.length=0;
 const r=await initial.POST(new Request('https://crm.test',{method:'POST',body:JSON.stringify({name:'Test',email:booking.email,notes:'Hi',startsAt:booking.starts_at})}),params);
 assert.equal(r.status,201);assert.equal(deliveries.length,2);
 const confirmation=deliveries.find(m=>m.to===booking.email);
 assert(confirmation.text.includes('meeting link shortly'));assert(!confirmation.html.includes('Join meeting'));assert.equal(booking.calendar_status,'manual');
 console.log('Booking confirmation, manual-only sending, authorization, link validation, deduplication and partial-email retry checks passed.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
