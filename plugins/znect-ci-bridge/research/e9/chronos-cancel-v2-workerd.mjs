// Actual bundled local Worker with a test-only request/signal wrapper. No network.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,copyFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import miniflare from 'miniflare';
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const FixtureResponse=miniflare.Response??globalThis.Response;
const [edition,baselineArg,candidateArg,receipt]=process.argv.slice(2);
assert(['standard','combined','public'].includes(edition)&&baselineArg&&candidateArg&&receipt);
const sha=s=>createHash('sha256').update(s).digest('hex');
const bundles=[resolve(baselineArg),resolve(candidateArg)],bundleHashes=bundles.map(p=>sha(readFileSync(p)));assert.notEqual(...bundleHashes);
const dir=mkdtempSync(join(tmpdir(),'chronos-v2-workerd-'));
const wrapper=`import product from './product.js';export * from './product.js';
export default {async fetch(request,env,ctx){
  const mode=request.headers.get('x-chronos-fixture-mode');if(!mode)return product.fetch(request,env,ctx);
  const headers=new Headers(request.headers);headers.delete('x-chronos-fixture-mode');
  if(mode==='disconnect'){
    const signal=request.signal;let timer;
    const observed=new Promise(resolve=>{if(signal.aborted){resolve(true);return;}signal.addEventListener('abort',()=>resolve(true),{once:true});timer=setTimeout(()=>resolve(false),900);});
    ctx.waitUntil(observed.then(async value=>{clearTimeout(timer);await env.CHRONOS_PROBE.fetch('https://probe.invalid/signal?observed='+value);}));
    const r=await product.fetch(new Request(request,{headers,signal}),env,ctx);return r;
  }
  const stop=new AbortController();let gate;
  if(mode==='pre')stop.abort(new Error('fixture-private-abort-reason'));
  else if(mode==='gated')gate=env.CHRONOS_PROBE.fetch('https://probe.invalid/gate').then(async response=>{await response.text();stop.abort(new Error('fixture-private-abort-reason'));});
  else return new Response('invalid test mode',{status:400});
  const response=await product.fetch(new Request(request,{headers,signal:stop.signal}),env,ctx);
  if(gate)await gate;return response;
}};`;
const uuid=n=>'123e4567-e89b-42d3-a456-'+String(n).padStart(12,'0');
const pid=uuid(1),rid=uuid(2),workflows=Array.from({length:10},(_,i)=>({id:uuid(10+i),references:{run:{id:rid}},attributes:{name:'workflow-'+i,phase:'ended',current_outcome:'success'}}));
const slug='gh/example/fixture',run={id:rid,references:{project:{id:pid}},attributes:{phase:'ended',current_outcome:'success'}},cc='fixture-circle-token',web='fixture-web-token',origin='https://bridge.example';
const registry=JSON.stringify({version:1,projects:[{id:'fixture',name:'Fixture',repositories:[{fullName:'example/fixture'}],connections:[{id:'circle',provider:'circleci',projectSlug:slug}]}]});
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function bounded(p,label,ms=5000){let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timed out')),ms);})]);}finally{clearTimeout(timer);}}
let active=[];
async function launch(k,flag){
 const d=join(dir,`${k}-${flag?'enabled':'disabled'}`);const {mkdirSync}=await import('node:fs');mkdirSync(d);copyFileSync(bundles[k],join(d,'product.js'));writeFileSync(join(d,'wrapper.mjs'),wrapper);
 const arm={mode:'normal',calls:[],rejections:[],events:[],started:deferred(),gate:deferred(),closed:false,afterClose:0,token:web,project:'fixture',connection:'circle'};
 const out=(status,data,headers={})=>new FixtureResponse(JSON.stringify(data),{status,headers:{'content-type':'application/json',...headers}});
 const outboundService=async request=>{try{
   const u=new URL(request.url);assert.equal(u.origin,'https://circleci.com');assert.equal(request.method,'GET');assert.equal(request.headers.get('authorization'),'Bearer '+cc);
   const p=u.pathname;arm.calls.push(p+u.search);if(arm.closed)arm.afterClose++;
   if(p==='/api/v3/projects'){
    if(arm.mode==='gated'||arm.mode==='disconnect'){arm.started.resolve();arm.gate.resolve();await sleep(350);}
    return out(200,{data:[{id:pid,attributes:{slug,name:'Fixture'}}]});}
   if(p==='/api/v3/runs')return out(200,{data:[run],page:{next:null}});
   if(p==='/api/v3/runs/'+rid)return out(200,{data:run});
   if(p==='/api/v3/workflows')return out(200,{data:workflows,page:{next:null}});
   assert.equal(p,'/api/v3/jobs');const i=workflows.findIndex(w=>w.id===u.searchParams.get('filter[workflow_id]'));assert(i>=0);
   if(arm.mode==='rate'&&i===0)return out(429,{error:'fixture throttle'},{'retry-after':'17'});
   return out(200,{data:[{id:uuid(100+i),references:{project:{id:arm.mode==='foreign'&&i===1?uuid(999):pid},workflow:{id:workflows[i].id}},attributes:{name:'job-'+i,phase:'completed',outcome:'success'}}]});
 }catch(error){arm.rejections.push(error.name);return out(500,{error:'fixture rejected'});}};
 const probe=async request=>{const u=new URL(request.url);if(u.pathname==='/gate'){await arm.gate.promise;return new FixtureResponse('ready');}if(u.pathname==='/signal'){arm.events.push(u.searchParams.get('observed')==='true');return new FixtureResponse('ok');}return new FixtureResponse('',{status:404});};
 const limiter=namespace_id=>({namespace_id,simple:{limit:60,period:60}});
 const isPublic=edition==='public';
 const options={modules:[{type:'ESModule',path:join(d,'wrapper.mjs')},{type:'ESModule',path:join(d,'product.js')}],modulesRoot:d,compatibilityDate:'2026-11-11',compatibilityFlags:['nodejs_compat',...(flag?['enable_request_signal']:[]),...(isPublic?['global_fetch_strictly_public']:[])],outboundService,serviceBindings:{CHRONOS_PROBE:probe},cf:false,
  bindings:isPublic?{PUBLIC_SESSION_KEY:'a'.repeat(64),ZNECT_PUBLIC_SOURCE_SHA:'b'.repeat(40)}:{CIRCLECI_TOKEN:cc,WEB_ACCESS_TOKEN:web,MCP_ACCESS_TOKEN:'fixture-mcp-token',ZNECT_PROJECT_REGISTRY:registry},
  ratelimits:isPublic?{PUBLIC_ADMISSION_LIMITER:limiter('1234567'),PUBLIC_READ_LIMITER:limiter('1234568')}:{[edition==='standard'?'API_RATE_LIMITER':'MCP_RATE_LIMITER']:limiter('1234567')},
  ...(isPublic?{durableObjects:{PUBLIC_SESSION_STORE:{className:'PublicSessionStore',useSQLite:true},PUBLIC_QUOTA_STORE:{className:'PublicQuotaStore',useSQLite:true}}}:{})};
 arm.mf=new Miniflare(convertV4MiniflareOptions(options));active.push(arm);
 arm.call=(path,opts={})=>arm.mf.dispatchFetch(origin+path,{method:opts.method??'GET',headers:{origin,'cf-connecting-ip':'192.0.2.91',...(opts.token===null?{}:{authorization:'Bearer '+(opts.token??arm.token)}),...(opts.mode?{'x-chronos-fixture-mode':opts.mode}:{}),...(opts.payload?{'content-type':'application/json'}:{})},...(opts.payload?{body:JSON.stringify(opts.payload)}:{})});
 if(isPublic){const r=await arm.call('/public/session',{method:'POST',token:null,payload:{circleToken:cc,manualWebToken:'c'.repeat(64),manualMcpToken:'d'.repeat(64),projects:[{name:'Fixture',repository:'https://github.com/example/fixture',circleProject:slug}]}});assert.equal(r.status,201,'fixture session creation');const keys=await r.json();assert(typeof keys.webToken==='string');arm.token=keys.webToken;
  const cat=await arm.call('/api/v1/projects');assert.equal(cat.status,200);const projects=(await cat.json()).projects;assert.equal(projects.length,1);arm.project=projects[0].id;arm.connection=projects[0].connections?.[0]?.id??'circleci';}
 assert.equal(arm.rejections.length,0);arm.path='/api/v1/runs/'+rid+'?project_id='+encodeURIComponent(arm.project)+'&connection_id='+encodeURIComponent(arm.connection);
 return arm;
}
function reset(arm,mode){arm.mode=mode;arm.calls=[];arm.rejections=[];arm.events=[];arm.started=deferred();arm.gate=deferred();arm.closed=false;arm.afterClose=0;}
async function trial(arm,mode,opts={}){reset(arm,mode);const r=await bounded(arm.call(opts.path??arm.path,{...opts,...(['pre','gated'].includes(mode)?{mode}:{})}),mode);const body=await r.text();assert.equal(arm.rejections.length,0,mode);for(const secret of [cc,web,arm.token,'fixture-private-abort-reason'])assert(!body.includes(secret));const type=r.headers.get('content-type')??'';let parsed=null;if(type.includes('application/json'))parsed=JSON.parse(body);else{assert.equal(r.status,401,mode+' expected JSON');assert.equal(body,'Unauthorized');}return {status:r.status,retry:r.headers.get('retry-after'),hash:sha(body),calls:arm.calls.length,body:parsed};}
async function disconnect(arm){reset(arm,'disconnect');const ready=await arm.mf.ready;if(!ready)return {supported:false,reason:'runtime endpoint unavailable'};const url=new URL(arm.path,String(ready));assert(['http:','https:'].includes(url.protocol));
 let responseStarted=false,closed=false;
 const req=(url.protocol==='https:'?https:http).request(url,{method:'GET',headers:{authorization:'Bearer '+arm.token,'x-chronos-fixture-mode':'disconnect','connection':'close'}},r=>{responseStarted=true;r.resume();});
 req.on('error',()=>{});req.on('close',()=>{closed=true;});req.end();
 try{await bounded(arm.started.promise,'actual provider dispatch before socket close');assert(!responseStarted);arm.closed=true;req.destroy();await sleep(1100);assert(closed);assert.equal(arm.rejections.length,0);return {supported:true,real_local_socket_closed:true,signal_observed:arm.events.includes(true),signal_probe_completed:arm.events.length>0,provider_calls:arm.calls.length,provider_calls_after_close:arm.afterClose};}finally{req.destroy();}}
const rows=[];
try{
 const arms=[await launch(0,true),await launch(1,true)];
 for(const mode of ['normal','rate','foreign']){const a=await trial(arms[0],mode),b=await trial(arms[1],mode);assert.equal(b.hash,a.hash,mode);assert.equal(b.status,a.status);assert.equal(b.calls,a.calls);assert.equal(b.retry,a.retry);assert.equal(b.status,mode==='rate'?429:200);if(mode==='foreign')assert(b.body.diagnostics_summary.incomplete);rows.push({mode,baseline:{status:a.status,hash:a.hash,calls:a.calls},candidate:{status:b.status,hash:b.hash,calls:b.calls}});}
 for(const [mode,opts,expected] of [['unauthorized',{token:null},401],['unknown_scope',{path:arms[1].path.replace('project_id='+encodeURIComponent(arms[1].project),'project_id=missing')},404]]){
  const r=await trial(arms[1],mode,opts);assert.equal(r.status,expected,mode);assert.equal(r.calls,0);rows.push({mode,status:r.status,calls:r.calls});}
 for(const mode of ['pre','gated']){const b=await trial(arms[1],mode);assert.equal(b.status,499,edition+'/'+mode);assert.deepEqual(b.body,{error:'request_cancelled',incomplete:true});assert.equal(b.calls,mode==='pre'?0:1,edition+'/'+mode);rows.push({mode,status:b.status,calls:b.calls,hash:b.hash});}
 // This actual socket probe is intentionally observational: a local proxy may
 // not deliver disconnect. A missing signal never passes a hosted gate.
 if(edition!=='public'){
  const actual=[];for(const arm of arms)actual.push(await disconnect(arm));rows.push({mode:'actual_socket_close_flag_enabled',baseline:actual[0],candidate:actual[1]});
  if(actual[1].signal_observed)assert.equal(actual[1].provider_calls_after_close,0);
  if(edition==='combined'){const noFlag=await launch(1,false),observed=await disconnect(noFlag);rows.push({mode:'actual_socket_close_combined_current_flags',candidate:observed});}
 }
 const result={kind:'chronos-v2-workerd-cancellation',revision:process.env.GITHUB_SHA??null,edition,bundle_sha256:bundleHashes,rows,external_network:false,hosted_verified:false,limitations:'Test-only wrapper injects AbortController or observes actual local socket close. Signal observation extends lifetime via waitUntil; no claim about hosted proxy or all clients. Combined enabled flag is experimental; current flags separately observed. Public session path uses actual isolated SQLite, injected cancellation only. No MCP reconstruction acceptance. No resource/latency acceptance.'};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{await Promise.allSettled(active.map(a=>a.mf.dispose()));rmSync(dir,{recursive:true,force:true});}
