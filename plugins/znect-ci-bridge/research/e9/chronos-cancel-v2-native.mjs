// Research only. Real shared handler + synthetic transport. No credentials/network.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {prepare} from './chronos-cancel-v2-prepare.mjs';
const root=resolve(process.argv[2]),dir=mkdtempSync(join(tmpdir(),'chronos-v2-native-'));
writeFileSync(join(dir,'hook.mjs'),`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&s.startsWith('.')&&!/\\.[a-z]+$/i.test(s))return n(s+'.ts',c);throw e;}}`);
register(pathToFileURL(join(dir,'hook.mjs')));
const candidate=join(dir,'candidate'),receipt=prepare(root,candidate);
const load=(r,p)=>import(pathToFileURL(join(r,p)).href);
const api=await Promise.all([root,candidate].map(r=>load(r,'src/read-api.ts')));
const [secA,secB]=await Promise.all([root,candidate].map(r=>load(r,'src/security.ts')));
const [netA,netB]=await Promise.all([root,candidate].map(r=>load(r,'src/network-budget.ts')));
const sha=s=>createHash('sha256').update(s).digest('hex');
const uuid=n=>'123e4567-e89b-42d3-a456-'+String(n).padStart(12,'0');
const pid=uuid(1),rid=uuid(2),workflows=Array.from({length:10},(_,i)=>({id:uuid(10+i),references:{run:{id:rid}},attributes:{name:'workflow-'+i,phase:'ended',current_outcome:'success'}}));
const run={id:rid,references:{project:{id:pid}},attributes:{phase:'ended',current_outcome:'success'}};
const token='fixture-circle-token',secret='fixture-raw-abort-reason',env={CIRCLECI_TOKEN:token,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:'fixture',name:'Fixture',repositories:[{fullName:'example/fixture'}],connections:[{id:'circle',provider:'circleci',projectSlug:'gh/example/fixture'}]}]})};
const url='https://bridge.invalid/api/v1/runs/'+rid+'?project_id=fixture&connection_id=circle',realFetch=globalThis.fetch;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function bounded(p,label,ms=1200){let id;try{return await Promise.race([p,new Promise((_,reject)=>{id=setTimeout(()=>reject(Error(label+' failed to settle')),ms);})]);}finally{clearTimeout(id);}}
async function trial(mod,mode){const c=new AbortController();let calls=0,afterAbort=0,cancelledBodies=0,fixtureError;const late=[];
 const stop=()=>c.abort(Error(secret));if(mode==='pre-abort'||mode==='foreign-scope')stop();
 function body(status=200,neverCancel=false){return new Response(new ReadableStream({cancel(){cancelledBodies++;if(neverCancel)return new Promise(()=>{});}}),{status,headers:status===429?{'retry-after':'17'}:{}});}
 globalThis.fetch=async(input,init)=>{try{const u=new URL(String(input));assert.equal(u.origin,'https://circleci.com');assert.equal(init.method,'GET');assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+token);const p=u.pathname;calls++;if(c.signal.aborted)afterAbort++;
 if(p==='/api/v3/projects'){
  if(mode==='resolve-abort'||mode==='headers-never'||mode==='headers-late'){
   stop();if(mode==='headers-never')return new Promise(()=>{});if(mode==='headers-late')return new Promise(resolve=>late.push(()=>resolve(body())));throw new DOMException('aborted','AbortError');}
  return Response.json({data:[{id:pid,attributes:{slug:'gh/example/fixture'}}]});}
 if(p==='/api/v3/runs')return Response.json({data:[run],page:{next:null}});if(p==='/api/v3/runs/'+rid)return Response.json({data:run});if(p==='/api/v3/workflows')return Response.json({data:workflows,page:{next:null}});
 assert.equal(p,'/api/v3/jobs');const i=workflows.findIndex(w=>w.id===u.searchParams.get('filter[workflow_id]'));assert(i>=0);
 if(mode==='headers-abort'){if(i===0)stop();assert(init.signal.aborted);throw new DOMException('aborted','AbortError');}
 if(mode==='body-abort'){if(i===0)setTimeout(stop,5);return body(200,true);}
 if((mode==='rate'||mode==='rate-never-cancel'||mode==='rate-and-abort')&&i===0){if(mode==='rate-and-abort'){ // abort after headers have been observed, via cancellation callback below
   return new Response(new ReadableStream({cancel(){cancelledBodies++;stop();return new Promise(()=>{});}}),{status:429,headers:{'retry-after':'17'}});}
   return mode==='rate-never-cancel'?body(429,true):new Response('',{status:429,headers:{'retry-after':'17'}});}
 return Response.json({data:[{id:uuid(100+i),references:{project:{id:mode==='foreign'&&i===1?uuid(999):pid},workflow:{id:workflows[i].id}},attributes:{name:'job-'+i,phase:'completed',outcome:'success'}}],...(mode==='oversize'&&i===0?{padding:'x'.repeat(1000001)}:{})});
 }catch(e){if(e.name!=='AbortError')fixtureError=e;throw e;}};
 try{const response=await bounded(mod.handleReadOnlyRequest(new Request(mode==='foreign-scope'?url.replace('project_id=fixture','project_id=unknown'):url,{signal:c.signal}),env),mode);const raw=await response.text();if(fixtureError)throw fixtureError;assert(!raw.includes(secret));assert(!raw.includes(token));const j=JSON.parse(raw);for(const finish of late)finish();await sleep(5);return {status:response.status,retry:response.headers.get('retry-after'),hash:sha(raw),calls,afterAbort,cancelledBodies,body:j};}finally{globalThis.fetch=realFetch;}}
