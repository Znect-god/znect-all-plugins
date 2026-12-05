// ContextSeal: full Combined Worker HTTP routes, intercepted fixture providers only.
// Exact original fixture definitions retained from json-redaction-context-route.mjs.
// Process CPU/RSS/HWM != Cloudflare isolate CPU/RAM. No deployment.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {resolve,dirname,join} from "node:path";
import {performance} from "node:perf_hooks";
import miniflare from "miniflare";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const FixtureResponse=miniflare.Response??globalThis.Response;
const [baseArg,nextArg,rootArg,candidateArg,receipt]=process.argv.slice(2);
assert(process.platform==="linux"&&baseArg&&nextArg&&rootArg&&candidateArg&&receipt);
const sha=s=>createHash("sha256").update(s).digest("hex");
const blob=s=>createHash("sha1").update("blob "+Buffer.byteLength(s)+"\0").update(s).digest("hex");
const sources=[resolve(rootArg),resolve(candidateArg)].map(p=>join(p,"src/security.ts"));
assert.equal(blob(readFileSync(sources[0])),"5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca");
assert.equal(sha(readFileSync(sources[1])),"286983637b9970968365f678a853ad4cb4998a449df16cc32f5041b878aff282");
const bundles=[resolve(baseArg),resolve(nextArg)];
assert.notEqual(bundles[0],bundles[1]);
const bundleHashes=bundles.map(p=>sha(readFileSync(p)));assert.notEqual(bundleHashes[0],bundleHashes[1]);
const hz=Number(execFileSync("getconf",["CLK_TCK"],{encoding:"utf8"}).trim());
assert(Number.isSafeInteger(hz)&&hz>0);
function workerdChildren(){
 const rows=execFileSync("ps",["-eo","pid=,ppid=,comm="],{encoding:"utf8"}).trim().split("\n").map(line=>line.trim().split(/\s+/));
 const found=new Set([process.pid]);
 for(let changed=true;changed;){changed=false;for(const [pid,ppid] of rows)if(found.has(+ppid)&&!found.has(+pid)){found.add(+pid);changed=true;}}
 return rows.filter(([pid,,name])=>found.has(+pid)&&name==="workerd").map(([pid])=>+pid);
}
function resources(pid){
 const stat=readFileSync("/proc/"+pid+"/stat","utf8");
 const fields=stat.slice(stat.lastIndexOf(")")+2).trim().split(/\s+/);
 const ticks=Number(fields[11])+Number(fields[12]),start=fields[19];
 const status=readFileSync("/proc/"+pid+"/status","utf8");
 const field=name=>Number(status.match(new RegExp("^"+name+":\\s+(\\d+)\\s+kB$","m"))?.[1]);
 const rss=field("VmRSS"),hwm=field("VmHWM");
 assert(Number.isSafeInteger(ticks)&&ticks>=0&&start&&Number.isFinite(rss)&&Number.isFinite(hwm));
 return {ticks,start,rss_kib:rss,hwm_kib:hwm};
}

