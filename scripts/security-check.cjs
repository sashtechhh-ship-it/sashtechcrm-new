const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(path,deps={}){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:m,exports:m.exports,require:n=>n in deps?deps[n]:require(n),Buffer,process,Request,Response,Uint8Array,BigInt,TextEncoder,URL,Promise,Set,Array,Object,JSON},{});return m.exports;}
const response={NextResponse:{json:(body,opts={})=>Response.json(body,opts)}};
async function main(){
 let db=null;
 const mfa=load('lib/mfa-security.ts');
 const perms=load('lib/permissions.ts');
 const aal2='header.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.signature';
 const aal1='header.'+Buffer.from(JSON.stringify({aal:'aal1'})).toString('base64url')+'.signature';
 assert.equal(mfa.hasVerifiedMfa(aal1),false);assert.equal(mfa.hasVerifiedMfa(aal2),true);assert.equal(mfa.hasVerifiedMfa('bad'),false);
 const security=load('lib/api-security.ts',{'next/server':response,'./mfa-security':mfa,'./server-supabase':{serverSupabase:()=>db},'./permissions':perms,crypto:require('crypto')});
 const req=(token)=>new Request('https://crm.test',token?{headers:{Authorization:'Bearer '+token}}:undefined);
 const profileDb=(row)=>({auth:{getUser:async()=>({data:{user:{id:'u1'}},error:null})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:row,error:null})})})})});
 const sales={id:'u1',email:'s@x.test',role:'sales',status:'active',is_super_admin:false,permissions:perms.TEMPLATES.find(t=>t.key==='sales').permissions()};

 // Server guards
 assert.equal((await security.requireAdmin(req())).error.status,503);
 db=profileDb({...sales,role:'admin',permissions:perms.fullPermissions()});
 assert.equal((await security.requireAdmin(req())).error.status,401,'no token');
 assert.equal((await security.requireAdmin(req(aal1))).error.status,403,'no MFA');
 assert.equal((await security.requireAdmin(req(aal2))).user.id,'u1','active admin');
 db=profileDb({...sales,role:'admin',status:'suspended',permissions:perms.fullPermissions()});
 assert.equal((await security.requireStaff(req(aal2))).error.status,403,'suspended admin');
 db=profileDb({...sales,role:'user',permissions:perms.fullPermissions()});
 assert.equal((await security.requireStaff(req(aal2))).error.status,403,'former client');
 db=profileDb(sales);
 assert.equal((await security.requireAdmin(req(aal2))).error.status,403,'sales is not admin');
 assert.equal((await security.requirePermission(req(aal2),'users','manage')).error.status,403,'sales cannot manage users');
 assert.equal((await security.requirePermission(req(aal2),'leads','view')).profile.id,'u1','sales sees leads');
 db=profileDb({...sales,role:'sales',is_super_admin:true,permissions:{}});
 assert.equal((await security.requirePermission(req(aal2),'users','manage')).profile.is_super_admin,true,'super admin can do everything');
 db=profileDb(null);
 assert.equal((await security.requireStaff(req(aal2))).error.status,403,'no profile');
 db.auth.getUser=async()=>({data:{user:null},error:new Error('bad token')});
 assert.equal((await security.requireStaff(req('bad'))).error.status,401);

 // Permission rules
 const admin={...sales,id:'a1',role:'admin',permissions:perms.fullPermissions()};
 const superAdmin={...admin,id:'s1',is_super_admin:true};
 assert.equal(perms.can(sales,'leads','delete'),false);
 assert.equal(perms.can({...admin,status:'suspended'},'leads','view'),false);
 assert.equal(perms.can({...superAdmin,permissions:perms.emptyPermissions()},'users','manage'),true);
 const n=perms.normalizePermissions({sites:'all',modules:{leads:['delete','bogus'],nope:['view']},leads:{scope:'all',tags:[' Hot ','Hot','x'.repeat(80)]}});
 assert.equal(JSON.stringify(n.modules),JSON.stringify({leads:['view','delete']}));assert.equal(n.leads.tags.length,2);assert.equal(n.leads.tags[1].length,40);
 const manager={...sales,id:'m1',role:'manager',permissions:perms.TEMPLATES.find(t=>t.key==='manager').permissions()};
 assert.match(perms.grantProblem({profile:manager,siteIds:['A']},{permissions:perms.fullPermissions(),siteIds:[]}),/don't have it yourself/);
 assert.match(perms.grantProblem({profile:{...manager,permissions:{...manager.permissions,sites:'selected'}},siteIds:['A']},{permissions:{...sales.permissions,sites:'selected'},siteIds:['B']}),/websites you can see/);
 assert.equal(perms.grantProblem({profile:superAdmin,siteIds:[]},{permissions:perms.fullPermissions(),siteIds:[]}),null);
 // Team lead scope (Phase 2): kept by normalize, unknown scopes fall back to own, and it can't be handed out by someone narrower
 assert.equal(perms.normalizePermissions({leads:{scope:'team'}}).leads.scope,'team');
 assert.equal(perms.normalizePermissions({leads:{scope:'everything'}}).leads.scope,'own');
 const own={...manager,permissions:{...manager.permissions,leads:{scope:'own',unassigned:false,tags:[]}}};
 const teamPerms={...manager.permissions,leads:{scope:'team',unassigned:false,tags:[]}};
 assert.match(perms.grantProblem({profile:own,siteIds:[]},{permissions:{...teamPerms,modules:{}},siteIds:[]}),/team leads/);
 assert.equal(perms.grantProblem({profile:{...manager,permissions:teamPerms},siteIds:[]},{permissions:{...teamPerms,modules:{}},siteIds:[]}),null);
 assert.equal(perms.grantProblem({profile:manager,siteIds:[]},{permissions:{...teamPerms,modules:{}},siteIds:[]}),null);
 assert.match(perms.describeAccess(teamPerms,[]).join(' '),/teams they manage/);
 const userAdmin=load('lib/user-admin.ts',{'next/server':response,'./permissions':perms,'./api-security':security});
 assert.match(userAdmin.manageProblem(admin,superAdmin,false),/Super Admin/,'admin cannot touch the super admin');
 assert.match(userAdmin.manageProblem(admin,{...admin,id:'a2'},false),/Admin accounts/,'admin cannot manage other admins');
 assert.match(userAdmin.manageProblem(manager,manager,true),/your own access/,'nobody changes their own access');
 assert.equal(userAdmin.manageProblem(superAdmin,admin,true),null);
 assert.equal(userAdmin.manageProblem(admin,sales,true),null);

 // Request helpers
 const json=()=>new Request('https://crm.test',{method:'POST',body:JSON.stringify({name:'hello'})});
 assert.equal((await security.readJson(json())).name,'hello');
 await assert.rejects(()=>security.readJson(json(),4),/Payload too large/);
 await assert.rejects(()=>security.readJson(new Request('https://crm.test',{method:'POST',body:'[]'})),/Invalid JSON/);
 const limiter={rpc:async()=>({data:false,error:null})};
 assert.equal((await security.rateLimit(limiter,'key',10)).status,429);
 limiter.rpc=async()=>({data:null,error:{message:'missing migration'}});
 assert.equal((await security.rateLimit(limiter,'key',10)).status,503);
 limiter.rpc=async()=>({data:true,error:null});
 assert.equal(await security.rateLimit(limiter,'key',10),null);
 const {csvCell}=load('lib/csv.ts');
 assert.equal(csvCell('=HYPERLINK("bad")'),'"\'=HYPERLINK(""bad"")"');
 assert.equal(csvCell('hello,world'),'"hello,world"');
 assert.equal(csvCell('  +cmd'),'"\'  +cmd"');

 // Contact CSV import parser (Phase 2)
 const crm=load('lib/crm.ts',{'./supabase':{supabase:{}},'./csv':{csvCell}});
 const parsed=crm.parseCsv('\ufeffFirst Name,Last Name,E-mail,Phone,Company\r\n"Doe, Jane",Smith,jane@x.com,555,"Acme ""Co"""\n,,,,\nBob,,,"1\n2",\n');
 assert.equal(parsed.length,3);assert.equal(parsed[1][0],'Doe, Jane');assert.equal(parsed[1][4],'Acme "Co"');assert.equal(parsed[2][3],'1\n2');
 const mapped=crm.csvToContacts(parsed);
 assert.equal(JSON.stringify(mapped.columns),JSON.stringify(['name','email','phone','company']));
 assert.equal(mapped.rows[0].name,'Doe, Jane Smith');assert.equal(mapped.rows[0].email,'jane@x.com');assert.equal(mapped.rows.length,2);
 // User management routes refuse callers without permission
 const denied={...security,requirePermission:async()=>({error:Response.json({error:'Denied'},{status:401})})};
 const deps={'next/server':response,'@/lib/api-security':denied,'@/lib/permissions':perms,'@/lib/user-admin':userAdmin};
 const users=load('app/api/admin/users/route.ts',deps);
 assert.equal((await users.POST(new Request('https://crm.test',{method:'POST',body:'{}'}))).status,401);
 assert.equal((await users.GET(new Request('https://crm.test'))).status,401);
 const password=load('app/api/admin/users/password/route.ts',deps);
 assert.equal((await password.POST(new Request('https://crm.test',{method:'POST',body:'{}'}))).status,401);
 const one=load('app/api/admin/users/[id]/route.ts',deps);
 const ctx={params:Promise.resolve({id:'00000000-0000-0000-0000-000000000001'})};
 assert.equal((await one.PATCH(new Request('https://crm.test',{method:'PATCH',body:'{}'}),ctx)).status,401);
 assert.equal((await one.DELETE(new Request('https://crm.test',{method:'DELETE'}),ctx)).status,401);

 // Reports & Analytics maths (pure functions, no database)
 const same=(x,y,m)=>assert.equal(JSON.stringify(x),JSON.stringify(y),m);
 const rep=load('lib/report-data.ts',{'./supabase':{supabase:{}}});
 const T0=Date.parse('2026-12-01T10:00:00Z'),H=3600000,iso=t=>new Date(t).toISOString();
 const L=(id,o)=>({id,site_id:'s1',type:'form',source:'php-form',status:'new',assigned_to:null,created_at:iso(T0),lost_reason:null,...o});
 const leads=[
  L('a',{status:'won',assigned_to:'u1'}),
  L('b',{status:'lost',assigned_to:'u2',lost_reason:'Price too high',source:'webflow-form',site_id:'s2'}),
  L('c',{created_at:iso(T0+DAY_MS())}),
  L('d',{status:'contacted',assigned_to:'u1'}),
 ];
 function DAY_MS(){return 86400000;}
 const act=[
  {lead_id:'a',actor_id:'u1',kind:'status',detail:{from:'new',to:'contacted'},created_at:iso(T0+0.5*H)},
  {lead_id:'a',actor_id:'u1',kind:'status',detail:{from:'contacted',to:'won'},created_at:iso(T0+5*H)},
  {lead_id:'b',actor_id:null,kind:'note',detail:{},created_at:iso(T0+0.1*H)},
  {lead_id:'b',actor_id:'u2',kind:'status',detail:{from:'new',to:'qualified'},created_at:iso(T0+30*H)},
  {lead_id:'b',actor_id:'u2',kind:'status',detail:{from:'qualified',to:'lost'},created_at:iso(T0+40*H)},
  {lead_id:'d',actor_id:'u1',kind:'note',detail:{},created_at:iso(T0+2*H)},
 ];
 const first=rep.firstResponse(act);
 assert.equal(rep.responseHours(leads[0],first),0.5,'first response uses the earliest team action');
 assert.equal(rep.responseHours(leads[1],first),30,'website (null actor) activity is not a response');
 assert.equal(rep.responseHours(leads[2],first),null);
 const f=rep.funnel(leads,act);
 const row=k=>f.find(x=>x.stage===k);
 same([row('new').reached,row('new').recorded,row('new').inferred],[4,4,0]);
 same([row('contacted').reached,row('contacted').recorded,row('contacted').inferred],[3,2,1],'lost lead b skipped Contacted, so it is inferred');
 same([row('qualified').reached,row('qualified').recorded,row('qualified').inferred],[2,1,1]);
 same([row('negotiation').reached,row('negotiation').recorded],[1,0],'converted lead a never had Negotiation recorded');
 same([row('won').reached,row('won').recorded],[1,1]);
 const s=rep.summarize(leads,first);
 assert.equal(s.leads,4);assert.equal(s.converted,1);assert.equal(s.lost,1);assert.equal(s.open,2);
 assert.equal(s.conversion,25);assert.equal(s.winRate,50);assert.equal(s.noResponse,1,'only open leads without a reply are waiting');
 assert.equal(s.medianResponse,2);
 // honest comparisons
 assert.equal(rep.change(5,0,'count'),null,'no % change from zero');
 assert.equal(rep.change(5,null,'count'),null,'no change without an earlier period');
 same(rep.change(30,20,'points'),{value:10,unit:'pt'});
 same(rep.change(15,10,'count'),{value:50,unit:'%'});
 assert.equal(rep.previousRange('',''),null);
 same(rep.previousRange('2026-12-10T00:00:00.000Z','2026-12-20T00:00:00.000Z'),{from:'2026-11-30T00:00:00.000Z',to:'2026-12-10T00:00:00.000Z'});
 // filters
 const members=[{team_id:'t1',user_id:'u1'}];
 same(rep.applyFilters(leads,{team:'t1',owner:'',source:''},members).map(l=>l.id),['a','d']);
 same(rep.applyFilters(leads,{team:'',owner:'none',source:''},members).map(l=>l.id),['c']);
 same(rep.applyFilters(leads,{team:'',owner:'',source:'webflow-form'},members).map(l=>l.id),['b']);
 // full report
 const now=T0+10*86400000;
 const tasks=[
  {id:'k1',assigned_to:'u1',due_at:iso(T0+H),completed_at:iso(T0+2*H),created_at:iso(T0)},
  {id:'k2',assigned_to:'u1',due_at:iso(T0+3*H),completed_at:iso(T0+2*H),created_at:iso(T0)},
  {id:'k3',assigned_to:'u2',due_at:iso(T0+H),completed_at:null,created_at:iso(T0)},
  {id:'k4',assigned_to:'u2',due_at:null,completed_at:null,created_at:iso(T0)},
 ];
 const r=rep.buildReport({leads,prevLeads:[L('p',{created_at:iso(T0-5*86400000)})],activity:act,tasks,
  sites:[{id:'s1',site_url:'https://a.test'},{id:'s2',site_url:'https://b.test'},{id:'s3',site_url:'https://c.test'}],
  people:[{id:'u1',name:'Ann',role:'sales',status:'active'},{id:'u2',name:'Bob',role:'sales',status:'active'},{id:'u3',name:'Cy',role:'sales',status:'suspended'}],
  teams:[{id:'t1',name:'North'}],members,from:iso(T0-H),to:iso(T0+7*86400000),now,filters:{team:'',owner:'',source:''}});
 assert.equal(r.grain,'day');
 assert.equal(r.series.reduce((a,b)=>a+b.leads,0),4,'every lead lands in one bucket');
 same(r.sites.map(x=>[x.url,x.leads]),[['https://a.test',3],['https://b.test',1],['https://c.test',0]]);
 same(r.lostReasons,[{reason:'Price too high',count:1}]);
 same(r.people.map(p=>[p.name,p.assigned,p.converted,p.tasksDone,p.tasksOverdue]),[['Ann',2,1,2,0],['Bob',1,0,0,1]],'suspended people are left out; ranked by converted');
 assert.equal(r.tasks.onTime,1);assert.equal(r.tasks.late,1);assert.equal(r.tasks.overdue,1);assert.equal(r.tasks.open,2);
 assert.equal(r.responseBands.reduce((a,b)=>a+b.value,0),s.responded+s.noResponse);
 assert.equal(r.unassigned,1);
 assert.equal(r.teams[0].leads,2);
 assert.equal(r.prev.leads,1);
 const r2=rep.buildReport({leads,prevLeads:null,activity:act,tasks,sites:[],people:[],teams:[],members:[],from:'',to:'',now,filters:{team:'',owner:'',source:''}});
 assert.equal(r2.prev,null,'All time has nothing to compare with');
 assert.equal(r2.tasks.completed,2,'All time counts every completed task');

 // Visitor location helpers.
 const geo=load('lib/geo.ts');
 assert.equal(geo.flagEmoji('pk'),'\u{1F1F5}\u{1F1F0}');assert.equal(geo.flagEmoji('USA'),'');assert.equal(geo.flagEmoji(null),'');
 assert.equal(geo.cleanIp(' 203.0.113.9, 10.0.0.1'),'203.0.113.9');assert.equal(geo.cleanIp('[2001:4860::8888]:443'),'2001:4860::8888');
 assert.equal(geo.cleanIp('8.8.8.8:5060'),'8.8.8.8');assert.equal(geo.cleanIp('::ffff:8.8.4.4'),'8.8.4.4');
 for(const bad of ['999.1.1.1','1.2.3','abc','1.2.3.4.5','<script>','2001:::1',42,null])assert.equal(geo.cleanIp(bad),'',String(bad));
 for(const ip of ['10.1.2.3','192.168.0.1','172.20.1.1','127.0.0.1','100.64.0.1','169.254.1.1','::1','fd00::1','fe80::1'])assert.equal(geo.isPublicIp(ip),false,ip);
 for(const ip of ['8.8.8.8','172.32.0.1','2001:4860:4860::8888'])assert.equal(geo.isPublicIp(ip),true,ip);
 const headers=new Map(Object.entries({'x-vercel-ip-country':'PK','x-vercel-ip-city':'Lahore%20Cantt','x-vercel-ip-country-region':'PB','x-vercel-ip-latitude':'31.5'}));
 const vg=geo.geoFromVercelHeaders({get:k=>headers.get(k)??null});
 same([vg.country,vg.city,vg.region,vg.geo.latitude,vg.geo.source],['PK','Lahore Cantt','PB',31.5,'vercel']);
 assert.equal(geo.geoFromVercelHeaders({get:()=>null}),null);
 const who=geo.geoFromIpwhois({success:true,country:'United States',country_code:'US',region:'California',city:'San Jose',postal:'95025',latitude:37.3,longitude:-121.9,timezone:{id:'America/Los_Angeles'},connection:{asn:15169,isp:'Google LLC',type:'hosting'}});
 same([who.country,who.city,who.geo.timezone,who.geo.asn,who.geo.connection],['US','San Jose','America/Los_Angeles','15169','hosting']);
 assert.equal(geo.geoFromIpwhois({success:false}),null);assert.equal(geo.geoFromIpapi({error:true}),null);
 const merged=geo.mergeGeo({country:'PK',city:undefined,geo:{source:'vercel',latitude:1}},who);
 same([merged.country,merged.city,merged.geo.source,merged.geo.latitude],['PK','San Jose','vercel, ipwho.is',1],'first result wins field by field');
 assert.equal(geo.locationLabel({geo_city:'Lahore',geo_country:'PK',geo_country_name:'Pakistan'}),'Lahore, PK');
 assert.equal(geo.locationLabel({geo_country:'PK',geo_country_name:'Pakistan'}),'Pakistan');assert.equal(geo.locationLabel({}),'');
 // Forwarded visitor details never come from the website server's own address.
 const visitor=load('lib/visitor.ts',{'./geo':geo,'./server-supabase':{},'./client-ip':load('lib/client-ip.ts')});
 const vreq=new Request('https://crm.test/api/wp-lead',{method:'POST',headers:{'x-forwarded-for':'52.1.1.1','x-visitor-country':'gb','x-visitor-city':'London'}});
 const fv=visitor.forwardedVisitor(vreq,{visitor_ip:'81.2.69.160'},{ip_address:'1.1.1.1',user_agent:'UA'});
 same([fv.ip,fv.userAgent,fv.known.country,fv.known.city],['81.2.69.160','UA','GB','London']);
 assert.equal(visitor.forwardedVisitor(new Request('https://crm.test',{headers:{'x-forwarded-for':'52.1.1.1'}}),{},{}).ip,'','the request address is the website server, not the visitor');
 same(visitor.visitorColumns({ip:'',userAgent:'',known:null}),{visitor_ip:null,user_agent:null,geo_country:null,geo_country_name:null,geo_region:null,geo_city:null,geo:{}});

 // Real visitor address behind proxies.
 const cip=load('lib/client-ip.ts');
 const HB=o=>({get:k=>o[k.toLowerCase()]??null});
 assert.equal(cip.clientIp(HB({'x-forwarded-for':'6.6.6.6, 81.2.69.160'})),'81.2.69.160','rightmost hop wins; the left is visitor-written');
 assert.equal(cip.clientIp(HB({'x-forwarded-for':'81.2.69.160, 162.158.1.1','cf-connecting-ip':'81.2.69.160','x-real-ip':'162.158.1.1'})),'81.2.69.160','Cloudflare edge is skipped');
 assert.equal(cip.clientIp(HB({'x-forwarded-for':'1.1.1.1, 104.16.5.5','cf-connecting-ip':'81.2.69.161'})),'81.2.69.161','via Cloudflare its header names the visitor');
 assert.equal(cip.clientIp(HB({'x-forwarded-for':'81.2.69.160','cf-connecting-ip':'9.9.9.9'})),'81.2.69.160','CF-Connecting-IP is ignored when Cloudflare was not in the path');
 assert.equal(cip.clientIp(HB({'x-forwarded-for':'81.2.69.160, 10.0.0.5, 127.0.0.1'})),'81.2.69.160','local proxies are skipped');
 assert.equal(cip.clientIp(HB({'x-vercel-forwarded-for':'81.2.69.160','x-forwarded-for':'7.7.7.7'})),'81.2.69.160','Vercel platform header wins');
 assert.equal(cip.clientIp(HB({'x-vercel-forwarded-for':'172.68.1.1','cf-connecting-ip':'2a01:4f8::1'})),'2a01:4f8::1','Cloudflare in front of Vercel');
 assert.equal(cip.clientIp(HB({'x-real-ip':'81.2.69.160'})),'81.2.69.160');
 assert.equal(cip.clientIp(HB({'x-forwarded-for':'81.2.69.160, 203.0.113.9'}),{trustedProxies:['203.0.113.0/24']}),'81.2.69.160','custom trusted proxies');
 assert.equal(cip.clientIp(HB({'x-forwarded-for':'81.2.69.160, 45.1.2.3'}),{trustedProxies:['45.1.2.0/24']}),'81.2.69.160');
 assert.equal(cip.clientIp(HB({'x-forwarded-for':'evil, 10.0.0.1'})),'','junk in the chain is not trusted');
 assert.equal(cip.clientIp(HB({})),'');assert.equal(cip.clientIp(HB({'x-forwarded-for':'192.168.1.4'})),'');
 assert.equal(cip.inCidr('2606:4700:10::1','2606:4700::/32'),true);assert.equal(cip.inCidr('2606:4701::1','2606:4700::/32'),false);
 assert.equal(cip.isCloudflareIp('173.245.63.255'),true);assert.equal(cip.isCloudflareIp('173.245.64.0'),false);
 assert.equal(cip.parseIp('[2001:4860::8888]:443'),'2001:4860::8888');assert.equal(cip.parseIp('01.2.3.4'),'');
 same(cip.visitorHeaders({headers:HB({'x-vercel-forwarded-for':'81.2.69.160','user-agent':'UA','x-vercel-ip-country':'GB','x-vercel-ip-city':'S%C3%A3o%20Paulo','x-vercel-ip-timezone':'Europe/London'})}),
  {'x-visitor-ip':'81.2.69.160','x-visitor-user-agent':'UA','x-visitor-country':'GB','x-visitor-city':'S%C3%A3o%20Paulo','x-visitor-timezone':'Europe%2FLondon'});
 same(cip.visitorHeaders({headers:HB({'x-forwarded-for':'5.5.5.5, 162.158.0.1','cf-connecting-ip':'81.2.69.160','cf-ipcountry':'pk','x-vercel-ip-country':'US'})}),
  {'x-visitor-ip':'81.2.69.160','x-visitor-country':'PK'});
 same(cip.visitorHeaders({headers:HB({'cf-ipcountry':'PK'})}),{});
 const tzReq=new Request('https://crm.test',{headers:{'x-visitor-ip':'81.2.69.160','x-visitor-country':'GB','x-visitor-timezone':'Europe%2FLondon'}});
 assert.equal(visitor.forwardedVisitor(tzReq,{},{}).known.geo.timezone,'Europe/London');
 const browserReq=new Request('https://crm.test',{headers:{origin:'https://site.test','sec-fetch-mode':'cors','x-forwarded-for':'81.2.69.160'}});
 assert.equal(visitor.forwardedVisitor(browserReq,{},{}).ip,'81.2.69.160','a browser post is the visitor');
 // The WordPress plugin carries its own copy of the PHP visitor resolver: it must match.
 {const php=fs.readFileSync('integrations/php/visitor-ip.php','utf8'),plugin=fs.readFileSync('wordpress-plugin/seo-dashboard-connector.php','utf8');
  const cls=php.slice(php.indexOf("if (!class_exists('Crm_Visitor_Ip')) {")).trim();
  assert.ok(plugin.includes(cls),'wordpress-plugin copy of visitor-ip.php is out of date');}
 // Customers form rules.
 const cust=load('lib/customers.ts');
 const draft={name:' Ann ',email:' ANN@X.COM ',phone:'+92 300 1234567',platform:' Toptal ',project_name:'',work_status:'in_progress',assigned_to:''};
 same(cust.customerPayload(draft).row,{name:'Ann',email:'ann@x.com',phone:'+92 300 1234567',platform:'Toptal',project_name:null,work_status:'in_progress',assigned_to:null});
 assert.ok(cust.customerPayload({...draft,name:'  '}).error);assert.ok(cust.customerPayload({...draft,email:'nope'}).error);
 assert.ok(cust.customerPayload({...draft,platform:''}).error);assert.ok(cust.customerPayload({...draft,work_status:'done'}).error);
 assert.equal(cust.todayIso(new Date(2026,0,5)),'2026-01-05');
 // Floating menus open upward near the bottom of the window and stay on screen.
 const menuMod=load('lib/menu-position.ts');
 const down=menuMod.placeMenu({top:100,bottom:130,right:900},{width:200,height:180},{width:1000,height:800});
 same([down.up,down.top,down.left],[false,134,700]);
 const up=menuMod.placeMenu({top:700,bottom:730,right:900},{width:200,height:180},{width:1000,height:800});
 same([up.up,up.top],[true,516]);
 const edge=menuMod.placeMenu({top:100,bottom:130,right:120},{width:200,height:180},{width:1000,height:800});
 assert.equal(edge.left,8,'never off the left edge');
 assert.ok(perms.MODULES.customers&&perms.fullPermissions().modules.customers.includes('delete'),'Customers is a permission module');
 same(perms.normalizePermissions({modules:{customers:['edit','fly']}}).modules.customers,['view','edit']);
 console.log('Security guards, permission rules, Super Admin protection, bounded-body, rate-limit, CSV, report maths, visitor location, customers, menus and unauthorized user-management checks passed.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
