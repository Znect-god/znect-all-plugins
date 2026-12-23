import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {collectCircleCiRunReport} from "../scripts/run-report-client.mjs";
import {collectObservedLog,collectWholeObservedLog,readAuthorizedRunExport,readAuthorizedBridgeJson} from "../scripts/observed-log-client.mjs";
import {collectObservedRun} from "../scripts/observed-run-report.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex");
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const runId=uid(1),workflow=uid(2),jobs=[uid(3),uid(4)],origin="https://bridge.example.invalid";
const terminal={id:runId,branch:"main",commitSha:"a".repeat(12),providerPhase:"ended",status:"failed"};
// The tests endpoint requests 40,000 UTF-16 units. Each nonblank JSONL
// line is a structured object, not arbitrary provider text or a partial row.
const testJsonlFixture=mode=>{
 if(mode==="test-jsonl-malformed")return '{"name":"fixture"';
 if(mode==="test-jsonl-nonobject")return '["fixture"]\n';
 if(mode==="test-jsonl-duplicate-result")return '{"name":"fixture","result":"failure","result":"success"}\n';
 if(mode==="test-jsonl-escaped-name")return '{"name":"fixture","n\\u0061me":"other","result":"success"}\n';
 if(mode==="test-jsonl-lone-surrogate")return '{"name":"\\ud800","result":"success"}\n';
 if(mode==="test-jsonl-invalid-space")return '\u00a0{"name":"fixture","result":"success"}\n';
 if(mode==="test-jsonl-empty")return "";
 if(mode==="test-jsonl-crlf")return '{"name":"first"}\r\n\r\n{"name":"second"}';
 if(mode==="test-jsonl-oversized"||mode==="test-jsonl-boundary"){
  const n=mode==="test-jsonl-oversized"?40001:40000,empty=JSON.stringify({name:"fixture",message:""});
  return JSON.stringify({name:"fixture",message:"x".repeat(n-empty.length)});
 }
 return '{"name":"fixture"}\n';
};
function fixture({projectId="project-one",connectionId="connection-one",mode="ok",large=false}={}){
 const token="fixture-user-token-"+projectId,scope={provider:"circleci",projectId,connectionId,runId},calls=[];
 const tail="😀\n",pattern="progress 0123456789\n",n=20*1024*1024-Buffer.byteLength(tail),big=large?pattern.repeat(Math.ceil(n/pattern.length)).slice(0,n)+tail:null;
 const log=(job,stream)=>stream==="stderr"?"":mode==="raw-control"?"log\u001b[31mERROR\rhidden\u0085\n":mode==="tab-unicode"?"tab\t😀\nsecond":mode==="range-paged"&&job===jobs[0]?"x".repeat(31000)+"\n":large&&job===jobs[0]?big:projectId+" "+job+" 😀\n";
 const base=job_id=>({job_id,project_id:projectId,connection_id:connectionId,read_only:true,data_trust:"untrusted_ci_output"});
 const fetcher=async(url,o)=>{
  const u=new URL(url),q=u.searchParams;calls.push(u.pathname);
  assert.equal(u.origin,origin);assert.equal(o.method,"GET");assert.equal(o.redirect,"error");assert.equal(o.credentials,"omit");assert.equal(o.headers.Authorization,"Bearer "+token);
  assert.equal(q.get("project_id"),projectId);assert.equal(q.get("connection_id"),connectionId);
  if(mode==="denied")return Response.json({}, {status:403});
  if(u.pathname==="/api/v1/runs/"+runId)return Response.json({project:{id:mode==="foreign-run"?"foreign-project":projectId,provider:"circleci"},connection:{id:connectionId,provider:"circleci"},run:{...terminal,projectId,...(mode==="running"?{providerPhase:"running"}:{})},workflows:[{workflow:{id:workflow,runId},jobs_status:"available",jobs_total:2,jobs_truncated:false,jobs:jobs.map(id=>({id,projectId,workflowId:workflow,runId:mode==="foreign-job"?uid(9):runId,...(mode==="job-status-changed"?{status:"success"}:mode==="job-status-alias"?{status:id===jobs[0]?"failure":"succeeded"}:mode==="job-status-unknown"?{status:"unknown"}:{})}))}],diagnostics_summary:{incomplete:mode==="partial",workflows_total:1,workflows_inspected:1,workflows_truncated:false,jobs_truncated:false,jobs_unavailable:false},network_budget:{limit_reached:false}});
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
   const stream=q.get("stream"),v=mode==="echo"?token:log(job,stream),key=JSON.stringify([projectId,connectionId,job,0,0,stream]),snapshot=mode==="digest"?"0".repeat(64):hash("cibridge-log-v2\0"+JSON.stringify(key)+"\0"+v+"\0"+"0"),prefix=mode==="prefix",huge=mode==="oversized",units=huge?20*1024*1024:v.length,offset=Number(q.get("offset")),end=Math.min(units,offset+30000),output=huge?"x".repeat(end-offset):v.slice(offset,end);
   if(offset>0)assert.equal(q.get("snapshot"),snapshot);
   return Response.json({...base(mode==="foreign-log"?uid(9):job),step_num:0,execution:0,stream,log_view_version:2,view:"range",coordinate_space:"normalized_redacted_utf16",normalization:"streamed_terminal_controls_removed_crlf_to_lf_credentials_redacted_partial_final_line_omitted",stateless_refetch:true,provider_full_log_verified:false,snapshot,source_truncated:prefix,coverage:prefix?"bounded_provider_prefix":"provider_response_eof",source_byte_cap:25*1024*1024,source_bytes_read:Buffer.byteLength(huge?output:v),observed_utf16_units:units,observed_lines:mode==="bad-lines"?99:v?((v.match(/\n/g)??[]).length+(v.endsWith("\n")?0:1)):0,max_line_units:65536,effective_max_chars:30000,output,offset,end_offset:end,observed_end_reached:end===units,next_offset:end===units?null:end,truncated:prefix||offset>0||end<units});
  }
  if(op==="tests")return Response.json({...base(job),format:"jsonl",results:testJsonlFixture(mode),truncated:mode==="tests"});
  assert.equal(op,"artifacts");const paged=["catalog-paged","catalog-short-page"].includes(mode),all=job===jobs[1]?(paged?Array.from({length:41},(_,i)=>({id:"item-"+String(i).padStart(2,"0"),path:"reports/result-"+String(i).padStart(2,"0")+".txt",size:5,execution:0})):[{id:mode==="catalog-url-id"?"https://provider.invalid/private": "item",path:mode==="catalog-secret-path"?"reports/private_key.txt":"reports/result.txt",size:5,execution:0}]):[];
  const offset=Number(q.get("catalog_offset")),limit=mode==="catalog-short-page"&&job===jobs[1]&&offset===0?1:40,artifacts=all.slice(offset,offset+limit),end=offset+artifacts.length;
  const snapshot=mode==="catalog"?"0".repeat(64):hash(JSON.stringify(["artifact-catalog-v2",projectId,connectionId,job,true,all.length,false,all.map(a=>[a,true])]));
  if(offset>0)assert.equal(q.get("catalog_snapshot"),snapshot);
  return Response.json({...base(job),artifacts,artifact_catalog:{format:"artifact-catalog-v2",provider_pagination_verified:true,provider_catalog_complete:false,coverage:"provider_pagination_end_observed",excluded_rows:0,snapshot,observed_total:all.length,source_observed_rows:all.length,offset,end_offset:end,page_limit:40,next_offset:end<all.length?end:null}});
 };
 const collect=opts=>collectCircleCiRunReport({origin,scope,token,fetcher,transport:"range",...opts});
 return {collect,calls,scope,token,big,fetcher};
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
 const f=fixture({large,...(mode==="catalog-paged"?{mode}:{})}),base=await f.collect({transport:"whole"});
 const report={...base,report_transport:"authorized_web_report_v1",provider_requests:22,provider_source_bytes:large?21*1024*1024:1000};
 delete report.transport_requests;delete report.transport_source_bytes_read;
 const calls=[];
 if(mode==="scope")report.report_scope.connection_id="foreign-connection";
 if(mode==="stream")report.jobs[0].actions[0].streams[0].text+="tampered";
 if(mode==="inventory")report.jobs.pop();
 if(mode==="catalog")report.jobs[1].artifacts.catalog_snapshot="0".repeat(64);
 if(["catalog-url-id","catalog-secret-path"].includes(mode)){
  const j=report.jobs[1],e=j.artifacts.entries[0];if(mode==="catalog-url-id")e.id="https://provider.invalid/private";else e.path="reports/private_key.txt";
  const row={id:e.id,path:e.path,size:e.size,execution:e.execution};j.artifacts.catalog_snapshot=hash(JSON.stringify(["artifact-catalog-v2",f.scope.projectId,f.scope.connectionId,j.id,true,1,false,[[row,true]]]));
 }
 if(mode.startsWith("test-jsonl-")){
  const t=report.jobs[0].tests;t.text=testJsonlFixture(mode);t.sha256=hash(t.text);
 }
 if(mode==="claim")report.provider_full_log_verified=true;
 if(mode==="under-count")report.coverage.attempted_bridge_requests=1;
 if(mode==="over-count")report.coverage.attempted_bridge_requests++;
 if(mode==="source-budget")report.provider_source_bytes=31*1024*1024;
 // The current exporter must make distinct provider calls for project,
 // run and workflow inventory, and list jobs in each observed workflow.
 // The logical Bridge request count already includes each job detail,
 // tests, stream and artifact catalog page.
 if(mode==="provider-under-count")report.provider_requests=report.coverage.attempted_bridge_requests+2;
 if(mode==="provider-exact-floor")report.provider_requests=report.coverage.attempted_bridge_requests+3;
 if(mode==="provider-zero-bytes")report.provider_source_bytes=0;
 if(mode==="provider-workflow-under-count"||mode==="provider-workflow-floor"){
  const newWorkflow=uid(20),job=report.jobs[1];
  job.workflowId=newWorkflow;report.report_scope.observed_jobs[1].workflow_id=newWorkflow;
  for(const entry of job.artifacts.entries)entry.workflow_id=newWorkflow;
  report.provider_requests=report.coverage.attempted_bridge_requests+(mode==="provider-workflow-floor"?4:3);
 }
 if(mode==="token")report.observed_branch=f.token;
 // Valid UTF-8 bytes and a recomputed wire digest may still encode malformed
 // Unicode through JSON escapes. The actual exporter rejects these strings.
 if(mode==="branch-high-surrogate")report.observed_branch="feature/\ud800";
 if(mode==="branch-low-surrogate")report.observed_branch="feature/\udfff";
 if(mode==="job-status-high-surrogate")report.jobs[0].status="failed\ud800";
 if(mode==="job-status-low-surrogate")report.jobs[0].status="failed\udfff";
 if(mode==="metadata-unicode"){report.observed_branch="feature/時計-😀";report.jobs[0].status="unknown-😀";}
 if(mode==="raw-control"){
  const l=report.jobs[0].actions[0].streams[0],job=report.jobs[0],a=job.actions[0],key=JSON.stringify([f.scope.projectId,f.scope.connectionId,job.id,a.step,a.execution,l.stream]);
  l.text="log\u001b[31mERROR\rhidden\u0085\n";l.observed_utf16_units=l.text.length;l.sha256=hash(l.text);l.snapshot=hash("cibridge-log-v2\0"+JSON.stringify(key)+"\0"+l.text+"\0"+"0");
 }
 // The wire digest is recomputed below: these are valid transport bytes,
 // but the added members are not covered by the observed-report schema.
 if(mode==="extra-report")report.unverified_note="not part of the export schema";
 if(mode==="extra-coverage")report.coverage.unverified_count=999;
 if(mode==="extra-job")report.jobs[0].unverified_result="success";
 if(mode==="extra-action")report.jobs[0].actions[0].unverified_action=true;
 if(mode==="extra-stream")report.jobs[0].actions[0].streams[0].unverified_text="not hashed";
 if(mode==="extra-tests")report.jobs[0].tests.unverified_tests="not hashed";
 if(mode==="extra-catalog")report.jobs[1].artifacts.unverified_artifact_contents=true;
 if(mode==="extra-artifact")report.jobs[1].artifacts.entries[0].unverified_download="https://other.invalid/private";
 const serialized=JSON.stringify(report);
 const raw=Buffer.from(mode==="wire-duplicate-status"?serialized.replace('"status":"observed_collection_complete"','"status":"incomplete","sta\\u0074us":"observed_collection_complete"'):serialized),bytes=raw.length,digest=hash(raw);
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