const pid='123e4567-e89b-42d3-a456-426614174000',rid='123e4567-e89b-42d3-a456-426614174001',wid='123e4567-e89b-42d3-a456-426614174002',jid='123e4567-e89b-42d3-a456-426614174003',foreign='123e4567-e89b-42d3-a456-426614174999';
const cc='circle-fixture-secret',web='web-fixture-secret',gh=i=>'github_pat_'+String(i).padStart(3,'0')+'q'.repeat(30),location='https://productionresultssa1.blob.core.windows.net/log/fixture?sig=synthetic-location';
const ccProject={id:'fixture',name:'Fixture',repositories:[{fullName:'example/fixture'}],connections:[{id:'circle',provider:'circleci',projectSlug:'gh/example/fixture'}]};
function env(count){const projects=[ccProject];const bindings=[];for(let i=0;i<count;i++){const id='gh-'+i,connectionId='actions';projects.push({id,name:'Fixture '+i,repositories:[{fullName:'example/repo-'+i}],connections:[{id:connectionId,provider:'github-actions',repository:'example/repo-'+i,repositoryId:123+i}]});bindings.push({projectId:id,connectionId,token:gh(i)});}return {CIRCLECI_TOKEN:cc,WEB_ACCESS_TOKEN:web,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects}),ZNECT_GITHUB_ACTIONS_ENABLED:'true',ZNECT_GITHUB_ACTIONS_CREDENTIALS:JSON.stringify({version:1,connections:bindings}),API_RATE_LIMITER:{limit:async()=>({success:true})}};}
const ccRun={id:rid,references:{project:{id:pid}},attributes:{phase:'ended',current_outcome:'failed',number:43}};
function ccJob(){return {id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:'unit-tests',phase:'completed',outcome:'failed'}};}
function ccResponse(p,u,mode){if(p==='/api/v3/projects')return Response.json({data:[{id:pid,attributes:{slug:'gh/example/fixture'}}]});if(p==='/api/v3/runs')return Response.json({data:[ccRun],page:{next:null}});if(p==='/api/v3/runs/'+rid)return Response.json({data:mode==='foreign'?{...ccRun,references:{project:{id:foreign}}}:ccRun});if(p==='/api/v3/workflows')return Response.json({data:[{id:wid,references:{run:{id:rid}},attributes:{name:'build-and-test',phase:'ended',outcome:'failed'}}],page:{next:null}});if(p==='/api/v3/jobs')return Response.json({data:[ccJob()],page:{next:null}});if(p==='/api/v3/jobs/'+jid)return Response.json({data:{...ccJob(),attributes:{...ccJob().attributes,parallel_executions:[[{name:'Run tests',num:0,phase:'completed',type:'run',is_insignificant:false,outcome:'failed',exit_code:1}]]}}});if(p==='/api/v3/jobs/'+jid+'/stdout')return mode==='rate'?new Response('private upstream body',{status:429,headers:{'Retry-After':'17'}}):new Response('Authorization: Bearer '+web+'\nAssertionError: expected 1 to equal 2\n'+gh(0));if(p==='/api/v3/jobs/'+jid+'/stderr')return new Response('Test suite failed '+cc);if(p==='/api/v3/jobs/'+jid+'/tests')return new Response('{"name":"sample test","result":"failure"}\n');if(p==='/api/v3/jobs/'+jid+'/artifacts')return Response.json({data:[]});throw Error('unexpected CC '+p);}
function ghResponse(p,u,mode){const attempt=/\/attempts\/([12])(?:\/jobs)?$/.exec(p),a=attempt?Number(attempt[1]):p.includes('/201')?1:2;const run={id:100,run_attempt:a,workflow_id:5,repository:{id:123,full_name:'example/repo-0'},status:'completed',conclusion:'failure',head_branch:'main'};const job={id:200+a,run_id:100,run_attempt:a,status:'completed',conclusion:'failure',name:'Build',started_at:'2026-01-01T00:00:00Z',completed_at:'2026-01-01T00:00:0'+a+'Z',steps:[]};if(attempt)return Response.json(p.endsWith('/jobs')?{total_count:1,jobs:[job]}:run);if(/\/jobs\/20[12](\/logs)?$/.test(p))return p.endsWith('/logs')?(mode==='rate'?new Response(null,{status:429,headers:{'Retry-After':'17'}}):new Response(null,{status:302,headers:{location:mode==='redirect'?'https://untrusted.invalid/log':location}})):Response.json(job);if(p==='/repos/example/repo-0')return Response.json({id:mode==='foreign'?124:123,full_name:'example/repo-0'});throw Error('unexpected GH '+p);}
const paths={cc:'/api/v1/diagnostics/'+rid+'?project_id=fixture&connection_id=circle&analysis=rules-v1',compact:'/api/v1/diagnostics/'+rid+'?project_id=fixture&connection_id=circle&analysis=rules-v1&report_format=compact-v1',gh:'/api/v1/github-actions/runs/gha-run:100:2/diagnostics?project_id=gh-0&connection_id=actions',compare:'/api/v1/github-actions/comparison?project_id=gh-0&connection_id=actions&baseline_run_id=gha-run:100:1&current_run_id=gha-run:100:2'};

