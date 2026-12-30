const fs=require('fs'),vm=require('vm'),ts=require('typescript'),assert=require('node:assert/strict');
function load(file,deps){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText,{module:m,exports:m.exports,require:n=>n in deps?deps[n]:require(n),Buffer,URL,Request,Response,process});return m.exports;}
async function main(){
 const user={id:'11111111-1111-4111-8111-111111111111',user_metadata:{keep:'yes',crm_avatar:''}};let authenticated=true,limited=false,upload=null,saved=null,profile=null;
 const bucket={upload:async(key,bytes)=>{upload={key,bytes};return {error:null};},getPublicUrl:key=>({data:{publicUrl:'https://supabase.example/storage/v1/object/public/crm-avatars/'+key}}),remove:async()=>({error:null})};
 const db={auth:{getUser:async()=>({data:{user:authenticated?user:null},error:null}),admin:{updateUserById:async(id,data)=>{saved={id,data};return {error:null};}}},storage:{getBucket:async()=>({error:null}),from:()=>bucket},from:table=>({update:data=>({eq:async(key,id)=>{profile={table,data,key,id};return {error:null};}})})};
 const route=load('app/api/profile/route.ts',{'next/server':{NextResponse:{json:(body,options)=>Response.json(body,options)}},'@/lib/server-supabase':{serverSupabase:()=>db},'@/lib/api-security':{readJson:async r=>r.json(),rateLimit:async()=>limited?Response.json({error:'Limited'},{status:429}):null}});
 const req=(body,token=true)=>new Request('https://crm.test/api/profile',{method:'PATCH',headers:token?{Authorization:'Bearer fixture'}:{},body:JSON.stringify(body)});
 const body={fullName:' Updated Name ',designation:'Account Manager',avatar:''};
 assert.equal((await route.PATCH(req(body,false))).status,401);authenticated=false;assert.equal((await route.PATCH(req(body))).status,401);authenticated=true;
 limited=true;assert.equal((await route.PATCH(req(body))).status,429);limited=false;
 assert.equal((await route.PATCH(req({...body,avatar:'https://evil.test/avatar.svg'}))).status,400);
 assert.equal((await route.PATCH(req({...body,avatar:'data:image/jpeg;base64,aGVsbG8='}))).status,400);
 assert.equal((await route.PATCH(req({...body,fullName:''}))).status,400);
 assert.equal((await route.PATCH(req({...body,role:'admin',id:'another-user'}))).status,200);
 assert.equal(saved.id,user.id);assert.equal(saved.data.user_metadata.full_name,'Updated Name');assert.equal(saved.data.user_metadata.keep,'yes');assert.equal(saved.data.user_metadata.role,undefined);assert.equal(profile.id,user.id);assert.deepEqual(Object.keys(profile.data),['full_name']);
 assert.equal((await route.PATCH(req({...body,avatar:'data:image/jpeg;base64,'+Buffer.from([255,216,255,0,255,217]).toString('base64')}))).status,200);
 assert(upload.key.startsWith(user.id+'/'));assert(saved.data.user_metadata.crm_avatar.startsWith('https://supabase.example/storage/'));assert(!saved.data.user_metadata.crm_avatar.startsWith('data:'));
 let ranges=[];const pages=[Array.from({length:500},(_,i)=>({id:String(i)})),[{id:'500'}]];
 const data=load('lib/dashboard-data.ts',{'./supabase':{supabase:{from:()=>({select:()=>({order:()=>({range:async(a,b)=>{ranges.push([a,b]);return {data:pages.shift(),error:null};}})})})}}});
 assert.equal((await data.dashboardSites()).length,501);assert.deepEqual(ranges,[[0,499],[500,999]]);
 assert.equal(data.contactName({fields:{Name:{value:'Nested Name'}}}),'Nested Name');assert.equal(data.contactName({fields:{name:'Simple Name'}}),'Simple Name');

 // Match the deployed schema: leads has no status column. A failing recent-lead
 // request must not discard successful user/site/count responses.
 let failRecent=false,failMeetings=false;
 const seen=[];
 const schemaDb={from(table){let columns='',head=false;const filters=[];
 const q={select(value,options={}){columns=value;head=!!options.head;return q;},order(){return q;},range(){return q;},limit(){return q;},eq(key,value){filters.push([key,value]);return q;},gte(key,value){filters.push([key,value]);return q;},in(){return q;},then(resolve,reject){seen.push({table,columns,filters});let result;
 if(table==='site_dashboard')result={data:[{id:'site-1',site_url:'https://example.test',lead_value:20}],error:null};
 else if(table==='profiles')result={data:[{id:'admin-1',email:'admin@example.test',role:'admin'}],error:null};
 else if(table==='booking_requests')result=failMeetings?{error:{code:'unavailable'}}:{count:3,error:null};
 else if(table==='booking_pages')result={data:[{id:'booking-page-1'}],error:null};
 else if(table==='leads'&&columns.split(',').includes('status'))result={error:{code:'42703',message:'column leads.status does not exist'}};
 else if(table==='leads'&&head)result={count:filters.some(([k,v])=>k==='type'&&v==='form')?4:filters.some(([k,v])=>k==='type'&&v==='call')?2:6,error:null};
 else if(table==='leads')result=failRecent?{error:{code:'unavailable'}}:{data:[{id:'lead-1',site_id:'site-1',type:'form',source:'contact',data:{fields:{name:'Customer'}},created_at:'2026-10-16T00:00:00Z'}],error:null};
 else throw new Error('Unexpected table '+table);
 return Promise.resolve(result).then(resolve,reject);}};return q;}};
 const overview=load('lib/dashboard-data.ts',{'./supabase':{supabase:schemaDb}});
 const good=await overview.dashboardOverview({isAdmin:true});assert.equal(good.leads.length,1);assert.equal(good.people.length,1);assert.equal(good.metrics[0].total,6);assert.equal(good.meetingCount,3);assert.equal(Object.keys(good.errors).length,0);
 assert(!seen.some(q=>q.table==='leads'&&q.columns.split(',').includes('status')));
 failRecent=true;
 const partial=await overview.dashboardOverview({isAdmin:true});assert(partial.errors.leads);assert.equal(partial.people.length,1);assert.equal(partial.sites.length,1);assert.equal(partial.metrics[0].total,6);assert.equal(partial.meetingCount,3);assert.equal(partial.errors.people,undefined);
 failMeetings=true;const other=await overview.dashboardOverview({isAdmin:true,selected:'site-1',period:'7'});assert(other.errors.meetings);assert.equal(other.metrics[0].total,6);assert(seen.some(q=>q.filters.some(([k])=>k==='created_at')));
 console.log('Deployed-schema compatibility and independent dashboard section failure checks passed.');
 console.log('Dashboard checks passed: profile authentication, rate limits, self-only updates, role isolation, image validation/storage, and paginated database reads.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