for(const mode of ["extra-report","extra-coverage","extra-job","extra-action","extra-stream","extra-tests","extra-catalog","extra-artifact"])test("single report rejects unvalidated members: "+mode,async()=>{
 const x=await reportFixture({mode});await assert.rejects(x.collect(),/report_content_integrity/);assert.equal(x.calls.length,1);
});

for(const mode of ["provider-under-count","provider-zero-bytes","provider-workflow-under-count"])test("single report rejects impossible provider accounting: "+mode,async()=>{
 const x=await reportFixture({mode});await assert.rejects(x.collect(),/report_content_integrity/);assert.equal(x.calls.length,1);
});
for(const mode of ["provider-exact-floor","provider-workflow-floor"])test("single report allows conservative provider accounting lower bound: "+mode,async()=>{
 const x=await reportFixture({mode}),r=await x.collect();
 assert.equal(r.provider_requests,x.report.provider_requests);assert.equal(r.provider_source_bytes,x.report.provider_source_bytes);assert.equal(x.calls.length,1);
});

// Hostnames are case-folded by URL parsing. A mixed-case Web credential
// accidentally placed in a host must still be rejected before transmission.
test("every report transport rejects a case-folded credential host before any request",async()=>{
 const token="Fixture-Web-Credential-123456",scope={provider:"circleci",projectId:"project-one",connectionId:"connection-one",runId};
 const target="https://"+token.toLowerCase()+".example.invalid";
 for(const transport of ["report","whole","range"])for(const origin of [target,new URL(target)]){
  let requests=0;const fetcher=async()=>{requests++;return new Response(null,{status:403});};
  await assert.rejects(collectCircleCiRunReport({origin,scope,token,transport,fetcher}),{code:"credential_in_target"});
  assert.equal(requests,0);
 }
});
test("direct log transports reject normalized credential-origin without staging",async()=>{
 const token="Fixture-Web-Credential-123456",origin=new URL("https://"+token.toLowerCase()+".example.invalid"),scope={provider:"circleci",projectId:"project-one",connectionId:"connection-one",jobId:jobs[0],step:0,execution:0,stream:"stdout"};
 for(const collect of [collectObservedLog,collectWholeObservedLog]){
  let requests=0,writes=0,commits=0,aborts=0;
  const sink={write(){writes++;},commit(){commits++;},abort(){aborts++;}},fetcher=async()=>{requests++;return new Response(null,{status:403});};
  await assert.rejects(collect({origin,scope,runId,workflowId:workflow,token,sink,fetcher}),{code:"credential_in_target"});
  assert.deepEqual({requests,writes,commits,aborts},{requests:0,writes:0,commits:0,aborts:1});
 }
});
for(const wrong of [false,true])test("low-level report export pins scope across await: "+(wrong?"foreign response rejected":"original response accepted"),async()=>{
 const token="fixture-user-token-project",base={provider:"circleci",projectId:"project-one",connectionId:"connection-one",runId};
  const scope={...base};let requests=0;const payload=Buffer.from('{"synthetic":true}');
  const fetcher=async(url,o)=>{
   requests++;assert.equal(new URL(url).searchParams.get("connection_id"),base.connectionId);
   scope.connectionId="foreign-connection";
   const headers={"content-type":"application/octet-stream","x-znect-report-format":"observed-run-export-v1","x-znect-report-project":base.projectId,"x-znect-report-connection":wrong?scope.connectionId:base.connectionId,"x-znect-report-run":base.runId,"x-znect-report-sha256":hash(payload),"x-znect-report-bytes":String(payload.length)};
   return new Response(payload,{headers});
  };
  const read=()=>readAuthorizedRunExport({origin,scope,token,signal:new AbortController().signal,fetcher});
  if(wrong)await assert.rejects(read(),{code:"report_response_identity"});
  else assert.deepEqual((await read()).value,{synthetic:true});
  assert.equal(requests,1);
});
test("low-level report does not coerce malformed scope fields into an authenticated target",async()=>{
 const token="fixture-user-token-project",base={provider:"circleci",projectId:"project-one",connectionId:"connection-one",runId};
 for(const scope of [{...base,connectionId:[base.connectionId]},{...base,projectId:[base.projectId]},{...base,extra:"unexpected"}]){
  let requests=0;const fetcher=async()=>{requests++;return new Response(null,{status:403});};
  await assert.rejects(readAuthorizedRunExport({origin,scope,token,signal:new AbortController().signal,fetcher}),{code:"invalid_scope"});
  assert.equal(requests,0);
 }
});

