const fs=require('fs'),os=require('os'),path=require('path'),assert=require('node:assert/strict'),{spawn}=require('child_process');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const root=path.resolve(__dirname,'..');let env=fs.readFileSync(path.join(root,'.env'),'utf8');const envUrl=env.match(/^NEXT_PUBLIC_SUPABASE_URL\s*=\s*["']?([^\s"']+)/m)?.[1];if(!envUrl)throw new Error('Public Supabase URL needed for browser fixtures.');const host=new URL(envUrl).hostname;
const fixtureUser='11111111-1111-4111-8111-111111111111',siteId='22222222-2222-4222-8222-222222222222';
let client=false;const now=new Date().toISOString();const user={id:fixtureUser,email:'admin@example.test',aud:'authenticated',role:'authenticated',created_at:now,last_sign_in_at:now,app_metadata:{provider:'email',providers:['email']},user_metadata:{full_name:'Demo Admin'}};
const jwt=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:fixtureUser,exp:Math.floor(Date.now()/1000)+3600,aud:'authenticated',role:'authenticated'})).toString('base64url')+'.test';
const session={access_token:jwt,refresh_token:'browser-fixture-token',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user};
const site={id:siteId,site_url:'https://example.test',lead_value:25,created_at:now,platform:'wordpress'};
const people=[{id:fixtureUser,email:user.email,full_name:'Demo Admin',role:'admin'},{id:'33333333-3333-4333-8333-333333333333',email:'client@example.test',full_name:'Client Person',role:'user'}];
const leads=[{id:'44444444-4444-4444-8444-444444444444',site_id:siteId,created_at:now,type:'form',source:'crm-schedule-form',status:'new',data:{fields:{name:'Fixture Customer',email:'customer@example.test'},booking_request_id:'booking'} }];
let proc,ws;const calls=new Map();let next=0;const consoleErrors=[],observed=[];
async function main(){
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'crm-browser-'));
 const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
 proc=spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=9225','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
 let pages;for(let i=0;i<50;i++){try{pages=await(await fetch('http://127.0.0.1:9225/json')).json();break;}catch{await delay(200);}}if(!pages)throw new Error('Chrome did not start.');
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;calls.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 ws.onmessage=async event=>{const m=JSON.parse(event.data);if(m.id){const pending=calls.get(m.id);if(pending){calls.delete(m.id);m.error?pending.reject(new Error(JSON.stringify(m.error))):pending.resolve(m.result);}return;}if(m.method==='Runtime.exceptionThrown')consoleErrors.push(m.params.exceptionDetails.text);if(m.method!=='Fetch.requestPaused')return;const p=m.params,url=new URL(p.request.url);observed.push(p.request.url);let data=[],status=200,headers=[{name:'Content-Type',value:'application/json'},{name:'Access-Control-Allow-Origin',value:'http://localhost:3020'},{name:'Access-Control-Allow-Headers',value:'*'},{name:'Access-Control-Expose-Headers',value:'Content-Range'}];
 if(p.request.method==='OPTIONS'){status=204;}else if(url.pathname.includes('/auth/v1/')){data=url.pathname.endsWith('/token')?session:user;}else if(url.pathname.endsWith('/profiles')){data=url.searchParams.has('id')?{...people[0],role:client?'user':'admin'}:people;}else if(url.pathname.endsWith('/site_dashboard'))data=[site];else if(url.pathname.endsWith('/leads')){data=leads;if(p.request.method==='HEAD'){headers.push({name:'Content-Range',value:'0-0/'+(url.searchParams.get('type')==='eq.call'?2:url.searchParams.get('type')==='eq.form'?10:12)});data=[];}}else if(url.pathname.endsWith('/booking_requests')){headers.push({name:'Content-Range',value:'0-0/3'});}else if(url.pathname.endsWith('/booking_pages'))data=[{id:'booking',title:'Discovery',site_id:siteId}];else if(url.pathname.endsWith('/user_site_access'))data=[{user_id:people[1].id,site_id:siteId}];
 try{await send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:status,responseHeaders:headers,body:Buffer.from(status===204?'':JSON.stringify(data)).toString('base64')});}catch{}
 };
 await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'+host+'/*',requestStage:'Request'}]});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem('+JSON.stringify('sb-'+host.split('.')[0]+'-auth-token')+','+JSON.stringify(JSON.stringify(session))+');'});
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.text);return r.result.value;};
 async function until(expression){for(let i=0;i<120;i++){if(await evaluate(expression))return;await delay(500);}throw new Error('Browser assertion timed out: '+expression);}
 async function navigate(route){await send('Page.navigate',{url:'http://localhost:3020'+route});await until('document.readyState === "complete"');}
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false});
 await navigate('/dashboard');await until('document.body.innerText.includes("Fixture Customer")');
 assert(await evaluate('document.querySelector(".crm-sidebar") !== null'));
 assert(await evaluate('document.body.innerText.includes("12") && document.body.innerText.includes("Meeting bookings")'));
 await evaluate('document.querySelector(".crm-collapse").click()');await delay(350);assert.equal(await evaluate('Math.round(document.querySelector(".crm-sidebar").getBoundingClientRect().width)'),80);
 await evaluate('document.querySelector(".crm-collapse").click()');await delay(350);
 const desktop=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(os.tmpdir(),'crm-dashboard-desktop.png'),Buffer.from(desktop.data,'base64'));
 await evaluate('document.querySelector("select[aria-label=\\"Dashboard date range\\"]").value="7";document.querySelector("select[aria-label=\\"Dashboard date range\\"]").dispatchEvent(new Event("change",{bubbles:true}))');await until('!document.querySelector("[aria-label=\\"Refresh dashboard\\"]").disabled');
 assert(observed.some(url=>new URL(url).searchParams.get('created_at')?.startsWith('gte.')));
 await evaluate("document.querySelector(\"button[aria-controls=\\\"account-dropdown\\\"]\").click()");await until("document.getElementById(\"account-dropdown\") !== null");await evaluate("document.querySelector(\"button[aria-controls=\\\"account-dropdown\\\"]\").click()");
 await navigate('/dashboard/users');await until('document.body.innerText.includes("Client Person")');assert(await evaluate('document.body.innerText.includes("example.test")'));
 await navigate('/dashboard/roles');await until('document.body.innerText.includes("Permission Matrix")');
 await navigate('/dashboard/capabilities');await until('document.body.innerText.includes("Administrator capabilities")');
 await navigate('/dashboard/settings');await until('document.querySelector("input[type=file]") !== null');
 await navigate('/dashboard/profile');await until('document.body.innerText.includes("My Profile")');
 await navigate('/dashboard/activity');await until('document.body.innerText.includes("Lead received: Fixture Customer")');
 await navigate('/dashboard');await until('document.body.innerText.includes("Fixture Customer")');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await delay(400);
 assert.equal(await evaluate('document.documentElement.scrollWidth<=window.innerWidth'),true);
 await evaluate('document.querySelector("button[aria-label=\\"Open navigation\\"]").click()');await delay(350);assert(await evaluate('document.querySelector(".crm-shell").classList.contains("crm-mobile-open")'));
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await delay(200);assert(!(await evaluate('document.querySelector(".crm-shell").classList.contains("crm-mobile-open")')));
 await evaluate("document.querySelector(\"button[aria-label=\\\"Switch to dark mode\\\"]\").click()");await until("document.documentElement.classList.contains(\"dark\")");assert.equal(await evaluate('localStorage.getItem("theme")'),'dark');const mobile=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(os.tmpdir(),'crm-dashboard-mobile-dark.png'),Buffer.from(mobile.data,'base64'));
 client=true;await navigate('/dashboard');await until('document.body.innerText.includes("Client account") && document.body.innerText.includes("Fixture Customer")');assert(!(await evaluate('Array.from(document.querySelectorAll(".crm-sidebar a")).some(a=>a.getAttribute("href")==="/dashboard/addaccess")')));
 await navigate('/dashboard/bookings');await until('document.body.innerText.includes("Administrator access is required.")');
 assert.equal(consoleErrors.length,0,consoleErrors.join('\n'));
 console.log('Dashboard browser checks passed: real-data fixtures, filters, sidebar collapse, users, roles, profile/settings, activity, mobile width/navigation, dark mode, and client access guards.');
 console.log('Screenshots: '+path.join(os.tmpdir(),'crm-dashboard-desktop.png')+' and '+path.join(os.tmpdir(),'crm-dashboard-mobile-dark.png'));
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{if(ws)ws.close();if(proc)proc.kill();});
