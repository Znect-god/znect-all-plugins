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
