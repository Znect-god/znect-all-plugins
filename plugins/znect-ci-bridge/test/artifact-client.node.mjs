import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {collectArtifact} from "../scripts/artifact-client.mjs";
import {privateFileSink} from "../scripts/observed-log-client.mjs";
import {mkdtempSync,readFileSync,readdirSync,rmSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
const origin="https://bridge.example",token="fixture-web-credential-123456";
const cc={provider:"circleci",projectId:"fixture-project",connectionId:"fixture-connection",jobId:"01234567-89ab-cdef-0123-456789abcdef",artifactPath:"reports/build.bin",execution:0};
const gh={provider:"github-actions",projectId:cc.projectId,connectionId:cc.connectionId,runId:123,artifactId:456};
const bytes=Buffer.from(Array.from({length:64},(_,i)=>(i*31)%256)),digest=createHash("sha256").update(bytes).digest("hex");
function fixture(scope,{metadata=x=>x,body=bytes,headers={},status=200,failAt=0}={}){
 let calls=[];
 const json=v=>new Response(JSON.stringify(v),{headers:{"content-type":"application/json"}});
 const common={project_id:scope.projectId,connection_id:scope.connectionId,read_only:true,data_trust:"untrusted_ci_output"};
 return {calls,fetcher:async(url,init)=>{
  const u=new URL(url);calls.push(u.pathname);assert.equal(u.origin,origin);assert.equal(init.method,"GET");assert.equal(init.headers.Authorization,"Bearer "+token);assert.equal(init.redirect,"error");assert(!url.includes(token));
  if(failAt===calls.length)return new Response("private error",{status:429,headers:{"retry-after":"17"}});
  if(u.pathname==="/api/v1/bridge")return json({service:"znect-ci-bridge",product_version:"2.0.0",active_mode:"standard",client_authentication:"verified_for_this_request",permissions:"read-only",artifact_download:{format:"opaque-binary-v1",method:"GET",route:"/api/v1/jobs/{job_id}/artifact-download",max_bytes:3000000000,credentials_in_url:false}});
  assert.equal(u.searchParams.get("project_id"),scope.projectId);assert.equal(u.searchParams.get("connection_id"),scope.connectionId);
  if(scope.provider==="circleci"){
   const base="/api/v1/jobs/"+scope.jobId;
   if(u.pathname===base+"/artifacts"){assert.equal(u.searchParams.get("download_info"),"descriptor-v1");return json(metadata({...common,job_id:scope.jobId,artifacts:[{path:scope.artifactPath,execution:scope.execution,size:bytes.length}],artifact_transfer:{format:"descriptor-v1",method:"GET",route_template:base.replace(scope.jobId,"{job_id}")+"/artifact-download",availability:"not_checked",catalog_completeness:"not_verified",requires_separately_verified_web_access:true,raw_binary_in_mcp:false,candidates:[{artifact_path:scope.artifactPath,execution:scope.execution,size_bytes:bytes.length}]}}));}
   assert.equal(u.pathname,base+"/artifact-download");assert.equal(u.searchParams.get("artifact_path"),scope.artifactPath);assert.equal(u.searchParams.get("execution"),String(scope.execution));
  }else{
   const id="gha-artifact:"+scope.runId+":"+scope.artifactId,base="/api/v1/github-actions/artifacts/"+id;
   if(u.pathname===base+"/descriptor")return json(metadata({...common,provider:"github-actions",result:{artifact_id:id,format:"github-zip-sha256-v1",size:bytes.length,sha256:digest,attempt:null,job_id:null,range_supported:false}}));
   assert.equal(u.pathname,base+"/download");
  }
  return new Response(body,{status,headers:{"content-type":"application/octet-stream","x-znect-artifact-size":String(bytes.length),"content-length":String(bytes.length),...headers}});
 }};
}
function sink(){let staged=[],published=null,aborts=0;return {write(x){staged.push(Buffer.from(x));},commit(){published=Buffer.concat(staged);},abort(){staged=[];aborts++;},state:()=>({published,aborts,staged})};}
const run=(scope,f,s,opts={})=>collectArtifact({origin,scope,token,sink:s,fetcher:f.fetcher,...opts});
for(const scope of [cc,gh])test(scope.provider+" exact binary and trusted digest",async()=>{const f=fixture(scope),s=sink(),r=await run(scope,f,s,scope===cc?{expectedSha256:digest}:{});assert.deepEqual(s.state().published,bytes);assert.equal(r.sha256,digest);assert.equal(r.digest_verified,true);assert.equal(r.bytes,bytes.length);assert.equal(f.calls.length,scope===cc?3:2);});
test("CircleCI missing checksum is never implicitly verified",async()=>{let f=fixture(cc),s=sink();await assert.rejects(run(cc,f,s),{code:"trusted_digest_required"});assert.equal(f.calls.length,2);assert.equal(s.state().published,null);f=fixture(cc);s=sink();const r=await run(cc,f,s,{allowUnverifiedDigest:true});assert.equal(r.digest_verified,false);assert.equal(r.digest_source,null);assert.equal(r.sha256,digest);});
const bad=[
 ["foreign scope",cc,{metadata:v=>({...v,connection_id:"other-connection"})},"invalid_descriptor",2],
 ["foreign GitHub artifact",gh,{metadata:v=>({...v,result:{...v.result,artifact_id:"gha-artifact:123:999"}})},"invalid_descriptor",1],
 ["ambiguous CircleCI selection",cc,{metadata:v=>({...v,artifact_transfer:{...v.artifact_transfer,candidates:[...v.artifact_transfer.candidates,...v.artifact_transfer.candidates]}})},"artifact_identity_mismatch",2],
 ["wrong GitHub attempt claim",gh,{metadata:v=>({...v,result:{...v.result,attempt:2}})},"invalid_descriptor",1],
 ["body corruption",gh,{body:Buffer.alloc(bytes.length)},"artifact_digest_mismatch",2],
 ["short body",gh,{body:bytes.subarray(0,63)},"artifact_size_mismatch",2],
 ["oversized body",gh,{body:Buffer.concat([bytes,Buffer.from([1])])},"artifact_size_mismatch",2],
 ["wrong size header",gh,{headers:{"x-znect-artifact-size":"63"}},"artifact_size_mismatch",2],
 ["wrong length header",gh,{headers:{"content-length":"63"}},"artifact_size_mismatch",2],
 ["wrong media",gh,{headers:{"content-type":"text/html"}},"invalid_binary_response",2],
 ["encoded transfer",gh,{headers:{"content-encoding":"gzip"}},"invalid_binary_response",2],
 ["partial response",gh,{status:206},"restart_required",2],
 ["rate limited",gh,{failAt:2},"rate_limited",2],
 ["revoked",gh,{status:401},"access_denied",2]
];
for(const [name,scope,options,code,calls] of bad)test(name+" leaves no published bytes",async()=>{const f=fixture(scope,options),s=sink();await assert.rejects(run(scope,f,s,scope===cc?{expectedSha256:digest}:{}),e=>e.code===code&&(code!=="rate_limited"||e.retryAfter===17));assert.equal(f.calls.length,calls);assert.equal(s.state().published,null);assert.equal(s.state().aborts,1);assert.deepEqual(s.state().staged,[]);});
test("limit and conflicting caller digest rejected before download",async()=>{let f=fixture(gh),s=sink();await assert.rejects(run(gh,f,s,{maxBytes:63}),{code:"artifact_size_limit"});assert.equal(f.calls.length,1);f=fixture(gh);s=sink();await assert.rejects(run(gh,f,s,{expectedSha256:"a".repeat(64)}),{code:"descriptor_digest_mismatch"});assert.equal(f.calls.length,1);});
test("unsafe paths and pre-abort perform no request",async()=>{const f=fixture(cc),s=sink();await assert.rejects(run({...cc,artifactPath:"../token.txt"},f,s),{code:"invalid_scope"});const c=new AbortController();c.abort();await assert.rejects(run(cc,f,s,{signal:c.signal}),{code:"cancelled_or_deadline"});assert.equal(f.calls.length,0);});
test("stream interruption discards previously staged bytes",async()=>{const f=fixture(gh),s=sink();let pulls=0;const body=new ReadableStream({pull(c){if(!pulls++)c.enqueue(bytes.subarray(0,16));else c.error(Error("fixture interruption"));}},{highWaterMark:0});const broken=fixture(gh,{body});await assert.rejects(run(gh,broken,s),{code:"artifact_stream_interrupted"});assert.equal(s.state().published,null);assert.equal(s.state().aborts,1);});

test("real private file sink preserves binary bytes and no-clobber publication",async()=>{const dir=mkdtempSync(join(tmpdir(),"cibridge-artifact-client-"));try{const out=join(dir,"artifact.bin");await run(gh,fixture(gh),privateFileSink(out));assert.deepEqual(readFileSync(out),bytes);assert.equal(statSync(out).mode&0o777,0o600);assert.deepEqual(readdirSync(dir),["artifact.bin"]);await assert.rejects(run(gh,fixture(gh),privateFileSink(out)),{code:"artifact_collection_failed"});assert.deepEqual(readFileSync(out),bytes);await assert.rejects(run(gh,fixture(gh,{body:Buffer.alloc(bytes.length)}),privateFileSink(join(dir,"bad.bin"))),{code:"artifact_digest_mismatch"});assert.deepEqual(readdirSync(dir),["artifact.bin"]);}finally{rmSync(dir,{recursive:true,force:true});}});


// E9.5 integration gate: the engineering workflow builds this exact Public
// bundle before invoking the native test suite. An explicitly supplied bundle
// also enables local reproduction. Ordinary synthetic-only runs remain usable.
const engineeringCheckout=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8")).name==="znect-ci-bridge";
const workerBundle=process.env.ZNECT_ARTIFACT_WORKER_BUNDLE||
 (engineeringCheckout&&process.env.GITHUB_ACTIONS==="true"&&process.env.RUNNER_TEMP?join(process.env.RUNNER_TEMP,"public-worker","public-worker.js"):null);
test("actual isolated Public Worker: binary client scope, integrity and revocation",{skip:!workerBundle,timeout:180000},async()=>{
 const {execFileSync}=await import("node:child_process");
 const {writeFileSync}=await import("node:fs");
 const {fileURLToPath}=await import("node:url");
 const {resolve,dirname}=await import("node:path");
 const root=resolve(dirname(fileURLToPath(import.meta.url)),"../research/e9");
 const base=readFileSync(join(root,"streamguard-final-auth-workerd.mjs"));
 assert.equal(createHash("sha1").update("blob "+base.length+"\0").update(base).digest("hex"),"3fa9aab984190e848efa7eab55ca1b4835bb8318");
 let source=base.toString("utf8");
 const replace=(a,b)=>{assert.equal(source.split(a).length,2,"pinned fixture transformation");source=source.replace(a,b);};
 replace("import miniflare from 'miniflare';","import miniflare from 'miniflare';\nimport {collectArtifact} from '../../scripts/artifact-client.mjs';\nimport {privateFileSink} from '../../scripts/observed-log-client.mjs';");
 replace("const [baselineArg,candidateArg,receipt]=process.argv.slice(2);\nassert(baselineArg&&candidateArg&&receipt);","const [baselineArg]=process.argv.slice(2);\nassert(baselineArg);");
 replace("const bundles=[resolve(baselineArg),resolve(candidateArg)],bundleHashes=bundles.map(p=>sha(readFileSync(p)));\nassert.notEqual(...bundleHashes);","const bundles=[resolve(baselineArg)],bundleHashes=bundles.map(p=>sha(readFileSync(p)));");
 replace("const log=marker+'\\nprogress '+cc+'\\nwarning: '+gh+'\\nlast\\n';","const log=marker;const artifactBytes=Buffer.from(Array.from({length:64},(_,i)=>(i*31)%256)),artifactDigest=sha(artifactBytes),artifactPath='reports/build.bin';");
 replace("if(p==='/api/v3/jobs/'+jobId+'/stdout')return await logResponse();",
 "if(p==='/api/v3/jobs/'+jobId+'/stdout')return await logResponse();\n"+
 "     if(p==='/api/v3/jobs/'+jobId+'/artifacts')return json({data:[{id:uuid(4),attributes:{path:artifactPath,execution:0,size:artifactBytes.length,url:'https://fixture-artifacts.s3.amazonaws.com/build.bin?X-Amz-Signature=fixture-signature'}}],page:{next:null}});");
 replace("if(suffix==='/actions/jobs/200')return json(job);",
 "if(suffix==='/actions/jobs/200')return json(job);\n"+
 "     if(suffix==='/actions/runs/100')return json(run);\n"+
 "     if(suffix==='/actions/artifacts/456')return json({id:456,workflow_run:{id:100,repository_id:123},expired:false,size_in_bytes:artifactBytes.length,digest:'sha256:'+artifactDigest});\n"+
 "     if(suffix==='/actions/artifacts/456/zip')return new FixtureResponse(null,{status:302,headers:{location:'https://productionresultssa1.blob.core.windows.net/artifacts/build.zip?sig=fixture-signature'}});");
 replace("if(u.origin==='https://productionresultssa1.blob.core.windows.net'){",
 "if(u.origin==='https://fixture-artifacts.s3.amazonaws.com'||(u.origin==='https://productionresultssa1.blob.core.windows.net'&&p==='/artifacts/build.zip')){\n"+
 "     assert.equal(request.headers.get('authorization'),null);assert.equal(request.headers.get('cookie'),null);assert.equal(request.headers.get('circle-token'),null);\n"+
 "     assert.equal(p,u.origin==='https://fixture-artifacts.s3.amazonaws.com'?'/build.bin':'/artifacts/build.zip');\n"+
 "     const payload=arm.mode==='corrupt'?Buffer.alloc(artifactBytes.length):artifactBytes;\n"+
 "     return new FixtureResponse(payload,{headers:{'content-type':'application/octet-stream','content-length':String(payload.length)}});\n"+
 "   }\n   if(u.origin==='https://productionresultssa1.blob.core.windows.net'){");
 replace("PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED:'true'","PUBLIC_GITHUB_ACTIONS_SAVED_ENABLED:'true',PUBLIC_ARTIFACT_DOWNLOADS:'true',PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS:'true'");
 const pos=source.indexOf("const rows=[];");assert(pos>0&&source.split("const rows=[];").length===2);
 source=source.slice(0,pos)+[
 "const rows=[];",
 "function scopeFor(s){const q=new URL(s.logPath,origin).searchParams;return {provider:s.github?'github-actions':'circleci',projectId:q.get('project_id'),connectionId:q.get('connection_id'),...(s.github?{runId:100,artifactId:456}:{jobId,artifactPath,execution:0})};}",
 "function transport(a,s,before=()=>{}){let requests=0;return {count:()=>requests,fetcher:async(url,init)=>{",
 " const u=new URL(url);assert.equal(u.origin,origin);assert.equal(init.method,'GET');assert.equal(init.headers.Authorization,'Bearer '+s.token);assert.equal(init.redirect,'error');assert(!url.includes(s.token));await before(++requests);",
 " const r=await a.mf.dispatchFetch(url,{method:'GET',headers:{...init.headers,'cf-connecting-ip':'192.0.2.91'},signal:init.signal});",
 " const reader=r.body?.getReader();let total=0,released=false;function release(){if(!released){released=true;try{reader?.releaseLock();}catch{}}}",
 " const body=reader?new ReadableStream({async pull(controller){try{const x=await bounded(reader.read(),'artifact local response',5000);if(x.done){release();controller.close();return;}total+=x.value.byteLength;assert(total<=120000);controller.enqueue(new Uint8Array(x.value));}catch(e){try{void reader.cancel().catch(()=>{});}catch{}release();controller.error(e);}},cancel(){try{void reader.cancel().catch(()=>{});}catch{}release();}},{highWaterMark:0}):null;",
 " return new Response(body,{status:r.status,headers:r.headers});",
 " }};}",
 "const collect=(a,s,t,out,extra={})=>collectArtifact({origin,scope:scopeFor(s),token:s.token,sink:privateFileSink(out),fetcher:t.fetcher,maxBytes:1024,deadlineMs:20000,...(!s.github?{expectedSha256:artifactDigest}:{}),...extra});",
 "try{const a=await launch(0);",
 " for(const kind of ['circleci-temporary','circleci-saved','github-temporary','github-saved']){",
 "  const s=await session(a,kind);reset(a);const path=join(dir,kind+'.bin'),t=transport(a,s),receipt=await collect(a,s,t,path);",
 "  assert.deepEqual(readFileSync(path),artifactBytes);assert.equal(receipt.sha256,artifactDigest);assert.equal(receipt.digest_verified,true);assert.equal(receipt.bytes,64);assert.equal(t.count(),s.github?2:3);assert.deepEqual(a.rejections,[]);rows.push({kind,scenario:'complete',requests:t.count(),bytes:receipt.bytes,sha256:receipt.sha256});",
 "  reset(a);let atRevoke;const denied=join(dir,kind+'-revoked.bin'),v=transport(a,s,async n=>{if(n===(s.github?2:3)){atRevoke=a.calls.length;await revoke(a,s);}});",
 "  await assert.rejects(collect(a,s,v,denied),{code:'access_denied'});assert.equal(a.calls.length,atRevoke);assert.throws(()=>readFileSync(denied),{code:'ENOENT'});assert.deepEqual(a.rejections,[]);rows.push({kind,scenario:'revoked_before_download',published:false,provider_calls_after_revocation:0});",
 " }",
 " for(const kind of ['circleci-temporary','github-temporary']){",
 "  const s=await session(a,kind);reset(a,'corrupt');const path=join(dir,kind+'-corrupt.bin'),t=transport(a,s);",
 "  let code;await assert.rejects(collect(a,s,t,path),e=>{code=e.code;return s.github?['artifact_digest_mismatch','artifact_stream_interrupted','artifact_size_mismatch','artifact_unavailable','network_or_tls_failure'].includes(code):code==='artifact_digest_mismatch';});",
 "  const storage=s.github?'https://productionresultssa1.blob.core.windows.net/artifacts/build.zip':'https://fixture-artifacts.s3.amazonaws.com/build.bin';assert.equal(a.calls.filter(p=>p===storage).length,1);assert.equal(t.count(),s.github?2:3);",
 "  assert.throws(()=>readFileSync(path),{code:'ENOENT'});assert.deepEqual(a.rejections,[]);rows.push({kind,scenario:'corrupt_payload',published:false,storage_reads:1,error_code:code});await revoke(a,s);",
 " }",
 " assert.equal(rows.length,10);console.log(JSON.stringify({kind:'artifact-client-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,external_network:false,hosted_verified:false}));",
 "}finally{for(const a of active){a.providerGate.resolve();a.verifyGate.resolve();a.abortGate.resolve();}await Promise.allSettled(active.map(a=>a.mf.dispose()));rmSync(dir,{recursive:true,force:true});}",
 ""
 ].join("\n");
 const generated=join(root,"artifact-client-generated-"+process.pid+".mjs");
 try{
  writeFileSync(generated,source,{flag:"wx"});
  execFileSync(process.execPath,["--check",generated],{stdio:"pipe"});
  const result=execFileSync(process.execPath,[generated,resolve(workerBundle)],{encoding:"utf8",timeout:170000,maxBuffer:2*1024*1024});
  const receipt=JSON.parse(result.trim().split("\n").at(-1));assert.equal(receipt.rows.length,10);assert.equal(receipt.hosted_verified,false);
  console.log(JSON.stringify(receipt));
 }finally{rmSync(generated,{force:true});}
});

test("Web credential accidentally used as URL scope or host is rejected before transport",async()=>{for(const opts of [{scope:{...cc,projectId:token}},{scope:{...cc,artifactPath:"reports/fixture-web-auth-123456.bin"},token:"fixture-web-auth-123456"},{origin:"https://"+token+".example"},{origin:"https://Fixture-Web-Credential-123456.example",token:"Fixture-Web-Credential-123456"}]){const f=fixture(cc),s=sink();await assert.rejects(collectArtifact({origin,scope:cc,token,sink:s,fetcher:f.fetcher,expectedSha256:digest,...opts}),{code:"credential_in_target"});assert.equal(f.calls.length,0);assert.equal(s.state().published,null);assert.equal(s.state().aborts,1);}});

test("forbidden credential-like artifact filenames remain denied before transport",async()=>{const f=fixture(cc),s=sink();await assert.rejects(run({...cc,artifactPath:"reports/"+token+".bin"},f,s,{expectedSha256:digest}),{code:"invalid_scope"});assert.equal(f.calls.length,0);assert.equal(s.state().published,null);assert.equal(s.state().aborts,1);});

function pagedFixture({change=false,unverified=false,duplicate=false,wrongCandidate=false,throttle=false,falseSnapshot=false,tamperRow=false,missingCandidate=false,unsorted=false,duplicateCandidate=false,excluded=false}={}){
 const calls=[],rows=Array.from({length:121},(_,i)=>({id:"row-"+i,path:i===120?cc.artifactPath:"build/file-"+String(i).padStart(3,"0")+".zip",size:i===120?bytes.length:1,execution:0}));
 if(unsorted)[rows[0],rows[1]]=[rows[1],rows[0]];
 // Model the producer's projection exactly. The excluded case represents
 // one hidden duplicate of the first row's path/execution, so that visible
 // row is not a descriptor candidate; the ordinary target remains eligible.
 const eligible=row=>!(excluded||missingCandidate)||row.id!=="row-0";
 const sourceTotal=rows.length+(excluded?1:0);
 const catalogDigest=descriptors=>createHash("sha256").update(JSON.stringify(["artifact-catalog-v2",cc.projectId,cc.connectionId,cc.jobId,!unverified,sourceTotal,descriptors,rows.map(row=>[row,!unverified&&eligible(row)])])).digest("hex");
 const snapshot=falseSnapshot?"a".repeat(64):catalogDigest(true);
 const pin={artifact_id:"row-120",size_bytes:bytes.length,snapshot:catalogDigest(false)};
 const cap={service:"znect-ci-bridge",product_version:"2.0.0",active_mode:"standard",client_authentication:"verified_for_this_request",permissions:"read-only",artifact_download:{format:"opaque-binary-v1",method:"GET",route:"/api/v1/jobs/{job_id}/artifact-download",max_bytes:3000000000,credentials_in_url:false},diagnostic_protocol:{artifact_catalog_versions:[1,2],artifact_catalog_v2:{max_observed_rows:1000,max_page_rows:40,stateless_refetch:true,snapshot_required_for_continuation:true}}};
 const json=x=>Response.json(x);
 return {calls,pin,fetcher:async(url,init)=>{
  const u=new URL(url);assert.equal(u.origin,origin);assert.equal(init.method,"GET");assert.equal(init.headers.Authorization,"Bearer "+token);calls.push(u.pathname);
  if(u.pathname==="/api/v1/bridge")return json(cap);
  const base="/api/v1/jobs/"+cc.jobId;
  if(u.pathname===base+"/artifact-download")return new Response(bytes,{headers:{"content-type":"application/octet-stream","content-length":String(bytes.length),"x-znect-artifact-size":String(bytes.length)}});
  assert.equal(u.pathname,base+"/artifacts");assert.equal(u.searchParams.get("catalog_version"),"2");assert.equal(u.searchParams.get("catalog_limit"),"40");
  assert.equal(u.searchParams.get("project_id"),cc.projectId);assert.equal(u.searchParams.get("connection_id"),cc.connectionId);assert.equal(u.searchParams.get("download_info"),"descriptor-v1");
  const offset=Number(u.searchParams.get("catalog_offset"));assert.equal(u.searchParams.get("catalog_snapshot"),offset?snapshot:null);
  if(offset&&throttle)return new Response("private", {status:429,headers:{"retry-after":"17"}});
  const data=rows.slice(offset,offset+40),end=offset+data.length;
  if(duplicate&&offset===40)data[0]={...data[0],id:"row-0"};
  if(tamperRow&&offset===40)data[0]={...data[0],size:99};
  const candidates=data.filter(row=>!unverified&&eligible(row)).map(row=>({artifact_path:wrongCandidate&&row.path===cc.artifactPath?"build/other.zip":row.path,execution:row.execution,size_bytes:row.size}));
  if(duplicateCandidate&&offset===40)candidates[1]=candidates[0];
  return json({project_id:cc.projectId,connection_id:cc.connectionId,job_id:cc.jobId,read_only:true,data_trust:"untrusted_ci_output",artifacts:data,artifact_catalog:{format:"artifact-catalog-v2",snapshot:change&&offset?"b".repeat(64):snapshot,offset,end_offset:end,next_offset:end<121?end:null,page_limit:40,observed_total:121,source_observed_rows:sourceTotal,excluded_rows:excluded?1:0,coverage:unverified?"provider_response_observed":"provider_pagination_end_observed",provider_pagination_verified:!unverified,provider_catalog_complete:false,stateless_refetch:true,selection_authority:false},artifact_transfer:{format:"descriptor-v1",method:"GET",route_template:"/api/v1/jobs/{job_id}/artifact-download",availability:"not_checked",catalog_completeness:"not_verified",requires_separately_verified_web_access:true,raw_binary_in_mcp:false,candidates}});
 }};
}
test("CLI negotiates catalog v2 and finds exact artifact on fourth page",async()=>{
 const f=pagedFixture(),s=sink();const r=await run(cc,f,s,{expectedSha256:digest});
 assert.equal(r.digest_verified,true);assert.deepEqual(s.state().published,bytes);assert.equal(f.calls.length,6);
});
for(const [name,opts,code,calls] of [
 ["snapshot drift",{change:true},"restart_required",3],
 ["unverified provider coverage",{unverified:true},"artifact_catalog_unverified",2],
 ["duplicate resource across pages",{duplicate:true},"invalid_catalog_page",3],
 ["candidate not in its page",{wrongCandidate:true},"invalid_descriptor",5],
 ["throttled continuation",{throttle:true},"rate_limited",3],
 ["stable but false snapshot",{falseSnapshot:true},"artifact_catalog_integrity",5],
 ["non-target row tampered",{tamperRow:true},"artifact_catalog_integrity",5],
 ["omitted eligible descriptor with recomputed digest",{missingCandidate:true},"artifact_catalog_integrity",5],
 ["out-of-order rows with recomputed digest",{unsorted:true},"artifact_catalog_integrity",5],
 ["duplicate non-target descriptor",{duplicateCandidate:true},"artifact_catalog_integrity",5],
])test("CLI paged catalog rejects "+name+" without publishing",async()=>{
 const f=pagedFixture(opts),s=sink();await assert.rejects(run(cc,f,s,{expectedSha256:digest}),{code});
 assert.equal(f.calls.length,calls);assert.equal(s.state().published,null);assert.equal(s.state().aborts,1);assert(!f.calls.some(p=>p.endsWith("/artifact-download")));
});

test("CLI checks both independent pinned snapshot domains and keeps excluded rows unverified",async()=>{
 const good=pagedFixture(),s=sink();
 const receipt=await run(cc,good,s,{expectedSha256:digest,expectedCircleCiCatalog:good.pin});
 assert.equal(receipt.catalog_snapshot,good.pin.snapshot);assert.equal(receipt.artifact_id,"row-120");assert.deepEqual(s.state().published,bytes);
 const mismatch=pagedFixture(),bad=sink();
 await assert.rejects(run(cc,mismatch,bad,{expectedSha256:digest,expectedCircleCiCatalog:{...mismatch.pin,snapshot:"0".repeat(64)}}),{code:"artifact_catalog_pin_mismatch"});
 assert.equal(mismatch.calls.length,5);assert.equal(bad.state().published,null);
 const excluded=pagedFixture({excluded:true}),out=sink();
 await assert.rejects(run(cc,excluded,out,{expectedSha256:digest,expectedCircleCiCatalog:excluded.pin}),{code:"artifact_catalog_pin_mismatch"});
 assert.equal(excluded.calls.length,2);assert.equal(out.state().published,null);
});

test("CLI verifies the visible projection even when provider rows were excluded",async()=>{
 const f=pagedFixture({excluded:true}),s=sink(),r=await run(cc,f,s,{expectedSha256:digest});
 assert.equal(r.digest_verified,true);assert.deepEqual(s.state().published,bytes);assert.equal(f.calls.length,6);
 const bad=pagedFixture({excluded:true,falseSnapshot:true}),out=sink();
 await assert.rejects(run(cc,bad,out,{expectedSha256:digest}),{code:"artifact_catalog_integrity"});
 assert.equal(bad.calls.length,5);assert.equal(out.state().published,null);assert.equal(out.state().aborts,1);
});

for(const [name,scope,alter] of [
 ["duplicate capability",cc,raw=>raw.replace('{"service":','{"service":"different-service","service":')],
 ["escaped duplicate descriptor",gh,raw=>raw.replace('"artifact_id":','"artifact_id":"gha-artifact:123:999","\\u0061rtifact_id":')]
])test("rejects ambiguous raw artifact metadata: "+name,async()=>{
 const f=fixture(scope),s=sink();
 const fetcher=async(url,init)=>{
  const response=await f.fetcher(url,init);
  if(f.calls.length!==1)return response;
  const raw=await response.text(),changed=alter(raw);assert.notEqual(changed,raw);
  return new Response(changed,{headers:{"content-type":"application/json"}});
 };
 await assert.rejects(collectArtifact({origin,scope,token,sink:s,fetcher,expectedSha256:digest}),{code:"invalid_metadata"});
 assert.equal(f.calls.length,1);assert.equal(s.state().published,null);assert.equal(s.state().aborts,1);
});

const escapedFixtureCredential="\\u0066"+token.slice(1);
for(const [name,prefix] of [
 ["value",'{"nested":{"observation":"'+escapedFixtureCredential+'"},'],
 ["member name",'{"nested":{"'+escapedFixtureCredential+'":true},']
])test("rejects synthetic escaped credential in artifact metadata "+name,async()=>{
 const f=fixture(cc),s=sink();
 const fetcher=async(url,init)=>{
  const response=await f.fetcher(url,init);
  if(f.calls.length!==1)return response;
  const raw=prefix+(await response.text()).slice(1);assert(!raw.includes(token));
  return new Response(raw,{headers:{"content-type":"application/json"}});
 };
 await assert.rejects(collectArtifact({origin,scope:cc,token,sink:s,fetcher,expectedSha256:digest}),{code:"credential_echo"});
 assert.equal(f.calls.length,1);assert.equal(s.state().published,null);assert.equal(s.state().aborts,1);
});