// A transport hash authenticates the exact bytes seen by the client, not the
// claimed text normalization or line coordinates. Verify both independently.
for(const transport of ["range","whole"])test("normalized log transport rejects raw terminal controls: "+transport,async()=>{
 const f=fixture({mode:"raw-control"});await assert.rejects(f.collect({transport}),{code:"invalid_view"});assert.ok(f.calls.length>0);
});
test("range collector refuses a false total line count despite correct text snapshot",async()=>{
 const f=fixture({mode:"bad-lines"});await assert.rejects(f.collect({transport:"range"}),{code:"snapshot_integrity_failed"});
});
test("single report rejects raw terminal controls even when both log and wire hashes match",async()=>{
 const x=await reportFixture({mode:"raw-control"});await assert.rejects(x.collect(),{code:"report_content_integrity"});assert.equal(x.calls.length,1);
});
function legacyPrivate(mode){
 const f=fixture({mode}),scope={schema_version:1,bridge_origin:origin,provider:"circleci",project_id:f.scope.projectId,connection_id:f.scope.connectionId,run_id:runId};
 const read=async(path,args={})=>(await f.fetcher(origin+path+"?"+new URLSearchParams({project_id:f.scope.projectId,connection_id:f.scope.connectionId,...args}),{method:"GET",redirect:"error",credentials:"omit",headers:{Authorization:"Bearer "+f.token}})).json();
 return collectObservedRun({scope,selected:{...terminal,projectId:f.scope.projectId},read,active:()=>true,knownSecrets:[f.token]});
}
for(const mode of ["raw-control","bad-lines"])test("private range report refuses contradictory normalized log: "+mode,async()=>{
 await assert.rejects(legacyPrivate(mode),/sealed_log_integrity/);
});
test("normalized tab, LF, final partial line and supplementary Unicode survive transport verification",async()=>{
 for(const transport of ["range","whole"]){
  const r=await fixture({mode:"tab-unicode"}).collect({transport});assert.equal(r.jobs[0].actions[0].streams[0].text,"tab\t😀\nsecond");
 }
 const r=await legacyPrivate("tab-unicode");assert.equal(r.jobs[0].actions[0].streams[0].text,"tab\t😀\nsecond");
});

