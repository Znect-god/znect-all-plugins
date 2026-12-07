// Real local native named Worker-to-Worker service binding and persisted SQLite acceptance.
// Neither production credentials nor external network are used.
import assert from "node:assert/strict";
import {resolve,dirname,join} from "node:path";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {createHash} from "node:crypto";
import miniflare from "miniflare";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const R=miniflare.Response??Response;
const [publicBundle,combinedBundle]=process.argv.slice(2);
assert.ok(publicBundle&&combinedBundle,"Specify public and combined Worker bundles");
const directory=mkdtempSync(join(tmpdir(),"znect-auth-"));
const origin="https://candidate.test",oldWeb="7".repeat(64),oldMcp="8".repeat(64),savedWeb="9".repeat(64),savedMcp="0".repeat(64);
const pat="fixture-candidate-pat",oldPat="fixture-original-pat";
const uuid=n=>"123e4567-e89b-42d3-a456-"+String(n).padStart(12,"0");
const projects=[{name:"Original",slug:"gh/Example/Original",id:uuid(1),run:uuid(11),token:oldPat},{name:"Independent",slug:"gh/Example/Independent",id:uuid(2),run:uuid(12),token:pat}];
const registry=JSON.stringify({version:1,projects:[{id:"original-project",name:"Original",repositories:[{fullName:"Example/Original"}],components:[],connections:[{id:"circleci",provider:"circleci",projectSlug:projects[0].slug}]}]});
const unexpected=[],providerCalls=[];
const logCap=25*1024*1024,encoder=new TextEncoder();
const logBlock=encoder.encode(("progress "+"x".repeat(118)+"\n").repeat(256));
const logSuffix="\nwarning: fixture\ncontext deadline exceeded\n";
const jobId=p=>p.name==="Original"?uuid(21):uuid(22);
const logSizes=new Map();
const binaryPath="build/app.apk",binarySizes=new Map(),binaryBlock=new Uint8Array(64*1024);
for(let i=0;i<binaryBlock.length;i++)binaryBlock[i]=(i*31+17)&255;
let binaryTag='"fixture-stable-object"',binaryObservation=null;
function binaryBody(size,start=0,observation=null){
 let emitted=start;return new ReadableStream({pull(c){
  if(emitted===size){c.close();return;}
  const offset=emitted%binaryBlock.length;
  // Unique block index exposes dropped/reordered/repeated whole blocks,
  // unlike a fixture that repeats an identical pattern across the entire file.
  const block=binaryBlock.slice();
  new DataView(block.buffer).setUint32(0,Math.floor(emitted/binaryBlock.length),true);
  const bytes=block.subarray(offset,Math.min(block.length,offset+size-emitted));
  emitted+=bytes.length;if(observation){observation.generated+=bytes.length;observation.chunks++;}c.enqueue(bytes);
 }},{highWaterMark:0});
}
function expectedBinaryHash(size){
 const hash=createHash("sha256"),expected=Buffer.from(binaryBlock);
 for(let i=0,index=0;i<size;i+=expected.length,index++){
  expected.writeUInt32LE(index,0);hash.update(expected.subarray(0,Math.min(expected.length,size-i)));
 }
 return hash.digest("hex");
}
function logBody(owner,size){
 let emitted=0,done=false;
 const prefix=encoder.encode("error: fixture start\n"+owner.token+"\n");
 const suffix=encoder.encode(logSuffix);
 return new ReadableStream({pull(c){
  if(emitted===0){emitted+=prefix.length;c.enqueue(prefix);return;}
  if(emitted+logBlock.length+suffix.length<=size){emitted+=logBlock.length;c.enqueue(logBlock);return;}
  if(!done){done=true;const rest=encoder.encode("x".repeat(size-emitted-suffix.length)+logSuffix);emitted+=rest.length;c.enqueue(rest);return;}
  c.close();
 }},{highWaterMark:0});
}
function out(data,status=200){return new R(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});}
async function outboundService(request){
 const u=new URL(request.url),owner=projects.find(p=>request.headers.get("authorization")==="Bearer "+p.token);
 if(u.origin==="https://fixture.s3.amazonaws.com"){
  const size=binarySizes.get("Independent");
  if(request.method!=="GET"||u.pathname!=="/fixture/app.apk"||u.search!=="?signature=fixture"||!size||request.headers.has("authorization")||request.headers.has("circle-token")){
   unexpected.push("unexpected binary storage request");return out({},403);
  }
  providerCalls.push("Independent");
  const range=request.headers.get("range");
  if(request.headers.has("if-range")){unexpected.push("bridge validator forwarded");return out({},403);}
  const start=range===null?0:Number(/^bytes=([1-9][0-9]*)-$/.exec(range)?.[1]);
  if(!Number.isSafeInteger(start)||start<0||start>=size){unexpected.push("unexpected binary range");return out({},416);}
  return new R(binaryBody(size,start,binaryObservation),{status:range===null?200:206,headers:{"content-length":String(size-start),"content-type":"text/html","set-cookie":"fixture=secret","x-private-header":"secret","accept-ranges":"bytes","etag":binaryTag,...(range===null?{}:{"content-range":"bytes "+start+"-"+(size-1)+"/"+size})}});
 }
 if(u.origin!=="https://circleci.com"||request.method!=="GET"||!owner){unexpected.push("unexpected network");return out({},403);}
 providerCalls.push(owner.name);
 if(u.pathname==="/api/v3/orgs")return out({data:[{id:uuid(100),attributes:{name:"Example",slug:"gh/Example"}}],page:{next:null}});
 if(u.pathname==="/api/v3/projects"&&(u.searchParams.get("filter[slug]")===owner.slug||u.searchParams.get("filter[org_id]")===uuid(100)))return out({data:[{id:owner.id,attributes:{slug:owner.slug,name:owner.name}}],page:{next:null}});
 if(u.pathname==="/api/v3/runs"&&u.searchParams.get("filter[project_id]")===owner.id)return out({data:[{id:owner.run,references:{project:{id:owner.id},event:{attributes:{vcs:{branch:"main",revision:"a".repeat(40)}}}},attributes:{phase:"ended",current_outcome:"success",created_at:"2026-11-29T12:00:00Z"}}],page:{next:null}});
 if(u.pathname==="/api/v3/jobs/"+jobId(owner))return out({data:{id:jobId(owner),references:{project:{id:owner.id},workflow:{id:uuid(31)}},attributes:{name:"stream-test",outcome:"failed"}}});
 if(u.pathname==="/api/v3/jobs/"+jobId(owner)+"/artifacts"&&owner.name==="Original")return out({data:Array.from({length:121},(_,i)=>({id:"original-"+i,attributes:{path:"build/file-"+String(i).padStart(4,"0")+".zip",size:32,execution:0,url:"https://fixture.s3.amazonaws.com/object?signature=never-emit"}})),page:{next:null}});
 if(u.pathname==="/api/v3/jobs/"+jobId(owner)+"/artifacts"&&owner.name==="Independent"){
  const size=binarySizes.get(owner.name);if(!size){unexpected.push("missing binary fixture size");return out({},400);}
  return out({data:[{id:"fixture-binary",attributes:{path:binaryPath,size,execution:0,url:"https://fixture.s3.amazonaws.com/fixture/app.apk?signature=fixture"}}]});
 }
 if(u.pathname==="/api/v3/jobs/"+jobId(owner)+"/stdout"&&u.searchParams.get("filter[step_num]")==="1"&&u.searchParams.get("filter[execution]")==="0"){
  const size=logSizes.get(owner.name);if(!size){unexpected.push("missing fixture size");return out({},400);}
  return new R(logBody(owner,size),{headers:{"content-type":"text/plain"}});
 }
 unexpected.push("unexpected provider path");return out({},403);
}
const common=bundle=>({modules:[{type:"ESModule",path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat","enable_request_signal"],outboundService,cf:false});
const rate=namespace_id=>({namespace_id,simple:{limit:60,period:60}});
const config={workers:[
 {...common(publicBundle),name:"candidate",serviceBindings:{LEGACY_BRIDGE:{name:"original",entrypoint:"ZnectNativeReadV2"}},bindings:{PUBLIC_SESSION_KEY:"a".repeat(64),ZNECT_PUBLIC_SOURCE_SHA:"b".repeat(40),PUBLIC_ARTIFACT_DOWNLOADS:"true"},durableObjects:{PUBLIC_SESSION_STORE:{className:"PublicSessionStore",useSQLite:true},PUBLIC_QUOTA_STORE:{className:"PublicQuotaStore",useSQLite:true}},ratelimits:{PUBLIC_ADMISSION_LIMITER:rate("1234501"),PUBLIC_READ_LIMITER:rate("1234502")}},
 {...common(combinedBundle),name:"original",bindings:{CIRCLECI_TOKEN:oldPat,WEB_ACCESS_TOKEN:oldWeb,MCP_ACCESS_TOKEN:oldMcp,ZNECT_PROJECT_REGISTRY:registry},ratelimits:{MCP_RATE_LIMITER:rate("1234503")}}
]};
let mf;
// Miniflare v5 uses a single explicit resource persistence root, not v4 per-resource options.
const start=()=>new Miniflare({...convertV4MiniflareOptions(config),resourcePersistencePath:directory});
// Stable documentation-only addresses represent distinct fixture users; keep real 60/minute limits and persistence.
const fixtureIP=token=>token===oldWeb||token===oldMcp?"192.0.2.21":token===savedWeb||token===savedMcp||/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token??"")?"192.0.2.22":"192.0.2.23";
const req=(path,token,method="GET",payload,extra={},signal)=>mf.dispatchFetch(origin+path,{method,...(signal?{signal}:{}),headers:{"cf-connecting-ip":fixtureIP(token),...(path==="/mcp"?{}:{origin}), ...(token?{authorization:"Bearer "+token}:{}),...(payload?{"content-type":"application/json"}:{}),...extra},...(payload?{body:JSON.stringify(payload)}:{})});
async function web(token,name){const r=await req("/api/v1/projects",token);assert.equal(r.status,200,await r.clone().text());assert.deepEqual((await r.json()).projects.map(p=>p.name),[name]);}
async function rpc(token,name,mode="external",expected=200,args={},selectedTool){
 const tool=selectedTool??(Object.keys(args).length?"list_recent_runs":"list_projects"),path=mode==="browser"?"/browser/mcp":"/mcp";
 const r=await req(path,token,"POST",{jsonrpc:"2.0",id:1,method:"tools/call",params:{name:tool,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}},{...(mode==="browser"?{"x-znect-browser":"1"}:{}),accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":tool});
 assert.equal(r.status,expected,await r.clone().text());if(expected!==200){await r.body?.cancel();return;}
 const raw=await r.text();let data;if((r.headers.get("content-type")||"").includes("text/event-stream")){for(const block of raw.split(/\r?\n\r?\n/)){const value=block.split(/\r?\n/).filter(x=>x.startsWith("data:")).map(x=>x.slice(5).trimStart()).join("\n");if(value){const item=JSON.parse(value);if(item.id===1){data=item;break;}}}}else data=JSON.parse(raw);
 assert.ok(data&&!data.error&&!data.result?.isError,JSON.stringify(data));const value=JSON.parse(data.result.content[0].text);
 if(tool==="list_projects")assert.deepEqual(value.projects.map(p=>p.name),[name]);else if(tool==="list_recent_runs")assert.equal(value.runs[0].id,name);
 return value;
}
async function verify(mode,token){const r=await req("/public/connection/"+mode+"/verify",token,"POST");assert.equal(r.status,200);assert.deepEqual(await r.json(),{mode,saved:true,retention:"until_deleted",projects:1});}
async function denied(path,token,method="GET"){const r=await req(path,token,method);assert.equal(r.status,401);await r.body?.cancel();}
try{
 mf=start();
 const health=await req("/health");assert.equal(health.status,200);assert.equal((await health.json()).legacy_backend,"available");
 await web(oldWeb,"Original");await rpc(oldMcp,"Original");await rpc(oldMcp,"Original","browser");
 const nativeIdentity=await req("/api/v1/bridge",oldWeb);assert.equal(nativeIdentity.status,200);const nativeWebInfo=await nativeIdentity.json();assert.equal(nativeWebInfo.product_version,"2.0.0");assert.equal(nativeWebInfo.client_authentication,"verified_for_this_request");
 const nativeMcpInfo=await rpc(oldMcp,"","external",200,{},"get_bridge_info");assert.equal(nativeMcpInfo.product_version,"2.0.0");assert.equal(nativeMcpInfo.client_authentication,"verified_for_this_request");
 await denied("/api/v1/bridge",oldMcp);
 await denied("/api/v1/projects",oldMcp);await rpc(oldWeb,"","external",401);
 await denied("/api/v1/projects","6".repeat(64));await denied("/api/v1/setup",oldWeb);
 await denied("/public/connection/web/check",oldWeb,"POST");
 const before=providerCalls.length;
 const legacyRuns=await req("/api/v1/runs?project_id=original-project&connection_id=circleci&limit=1",oldWeb);
 assert.equal(legacyRuns.status,200,await legacyRuns.clone().text());assert.equal((await legacyRuns.json()).runs[0].id,projects[0].run);
 assert.ok(providerCalls.slice(before).every(p=>p==="Original"));
 {
 const catalogArgs={project_id:"original-project",connection_id:"circleci",job_id:jobId(projects[0]),catalog_version:2,catalog_limit:40};
 const observed=[];let snapshot,offset=0,pages=0;
 while(offset!==null){
  assert.ok(pages<4);const args={...catalogArgs,...(offset?{catalog_offset:offset,catalog_snapshot:snapshot}:{})};
  const {job_id,...q}=args,path="/api/v1/jobs/"+job_id+"/artifacts?"+new URLSearchParams(Object.entries(q).map(([k,v])=>[k,String(v)]));
  const result=await req(path,oldWeb);assert.equal(result.status,200);const raw=await result.text();assert.ok(!raw.includes("signature=never-emit"));const page=JSON.parse(raw);
  const peer=await rpc(oldMcp,"","external",200,args,"list_job_artifacts");assert.deepEqual(peer,page);
  assert.equal(page.artifact_catalog.observed_total,121);assert.equal(page.artifact_catalog.offset,offset);assert.equal(page.artifact_catalog.provider_catalog_complete,false);
  if(snapshot)assert.equal(page.artifact_catalog.snapshot,snapshot);else snapshot=page.artifact_catalog.snapshot;
  observed.push(...page.artifacts.map(x=>x.path));offset=page.artifact_catalog.next_offset;pages++;
 }
 assert.equal(pages,4);assert.equal(observed.length,121);assert.equal(new Set(observed).size,121);
 console.log(JSON.stringify({native_named_artifact_catalog:true,observed_rows:121,pages:4,web_mcp_parity:true,provider_live_verified:false}));
 }
 const payload={circleToken:pat,projects:[{name:"Independent",repository:"https://github.com/Example/Independent",circleProject:projects[1].slug}]};
 const temporary=await req("/public/session",undefined,"POST",payload);assert.equal(temporary.status,201,await temporary.clone().text());const session=await temporary.json();
 for(const [mode,accessToken] of [["web",savedWeb],["mcp",savedMcp]]){
  const r=await req("/public/connection/"+mode,undefined,"POST",{...payload,accessToken,retain:true});assert.equal(r.status,201,await r.clone().text());await verify(mode,accessToken);
 }
 await web(savedWeb,"Independent");await rpc(savedMcp,"Independent","browser");
 // Actual workerd runtimes, not Node-only projection tests. Stream generated
 // bytes, never load a real private log. No production network or credentials.
 const scoped=await (await req("/api/v1/projects",savedWeb)).json();
 const independent=scoped.projects[0],connection=independent.connections[0].id;
 const scopes=[
  {owner:projects[0],web:oldWeb,mcp:oldMcp,project:"original-project",connection:"circleci",size:logCap},
  {owner:projects[1],web:savedWeb,mcp:savedMcp,project:independent.id,connection,size:14845880}
 ];
 const streamingMetrics=[];
 for(const item of scopes){
  logSizes.set(item.owner.name,item.size);
  const args={project_id:item.project,connection_id:item.connection,job_id:jobId(item.owner),step_num:1,execution:0,stream:"stdout",view:"scan",log_version:2,max_chars:12000};
  const {job_id,...query}=args;
  const path="/api/v1/jobs/"+job_id+"/logs?"+new URLSearchParams(Object.entries(query).map(([k,v])=>[k,String(v)]));
  const started=performance.now(),calls=providerCalls.length;
  const response=await req(path,item.web);const body=await response.text();
  assert.equal(response.status,200,body.slice(0,500));const v=JSON.parse(body);
  assert.equal(v.log_view_version,2);assert.equal(v.source_bytes_read,item.size);assert.equal(v.source_truncated,false);
  assert.equal(v.coverage,"provider_response_eof");assert.equal(v.provider_full_log_verified,false);
  assert.equal(v.diagnostic_matches.error.count,1);assert.equal(v.diagnostic_matches.warning.count,1);assert.equal(v.diagnostic_matches.timeout.count,1);
  assert.ok(!body.includes(item.owner.token));assert.ok(body.length<16000);
  assert.ok(providerCalls.slice(calls).every(x=>x===item.owner.name));
  const webMs=Math.round(performance.now()-started),mcpStarted=performance.now();
  const m=await rpc(item.mcp,"","external",200,args,"get_job_logs");
  assert.equal(m.snapshot,v.snapshot);assert.deepEqual(m.diagnostic_matches,v.diagnostic_matches);assert.equal(m.output,v.output);
  streamingMetrics.push({scope:item.owner.name,bytes:item.size,web_ms:webMs,mcp_ms:Math.round(performance.now()-mcpStarted),response_bytes:encoder.encode(body).length,requests:providerCalls.length-calls});
 }
 // These are elapsed timings in the local Worker runtime, not Cloudflare CPU
 // or isolate peak-memory measurements.
 console.log(JSON.stringify({e3_workerd_streaming:true,metrics:streamingMetrics,provider_live_verified:false,cloudflare_cpu_memory_measured:false}));
 // Real local Worker HTTP streaming and persisted quota, with a deterministic
 // synthetic payload. Only the consumer's running digest is kept in memory.
 const binaryRoute="/api/v1/jobs/"+jobId(projects[1])+"/artifact-download?"+new URLSearchParams({project_id:independent.id,connection_id:connection,artifact_path:binaryPath,execution:"0"});
 const capability=await req("/api/v1/bridge",savedWeb);assert.equal(capability.status,200);assert.equal((await capability.json()).artifact_download?.format,"opaque-binary-v1");
 await denied(binaryRoute,oldWeb);await denied(binaryRoute,savedMcp);
 const binaryMetrics=[],stress=process.env.ZNECT_ARTIFACT_STRESS==="1";
 // Large boundary tests are opt-in per first-attempt exact engineering push;
 // never perform repeated multi-GB transfers on every unrelated source edit.
 for(const size of [1024*1024,...(stress?[25*1024*1024]:[]),100*1024*1024,...(stress?[1024*1024*1024,3_000_000_000]:[])]){
  binarySizes.set("Independent",size);
  const started=performance.now(),calls=providerCalls.length,observation={generated:0,chunks:0};
  binaryObservation=observation;
  const cpuStart=stress?process.cpuUsage():null;
  // Sample before dispatch as well as during headers/body; the old baseline
  // started after dispatchFetch resolved and could miss fixture-bridge buffering.
  const measure=()=>{const {rss,heapUsed,external,arrayBuffers}=process.memoryUsage();return {rss,heapUsed,external,arrayBuffers};};
  const baseline=stress?measure():null,peak=baseline?{...baseline}:null;
  const sample=()=>{if(!peak)return;const m=measure();for(const key of Object.keys(peak))peak[key]=Math.max(peak[key],m[key]);};
  const timer=stress?setInterval(sample,100):null;
  let atHeaders=null,atFirstByte=null,headerMs=0,firstByteMs=null,producerAtHeaders=0,producerAtFirstByte=null,bytes=0,nextSample=64*1024*1024;
  const digest=createHash("sha256");
  try{
   const r=await req(binaryRoute,savedWeb);headerMs=Math.round(performance.now()-started);producerAtHeaders=observation.generated;atHeaders=stress?measure():null;sample();
   if(r.status!==200){await r.body?.cancel();throw Error("Binary download HTTP "+r.status);}
   assert.equal(r.headers.get("content-length"),String(size));assert.equal(r.headers.get("x-znect-artifact-size"),String(size));
   assert.equal(r.headers.get("content-type"),"application/octet-stream");assert.equal(r.headers.get("content-disposition"),'attachment; filename="app.apk"');
   assert.equal(r.headers.get("set-cookie"),null);assert.equal(r.headers.get("x-private-header"),null);
   for await(const chunk of r.body){if(chunk.length&&firstByteMs===null){firstByteMs=Math.round(performance.now()-started);producerAtFirstByte=observation.generated;atFirstByte=stress?measure():null;sample();}digest.update(chunk);bytes+=chunk.length;if(bytes>=nextSample){sample();nextSample=bytes+64*1024*1024;}}
  }finally{binaryObservation=null;if(timer!==null)clearInterval(timer);sample();}
  const elapsed=Math.round(performance.now()-started),cpu=cpuStart?process.cpuUsage(cpuStart):null;
  assert.equal(observation.generated,size);assert.ok(observation.chunks>0);assert.ok(firstByteMs!==null&&firstByteMs>=headerMs&&elapsed>=firstByteMs);
  assert.equal(bytes,size);assert.equal(digest.digest("hex"),expectedBinaryHash(size));
  assert.ok(providerCalls.slice(calls).every(x=>x==="Independent"));
  binaryMetrics.push({bytes,elapsed_ms:elapsed,provider_requests:providerCalls.length-calls,...(stress?{headers_elapsed_ms:headerMs,first_byte_elapsed_ms:firstByteMs,provider_fixture_generated_at_headers:producerAtHeaders,provider_fixture_generated_at_first_byte:producerAtFirstByte,provider_fixture_chunks:observation.chunks,node_fixture_host_cpu_user_ms:Math.round(cpu.user/1000),node_fixture_host_cpu_system_ms:Math.round(cpu.system/1000),node_fixture_host_rss_start:baseline.rss,node_fixture_host_rss_peak_sampled:peak.rss,node_fixture_host_memory_before_request:baseline,node_fixture_host_memory_at_headers:atHeaders,node_fixture_host_memory_at_first_byte:atFirstByte,node_fixture_host_memory_peak_sampled:peak,worker_isolate_memory_measured:false}:{})});
  if(stress)console.log(JSON.stringify({e3_artifact_stress_sample:true,...binaryMetrics.at(-1),sha256_match:true,provider_live_verified:false,worker_isolate_memory_measured:false}));
 }
 console.log(JSON.stringify({e3_workerd_binary:true,stress,metrics:binaryMetrics,exact_sha256_match:true,fixed_content_length:true,provider_live_verified:false,cloudflare_cpu_memory_measured:false}));
 // Real local fixed-length 206 transport. Interrupt a larger file after
 // retaining only a non-block-aligned prefix; retry a bounded time if the
 // cancelled pipe's durable lease release is still in flight.
 const resumeSize=25*1024*1024,offset=1_048_579;
 binarySizes.set("Independent",resumeSize);
 const interrupt=new AbortController();
 const initial=await req(binaryRoute,savedWeb,"GET",undefined,{},interrupt.signal);
 assert.equal(initial.status,200);assert.equal(initial.headers.get("content-length"),String(resumeSize));
 const validator=initial.headers.get("etag");assert.match(validator??"",/^"zb1-[a-f0-9]{64}"$/);
 assert.equal(initial.headers.get("accept-ranges"),"bytes");
 const reader=initial.body.getReader(),resumeHash=createHash("sha256");
 let retained=0;
 while(retained<offset){const chunk=await reader.read();assert.equal(chunk.done,false);const n=Math.min(chunk.value.length,offset-retained);resumeHash.update(chunk.value.subarray(0,n));retained+=n;}
 interrupt.abort();
 await reader.cancel().catch(()=>{});
 const resumeHeaders={Range:"bytes="+offset+"-","If-Range":validator};
 async function resumedRequest(){
  for(let i=0;i<15;i++){
   const r=await req(binaryRoute,savedWeb,"GET",undefined,resumeHeaders);
   if(r.status!==429)return r;
   await r.body?.cancel();await new Promise(resolve=>setTimeout(resolve,200));
  }
  throw Error("Cancelled binary lease was not released within fixture bound.");
 }
 const started=performance.now(),resumed=await resumedRequest();
 if(resumed.status!==206)throw Error("Resume HTTP "+resumed.status+": "+(await resumed.text()).slice(0,200));
 assert.equal(resumed.headers.get("content-length"),String(resumeSize-offset));assert.equal(resumed.headers.get("content-range"),"bytes "+offset+"-"+(resumeSize-1)+"/"+resumeSize);
 assert.equal(resumed.headers.get("etag"),validator);assert.equal(resumed.headers.get("x-znect-artifact-size"),String(resumeSize));
 let received=0;for await(const chunk of resumed.body){resumeHash.update(chunk);received+=chunk.length;}
 assert.equal(received,resumeSize-offset);assert.equal(resumeHash.digest("hex"),expectedBinaryHash(resumeSize));
 binaryTag='"fixture-changed-object"';const changed=await resumedRequest();assert.equal(changed.status,409);assert.equal((await changed.json()).restart_required,true);
 console.log(JSON.stringify({e3_workerd_resume:true,total_bytes:resumeSize,retained_bytes:retained,resumed_bytes:received,elapsed_ms:Math.round(performance.now()-started),exact_sha256_match:true,changed_validator_denied:true,provider_live_verified:false}));
 // Public has a different authorization boundary from Standard: exercise the
 // actual isolated saved-key path with the private quota DO and legacy fence.
 const nativeSize=1024*1024;binarySizes.set("Independent",nativeSize);binaryTag='"fixture-native-object"';
 const nativeScope={project_id:independent.id,connection_id:connection,job_id:jobId(projects[1]),artifact_path:binaryPath,execution:0};
 const issueNative=token=>req("/artifact-transfer/ticket",token,"POST",nativeScope,{"sec-fetch-site":"same-origin"});
 const beforeDenied=providerCalls.length;
 for(const token of [oldWeb,savedMcp,undefined]){
  const rejected=await issueNative(token);assert.equal(rejected.status,401);await rejected.body?.cancel();
 }
 assert.equal(providerCalls.length,beforeDenied,"Denied native issue must not read provider");
 const issuedNative=await issueNative(savedWeb),issueData=await issuedNative.json();
 assert.equal(issuedNative.status,201,"Public native issue failed");
 assert.equal(issueData.format,"native-post-v1");assert.equal(typeof issueData.ticket,"string");
 const redeemNative=()=>mf.dispatchFetch(origin+"/artifact-transfer/redeem",{method:"POST",headers:{origin,"sec-fetch-site":"same-origin","content-type":"application/x-www-form-urlencoded"},body:"ticket="+issueData.ticket});
 const nativeFile=await redeemNative();assert.equal(nativeFile.status,200,"Public native redeem failed");
 assert.equal(nativeFile.headers.get("content-length"),String(nativeSize));
 assert.equal(nativeFile.headers.get("accept-ranges"),"none");assert.equal(nativeFile.headers.get("etag"),null);
 assert.equal(nativeFile.headers.get("x-private-header"),null);
 let nativeBytes=0;const nativeDigest=createHash("sha256");
 for await(const chunk of nativeFile.body){nativeBytes+=chunk.length;nativeDigest.update(chunk);}
 assert.equal(nativeBytes,nativeSize);assert.equal(nativeDigest.digest("hex"),expectedBinaryHash(nativeSize));
 const beforeReplay=providerCalls.length,replayed=await redeemNative();
 assert.equal(replayed.status,409);await replayed.body?.cancel();assert.equal(providerCalls.length,beforeReplay,"Native replay must not read provider");
 assert.ok(providerCalls.slice(beforeDenied).every(x=>x==="Independent"));
 console.log(JSON.stringify({e3_public_native_workerd:true,bytes:nativeBytes,exact_sha256_match:true,wrong_mode_legacy_anonymous_denied:true,replay_denied_without_provider_read:true,external_network:false,provider_live_verified:false}));
 await mf.dispose();mf=undefined;
 // New runtime instance, same SQLite database. No browser/session memory retained.
 mf=start();
 await verify("web",savedWeb);await verify("mcp",savedMcp);
 await web(savedWeb,"Independent");await rpc(savedMcp,"Independent");await rpc(savedMcp,"Independent","browser");
 await web(session.webToken,"Independent");await rpc(session.mcpToken,"Independent");
 await web(oldWeb,"Original");await rpc(oldMcp,"Original");
 await denied("/api/v1/projects",savedMcp);await rpc(savedWeb,"","external",401);
 const wrong=await req("/api/v1/runs?project_id=original-project&connection_id=circleci&limit=1",savedWeb);assert.notEqual(wrong.status,200);await wrong.body?.cancel();
 const revoke=await req("/public/session",session.webToken,"DELETE");assert.equal(revoke.status,204);
 await denied("/api/v1/projects",session.webToken);
 await web(savedWeb,"Independent");await rpc(savedMcp,"Independent");
 for(const [mode,token] of [["web",savedWeb],["mcp",savedMcp]]){
  const r=await req("/public/connection/"+mode,token,"DELETE");assert.equal(r.status,204);await denied("/public/connection/"+mode+"/check",token,"POST");
 }
 await denied("/api/v1/projects",savedWeb);await rpc(savedMcp,"","external",401);
 await web(oldWeb,"Original");await rpc(oldMcp,"Original");
 assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({actual_bundled_workers:2,local_service_binding:true,native_named_rpc:true,native_web_mcp_identity:true,legacy_web:true,legacy_mcp_external:true,legacy_mcp_browser:true,legacy_run_read:true,persistent_sqlite_restart:true,temporary_session_restart:true,saved_web_restart:true,saved_mcp_restart:true,independent_revocation:true,wrong_mode_denied:true,cross_project_denied:true,original_unchanged:true,external_network:false,provider_live_verified:false}));
}finally{try{if(mf)await mf.dispose();}finally{rmSync(directory,{recursive:true,force:true});}}
