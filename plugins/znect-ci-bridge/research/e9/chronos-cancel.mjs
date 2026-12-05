// Research only: scoped cancellation of CircleCI run inventory. No deployment.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,cpSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
const root=resolve(process.argv[2]);
const pins={'src/read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65','src/network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814','src/security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca','src/providers/circleci.ts':'4cfeab524e8e2d8e0c8e32945d1bd32c0c2dd737','src/circleci-v3.ts':'9e739a3202013279951a65f17f8bde8846cd26f6'};
const sha=s=>createHash('sha256').update(s).digest('hex');
for(const [p,h] of Object.entries(pins)){const b=readFileSync(join(root,p));assert.equal(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),h,p);}
const dir=mkdtempSync(join(tmpdir(),'chronos-cancel-'));
writeFileSync(join(dir,'hook.mjs'),`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&s.startsWith('.')&&!/\\.[a-z]+$/i.test(s))return n(s+'.ts',c);throw e;}}`);
register(pathToFileURL(join(dir,'hook.mjs')));
function patch(s,a,b){assert.equal(s.split(a).length,2,a);return s.replace(a,b);}
function change(path,s){if(path==='src/network-budget.ts'){
 s=patch(s,'private readonly parent?: NetworkBudget) {','private readonly parent?: NetworkBudget, private readonly operationSignal?: AbortSignal) {');
 s=patch(s,'},this.now,this);','},this.now,this,this.operationSignal);');
 s=patch(s,'  assertTime(): void { this.parent?.assertTime();','  cancellationEnabled(): boolean {return Boolean(this.operationSignal);}\n  assertTime(): void { this.parent?.assertTime(); if(this.operationSignal?.aborted)throw Error("CircleCI operation cancelled.");');
 s=patch(s,'const parent=this.parent?.bodySignal(existing)??existing;','const parent=this.parent?.bodySignal(existing)??existing;\n    const signals=[local,...(parent?[parent]:[]),...(this.operationSignal?[this.operationSignal]:[])];');
 s=patch(s,'return parent?AbortSignal.any([parent,local]):local;','return signals.length>1?AbortSignal.any(signals):local;');
 s=patch(s,'return upstreamSignal ? AbortSignal.any([upstreamSignal, deadlineSignal]) : deadlineSignal;','const signals=[deadlineSignal,...(upstreamSignal?[upstreamSignal]:[]),...(this.operationSignal?[this.operationSignal]:[])];\n    return signals.length>1?AbortSignal.any(signals):deadlineSignal;');
 }else if(path==='src/security.ts'){
 // Reuse the already bounded, abort-aware stream consumer only for the opted-in budget.
 s=patch(s,'  const reader = response.body.getReader();\n  const chunks: Uint8Array[] = [];','  if(budget?.cancellationEnabled()){\n    const parts:Uint8Array[]=[];\n    const read=await consumeBoundedBytes(response,maxBytes,budget,part=>parts.push(part.slice()));\n    const bytes=new Uint8Array(read.bytesRead);let offset=0;\n    for(const part of parts){bytes.set(part,offset);offset+=part.length;}\n    return {text:new TextDecoder().decode(bytes),truncated:read.truncated};\n  }\n  const reader = response.body.getReader();\n  const chunks: Uint8Array[] = [];');
 }else if(path==='src/read-api.ts'){
 const anchor='const { project, connection, scope, adapter, budget } = getCircleCiAdapter(env, projectId, url.searchParams.get("connection_id") ?? undefined);';
 s=patch(s,anchor, 'const { project, connection, scope, adapter, budget } = getCircleCiAdapter(env, projectId, url.searchParams.get("connection_id") ?? undefined,undefined,undefined,false,new NetworkBudget(undefined,Date.now,undefined,request.signal));');
 }return s;}