test("artifact catalog enforces the declared deterministic page length before another request",async()=>{
 const good=fixture({mode:"catalog-paged"}),r=await good.collect({transport:"whole"});
 assert.equal(r.jobs[1].artifacts.observed_count,41);assert.equal(r.coverage.attempted_bridge_requests,12);assert.equal(good.calls.filter(x=>x.endsWith("/artifacts")).length,3);
 const bad=fixture({mode:"catalog-short-page"});
 await assert.rejects(bad.collect({transport:"whole"}),/sealed_catalog_incomplete/);assert.equal(bad.calls.filter(x=>x.endsWith("/artifacts")).length,2);
});
for(const mode of ["under-count","over-count"])test("one-request report independently verifies logical collection request count: "+mode,async()=>{
 const x=await reportFixture({mode});await assert.rejects(x.collect(),/report_content_integrity/);assert.equal(x.calls.length,1);
});

test("single report accepts complete two-page catalog with exact internal count",async()=>{
 const x=await reportFixture({mode:"catalog-paged"}),r=await x.collect();
 assert.equal(r.jobs[1].artifacts.observed_count,41);assert.equal(r.coverage.attempted_bridge_requests,12);assert.equal(x.calls.length,1);
});

test("low-level authorized metadata refuses ambiguous or non-report scope before authenticated network",async()=>{
 const token="fixture-user-token-project",base={project_id:"project-one",connection_id:"connection-one"},signal=new AbortController().signal;
 const validPath="/api/v1/runs/"+runId;
 for(const [path,params] of [
  [validPath,new URLSearchParams({project_id:base.project_id})],
  [validPath,new URLSearchParams([...Object.entries(base),["project_id","foreign-project"]])],
  [validPath,new URLSearchParams({...base,other:"unauthorized"})],
  ["/api/v1/runs/"+runId+"/tests",new URLSearchParams(base)],
  ["/api/v1/jobs/"+"-".repeat(36),new URLSearchParams(base)],
  ["/api/v1/jobs/"+jobs[0]+"/tests",new URLSearchParams({...base,max_chars:"40001"})],
  ["/api/v1/jobs/"+jobs[0]+"/artifacts",new URLSearchParams({...base,catalog_version:"2",catalog_offset:"40"})],
  ["/api/v1/jobs/"+jobs[0]+"/artifacts",new URLSearchParams({...base,download_info:"descriptor-v1"})]
 ]){
  let requests=0;
  await assert.rejects(readAuthorizedBridgeJson({origin,path,params,token,signal,fetcher:async()=>{requests++;return new Response(null,{status:403});}}),{code:"invalid_scope"});
  assert.equal(requests,0);
 }
});
test("decoded escaped credentials are denied by both low-level authorized JSON transports",async()=>{
 const token="Fixture-Web-Credential-123456",scope={provider:"circleci",projectId:"project-one",connectionId:"connection-one",runId},signal=new AbortController().signal;
 const escaped="\\u"+token.charCodeAt(0).toString(16).padStart(4,"0")+token.slice(1);
 for(const body of ['{"nested":[{"private":"'+escaped+'"}]}','{"nested":{"'+escaped+'":true}}']){
  assert.ok(!body.includes(token));const raw=Buffer.from(body);
  const meta=()=>new Response(raw,{headers:{"content-type":"application/json"}});
  await assert.rejects(readAuthorizedBridgeJson({origin,path:"/api/v1/runs/"+runId,params:new URLSearchParams({project_id:scope.projectId,connection_id:scope.connectionId}),token,signal,fetcher:async()=>meta()}),{code:"credential_echo"});
  const exportResponse=()=>new Response(raw,{headers:{"content-type":"application/octet-stream","x-znect-report-format":"observed-run-export-v1","x-znect-report-project":scope.projectId,"x-znect-report-connection":scope.connectionId,"x-znect-report-run":scope.runId,"x-znect-report-sha256":hash(raw),"x-znect-report-bytes":String(raw.length)}});
  await assert.rejects(readAuthorizedRunExport({origin,scope,token,signal,fetcher:async()=>exportResponse()}),{code:"credential_echo"});
 }
});
test("range transport rejects escaped credential in ignored nested metadata without staging the log",async()=>{
 const f=fixture(),scope={provider:"circleci",projectId:f.scope.projectId,connectionId:f.scope.connectionId,jobId:jobs[0],step:0,execution:0,stream:"stdout"};
 const escaped="\\u"+f.token.charCodeAt(0).toString(16).padStart(4,"0")+f.token.slice(1);let writes=0,commits=0,aborts=0;
 await assert.rejects(collectObservedLog({origin,scope,token:f.token,fetcher:async(...a)=>{const r=await f.fetcher(...a),body=await r.text();return new Response(body.slice(0,-1)+',"nested":{"echo":"'+escaped+'"}}',{headers:{"content-type":"application/json"}});},sink:{write(){writes++;},commit(){commits++;},abort(){aborts++;}}}),{code:"credential_echo"});
 assert.deepEqual({writes,commits,aborts},{writes:0,commits:0,aborts:1});
});

