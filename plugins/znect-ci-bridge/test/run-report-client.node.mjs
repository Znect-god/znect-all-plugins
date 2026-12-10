import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {collectCircleCiRunReport} from "../scripts/run-report-client.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex");
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const runId=uid(1),workflow=uid(2),jobs=[uid(3),uid(4)],origin="https://bridge.example.invalid";
const terminal={id:runId,branch:"main",commitSha:"a".repeat(12),providerPhase:"ended",status:"failed"};
function fixture({projectId="project-one",connectionId="connection-one",mode="ok",large=false}={}){
 const token="fixture-user-token-"+projectId,scope={provider:"circleci",projectId,connectionId,runId},calls=[];
 const tail="😀\n",pattern="progress 0123456789\n",n=20*1024*1024-Buffer.byteLength(tail),big=large?pattern.repeat(Math.ceil(n/pattern.length)).slice(0,n)+tail:null;
 const log=(job,stream)=>stream==="stderr"?"":large&&job===jobs[0]?big:projectId+" "+job+" 😀\n";
 const base=job_id=>({job_id,project_id:projectId,connection_id:connectionId,read_only:true,data_trust:"untrusted_ci_output"});
 const fetcher=async(url,o)=>{
  const u=new URL(url),q=u.searchParams;calls.push(u.pathname);
  assert.equal(u.origin,origin);assert.equal(o.method,"GET");assert.equal(o.redirect,"error");assert.equal(o.credentials,"omit");assert.equal(o.headers.Authorization,"Bearer "+token);
  assert.equal(q.get("project_id"),projectId);assert.equal(q.get("connection_id"),connectionId);
  if(mode==="denied")return Response.json({}, {status:403});
  if(u.pathname==="/api/v1/runs/"+runId)return Response.json({project:{id:mode==="foreign-run"?"foreign-project":projectId,provider:"circleci"},connection:{id:connectionId,provider:"circleci"},run:{...terminal,projectId,...(mode==="running"?{providerPhase:"running"}:{})},workflows:[{workflow:{id:workflow,runId},jobs_status:"available",jobs_total:2,jobs_truncated:false,jobs:jobs.map(id=>({id,projectId,workflowId:workflow,runId:mode==="foreign-job"?uid(9):runId}))}],diagnostics_summary:{incomplete:mode==="partial",workflows_total:1,workflows_inspected:1,workflows_truncated:false,jobs_truncated:false,jobs_unavailable:false},network_budget:{limit_reached:false}});
  const job=u.pathname.split("/")[4],op=u.pathname.split("/")[5];assert.ok(jobs.includes(job));
  if(!op)return Response.json({...base(job),job:{id:job,projectId,workflowId:workflow,runId,status:job===jobs[0]?"failed":"success",steps:[{execution:0,actions:[{stepNumber:0}]}]}});
  if(op==="log-export"){
   const stream=q.get("stream"),v=mode==="echo"?token:log(job,stream),key=JSON.stringify([projectId,connectionId,job,0,0,stream]),snapshot=mode==="digest"?"0".repeat(64):hash("cibridge-log-v2\0"+JSON.stringify(key)+"\0"+v+"\0"+"0"),bytes=Buffer.from(v);
   assert.equal(q.get("run_id"),runId);assert.equal(q.get("workflow_id"),workflow);assert.equal(o.headers.Accept,"application/octet-stream");
   const fields={format:"observed-log-export-v1",project:projectId,connection:connectionId,run:runId,workflow,job:mode==="foreign-log"?uid(9):job,step:"0",execution:"0",stream,snapshot,units:String(v.length),lines:String(v?((v.match(/\n/g)??[]).length+(v.endsWith("\n")?0:1)):0),bytes:String(bytes.length),"source-bytes":String(bytes.length),coverage:mode==="prefix"?"bounded_provider_prefix":"provider_response_eof"};
   const headers={"content-type":"application/octet-stream",...Object.fromEntries(Object.entries(fields).map(([k,x])=>["x-znect-log-"+k,x]))};
   let at=0;const body=new ReadableStream({pull(controller){if(at===bytes.length){controller.close();return;}const end=Math.min(bytes.length,at+65533);controller.enqueue(bytes.subarray(at,end));at=end;}});
   return new Response(body,{headers});
  }
  if(op==="logs"){
   const stream=q.get("stream"),v=mode==="echo"?token:log(job,stream),key=JSON.stringify([projectId,connectionId,job,0,0,stream]),snapshot=mode==="digest"?"0".repeat(64):hash("cibridge-log-v2\0"+JSON.stringify(key)+"\0"+v+"\0"+"0"),prefix=mode==="prefix",huge=mode==="oversized",units=huge?20*1024*1024:v.length,output=huge?"x".repeat(30000):v;
   return Response.json({...base(mode==="foreign-log"?uid(9):job),step_num:0,execution:0,stream,log_view_version:2,view:"range",coordinate_space:"normalized_redacted_utf16",normalization:"streamed_terminal_controls_removed_crlf_to_lf_credentials_redacted_partial_final_line_omitted",stateless_refetch:true,provider_full_log_verified:false,snapshot,source_truncated:prefix,coverage:prefix?"bounded_provider_prefix":"provider_response_eof",source_byte_cap:25*1024*1024,source_bytes_read:Buffer.byteLength(output),observed_utf16_units:units,observed_lines:v?1:0,max_line_units:65536,effective_max_chars:30000,output,offset:0,end_offset:output.length,observed_end_reached:!huge,next_offset:huge?output.length:null,truncated:prefix||huge});
  }
  if(op==="tests")return Response.json({...base(job),format:"jsonl",results:'{"name":"fixture"}\n',truncated:mode==="tests"});
  assert.equal(op,"artifacts");const artifacts=job===jobs[1]?[{id:"item",path:"reports/result.txt",size:5,execution:0}]:[];
  return Response.json({...base(job),artifacts,artifact_catalog:{format:"artifact-catalog-v2",provider_pagination_verified:true,provider_catalog_complete:false,coverage:"provider_pagination_end_observed",excluded_rows:0,snapshot:mode==="catalog"?"0".repeat(64):hash(JSON.stringify(["artifact-catalog-v2",projectId,connectionId,job,true,artifacts.length,false,artifacts.map(a=>[a,true])])),observed_total:artifacts.length,source_observed_rows:artifacts.length,offset:0,end_offset:artifacts.length,page_limit:40,next_offset:null}});
 };
 const collect=opts=>collectCircleCiRunReport({origin,scope,token,fetcher,transport:"range",...opts});
 return {collect,calls,scope,token,big};
}
test("two independently authenticated projects get complete observed successful and failed job inventories without owner grants",async()=>{
 const a=fixture(),b=fixture({projectId:"project-two",connectionId:"connection-two"});
 const [x,y]=await Promise.all([a.collect(),b.collect()]);
 for(const [f,r] of [[a,x],[b,y]]){
  assert.equal(r.status,"observed_collection_complete");assert.equal(r.project_id,f.scope.projectId);assert.equal(r.connection_id,f.scope.connectionId);assert.equal(r.run_id,runId);
  assert.deepEqual(r.coverage,{jobs_observed:2,jobs_read:2,actions_observed:2,streams_read:4,attempted_bridge_requests:11});
  assert.equal(r.transport_requests,11);assert.equal(r.jobs[0].status,"failed");assert.equal(r.jobs[1].status,"success");assert.equal(r.jobs[1].artifacts.observed_count,1);
  assert.ok(r.jobs.every(j=>j.actions[0].streams[0].text.includes(f.scope.projectId)));
  assert.equal(r.provider_full_log_verified,false);assert.equal(r.source_execution_verified,false);assert.equal(r.artifact_contents_verified,false);assert.equal(r.independent_revision_verified,false);assert.equal(r.requested_source_sha,null);
  assert.ok(!JSON.stringify(r).includes(f.token));assert.ok(!JSON.stringify(r).includes("recipient_spki"));
 }
 assert.notEqual(x.jobs[0].actions[0].streams[0].snapshot,y.jobs[0].actions[0].streams[0].snapshot);
});
for(const [mode,pattern] of [["denied","access_denied"],["foreign-run","run_identity"],["foreign-job","sealed_job_identity"],["partial","sealed_inventory_incomplete"],["running","run_identity"],["foreign-log","scope_mismatch"],["prefix","bounded_prefix"],["digest","snapshot_integrity_failed"],["echo","credential_echo"],["tests","sealed_tests_incomplete"],["catalog","sealed_catalog_integrity"],["oversized","client_budget_exhausted"]])test("refuses "+mode,async()=>{
 const f=fixture({mode});await assert.rejects(f.collect(),new RegExp(pattern));
 if(mode==="oversized")assert.equal(f.calls.filter(x=>x.endsWith("/logs")).length,1);
});
test("request budget and aborted session fail without publication",async()=>{
 const f=fixture();await assert.rejects(f.collect({maxRequests:2}),/sealed_report_budget/);assert.equal(f.calls.length,2);
 const controller=new AbortController();controller.abort();const b=fixture();await assert.rejects(b.collect({signal:controller.signal}),/cancelled_or_deadline/);assert.equal(b.calls.length,0);
});