const uuid=n=>'123e4567-e89b-42d3-a456-'+String(n).padStart(12,'0');
const pid=uuid(1),rid=uuid(2),workflows=Array.from({length:10},(_,i)=>({id:uuid(10+i),references:{run:{id:rid}},attributes:{name:'workflow-'+i,phase:'ended',current_outcome:'success'}}));
const run={id:rid,references:{project:{id:pid}},attributes:{phase:'ended',current_outcome:'success'}};
const token='fixture-circle-token',secret='fixture-raw-abort-reason',env={CIRCLECI_TOKEN:token,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:'fixture',name:'Fixture',repositories:[{fullName:'example/fixture'}],connections:[{id:'circle',provider:'circleci',projectSlug:'gh/example/fixture'}]}]})};
const url='https://bridge.invalid/api/v1/runs/'+rid+'?project_id=fixture&connection_id=circle',realFetch=globalThis.fetch;
const modes=['normal','rate','foreign','oversize','pre-abort','resolve-abort','headers-abort','body-abort'];
async function trial(api,mode){const c=new AbortController();let calls=0,afterAbort=0,abortedHeaders=0,cancelledBodies=0,fixtureError;const timers=new Set();
 function later(fn,ms){const id=setTimeout(()=>{timers.delete(id);fn();},ms);timers.add(id);return id;}
 const stop=()=>c.abort(Error(secret));if(mode==='pre-abort')stop();
 async function delay(signal){await new Promise((ok,bad)=>{if(signal.aborted){abortedHeaders++;bad(new DOMException('aborted','AbortError'));return;}const abort=()=>{clearTimeout(id);timers.delete(id);signal.removeEventListener('abort',abort);abortedHeaders++;bad(new DOMException('aborted','AbortError'));};const id=later(()=>{signal.removeEventListener('abort',abort);ok();},35);signal.addEventListener('abort',abort,{once:true});});}
 globalThis.fetch=async(input,init)=>{try{const u=new URL(String(input));assert.equal(u.origin,'https://circleci.com');assert.equal(init.method,'GET');assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+token);const p=u.pathname;calls++;if(c.signal.aborted)afterAbort++;
 if(p==='/api/v3/projects'){if(mode==='resolve-abort'){later(stop,2);await delay(init.signal);}return Response.json({data:[{id:pid,attributes:{slug:'gh/example/fixture'}}]});}
 if(p==='/api/v3/runs')return Response.json({data:[run],page:{next:null}});if(p==='/api/v3/runs/'+rid)return Response.json({data:run});if(p==='/api/v3/workflows')return Response.json({data:workflows,page:{next:null}});
 assert.equal(p,'/api/v3/jobs');const i=workflows.findIndex(w=>w.id===u.searchParams.get('filter[workflow_id]'));assert(i>=0);
 if(mode==='headers-abort'){if(i===0)stop();await delay(init.signal);}
 if(mode==='body-abort'){if(i===0)later(stop,2);let timer;return new Response(new ReadableStream({start(controller){timer=later(()=>controller.close(),80);},cancel(){cancelledBodies++;clearTimeout(timer);timers.delete(timer);}}));}
 if(mode==='rate'&&i===0)return new Response('',{status:429,headers:{'retry-after':'17'}});
 return Response.json({data:[{id:uuid(100+i),references:{project:{id:mode==='foreign'&&i===1?uuid(999):pid},workflow:{id:workflows[i].id}},attributes:{name:'job-'+i,phase:'completed',outcome:'success'}}],...(mode==='oversize'&&i===0?{padding:'x'.repeat(1000001)}:{})});
 }catch(e){if(e.name!=='AbortError')fixtureError=e;throw e;}};
 try{const t=performance.now(),res=await api.handleReadOnlyRequest(new Request(url,{signal:c.signal}),env),raw=await res.text();if(fixtureError)throw fixtureError;assert(!raw.includes(secret));assert(!raw.includes(token));const j=JSON.parse(raw);return {status:res.status,retry:res.headers.get('retry-after'),hash:sha(raw),calls,afterAbort,abortedHeaders,cancelledBodies,wall_ms:performance.now()-t,available:j.workflows?.filter(w=>w.jobs_status==='available').length??null,budget:j.network_budget??null};}finally{globalThis.fetch=realFetch;for(const id of timers)clearTimeout(id);}}
const rows=[],hashes={},modules={};
try{for(const kind of ['baseline','candidate']){const target=join(dir,kind);cpSync(join(root,'src'),join(target,'src'),{recursive:true});writeFileSync(join(target,'package.json'),' {"type":"module"}');hashes[kind]={};for(const p of Object.keys(pins)){const original=readFileSync(join(root,p),'utf8'),s=kind==='candidate'?change(p,original):original;writeFileSync(join(target,p),s);hashes[kind][p]=sha(s);}modules[kind]=await import(pathToFileURL(join(target,'src/read-api.ts')));}
 for(const mode of modes){const a=await trial(modules.baseline,mode),b=await trial(modules.candidate,mode);if(!mode.includes('abort')){assert.equal(b.hash,a.hash,mode);assert.equal(b.status,a.status);assert.equal(b.calls,a.calls);assert.equal(b.retry,a.retry);}else{assert.equal(b.afterAbort,0,mode);if(mode==='pre-abort')assert.equal(b.calls,0);if(mode==='resolve-abort'){assert.equal(b.calls,1);assert.equal(b.abortedHeaders,1);}if(mode==='headers-abort')assert(b.abortedHeaders>=1);if(mode==='body-abort'){assert.equal(b.cancelledBodies,10);assert.equal(b.available,0);} }
 rows.push({mode,baseline:a,candidate:b});console.error('PASS',mode,JSON.stringify({baseline:a,candidate:b}));}
 console.log(JSON.stringify({kind:'chronos-request-cancellation-native-handler',node:process.version,pins,hashes,rows,limitations:'Research-only temporary patch. No external traffic or deployment. One native fixture trial per case. Abort signal honored by header fixture, deliberately ignored by body fixture; best-effort stream cancel verified. Does not verify Workerd client disconnect propagation, combined/public/MCP request reconstruction, stalled headers from noncooperative fetch, or all routes. No public API cancellation status claim.'},null,2));
}finally{globalThis.fetch=realFetch;rmSync(dir,{recursive:true,force:true});}