const origin="https://bridge.example";
const counts=[0,1,8,50,199],rows=[],controls=[];
let activeArms=[];
async function launch(k,count){
 const bindings=env(count);delete bindings.API_RATE_LIMITER;
 bindings.MCP_ACCESS_TOKEN="fixture-mcp-only";
 const arm={mode:"ok",calls:[],errors:[],mf:null};
 const outboundService=async request=>{
  try{
   const u=new URL(request.url),h=request.headers;
   assert.equal(request.method,"GET");
   arm.calls.push(u.origin==="https://productionresultssa1.blob.core.windows.net"?"storage":u.origin+u.pathname+u.search);
   let r;
   if(u.origin==="https://productionresultssa1.blob.core.windows.net"){
    assert.equal(u.href,location);assert.equal(h.get("authorization"),null);assert.equal(h.get("cookie"),null);assert.equal(h.get("circle-token"),null);
    r=new Response("ERESOLVE\nAssertionError\n"+gh(0)+"\n",{headers:{"content-type":"text/plain"}});
   }else if(u.origin==="https://api.github.com"){
    assert.equal(h.get("authorization"),"Bearer "+gh(0));assert(u.pathname==="/repos/example/repo-0"||u.pathname.startsWith("/repos/example/repo-0/"));
    r=ghResponse(u.pathname,u,arm.mode);
   }else{
    assert.equal(u.origin,"https://circleci.com");assert.equal(h.get("authorization"),"Bearer "+cc);
    r=ccResponse(u.pathname,u,arm.mode);
   }
   return new FixtureResponse(r.body===null?null:new Uint8Array(await r.arrayBuffer()),{status:r.status,headers:r.headers});
  }catch(e){arm.errors.push(e.name);return new FixtureResponse("fixture rejected",{status:500});}
 };
 const before=new Set(workerdChildren());
 arm.mf=new Miniflare(convertV4MiniflareOptions({modules:[{type:"ESModule",path:bundles[k]}],modulesRoot:dirname(bundles[k]),compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],bindings,outboundService,cf:false,ratelimits:{MCP_RATE_LIMITER:{namespace_id:"1234567",simple:{limit:60,period:60}}}}));
 activeArms.push(arm);
 const health=await arm.mf.dispatchFetch(origin+"/health");assert.equal(health.status,200);await health.text();
 assert.equal(arm.calls.length,0);assert.equal(arm.errors.length,0);
 const children=workerdChildren().filter(pid=>!before.has(pid));assert.equal(children.length,1,"cannot attribute workerd process uniquely");
 arm.pid=children[0];arm.identity=resources(arm.pid).start;
 return arm;
}
async function trial(arm,kind,count,mode="ok",suffix=""){
 arm.calls=[];arm.errors=[];arm.mode=mode;
 const a=resources(arm.pid),begin=performance.now();
 const response=await arm.mf.dispatchFetch(origin+paths[kind]+suffix,{method:"GET",headers:mode==="unauth"?{}:{authorization:"Bearer "+web}});
 const firstHeaders=performance.now()-begin,body=await response.text(),wall=performance.now()-begin,b=resources(arm.pid);
 assert.equal(arm.errors.length,0,"unexpected provider boundary");
 assert.equal(a.start,arm.identity);assert.equal(b.start,arm.identity);assert(b.ticks>=a.ticks);
 for(const secret of [cc,web,"fixture-mcp-only","synthetic-location","private upstream body",...Array.from({length:Math.max(count,1)},(_,i)=>gh(i))])assert(!body.includes(secret),"selected fixture secret exposed");
 return {body,status:response.status,retry:response.headers.get("retry-after"),calls:[...arm.calls].sort(),metrics:{wall_ms:wall,headers_ms:firstHeaders,cpu_ticks:b.ticks-a.ticks,rss_before_kib:a.rss_kib,rss_after_kib:b.rss_kib,lifetime_hwm_kib:b.hwm_kib}};
}
function parity(a,b){assert.equal(b.status,a.status,"HTTP status mismatch");assert.equal(b.retry,a.retry,"Retry-After mismatch");assert.equal(sha(b.body),sha(a.body),"complete body mismatch");assert.deepEqual(b.calls,a.calls,"provider call multiset mismatch");}
function med(a){const s=[...a].sort((a,b)=>a-b),mid=s.length/2;return(s[mid-1]+s[mid])/2;}
async function close(){const arms=activeArms;activeArms=[];for(const arm of arms)await arm.mf.dispose();}
try{
 for(const count of counts){
  // Fresh, independent workerd processes per cardinality. Alternate startup order.
  const arms=[];for(const k of count%2?[1,0]:[0,1])arms[k]=await launch(k,count);
  assert.notEqual(arms[0].pid,arms[1].pid);
  for(const kind of count?["cc","compact","gh","compare"]:["cc","compact"]){
   let reference;
   for(let i=0;i<2;i++)for(const k of i?[1,0]:[0,1]){
    const x=await trial(arms[k],kind,count);assert.equal(x.status,200,kind+"/"+count+" warmup status");reference??=x;parity(reference,x);
   }
   const pairs=[];
   for(let i=0;i<8;i++){
    const results=[];for(const k of i%2?[1,0]:[0,1])results[k]=await trial(arms[k],kind,count);
    parity(reference,results[0]);parity(results[0],results[1]);
    pairs.push({candidate_first:Boolean(i%2),baseline:results[0].metrics,candidate:results[1].metrics});
   }
   const summary=Object.fromEntries(["baseline","candidate"].map(k=>{const ticks=pairs.reduce((n,x)=>n+x[k].cpu_ticks,0);return [k,{wall_median_ms:med(pairs.map(x=>x[k].wall_ms)),headers_median_ms:med(pairs.map(x=>x[k].headers_ms)),process_cpu_ticks_total:ticks,process_cpu_ms_per_request:ticks*1000/hz/pairs.length,cpu_low_resolution:ticks<20,process_lifetime_hwm_kib:pairs.at(-1)[k].lifetime_hwm_kib}];}));
   const row={count,route:kind,status:reference.status,bytes:Buffer.byteLength(reference.body),output_sha256:sha(reference.body),provider_calls:reference.calls.length,provider_call_multiset_sha256:sha(JSON.stringify(reference.calls)),pairs,summary};
   rows.push(row);console.log(JSON.stringify({kind:"contextseal-route-profile",count,route:kind,summary,provider_calls:row.provider_calls,bytes:row.bytes}));
  }
  if(count===1){
   for(const [kind,mode,suffix,expected] of [["cc","unauth","",401],["cc","rate","",429],["cc","foreign","",502],["cc","ok","&analysis=unknown",400],["gh","unauth","",401],["gh","rate","",429],["gh","foreign","",502],["gh","redirect","",200]]){
    const a=await trial(arms[0],kind,count,mode,suffix),b=await trial(arms[1],kind,count,mode,suffix);parity(a,b);assert.equal(a.status,expected,kind+"/"+mode);
    if(mode==="unauth"||suffix)assert.equal(a.calls.length,0);
    if(mode==="rate")assert.equal(a.retry,"17");
    if(mode==="redirect")assert(!a.calls.includes("storage"));
    controls.push({route:kind,mode,suffix,status:a.status,calls:a.calls.length});
   }
   const full=await trial(arms[0],"compact",count);const cp=JSON.parse(full.body).checkpoint;assert(cp);
   const suffix="&checkpoint="+encodeURIComponent(cp),a=await trial(arms[0],"compact",count,"ok",suffix),b=await trial(arms[1],"compact",count,"ok",suffix);
   parity(a,b);assert.equal(a.status,200);assert.equal(JSON.parse(a.body).delivery,"delta");controls.push({route:"compact",mode:"checkpoint",status:a.status,calls:a.calls.length});
  }
  await close();
 }
 assert.equal(rows.length,18);assert.equal(controls.length,9);
 assert.equal(blob(readFileSync(sources[0])),"5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca");
 assert.equal(sha(readFileSync(sources[1])),"286983637b9970968365f678a853ad4cb4998a449df16cc32f5041b878aff282");
 assert.deepEqual(bundles.map(p=>sha(readFileSync(p))),bundleHashes);
 const result={kind:"contextseal-combined-http-route-resources",source_revision:process.env.GITHUB_SHA??null,node:process.version,bundle_sha256:bundleHashes,baseline_source_blob:blob(readFileSync(sources[0])),candidate_source_sha256:sha(readFileSync(sources[1])),clock_ticks_per_second:hz,rows,controls,external_network:false,limitations:"Actual Combined local workerd HTTP with fixture providers; not live provider/client, deployed Worker, billed isolate CPU/RAM. Provider call multiset, not scheduling order; raw whole body digest, not a byte claim about live provider source. Headers elapsed is local dispatch response arrival, not external network TTFB. Process lifetime HWM includes prior routes in each cardinality, not per-request peak. Eight balanced pairs, tick quantization, no p95 claim. 199 GH plus one CircleCI project respects registry cap."};
 writeFileSync(receipt,JSON.stringify(result,null,2)+"\n",{flag:"wx"});
 console.log(JSON.stringify({kind:result.kind,source_revision:result.source_revision,pairs:rows.reduce((n,r)=>n+r.pairs.length,0),controls:controls.length,external_network:false,hosted_verified:false}));
}finally{await close();}