for(const transport of ["report","whole","range"])test("expired monotonic report deadline discards HTTP response before body parsing: "+transport,async t=>{
 let clock=0,pulls=0,cancels=0,requests=0;
 t.mock.method(performance,"now",()=>clock);
 const scope={provider:"circleci",projectId:"project-one",connectionId:"connection-one",runId},token="fixture-user-token-project",raw=Buffer.from("{}");
 const fetcher=async()=>{requests++;clock=1001;
  const body=new ReadableStream({pull(c){pulls++;c.enqueue(raw);c.close();},cancel(){cancels++;}},{highWaterMark:0});
  const headers=transport==="report"?{"content-type":"application/octet-stream","x-znect-report-format":"observed-run-export-v1","x-znect-report-project":scope.projectId,"x-znect-report-connection":scope.connectionId,"x-znect-report-run":scope.runId,"x-znect-report-sha256":hash(raw),"x-znect-report-bytes":String(raw.length)}:{"content-type":"application/json"};
  return new Response(body,{headers});
 };
 await assert.rejects(collectCircleCiRunReport({origin,scope,token,transport,fetcher,deadlineMs:1000}),{code:"cancelled_or_deadline"});
 assert.equal(requests,1);assert.equal(pulls,0);assert.equal(cancels,1);
});
test("monotonic report timeout during body read prevents further reads or semantic parsing",async t=>{
 let clock=0,pulls=0,cancels=0;
 t.mock.method(performance,"now",()=>clock);
 const scope={provider:"circleci",projectId:"project-one",connectionId:"connection-one",runId},token="fixture-user-token-project",raw=Buffer.from("{}");
 const fetcher=async()=>new Response(new ReadableStream({pull(c){pulls++;clock=1001;c.enqueue(pulls===1?raw.subarray(0,1):raw.subarray(1));if(pulls>1)c.close();},cancel(){cancels++;}},{highWaterMark:0}),{headers:{"content-type":"application/octet-stream","x-znect-report-format":"observed-run-export-v1","x-znect-report-project":scope.projectId,"x-znect-report-connection":scope.connectionId,"x-znect-report-run":scope.runId,"x-znect-report-sha256":hash(raw),"x-znect-report-bytes":String(raw.length)}});
 await assert.rejects(collectCircleCiRunReport({origin,scope,token,fetcher,deadlineMs:1000}),{code:"cancelled_or_deadline"});
 assert.equal(pulls,1);assert.equal(cancels,1);
});

