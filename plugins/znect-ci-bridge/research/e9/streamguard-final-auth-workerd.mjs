// Actual isolated Public Worker/SQLite Durable Objects, fake providers only.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,copyFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import miniflare from 'miniflare';
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const FixtureResponse=miniflare.Response??globalThis.Response;
const [baselineArg,candidateArg,receipt]=process.argv.slice(2);
assert(baselineArg&&candidateArg&&receipt);
const sha=s=>createHash('sha256').update(s).digest('hex');
const bundles=[resolve(baselineArg),resolve(candidateArg)],bundleHashes=bundles.map(p=>sha(readFileSync(p)));
assert.notEqual(...bundleHashes);
const dir=mkdtempSync(join(tmpdir(),'streamguard-final-auth-'));
const wrapper=String.raw`
import product from './product.js';export * from './product.js';
// Only the local harness wraps the real binding calls. No test header is passed
// into the product; no sensitive key or record is emitted in evidence.
export default {async fetch(request,env,ctx){
 const headers=new Headers(request.headers),phase=headers.get('x-fixture-phase');
 headers.delete('x-fixture-phase');
 if(!phase)return product.fetch(new Request(request,{headers}),env,ctx);
 const counts={session:0,quota:0,admission:0,read:0},seen=new Map();
 const control=new AbortController();
 let abortTask;
 const wrap=(ns,kind)=>({idFromName:n=>ns.idFromName(n),get:id=>({fetch:async(url,init)=>{
   counts[kind]++;
   const p=new URL(typeof url==='string'?url:url.url).pathname;
   if(kind==='session'){
     const key=String(id)+p,n=(seen.get(key)||0)+1;seen.set(key,n);
     if(n===2&&(p==='/session'||p==='/connection')){
       if(phase==='before'||phase==='abort'||phase==='deadline'){
         const gate=await env.FIXTURE_PROBE.fetch('https://probe.invalid/gate');await gate.text();
       }
       if(phase==='store-error')return Response.json({error:'fixture_store_error'},{status:503});
       if(phase==='after'){
         const response=await ns.get(id).fetch(url,init);
         const gate=await env.FIXTURE_PROBE.fetch('https://probe.invalid/gate');await gate.text();
         return response;
       }
     }
   }
   return ns.get(id).fetch(url,init);
 }})});
 if(phase==='abort')abortTask=env.FIXTURE_PROBE.fetch('https://probe.invalid/abort').then(async r=>{await r.text();control.abort();});
 const testEnv={...env,PUBLIC_SESSION_STORE:wrap(env.PUBLIC_SESSION_STORE,'session'),PUBLIC_QUOTA_STORE:wrap(env.PUBLIC_QUOTA_STORE,'quota'),
  PUBLIC_ADMISSION_LIMITER:{limit:async v=>{counts.admission++;return env.PUBLIC_ADMISSION_LIMITER.limit(v);}},
  PUBLIC_READ_LIMITER:{limit:async v=>{counts.read++;return env.PUBLIC_READ_LIMITER.limit(v);}}};
 const response=await product.fetch(new Request(request,{headers,signal:AbortSignal.any([request.signal,control.signal])}),testEnv,ctx);
 if(abortTask)ctx.waitUntil(abortTask);
 const output=new Response(response.body,response);
 for(const [k,v] of Object.entries(counts))output.headers.set('x-fixture-'+k,String(v));
 return output;
}};
`;
const uuid=n=>'123e4567-e89b-42d3-a456-'+String(n).padStart(12,'0');
const pid=uuid(1),jobId=uuid(3),workflowId=uuid(2),slug='gh/example/fixture',origin='https://bridge.example';
const cc='fixture-circle-token',gh='github_pat_fixture_read_only',marker='fixture output marker 7381';
const log=marker+'\nprogress '+cc+'\nwarning: '+gh+'\nlast\n';
const run={id:100,run_attempt:2,workflow_id:5,repository:{id:123,full_name:'example/forge'},status:'completed',conclusion:'failure',head_sha:'a'.repeat(40),head_branch:'main'};
const job={id:200,run_id:100,run_attempt:2,status:'completed',conclusion:'success',steps:[{number:1,name:'Test',status:'completed',conclusion:'success'}]};
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function bounded(p,label,ms=12000){let t;try{return await Promise.race([p,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error(label+' timed out')),ms);})]);}finally{clearTimeout(t);}}
const active=[];
async function launch(k){
 const d=join(dir,String(k));mkdirSync(d);copyFileSync(bundles[k],join(d,'product.js'));writeFileSync(join(d,'wrapper.mjs'),wrapper);
 const arm={calls:[],rejections:[],mode:'normal',providerStarted:deferred(),providerGate:deferred(),verifyStarted:deferred(),verifyGate:deferred(),abortGate:deferred()};
 const json=(data,status=200,headers={})=>new FixtureResponse(JSON.stringify(data),{status,headers:{'content-type':'application/json',...headers}});
 const logResponse=async()=>{
   if(arm.mode==='rate')return json({error:'fixture upstream throttle'},429,{'retry-after':'17'});
   if(arm.mode==='delayed'){arm.providerStarted.resolve();await arm.providerGate.promise;}
   if(arm.mode==='overlong')return new FixtureResponse('x'.repeat(65537),{headers:{'content-type':'text/plain'}});
   return new FixtureResponse(log,{headers:{'content-type':'text/plain'}});
 };
 const outboundService=async request=>{try{
   const u=new URL(request.url),p=u.pathname;assert.equal(request.method,'GET');arm.calls.push(u.origin+p);
   if(u.origin==='https://circleci.com'){
     assert.equal(request.headers.get('authorization'),'Bearer '+cc);
     if(p==='/api/v3/projects')return json({data:[{id:pid,attributes:{slug,name:'Fixture'}}]});
     if(p==='/api/v3/runs')return json({data:[],page:{next:null}});
     if(p==='/api/v3/jobs/'+jobId)return json({data:{id:jobId,references:{project:{id:pid},workflow:{id:workflowId}},attributes:{name:'build',outcome:'failed'}}});
     if(p==='/api/v3/jobs/'+jobId+'/stdout')return await logResponse();
   }
   if(u.origin==='https://api.github.com'){
     assert.equal(request.headers.get('authorization'),'Bearer '+gh);
     const suffix=p.toLowerCase().replace('/repos/example/forge','');
     if(suffix==='')return json({id:123,full_name:'Example/Forge'});
     if(suffix==='/actions/runs')return json({total_count:1,workflow_runs:[run]});
     if(suffix==='/actions/runs/100/attempts/2')return json(run);
     if(suffix==='/actions/jobs/200')return json(job);
     if(suffix==='/actions/jobs/200/logs'){
       if(arm.mode==='rate')return json({error:'fixture throttle'},429,{'retry-after':'17'});
       return new FixtureResponse(null,{status:302,headers:{location:'https://productionresultssa1.blob.core.windows.net/logs/job.txt?sig=fixture-signature'}});
     }
   }
   if(u.origin==='https://productionresultssa1.blob.core.windows.net'){
     assert.equal(p,'/logs/job.txt');assert.equal(request.headers.get('authorization'),null);assert.equal(request.headers.get('cookie'),null);return await logResponse();
   }
   throw Error('unexpected fixture provider route');
 }catch(e){arm.rejections.push(e.name);return json({error:'fixture rejected'},500);}};
 const probe=async request=>{const p=new URL(request.url).pathname;if(p==='/gate'){arm.verifyStarted.resolve();await arm.verifyGate.promise;return new FixtureResponse('released');}if(p==='/abort'){await arm.abortGate.promise;return new FixtureResponse('abort');}return new FixtureResponse('',{status:404});};
 const limiter=namespace_id=>({namespace_id,simple:{limit:1000,period:60}});
 const options={modules:[{type:'ESModule',path:join(d,'wrapper.mjs')},{type:'ESModule',path:join(d,'product.js')}],modulesRoot:d,compatibilityDate:'2026-11-11',compatibilityFlags:['nodejs_compat','enable_request_signal','global_fetch_strictly_public'],outboundService,serviceBindings:{FIXTURE_PROBE:probe},cf:false,
 bindings:{PUBLIC_SESSION_KEY:'a'.repeat(64),ZNECT_PUBLIC_SOURCE_SHA:'b'.repeat(40),PUBLIC_GITHUB_ACTIONS_ENABLED:'true',PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED:'true'},
 ratelimits:{PUBLIC_ADMISSION_LIMITER:limiter('1234567'),PUBLIC_READ_LIMITER:limiter('1234568')},
 durableObjects:{PUBLIC_SESSION_STORE:{className:'PublicSessionStore',useSQLite:true},PUBLIC_QUOTA_STORE:{className:'PublicQuotaStore',useSQLite:true}}};
 arm.mf=new Miniflare(convertV4MiniflareOptions(options));active.push(arm);
 arm.call=(path,{method='GET',token,payload,phase}={})=>arm.mf.dispatchFetch(origin+path,{method,headers:{origin,'cf-connecting-ip':'192.0.2.91',...(token?{authorization:'Bearer '+token}:{}),...(payload?{'content-type':'application/json'}:{}),...(phase?{'x-fixture-phase':phase}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
 return arm;
}
let seq=0;
async function session(a,kind,old){
 const persistent=kind.endsWith('saved'),github=kind.startsWith('github');
 const path=github?'/public/github-actions/'+(persistent?'web/connection':'session'):persistent?'/public/connection/web':'/public/session';
 const manual=old?.token??(++seq).toString(16).padStart(64,'c');
 const payload=github?{repository:'Example/Forge',repositoryId:123,token:gh,...(persistent?{retain:true}:{})}:{circleToken:cc,projects:[{name:'Fixture',repository:'https://github.com/example/fixture',circleProject:slug}],...(persistent?{retain:true,accessToken:manual}:{})};
 const created=await a.call(path,{method:'POST',payload});assert.equal(created.status,201,kind+' setup');
 const body=await created.json(),token=!github&&persistent?manual:body.webToken;assert(typeof token==='string');
 const cat=await a.call('/api/v1/projects',{token});assert.equal(cat.status,200,kind+' catalog');const {projects}=await cat.json();assert.equal(projects.length,1);const p=projects[0],connection=p.connections[0].id;
 const logPath=(github?'/api/v1/github-actions/jobs/gha-job:100:2:200/logs':'/api/v1/jobs/'+jobId+'/logs')+'?'+new URLSearchParams({project_id:p.id,connection_id:connection,view:'range',log_version:'2',max_chars:'1000',...(github?{}:{step_num:'1'})});
 return {kind,path,token,logPath,persistent,github};
}
function reset(a,mode='normal'){a.mode=mode;a.calls=[];a.rejections=[];a.providerStarted=deferred();a.providerGate=deferred();a.verifyStarted=deferred();a.verifyGate=deferred();a.abortGate=deferred();}
async function revoke(a,s){const r=await a.call(s.path,{method:'DELETE',token:s.token});assert.equal(r.status,204,s.kind+' revoke');}
async function read(a,p,s){const r=await bounded(p,s.kind+' read'),body=await r.text();assert.deepEqual(a.rejections,[]);
 for(const secret of [s.github?gh:cc,s.token,'fixture-signature'])assert(!body.includes(secret),'secret in response');
 const count={};for(const k of ['session','quota','admission','read']){const h=r.headers.get('x-fixture-'+k);assert(h!==null);count[k]=Number(h);assert(Number.isSafeInteger(count[k])&&count[k]>=0);}
 return {status:r.status,retry:r.headers.get('retry-after'),hash:sha(body),marker:body.includes(marker),count,provider_calls:a.calls.length};}
const rows=[];
try{
 const baseline=await launch(0),candidate=await launch(1);
 for(const kind of ['circleci-temporary','circleci-saved','github-temporary','github-saved']){
   const base=await session(baseline,kind),next=await session(candidate,kind);
   reset(baseline);reset(candidate);
   const b=await read(baseline,baseline.call(base.logPath,{token:base.token,phase:'count'}),base),c=await read(candidate,candidate.call(next.logPath,{token:next.token,phase:'count'}),next);
   assert.equal(b.status,200,kind);assert.equal(c.status,200,kind);assert(b.marker&&c.marker);assert.equal(c.hash,b.hash,kind+' byte parity');
   assert.equal(c.count.session,b.count.session+1,kind+' one extra DO read');for(const k of ['quota','admission','read'])assert.equal(c.count[k],b.count[k]);assert.equal(c.provider_calls,b.provider_calls);assert.equal(c.provider_calls,kind.startsWith('github')?5:3);
   rows.push({kind,scenario:'normal',baseline:b,candidate:c});
   for(const [a,s] of [[baseline,base],[candidate,next]]){
     reset(a,'rate');const rate=await read(a,a.call(s.logPath,{token:s.token,phase:'count'}),s);assert.equal(rate.status,429);assert.equal(rate.retry,'17');assert(!rate.marker);assert.equal(rate.count.session,b.count.session);rows.push({kind,scenario:'rate',arm:a===baseline?'baseline':'candidate',result:rate});
     reset(a,'delayed');const p=a.call(s.logPath,{token:s.token,phase:'count'});await bounded(a.providerStarted.promise,'provider gated');const atGate=a.calls.length;
     await revoke(a,s);a.providerGate.resolve();const result=await read(a,p,s);assert.equal(result.provider_calls,atGate);assert.equal(result.status,a===baseline?200:401,kind+' revoke during provider');assert.equal(result.marker,a===baseline);rows.push({kind,scenario:'revoked_during_provider',arm:a===baseline?'baseline':'candidate',result});
   }
 }
 for(const phase of ['before','after','store-error','abort','deadline','replacement']){
   reset(candidate);const s=await session(candidate,phase==='replacement'?'circleci-saved':'circleci-temporary');reset(candidate,phase==='replacement'?'delayed':'normal');
   const p=candidate.call(s.logPath,{token:s.token,phase:phase==='replacement'?'count':phase});
   let providerBeforeMutation;
   if(phase==='replacement'){
     await bounded(candidate.providerStarted.promise,'provider replacement gate');providerBeforeMutation=candidate.calls.length;await revoke(candidate,s);await session(candidate,s.kind,s);candidate.providerGate.resolve();
   }else if(phase!=='store-error'){
     await bounded(candidate.verifyStarted.promise,'verification gate');
     if(phase==='before'||phase==='after'){await revoke(candidate,s);candidate.verifyGate.resolve();}
     if(phase==='abort'){candidate.abortGate.resolve();}
     if(phase==='deadline'){await sleep(1750);}
   }
   try{
     const result=await read(candidate,p,s);const expected=phase==='after'?200:phase==='before'||phase==='replacement'?401:phase==='abort'?499:503;
     assert.equal(result.status,expected,phase);assert.equal(result.marker,phase==='after',phase+' no provisional payload');rows.push({kind:s.kind,scenario:phase,result,...(providerBeforeMutation===undefined?{}:{provider_calls_before_replacement:providerBeforeMutation})});
   }finally{candidate.verifyGate.resolve();candidate.abortGate.resolve();candidate.providerGate.resolve();}
 }
 const result={kind:'streamguard-final-auth-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,fixture_deadline_ms:1500,external_network:false,hosted_verified:false,limitations:'Actual local SQLite DO and actual bundled routes; providers synthetic. Counts are observed calls at test wrappers, not platform billed subrequests. One extra verification read only on successful managed Web v2 logs. Fixture deadline is not a production policy. Injected cancellation only; no proof of provider interruption, no MCP/OAuth/direct PAT/legacy acceptance. After-read race deliberately retained as positive counterexample to instantaneous revocation.'};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{for(const a of active){a.providerGate.resolve();a.verifyGate.resolve();a.abortGate.resolve();}await Promise.allSettled(active.map(a=>a.mf.dispose()));rmSync(dir,{recursive:true,force:true});}
