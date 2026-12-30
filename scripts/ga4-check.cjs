const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(path,deps={},environment={}){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:m,exports:m.exports,require:n=>n in deps?deps[n]:require(n),Buffer,process:{env:environment},Date,Intl,Request,Response,Map,console});return m.exports;}
const helpers=load('lib/ga4-report.ts');
const range=helpers.analyticsRange('2026-10-10','2026-10-12');
assert.throws(()=>helpers.analyticsRange('2026-02-30','2026-03-01'));
assert.throws(()=>helpers.analyticsRange('2026-10-12','2026-10-10'));
assert.throws(()=>helpers.analyticsRange('2020-01-01','2026-01-01'));
const requests=helpers.analyticsRequests('123',range);
assert.equal(requests[2].dimensionFilter.filter.stringFilter.value,'Organic Search');
const row=(sessions,views,users)=>({metricValues:[sessions,views,users].map(n=>({value:String(n)}))});
const daily={rows:[{...row(10,20,8),dimensionValues:[{value:'20261010'}]},{...row(12,30,8),dimensionValues:[{value:'20261012'}]}],metadata:{timeZone:'Asia/Karachi'}};
const total={rows:[row(22,50,10)]},organic={rows:[row(4,9,3)],metadata:{subjectToThresholding:true}};
const report=helpers.analyticsResponse(daily,total,organic,range);
assert.equal(report.rows.length,3);assert.equal(report.rows[1].users,0);assert.equal(report.totals.users,10);assert.equal(report.totals.organicUsers,3);assert.equal(report.thresholded,true);
let admin=true,access=false,calls=[],upstreamError=false;
const db={auth:{getUser:async()=>({data:{user:{id:'user'}},error:null})},from:table=>{const q={select:()=>q,eq:()=>q,in:()=>q,limit:()=>q,maybeSingle:async()=>({data:{role:admin?'admin':'user'}}),then:resolve=>Promise.resolve({data:table==='sites'?[{id:'site'}]:access?[{id:'assignment'}]:[]}).then(resolve)};return q;}};
class Analytics{async runReport(r){calls.push(r);if(upstreamError)throw Object.assign(new Error('Private upstream details'),{code:7});return [r.dimensionFilter?organic:r.dimensions?daily:total];}}
const route=load('app/api/analytics/route.ts',{'next/server':{NextResponse:{json:(data,opts)=>Response.json(data,opts)}},'@google-analytics/data':{BetaAnalyticsDataClient:Analytics},'@/lib/server-supabase':{serverSupabase:()=>db},'@/lib/api-security':{readJson:req=>req.json(),rateLimit:async()=>null},'@/lib/mfa-security':load('lib/mfa-security.ts'),'@/lib/ga4-report':helpers},{GA4_CLIENT_EMAIL:'test-service',GA4_PRIVATE_KEY:'test-private'});
const req=(auth=true,body={propertyId:'123',...range})=>new Request('https://crm.test',{method:'POST',headers:auth?{Authorization:'Bearer h.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.s'}:{},body:JSON.stringify(body)});
async function main(){
 assert.equal((await route.POST(req(false))).status,401);
 admin=false;assert.equal((await route.POST(req())).status,403);assert.equal(calls.length,0);
 access=true;const r=await route.POST(req());assert.equal(r.status,200);assert.equal(calls.length,3);
 const data=await r.json();assert.equal(data.totals.users,10);assert.equal(data.totals.organicUsers,3);assert.equal(calls[0].dateRanges[0].startDate,range.startDate);
 assert.equal((await route.POST(req(true,{propertyId:'G-ABC',...range}))).status,400);
 upstreamError=true;const bad=await route.POST(req());assert.equal(bad.status,403);assert(!(await bad.text()).includes('Private upstream details'));
 console.log('GA4 access control, selected dates, organic filtering, whole-range totals and safe errors checks passed.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