test("single report rejects contradictory HTTP Content-Length before reading or parsing the body",async()=>{
 const x=await reportFixture(),token=x.f.token,scope=x.f.scope,raw=Buffer.from(JSON.stringify(x.report)),digest=hash(raw);
 for(const length of [String(raw.length+1),String(raw.length)+", "+String(raw.length)]){
  let pulls=0,cancels=0;
  const body=new ReadableStream({pull(c){pulls++;c.enqueue(raw);c.close();},cancel(){cancels++;}},{highWaterMark:0});
  const headers={"content-type":"application/octet-stream","content-length":length,"x-znect-report-format":"observed-run-export-v1","x-znect-report-project":scope.projectId,"x-znect-report-connection":scope.connectionId,"x-znect-report-run":scope.runId,"x-znect-report-sha256":digest,"x-znect-report-bytes":String(raw.length)};
  await assert.rejects(collectCircleCiRunReport({origin,scope,token,fetcher:async()=>new Response(body,{headers})}),{code:"report_response_identity"});
  assert.equal(pulls,0);assert.equal(cancels,1);
 }
});
test("whole log rejects contradictory transport length without staging and accepts exact zero length",async()=>{
 const f=fixture(),scope={provider:"circleci",projectId:f.scope.projectId,connectionId:f.scope.connectionId,jobId:jobs[0],step:0,execution:0,stream:"stdout"};
 for(const mode of ["wrong","zero"]){
  let staged="",commits=0,aborts=0;
  const read=()=>collectWholeObservedLog({origin,scope:mode==="zero"?{...scope,stream:"stderr"}:scope,runId,workflowId:workflow,token:f.token,fetcher:async(...a)=>{const r=await f.fetcher(...a),h=new Headers(r.headers);h.set("content-length",mode==="zero"?"0":String(Number(h.get("x-znect-log-bytes"))+1));return new Response(r.body,{headers:h});},sink:{write(s){staged+=s;},commit(){commits++;},abort(){aborts++;staged="";}}});
  if(mode==="wrong"){await assert.rejects(read(),{code:"invalid_view"});assert.deepEqual({staged,commits,aborts},{staged:"",commits:0,aborts:1});}
  else {const r=await read();assert.equal(r.response_bytes,0);assert.deepEqual({staged,commits,aborts},{staged:"",commits:1,aborts:0});}
 }
});