const rows=[];let decoderCases=0,budgetChecks=0;
try{
 for(const mode of ['normal','rate','foreign','oversize','foreign-scope']){const a=await trial(api[0],mode),b=await trial(api[1],mode);assert.equal(b.hash,a.hash,mode);assert.equal(b.status,a.status);assert.equal(b.calls,a.calls);assert.equal(b.retry,a.retry);rows.push({mode,baseline:{status:a.status,calls:a.calls,hash:a.hash},candidate:{status:b.status,calls:b.calls,hash:b.hash}});}
 for(const [mode,expectedCalls,expectedCancels] of [['pre-abort',0,0],['resolve-abort',1,0],['headers-abort',5,0],['body-abort',14,10],['headers-never',1,0],['headers-late',1,1]]){const b=await trial(api[1],mode);assert.equal(b.status,499,mode);assert.deepEqual(b.body,{error:'request_cancelled',incomplete:true});assert.equal(b.calls,expectedCalls,mode);assert.equal(b.afterAbort,0);assert.equal(b.cancelledBodies,expectedCancels);rows.push({mode,candidate:{status:b.status,calls:b.calls,afterAbort:b.afterAbort,cancelledBodies:b.cancelledBodies,hash:b.hash}});}
 for(const mode of ['rate-never-cancel','rate-and-abort']){const b=await trial(api[1],mode);assert.equal(b.status,429);assert.equal(b.retry,'17');assert.equal(b.cancelledBodies,1);rows.push({mode,candidate:{status:b.status,calls:b.calls,retry:b.retry,cancelledBodies:b.cancelledBodies}});}
 // Exhaustive split/truncation parity for BOM, invalid UTF-8, surrogate-boundary,
 // zero and empty bodies. Compare the same original decoder and byte budget.
 const bytesList=[new Uint8Array(),new TextEncoder().encode('\uFEFFHello 🚀 café 漢字'),Uint8Array.of(0xef,0xbb,0xbf,0xf0,0x9f,0x92,0xff,0xc0,0x80,0x61),Uint8Array.of(0xf0,0x9f,0x92,0xa9,0xef,0xbb,0xbf,0x80)];
 function stream(bytes,split){return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=split)c.enqueue(bytes.slice(i,i+split));c.close();}}));}
 for(const bytes of bytesList)for(let split=1;split<=Math.max(1,bytes.length);split++)for(let max=0;max<=bytes.length+1;max++){
  const a=new netA.NetworkBudget({requests:4,bytes:Math.max(1,bytes.length-1),ms:60000}),b=new netB.NetworkBudget({requests:4,bytes:Math.max(1,bytes.length-1),ms:60000},Date.now,undefined,new AbortController().signal);
  assert.deepEqual(await secB.readBoundedText(stream(bytes,split),max,b),await secA.readBoundedText(stream(bytes,split),max,a));assert.deepEqual(b.snapshot(),a.snapshot());decoderCases++;}
 // Preserve parent/request/byte/deadline limits. Abort is a distinct condition.
 const ac=new AbortController(),limits={requests:4,bytes:8,ms:100},parent=new netB.NetworkBudget(limits,Date.now,undefined,ac.signal),child=parent.forkHalf();child.begin();child.consumeBytes(3);assert.equal(parent.snapshot().requests_used,1);assert.equal(parent.snapshot().buffered_bytes,3);assert.equal(child.bytesRemaining(),1);assert.throws(()=>child.consumeBytes(2),/bytes/);budgetChecks++;
 ac.abort(Error(secret));assert(child.isCancelled());assert.throws(()=>child.begin(),/cancelled/);assert.throws(()=>child.bodySignal(),/cancelled/);assert.equal(parent.snapshot().requests_used,1);budgetChecks++;
 let now=0;const clock=new netB.NetworkBudget({requests:1,bytes:2,ms:10},()=>now,undefined,new AbortController().signal);clock.begin();assert.throws(()=>clock.begin(),/requests/);now=10;assert.throws(()=>clock.bodySignal(),/deadline/);budgetChecks++;
 // A provider ignoring the signal is no longer awaited beyond the budget.
 let cancelled=0,finish;globalThis.fetch=()=>new Promise(resolve=>{finish=resolve;});const deadline=new netB.NetworkBudget({requests:1,bytes:64,ms:20},Date.now,undefined,new AbortController().signal);await assert.rejects(bounded(secB.fetchWithSafeErrors('https://fixture.invalid',{method:'GET'},'Fixture',deadline),'deadline'),/timed out/);finish(new Response(new ReadableStream({cancel(){cancelled++;return new Promise(()=>{});}})));await sleep(5);assert.equal(cancelled,1);budgetChecks++;globalThis.fetch=realFetch;
 console.log(JSON.stringify({kind:'chronos-v2-native',node:process.version,source:receipt,rows,decoder_cases:decoderCases,budget_checks:budgetChecks,external_network:false,limitations:'Native fixture only; candidate 499 nonstandard research response, 429 precedence; best effort cancellation not remote termination. No strict Worker typecheck or hosted disconnect proof.'},null,2));
}finally{globalThis.fetch=realFetch;rmSync(dir,{recursive:true,force:true});}
