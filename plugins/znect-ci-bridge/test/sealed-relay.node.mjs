import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {parseSealedGrant,admitSealedGrant,sealReport,checkSealedEnvelope,collectSealedReport} from "../scripts/sealed-relay.mjs";
import {parseRelayPolicy,parseRelayRequest,runConfiguredRelay} from "../scripts/configured-relay.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex");
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const runId=uid(1),workflow=uid(2),failed=uid(3),success=uid(4);
const now=Date.parse("2026-01-02T12:00:00.000Z"),source="a".repeat(40),recipe="b".repeat(40);
const project="example-ci",connection="example-conn",repo="ExampleOrg/PrivateReports",branch="reports";
const policy={version:1,destination:{repository:repo,branch},routes:[{id:"owner-central",project_id:project,connection_id:connection,recipe_repository:"ExampleOrg/Build",targets:["linux-test"],branch_prefixes:[],branches:["main"],mode:"strict",recipe_bindings:[{recipe_sha:recipe,source_sha:source,target:"linux-test",product:{id:"example-product",repository:"ExampleOrg/Product",source_ref:"main"}}]}]};
const q={version:1,request_id:"private-read-001",route_id:"owner-central",run_id:runId,recipe_sha:recipe,source_sha:source,recipe_branch:"main",target:"linux-test",product_id:"example-product",source_repository:"ExampleOrg/Product",source_ref:"main",not_before:"2026-01-02T11:00:00.000Z",expires_at:"2026-01-02T13:00:00.000Z"};
const ctx=parseRelayRequest(JSON.stringify(q),parseRelayPolicy(JSON.stringify(policy)),now);
const selected={id:runId,projectId:project,branch:"main",commitSha:recipe,createdAt:q.not_before,providerPhase:"ended",status:"failed"};
const pair=await crypto.subtle.generateKey({name:"RSA-OAEP",modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["encrypt","decrypt"]);
const spki=Buffer.from(await crypto.subtle.exportKey("spki",pair.publicKey));
const grant={schema_version:1,request_id:q.request_id,route_id:q.route_id,run_id:runId,product_id:q.product_id,recipe_sha:recipe,source_sha:source,destination_repository:repo,destination_branch:branch,bridge_origin:"https://bridge.example.invalid",expires_at:q.expires_at,recipient_spki:spki.toString("base64"),recipient_sha256:hash(spki)};
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":x&&typeof x==="object"?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
async function decrypt(e){
 const raw=await crypto.subtle.decrypt({name:"RSA-OAEP"},pair.privateKey,Buffer.from(e.wrapped_key,"base64"));
 const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["decrypt"]);
 return JSON.parse(Buffer.from(await crypto.subtle.decrypt({name:"AES-GCM",iv:Buffer.from(e.iv,"base64"),additionalData:Buffer.from(canonical(e.header)),tagLength:128},key,Buffer.from(e.ciphertext,"base64"))).toString("utf8"));
}
function fixture(mode="ok"){
 const calls=[];
 const read=async(path,p={})=>{
  calls.push([path,p]);
  if(path==="/api/v1/runs/"+runId)return {project:{id:project,provider:"circleci"},connection:{id:mode==="wrong_connection"?"foreign":connection,provider:"circleci"},run:{...selected,commitSha:recipe.slice(0,7),...(mode==="wrong_run"?{id:uid(9)}:mode==="old_run"?{createdAt:"2026-01-02T10:59:59.000Z"}:{})},workflows:[{workflow:{id:workflow,runId},jobs_status:"available",jobs_total:2,jobs_truncated:false,jobs:[failed,success].map(id=>({id,projectId:project,workflowId:workflow,runId}))}],diagnostics_summary:{incomplete:mode==="partial",workflows_total:1,workflows_inspected:1,workflows_truncated:false,jobs_truncated:false,jobs_unavailable:false},network_budget:{limit_reached:false}};
  const [,api,v,jobs,job,op]=path.split("/");
  assert.equal(api,"api");assert.equal(v,"v1");assert.equal(jobs,"jobs");assert.ok([failed,success].includes(job));
  const base={job_id:mode==="foreign"&&job===success?uid(9):job,project_id:project,connection_id:connection,read_only:true,data_trust:"untrusted_ci_output"};
  if(!op)return {...base,job:{id:job,projectId:project,workflowId:workflow,runId,status:job===failed?"failed":"success",steps:[{execution:0,actions:[{stepNumber:0}]}]}};
  if(op==="tests")return {...base,format:"jsonl",results:'{"name":"fixture"}\n',truncated:mode==="test_truncated"};
  if(op==="artifacts"){const artifacts=job===success?[{id:"item",path:"reports/result.txt",size:5,execution:0}]:[];return {...base,artifacts,artifact_catalog:{format:"artifact-catalog-v2",provider_pagination_verified:true,provider_catalog_complete:false,coverage:"provider_pagination_end_observed",excluded_rows:0,snapshot:hash(JSON.stringify(["artifact-catalog-v2",project,connection,job,true,artifacts.length,false,artifacts.map(a=>[a,true])])),observed_total:artifacts.length,source_observed_rows:artifacts.length,offset:0,end_offset:artifacts.length,page_limit:40,next_offset:null}};}
  assert.equal(op,"logs");
  const content=mode==="secret"?"synthetic-secret-marker":p.stream==="stderr"?"":"private fixture "+job+"\n";
  const offset=Number(p.offset),end=content.length,key=JSON.stringify([project,connection,job,Number(p.step_num),Number(p.execution),p.stream]);
  return {...base,step_num:Number(p.step_num),execution:Number(p.execution),stream:p.stream,log_view_version:2,view:"range",coordinate_space:"normalized_redacted_utf16",source_truncated:mode==="prefix",coverage:"provider_response_eof",provider_full_log_verified:false,snapshot:mode==="bad_hash"?"0".repeat(64):hash("cibridge-log-v2\0"+JSON.stringify(key)+"\0"+content+"\0"+"0"),observed_utf16_units:end,observed_lines:content?1:0,output:content.slice(offset),offset,end_offset:end,observed_end_reached:true,next_offset:null};
 };
 return {read,calls};
}
test("owner grant exact, inbox cannot choose recipient or substitute another product",()=>{
 assert.equal(parseSealedGrant(undefined),null);assert.deepEqual(parseSealedGrant(JSON.stringify(grant)),grant);assert.equal(admitSealedGrant(grant,ctx),grant);
 for(const patch of [{recipient_sha256:"0".repeat(64)},{recipient_spki:"invalid"},{extra:true},{bridge_origin:"http://unsafe.invalid"}])assert.throws(()=>parseSealedGrant(JSON.stringify({...grant,...patch})));
 for(const patch of [{run_id:uid(9)},{product_id:"foreign"},{destination_repository:"Other/Repo"},{destination_branch:"main"},{source_sha:recipe},{recipe_sha:source},{expires_at:q.not_before}])assert.throws(()=>admitSealedGrant({...grant,...patch},ctx),/sealed_grant_scope_rejected/);
 assert.equal(admitSealedGrant({...grant,request_id:"unrelated"},ctx),null);
 assert.throws(()=>parseRelayRequest(JSON.stringify({...q,recipient_spki:grant.recipient_spki}),parseRelayPolicy(JSON.stringify(policy)),now));
});
test("collect all jobs, seal to actual RSA recipient, decrypt exact JSON",async()=>{
 const f=fixture(),p=await collectSealedReport(grant,ctx,selected,f.read,()=>true),e=await sealReport(grant,ctx,p);
 assert.equal(p.report.coverage.jobs_read,2);assert.equal(p.report.coverage.streams_read,4);assert.equal(p.report.jobs[1].artifacts.entries[0].job_id,success);
 assert.equal(p.report.provider_full_log_verified,false);assert.equal(checkSealedEnvelope(grant,ctx,e),true);
 assert.ok(!JSON.stringify(e).includes("private fixture"));assert.deepEqual(await decrypt(e),p);
 assert.throws(()=>checkSealedEnvelope(grant,ctx,{...e,header:{...e.header,run_id:uid(9)}}));
 const changed=Buffer.from(e.ciphertext,"base64");changed[0]^=1;assert.throws(()=>checkSealedEnvelope(grant,ctx,{...e,ciphertext:changed.toString("base64")}));
 await assert.rejects(decrypt({...e,ciphertext:changed.toString("base64"),ciphertext_sha256:hash(changed)}));
});
for(const [mode,expected] of [["partial","sealed_inventory_incomplete"],["foreign","sealed_job_identity"],["test_truncated","sealed_tests_incomplete"],["secret","sealed_content_rejected"],["prefix","sealed_log_incomplete"],["bad_hash","sealed_log_integrity"]])test("deny "+mode,async()=>assert.rejects(collectSealedReport(grant,ctx,selected,fixture(mode).read,()=>true,["synthetic-secret-marker"]),new RegExp(expected)));
test("expired grant and overflow prevent publication",async()=>{
 const f=fixture();await assert.rejects(collectSealedReport(grant,ctx,selected,f.read,()=>false),/sealed_report_budget/);assert.equal(f.calls.length,0);
 await assert.rejects(sealReport(grant,ctx,{text:"x".repeat(384*1024)}),/sealed_report_size_limit/);
});
const inbox="ci-reports/relay-request-v2.json",path="ci-reports/v2/"+q.route_id+"/"+q.request_id+".sealed.json";
const file=(path,value)=>{const s=JSON.stringify(value);return Response.json({type:"file",path,encoding:"base64",sha:createHash("sha1").update("blob "+Buffer.byteLength(s)+"\0").update(s).digest("hex"),size:Buffer.byteLength(s),content:Buffer.from(s).toString("base64")});};
function relay(mode="ok",prior=null){
 const f=fixture(mode),calls=[],writes=[];let metaReads=0;
 const get=async(url,o)=>{
  calls.push([url,o.method]);assert.ok(url.startsWith("https://api.github.com/repos/"+repo));assert.equal(o.redirect,"manual");
  const p=new URL(url).pathname.split("/repos/"+repo)[1];
  if(p===""){const drift=++metaReads===2&&mode==="public_after";return Response.json({full_name:repo,private:!drift,visibility:drift?"public":"private",archived:false,default_branch:"main"});}
  if(p==="/branches/"+branch)return Response.json({name:branch});
  if(p==="/contents/"+inbox)return file(inbox,q);
  if(p==="/contents/"+path&&o.method==="PUT"){const body=JSON.parse(o.body),b=Buffer.from(body.content,"base64"),object=createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");writes.push(body);return Response.json({content:{path,...(mode==="missing_receipt"?{}:{sha:mode==="wrong_receipt"?"0".repeat(40):object})},commit:{sha:recipe}},{status:201});}
  if(p==="/contents/"+path&&prior)return file(path,prior);
  return new Response(null,{status:404});
 };
 const run=()=>runConfiguredRelay({enabled:true,policyRaw:JSON.stringify(policy),now,githubToken:"synthetic-publisher-credential",fetchImpl:get,validateRoute:()=>{},readRuns:async()=>{throw Error("sealed report must use exact run, not recent list");},resolveRevision:async()=>recipe,readDiagnostic:async()=>{throw Error("compact path must not execute");},sealedGrantRaw:JSON.stringify(grant),readFullReport:(_r,p,params)=>f.read(p,params)});
 return {run,calls,writes,reads:f.calls};
}
test("existing relay publishes only ciphertext to exact private branch; repeat does not reread provider",async()=>{
 const f=relay(),r=await f.run();assert.equal(r.status,"published");assert.equal(r.path,path);assert.equal(f.writes.length,1);assert.equal(f.writes[0].sha,undefined);assert.equal(f.writes[0].branch,branch);
 const raw=Buffer.from(f.writes[0].content,"base64").toString("utf8");assert.ok(!raw.includes("private fixture"));const envelope=JSON.parse(raw);assert.equal((await decrypt(envelope)).report.coverage.streams_read,4);
 const again=relay("ok",envelope);assert.equal((await again.run()).status,"already_exists");assert.equal(again.reads.length,0);assert.equal(again.writes.length,0);
});
test("wrong job response fails before any repository write",async()=>{const f=relay("foreign");await assert.rejects(f.run(),/sealed_job_identity/);assert.equal(f.writes.length,0);});

test("sealed exact run outside recent list is selected once and independently revision checked",async()=>{const f=relay();assert.equal((await f.run()).status,"published");assert.equal(f.reads.filter(([p])=>p==="/api/v1/runs/"+runId).length,1);});
for(const mode of ["wrong_run","wrong_connection"])test("sealed direct lookup rejects "+mode,async()=>{const f=relay(mode);await assert.rejects(f.run(),/sealed_run_identity/);assert.equal(f.writes.length,0);});
test("sealed exact lookup preserves creation window",async()=>{const f=relay("old_run");assert.equal((await f.run()).status,"awaiting_run");assert.equal(f.writes.length,0);});

test("sealed direct relay refuses changed privacy after encrypted report collection",async()=>{
 const f=relay("public_after");await assert.rejects(f.run(),/destination refused/);
 assert.equal(f.writes.length,0);assert.ok(f.reads.length>0);
});

test("legacy sealed relay refuses ambiguous receipt with missing or wrong encrypted Git object ID",async()=>{
 for(const mode of ["missing_receipt","wrong_receipt"]){const f=relay(mode);await assert.rejects(f.run(),/creation_ambiguous/);assert.equal(f.writes.length,1);}
});