test("one-pass exact 20 MiB report includes both job outcomes without repeated range reads",async()=>{
 const f=fixture({large:true}),r=await f.collect({transport:"whole"});
 assert.equal(r.status,"observed_collection_complete");assert.equal(r.report_transport,"authorized_web_one_pass_v1");
 assert.equal(Buffer.byteLength(r.jobs[0].actions[0].streams[0].text),20*1024*1024);assert.equal(r.jobs[0].actions[0].streams[0].text,f.big);
 assert.equal(r.jobs[0].actions[0].streams[0].sha256,hash(f.big));assert.equal(r.coverage.streams_read,4);
 assert.equal(f.calls.filter(x=>x.endsWith("/log-export")).length,4);assert.equal(f.calls.filter(x=>x.endsWith("/logs")).length,0);
});
for(const [mode,pattern] of [["foreign-log","scope_mismatch"],["prefix","scope_mismatch"],["digest","snapshot_integrity_failed"],["echo","credential_echo"]])test("one-pass refuses "+mode,async()=>assert.rejects(fixture({mode}).collect({transport:"whole"}),new RegExp(pattern)));

async function reportFixture({large=false,mode="ok"}={}){
 const f=fixture({large}),base=await f.collect({transport:"whole"});
 const report={...base,report_transport:"authorized_web_report_v1",provider_requests:22,provider_source_bytes:large?21*1024*1024:1000};
 delete report.transport_requests;delete report.transport_source_bytes_read;
 const calls=[];
 if(mode==="scope")report.report_scope.connection_id="foreign-connection";
 if(mode==="stream")report.jobs[0].actions[0].streams[0].text+="tampered";
 if(mode==="inventory")report.jobs.pop();
 if(mode==="catalog")report.jobs[1].artifacts.catalog_snapshot="0".repeat(64);
 if(mode==="claim")report.provider_full_log_verified=true;
 if(mode==="source-budget")report.provider_source_bytes=31*1024*1024;
 if(mode==="token")report.observed_branch=f.token;
 const raw=Buffer.from(JSON.stringify(report)),bytes=raw.length,digest=hash(raw);
 const fetcher=async(url,o)=>{
  calls.push(url);assert.equal(new URL(url).pathname,"/api/v1/runs/"+runId+"/report-export");assert.equal(o.headers.Authorization,"Bearer "+f.token);assert.equal(o.redirect,"error");
  const fields={format:"observed-run-export-v1",project:f.scope.projectId,connection:f.scope.connectionId,run:mode==="header"?uid(9):runId,sha256:mode==="digest"?"0".repeat(64):digest,bytes:String(bytes)};
  const headers={"content-type":"application/octet-stream",...Object.fromEntries(Object.entries(fields).map(([k,v])=>["x-znect-report-"+k,v]))};
  if(mode==="disabled")return Response.json({}, {status:404});
  let at=0;const body=new ReadableStream({pull(controller){const limit=mode==="short"?bytes-1:bytes;if(at===limit){controller.close();return;}const end=Math.min(limit,at+65533);controller.enqueue(raw.subarray(at,end));at=end;}});
  return new Response(body,{headers});
 };
 return {f,report,calls,collect:opts=>collectCircleCiRunReport({origin,scope:f.scope,token:f.token,fetcher,...opts})};
}
test("default report transport reads 20 MiB in exactly one authorized request and verifies all content",async()=>{
 const x=await reportFixture({large:true}),r=await x.collect();
 assert.equal(r.report_transport,"authorized_web_report_v1");assert.equal(r.transport_requests,1);assert.equal(x.calls.length,1);
 assert.equal(r.jobs[0].actions[0].streams[0].text,x.f.big);
 assert.equal(r.jobs[0].actions[0].streams[0].sha256,hash(x.f.big));assert.equal(r.coverage.streams_read,4);
});
for(const [mode,pattern] of [["scope","report_content_integrity"],["stream","report_content_integrity"],["inventory","report_content_integrity"],["catalog","report_content_integrity"],["claim","report_content_integrity"],["header","report_response_identity"],["digest","report_integrity_failed"],["short","report_integrity_failed"],["token","credential_echo"],["disabled","full_report_export_unavailable"],["source-budget","report_content_integrity"]])test("single report refuses "+mode+" without fallback",async()=>{
 const x=await reportFixture({mode});await assert.rejects(x.collect(mode==="source-budget"?{maxSourceBytes:25*1024*1024}:{}),new RegExp(pattern));assert.equal(x.calls.length,1);
});