for(const mode of ["catalog-url-id","catalog-secret-path"]){
 test("observed report rejects catalog rows the server safe projection excludes: "+mode,async()=>{
  const f=fixture({mode});await assert.rejects(f.collect({transport:"whole"}),/sealed_catalog_row/);
 });
 test("single-request receipt rejects excluded catalog row despite recomputed catalog and wire hashes: "+mode,async()=>{
  const x=await reportFixture({mode});await assert.rejects(x.collect(),/report_content_integrity/);assert.equal(x.calls.length,1);
 });
}

test("range compatibility report preserves actual per-stream page count separately from logical and transport reads",async()=>{
 const f=fixture({mode:"range-paged"}),r=await f.collect({transport:"range"});
 const stream=r.jobs[0].actions[0].streams[0],value="x".repeat(31000)+"\n";
 assert.equal(stream.text,value);assert.equal(stream.sha256,hash(value));assert.equal(stream.pages,2);
 assert.equal(r.jobs[0].actions[0].streams[1].pages,1);assert.equal(r.jobs[1].actions[0].streams[0].pages,1);
 assert.equal(r.coverage.attempted_bridge_requests,11);assert.equal(r.transport_requests,12);assert.equal(f.calls.length,12);
 assert.equal(r.report_transport,"authorized_web_range_v2");
});

for(const [status,code] of [[409,"report_state_conflict"],[502,"report_collection_unavailable"],[503,"bridge_response_unavailable"]])test("one-request report exposes a bounded status-only diagnostic without reading provider error text: "+status,async()=>{
 const scope={provider:"circleci",projectId:"project-one",connectionId:"connection-one",runId},token="fixture-user-token-project";
 let requests=0,pulls=0,cancels=0;
 const fetcher=async()=>{requests++;return new Response(new ReadableStream({pull(c){pulls++;c.enqueue(new TextEncoder().encode("untrusted provider text"));c.close();},cancel(){cancels++;}},{highWaterMark:0}),{status});};
 await assert.rejects(collectCircleCiRunReport({origin,scope,token,fetcher}),{code});
 assert.equal(requests,1);assert.equal(pulls,0);assert.equal(cancels,1);
});

test("strict whole and range run collection rejects known job status drift before reading evidence",async()=>{
 for(const transport of ["whole","range"]){
  const f=fixture({mode:"job-status-changed"});
  await assert.rejects(f.collect({transport}),/sealed_job_status_changed/);
  assert.deepEqual(f.calls,["/api/v1/runs/"+runId,"/api/v1/jobs/"+jobs[0]]);
 }
 await assert.rejects(legacyPrivate("job-status-changed"),/sealed_job_status_changed/);
});
test("strict collection preserves equivalent and unknown legacy job-status observations",async()=>{
 for(const mode of ["job-status-alias","job-status-unknown"]){
  const f=fixture({mode}),report=await f.collect({transport:"whole"});
  assert.equal(report.status,"observed_collection_complete");
  assert.deepEqual(report.jobs.map(j=>j.status),["failed","success"]);
 }
});

for(const mode of ["test-jsonl-malformed","test-jsonl-nonobject","test-jsonl-oversized","test-jsonl-duplicate-result","test-jsonl-escaped-name","test-jsonl-lone-surrogate","test-jsonl-invalid-space"]){
 test("exact observed test JSONL rejects invalid or over-limit provider record: "+mode,async()=>{
  for(const transport of ["whole","range"]){
   const f=fixture({mode});
   await assert.rejects(f.collect({transport}),/sealed_tests_incomplete/);
   assert.equal(f.calls.filter(x=>x.endsWith("/tests")).length,1);
   assert.equal(f.calls.filter(x=>x.endsWith("/artifacts")).length,0);
  }
  await assert.rejects(legacyPrivate(mode),/sealed_tests_incomplete/);
 });
 test("exact observed test JSONL refuses a malformed or over-limit report despite valid wire and test hashes: "+mode,async()=>{
  const x=await reportFixture({mode});
  await assert.rejects(x.collect(),/report_content_integrity/);assert.equal(x.calls.length,1);
 });
}
for(const mode of ["test-jsonl-empty","test-jsonl-crlf","test-jsonl-boundary"])test("exact observed test JSONL retains valid empty, CRLF or max-length content: "+mode,async()=>{
 const x=fixture({mode}),want=testJsonlFixture(mode);
 if(mode==="test-jsonl-boundary")assert.equal(want.length,40000);
 for(const transport of ["whole","range"]){
  const r=await x.collect({transport});assert.equal(r.jobs[0].tests.text,want);assert.equal(r.jobs[0].tests.sha256,hash(want));
 }
 const y=await reportFixture({mode}),r=await y.collect();
 assert.equal(r.jobs[0].tests.text,want);assert.equal(r.jobs[0].tests.sha256,hash(want));assert.equal(y.calls.length,1);
});


