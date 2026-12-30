const fs=require('fs'),vm=require('vm'),ts=require('typescript'),assert=require('node:assert/strict');
let slots=[],cursor=0,effects=[],identity={id:'user-a'},failWrite=false,pendingRead=null;
const receipts=new Map();
const react={
 useRef(value){const i=cursor++;if(!slots[i])slots[i]={current:value};return slots[i];},
 useState(value){const i=cursor++;if(!(i in slots))slots[i]=typeof value==='function'?value():value;return [slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next;}];},
 useEffect(fn,deps){const i=cursor++,prev=slots[i];if(!prev||deps.some((value,j)=>value!==prev.deps[j])){prev?.cleanup?.();slots[i]={deps};effects.push(()=>{slots[i].cleanup=fn();});}}
};
const supabase={from:table=>{
 assert.equal(table,'lead_read_receipts');
 const query={uid:null,ids:[],select(){return this;},eq(key,value){assert.equal(key,'user_id');this.uid=value;return this;},in(key,value){assert.equal(key,'lead_id');this.ids=value;return this;},then(resolve){
 const result={data:this.ids.filter(id=>receipts.has(this.uid+':'+id)).map(lead_id=>({lead_id})),error:null};
 return (pendingRead||Promise.resolve(result)).then(resolve);
 },async upsert(row,options){assert.equal(options.ignoreDuplicates,true);if(failWrite)return {error:new Error('Denied')};receipts.set(row.user_id+':'+row.lead_id,true);return {error:null};}};
 return query;
}};
const m={exports:{}},deps={react,'@/lib/auth-context':{useAuth:()=>({user:identity})},'@/lib/supabase':{supabase}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('hooks/use-lead-read-state.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:m,exports:m.exports,require:n=>deps[n],Set});
let ids=['lead-1','lead-2'],result;
function render(){cursor=0;effects=[];result=m.exports.useLeadReadState(ids);effects.forEach(fn=>fn());return result;}
async function settle(){await new Promise(setImmediate);return render();}
async function main(){
 render();await settle();assert(result.isUnread('lead-1'));
 const marking=result.markRead('lead-1');render();assert(!result.isUnread('lead-1'));await marking;
 slots=[];render();await settle();assert(!result.isUnread('lead-1'));assert(result.isUnread('lead-2'));
 failWrite=true;await result.markRead('lead-2');render();assert(result.isUnread('lead-2'));assert(result.error.includes('Could not mark'));
 failWrite=false;await result.markRead('lead-2');render();assert(!result.isUnread('lead-2'));
 identity={id:'user-b'};render();await settle();assert(result.isUnread('lead-1'));assert(result.isUnread('lead-2'));
 // A delayed receipt fetch must not revive a bubble after the lead is opened.
 slots=[];let resolve;pendingRead=new Promise(r=>resolve=r);render();
 await result.markRead('lead-1');resolve({data:[],error:null});pendingRead=null;await settle();assert(!result.isUnread('lead-1'));
 console.log('Per-account unread state, persistence, optimistic read, failed-write rollback and fetch-race checks passed.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
