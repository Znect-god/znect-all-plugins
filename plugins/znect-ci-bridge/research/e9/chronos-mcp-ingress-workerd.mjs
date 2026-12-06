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
assert(['combined','public'].includes(edition)&&baselineArg&&candidateArg&&receipt);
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
 if(isPublic){const r=await arm.call('/public/session',{method:'POST',token:null,payload:{circleToken:cc,manualWebToken:'c'.repeat(64),manualMcpToken:'d'.repeat(64),projects:[{name:'Fixture',repository:'https://github.com/example/fixture',circleProject:slug}]}});assert.equal(r.status,201,'fixture session creation');const keys=await r.json();assert(typeof keys.webToken==='string');arm.token=keys.webToken;arm.mcpToken=keys.mcpToken;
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
// Actual pinned MCP SDK via authenticated direct bearer, not a direct REST handler.
async function rpcTrial(arm,mode,tool='get_run_details',opts={}){
 reset(arm,mode);
 const token=opts.unauthorized?'fixture-wrong-token':edition==='public'?arm.mcpToken:'fixture-mcp-token';
 const args=tool==='get_run_details'?{project_id:opts.foreign?'missing':arm.project,connection_id:arm.connection,run_id:rid}:{};
 const msg={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:tool,arguments:args,_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}}};
 const r=await bounded(arm.mf.dispatchFetch(origin+'/mcp',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',accept:'application/json, text/event-stream','MCP-Protocol-Version':'2026-07-28','Mcp-Method':'tools/call','Mcp-Name':tool,'cf-connecting-ip':'192.0.2.91',...(['pre','gated'].includes(mode)?{'x-chronos-fixture-mode':mode}:{})},body:JSON.stringify(msg)}),edition+'/'+mode);
 const raw=await bounded(r.text(),edition+'/'+mode+' body');assert(Buffer.byteLength(raw)<=256_000,'fixture response exceeds observation cap');
 if(mode==='gated')await sleep(900); // observe downstream work beyond the 350ms fixture delay
 assert.deepEqual(arm.rejections,[]);
 for(const secret of [cc,web,arm.token,arm.mcpToken,'fixture-mcp-token','fixture-private-abort-reason'].filter(Boolean))assert(!raw.includes(secret));
 let result;try{const line=raw.split(/\r?\n/).find(x=>x.startsWith('data:'));result=JSON.parse(line?line.slice(5).trim():raw);}catch{}
 let payload;try{payload=JSON.parse(result.result.content[0].text);}catch{}
 return {status:r.status,calls:arm.calls.length,matched_id:result?.id===1,is_error:result?.result?.isError===true,rpc_error:!!result?.error,payload,hash:payload===undefined?null:sha(JSON.stringify(payload)),wire_bytes:Buffer.byteLength(raw),wire_sha256:sha(raw)};
}
const rows=[];
const observation=r=>({status:r.status,calls:r.calls,matched_id:r.matched_id,is_error:r.is_error,rpc_error:r.rpc_error,hash:r.hash,wire_bytes:r.wire_bytes,wire_sha256:r.wire_sha256});
const cancelled=r=>r.status===499||(r.status===200&&r.matched_id&&r.is_error&&!r.rpc_error&&JSON.stringify(r.payload)===JSON.stringify({error:'request_cancelled',incomplete:true}));
const receiptBase={kind:'chronos-mcp-ingress-workerd',source:process.env.GITHUB_SHA??null,edition,bundle_sha256:bundleHashes,rows,external_network:false,hosted_verified:false,limitations:'Injected ingress AbortSignal, real local SDK, CircleCI get_run_details only. Transport HTTP499 is not proof of provider cancellation. Gated calls observed for 900ms after response, beyond fixture delay. Public direct bearer uses actual local SQLite sessions. No actual client disconnect, OAuth path test, SDK cancellation notifications, remote provider cancellation, other tools or hosted claims.'};
try{
 const arms=[await launch(0,true),await launch(1,true)];
 for(const mode of ['normal','rate','foreign']){
  const a=await rpcTrial(arms[0],mode),b=await rpcTrial(arms[1],mode);
  assert.equal(a.status,200);assert.equal(b.status,a.status);assert(a.matched_id&&b.matched_id);assert(a.payload&&b.payload);
  assert.equal(b.hash,a.hash);assert.equal(b.calls,a.calls);assert.equal(b.is_error,a.is_error);assert.equal(b.is_error,mode==='rate');
  rows.push({mode,baseline:{status:a.status,calls:a.calls,hash:a.hash,is_error:a.is_error},candidate:{status:b.status,calls:b.calls,hash:b.hash,is_error:b.is_error}});
 }
 for(const mode of ['pre','gated']){
  const a=await rpcTrial(arms[0],mode),b=await rpcTrial(arms[1],mode);
  rows.push({mode,baseline:observation(a),candidate:observation(b),observed_provider_call_saving:a.calls-b.calls});
  // The baseline SDK can independently close the transport.
  assert(a.status===499||(a.status===200&&a.matched_id&&!a.is_error&&a.payload&&a.calls===14),mode+' baseline transport');
  if(a.status===499)assert(mode==='pre'?a.calls===0:a.calls>=1&&a.calls<=14,mode+' baseline provider count');
  assert(cancelled(b),mode+' candidate cancellation contract');
  assert.equal(b.calls,mode==='pre'?0:1,mode+' candidate provider count');
 }
 const unknown=await rpcTrial(arms[1],'normal','get_run_details',{foreign:true});
 assert.equal(unknown.status,200);assert(unknown.matched_id&&unknown.is_error);assert.equal(unknown.calls,0);
 rows.push({mode:'unknown_scope',status:unknown.status,calls:unknown.calls,is_error:unknown.is_error});
 const bad=await rpcTrial(arms[1],'normal','get_run_details',{unauthorized:true});assert.equal(bad.status,401);assert.equal(bad.calls,0);
 rows.push({mode:'unauthorized',status:bad.status,calls:bad.calls});
 const a=await rpcTrial(arms[0],'normal','list_projects'),b=await rpcTrial(arms[1],'normal','list_projects');
 rows.push({mode:'unrelated_catalog_normal_parity',baseline:observation(a),candidate:observation(b)});
 assert.equal(a.status,200);assert.equal(b.status,a.status);assert(a.matched_id&&b.matched_id);assert(!a.is_error&&!b.is_error);assert.equal(b.hash,a.hash);assert.equal(a.calls,0);assert.equal(b.calls,0);
 const ap=await rpcTrial(arms[0],'pre','list_projects'),bp=await rpcTrial(arms[1],'pre','list_projects');
 rows.push({mode:'unrelated_catalog_pre_transport_parity',baseline:observation(ap),candidate:observation(bp)});
 assert.equal(ap.status,bp.status);assert.equal(ap.calls,0);assert.equal(bp.calls,0);
 assert(ap.status===499||(ap.status===200&&ap.matched_id&&bp.matched_id&&!ap.is_error&&!bp.is_error&&ap.hash===bp.hash));
 assert.equal(rows.length,9);
 const result={...receiptBase,passed:true};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}catch(error){
 const result={...receiptBase,passed:false,failed_after_rows:rows.length,error_class:error?.name==='AssertionError'?'assertion':'execution'};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));throw error;
}finally{await Promise.allSettled(active.map(a=>a.mf.dispose()));rmSync(dir,{recursive:true,force:true});}