test("rejects repeated decoded status members in a correctly length-bound and hashed wire report",async()=>{
 const x=await reportFixture({mode:"wire-duplicate-status"});
 await assert.rejects(x.collect(),{code:"invalid_response_json"});
 assert.equal(x.calls.length,1);
});

for(const mode of ["branch-high-surrogate","branch-low-surrogate","job-status-high-surrogate","job-status-low-surrogate"])test("single report rejects malformed UTF-16 metadata: "+mode,async()=>{
 const x=await reportFixture({mode});await assert.rejects(x.collect(),/report_content_integrity/);assert.equal(x.calls.length,1);
});
test("single report preserves well-formed supplementary metadata and unknown job status",async()=>{
 const x=await reportFixture({mode:"metadata-unicode"}),r=await x.collect();
 assert.equal(r.observed_branch,"feature/時計-😀");assert.equal(r.jobs[0].status,"unknown-😀");assert.equal(x.calls.length,1);
});

function compatibleMetadataFixture(patchRun,patchJob){
 const f=fixture();
 const fetcher=async(url,options)=>{
  const response=await f.fetcher(url,options),path=new URL(url).pathname;
  if(path==="/api/v1/runs/"+runId&&patchRun){
   const data=await response.json();patchRun(data.run);return Response.json(data);
  }
  if(path==="/api/v1/jobs/"+jobs[0]&&patchJob){
   const data=await response.json();patchJob(data.job);return Response.json(data);
  }
  return response;
 };
 return {...f,collect:opts=>f.collect({...opts,fetcher})};
}
for(const [label,patchRun] of [
 ["lone high surrogate",r=>r.branch="feature/\ud800"],
 ["lone low surrogate",r=>r.branch="feature/\udfff"],
 ["non-string branch",r=>r.branch={name:"main"}]
])test("compatible authorized report rejects malformed observed branch before job reads: "+label,async()=>{
 for(const transport of ["whole","range"]){
  const f=compatibleMetadataFixture(patchRun);
  await assert.rejects(f.collect({transport}),/sealed_run_identity/);
  assert.deepEqual(f.calls,["/api/v1/runs/"+runId]);
 }
});
for(const [label,badStatus] of [["lone high surrogate","failed\ud800"],["lone low surrogate","failed\udfff"]])
 test("compatible authorized report rejects malformed job outcome before evidence reads: "+label,async()=>{
  for(const transport of ["whole","range"]){
   const f=compatibleMetadataFixture(null,j=>j.status=badStatus);
   await assert.rejects(f.collect({transport}),/sealed_job_identity/);
   assert.deepEqual(f.calls,["/api/v1/runs/"+runId,"/api/v1/jobs/"+jobs[0]]);
  }
 });
test("compatible authorized report preserves supplementary observed metadata and missing branch",async()=>{
 for(const transport of ["whole","range"]){
  const f=compatibleMetadataFixture(r=>r.branch="feature/時計-😀",j=>j.status="unknown-😀"),r=await f.collect({transport});
  assert.equal(r.observed_branch,"feature/時計-😀");assert.equal(r.jobs[0].status,"unknown-😀");
  const noBranch=await compatibleMetadataFixture(r=>delete r.branch).collect({transport});
  assert.equal(noBranch.observed_branch,null);
 }
});

test("compatible run reports refuse exhausted-budget EOF on either range page",async()=>{
 for(const at of [1,2]){
  const f=fixture({mode:"range-paged"});let n=0;
  const fetcher=async(...args)=>{
   const response=await f.fetcher(...args);
   if(new URL(args[0]).pathname.endsWith("/logs")&&++n===at)return Response.json({...await response.json(),network_budget:{limit_reached:true,reason:"bytes"}});
   return response;
  };
  await assert.rejects(f.collect({fetcher}),{code:"invalid_view"});
  assert.equal(n,at);assert.equal(f.calls.length,2+at);assert(!f.calls.some(p=>p.endsWith("/tests")||p.endsWith("/artifacts")));
 }
});
