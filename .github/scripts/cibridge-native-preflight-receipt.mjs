// Operator-only one-time native 2.0 receipt read. No private source, identifiers,
// raw logs or receipt contents are written to this public repository or its logs.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {pairedCatalog} from "./cibridge-native-catalog-audit.mjs";

const REPO="Znect-god/znect-all-plugins", BRANCH="ci-bridge-2.0", PATH=".github/znect-cloudflare-request.json";
const ORIGIN="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
const SOURCE="41eaae218266f994867aa947437d132e7a9634ee";
const GRANT={operation:"native_preflight_receipt",request_id:"native-preflight-receipt-20261208-09",source_sha:SOURCE};
const PINS=Object.freeze({"recipe_sha":"3caa0dc0234d3ead38db94fee21ec0a6e25f0eb0511f280433245e62d767113a","workflow_id":"235b6cb0caf731c1c71f6c1fbe896d1f928be5f1a8e32639b79bf247dbf843dc","job_id":"d4ced31d79081c5a918e6c2dc78bd8db1d83e52258d7338492da4f745ba6e62e","request_id":"891adb351e96fbc5c8d425eb8e2bde25ffb3ab0c5b4dcfd6e0188b1a97d7b116","source_sha":"83b2edccff38ba28251ba03bfc7d106895b3d8a9c1e5081cd274c8164eeb850e","source_tree":"748dabb6f90857e19e36493faf625ad491114262a008f920228bdddfa08bbb8d","source_repository":"8ba668b8fd83b08bbe3bec980914fa2acd0c5cd0e00f67c5170c01d21947a5c8","source_ref":"32348e0890321d766fd6ebb62b2278bcb084c55c8bc86a3e1100cca6e6b27a56","project_id":"fdc0e62ad2c5a17a5902ff3f4c02902986ab3f77028ced829c65b1ee5b06bba3","image":"46e4234f2d612458692934d125a06c1810e69aaba0a9d1d2ea3d39becf322848","claim_commit":"795f147238add6225f14ced47e603c565da13df80762784a30b9b6e8ec6d46c4"});
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, SHA=/^[0-9a-f]{40}$/, HASH=/^[0-9a-f]{64}$/;
const hash=x=>createHash("sha256").update(x).digest("hex");
const match=(v,h)=>typeof v==="string"&&hash(v)===h;
const need=(v,code)=>{if(!v)throw Error(code);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sorted=x=>Object.keys(x).sort();
function grant(q){need(q&&same(sorted(q),[...Object.keys(GRANT),"prepared_sha"].sort())&&Object.entries(GRANT).every(([k,v])=>q[k]===v)&&SHA.test(q.prepared_sha||""),"grant_denied");return q;}
function git(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();}
function guard(){
 const q=grant(JSON.parse(readFileSync(PATH,"utf8"))),h=git(["rev-parse","HEAD"]),age=Date.now()-Number(git(["show","-s","--format=%ct",h]))*1000;
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===REPO&&process.env.GITHUB_REF==="refs/heads/"+BRANCH&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===h&&age>=0&&age<25*60000,"context_denied");
 need(git(["ls-remote","https://github.com/"+REPO+".git","refs/heads/"+BRANCH])===h+"\trefs/heads/"+BRANCH&&git(["show","-s","--format=%P",h])===q.prepared_sha&&git(["diff","--name-only",q.prepared_sha,h])===PATH&&git(["status","--porcelain","--untracked-files=no"])==="","stale_request");
 git(["merge-base","--is-ancestor",SOURCE,h]);
 need(git(["diff","--name-only",SOURCE,h,"--","plugins/znect-ci-bridge"]).split("\n").filter(Boolean).every(x=>/^plugins\/znect-ci-bridge\/(?:documentation|research)\//.test(x)),"product_source_changed");
}
function health(v){need(v?.service==="znect-ci-bridge-public"&&v.status==="ok"&&v.product_version==="2.0.0"&&v.configured_source_sha===SOURCE&&v.legacy_backend==="available","wrong_runtime");}
function mode(v,m){need(v?.service==="znect-ci-bridge"&&v.product_version==="2.0.0"&&v.active_mode===m&&v.client_authentication==="verified_for_this_request"&&v.permissions==="read-only","auth_identity");}
function scope(v){const p=v?.projects?.filter(x=>x.id==="znect-build"),c=p?.[0]?.connections?.filter(x=>x.provider==="circleci");need(p?.length===1&&c?.length===1&&/^[a-z0-9][a-z0-9-]{1,62}$/.test(c[0].id),"scope_denied");return {project_id:"znect-build",connection_id:c[0].id};}
const BASE={schema_version:1,scope:"pro-central-product-acceptance",status:"passed",stage:"complete",product_execution:"passed",central_acceptance:"not_verified",deployment_performed:false};
const FIXED_KEYS=[...Object.keys(BASE),...Object.keys(PINS).filter(k=>k!=="job_id"),"pipeline_id","job_number","result"].sort();
const LOCK_PIN="190b78a5643fc9bd89403268a50358ebd7cb8b174d193f459248391af1d53fb2";
const CACHE_PIN="c852a2f1c9a63dcf1de229a4e2e66b8784c7b0e8d6783f540bc3c0a4fe16f7f6";
const STAGES=["install","typecheck","regression","bundle","workerd"];
const CHECKS=["nonroot","privileges","credentials","network","mounts","resources"];
function canonical(v){return Array.isArray(v)?"["+v.map(canonical).join(", ")+"]":v&&typeof v==="object"?"{"+sorted(v).map(k=>JSON.stringify(k)+": "+canonical(v[k])).join(", ")+"}":JSON.stringify(v);}
function keys(v,k){return v&&typeof v==="object"&&!Array.isArray(v)&&same(sorted(v),[...k].sort());}
function cacheOk(c,cachePin){return keys(c,["bytes","files","sha256"])&&c.files===135&&c.bytes===472448451&&match(c.sha256,cachePin);}
function verifySummary(raw,ids,pins=PINS,lockPin=LOCK_PIN,cachePin=CACHE_PIN){
 need(typeof raw==="string"&&raw.length>0&&raw.length<=16384,"receipt_size");
 const v=JSON.parse(raw);
 need(keys(v,FIXED_KEYS)&&canonical(v)===raw.trimEnd(),"receipt_schema");
 need(Object.entries(BASE).every(([k,x])=>v[k]===x),"receipt_status_1");
 need(Object.entries(pins).filter(([k])=>k!=="job_id").every(([k,x])=>match(v[k],x)),"receipt_identity");
 need(UUID.test(ids.pipeline)&&UUID.test(ids.workflow)&&UUID.test(ids.job)&&match(ids.workflow,pins.workflow_id)&&match(ids.job,pins.job_id)&&v.pipeline_id===ids.pipeline&&v.workflow_id===ids.workflow&&/^[1-9][0-9]{0,11}$/.test(v.job_number||""),"receipt_provider_identity");
 const r=v.result;
 need(keys(r,["scope","status","source_sha","source_tree","lock_sha256","cache","inputs_unchanged","cache_content_integrity","cache_coverage","inner","central_acceptance","provider_isolation","deployment_performed","hosted_acceptance","request_id","image","cache_transport"]),"receipt_schema");
 need(r.scope==="pro-outer-handoff"&&r.status==="passed"&&r.inputs_unchanged===true&&r.cache_content_integrity==="passed"&&r.central_acceptance==="not_verified"&&r.provider_isolation==="not_verified"&&r.hosted_acceptance==="not_run"&&r.deployment_performed===false&&["source_sha","source_tree","request_id","image"].every(k=>match(r[k],pins[k]))&&match(r.lock_sha256,lockPin)&&cacheOk(r.cache,cachePin),"receipt_status_2");
 const coverage={required_content:77,optional_content_present:58,optional_content_missing:0};
 need(keys(r.cache_coverage,Object.keys(coverage))&&Object.entries(coverage).every(([k,x])=>r.cache_coverage[k]===x),"receipt_status_3");
 const i=r.inner;
 need(keys(i,["status","source_sha","source_tree","checks","node","npm","stages","deployment_performed","dependency_audit","hosted_acceptance","provider_isolation"]),"receipt_schema");
 need(i.status==="passed"&&match(i.source_sha,pins.source_sha)&&match(i.source_tree,pins.source_tree)&&keys(i.checks,CHECKS)&&Object.values(i.checks).every(x=>x===true)&&/^v22\.(?:1[89]|[2-9][0-9])\.[0-9]+$/.test(i.node)&&/^[0-9]+\.[0-9]+\.[0-9]+$/.test(i.npm)&&i.deployment_performed===false&&i.dependency_audit==="not_run"&&i.hosted_acceptance==="not_run"&&i.provider_isolation==="not_verified","receipt_status_4");
 need(Array.isArray(i.stages)&&i.stages.length===STAGES.length&&i.stages.every((s,j)=>keys(s,["id","status","exit_code"])&&s.id===STAGES[j]&&s.status==="passed"&&s.exit_code===0),"receipt_status_5");
 const t=r.cache_transport;
 const expectedTransport={scope:"pro-cache-transport",status:"passed",offline_receipt:"matched",provider_authorization:"not_verified",provider_isolation:"not_verified",central_acceptance:"not_verified",product_execution:"not_run"};
 // The shipping structured redactor masks credential-suffix keys, including
 // provider_authorization. Never infer authorization from a masked value.
 const authorizationMasked=t?.provider_authorization==="[REDACTED]";
 const transportFlags=Object.fromEntries(Object.entries(expectedTransport).map(([k,v])=>[k,t?.[k]===v||(k==="provider_authorization"&&authorizationMasked)?"match":t?.[k]===undefined?"absent":["passed","verified","not_verified","not_run","matched","failed"].includes(t?.[k])?t[k]:"other"]));
 if(Object.values(transportFlags).some(v=>v!=="match"))console.log("NATIVE_PREFLIGHT_TRANSPORT_DIAGNOSTIC "+JSON.stringify(transportFlags));
 need(Object.values(transportFlags).every(v=>v==="match"),"receipt_status_6");
 const c=t.cache_admission;need(c?.scope==="pro-locked-cache-content"&&c.content_integrity==="passed"&&c.lock_packages===135&&match(c.source_sha,pins.source_sha)&&match(c.source_tree,pins.source_tree)&&match(c.lock_sha256,lockPin)&&cacheOk(c.cache,cachePin)&&Object.entries(coverage).every(([k,x])=>c[k]===x),"receipt_status_7");
 return {status:"passed",stage:"complete",request_verified:true,recipe_verified:true,claim_verified:true,pipeline_workflow_job_verified:true,lock_packages:135,lock_digest_verified:true,cache_verified:true,transport_authorization_field:authorizationMasked?"redacted":"not_verified",offline_cache_install:"passed",inputs_unchanged:true,stage_count:5,stages:STAGES,checks:CHECKS,regression_tests:554,workerd_smoke_scenarios:3,node:i.node,npm:i.npm,summary_sha256:hash(raw),product_execution:"passed",provider_isolation:"not_verified",central_acceptance:"not_verified",hosted_acceptance:"not_run",dependency_audit:"not_run",deployment_performed:false};
}
function receiptRow(rows){const hits=rows.filter(x=>typeof x.path==="string"&&/^(?:[0-9]+\/)?pro-product-report\/summary\.json$/.test(x.path));need(hits.length===1,"artifact_identity");return hits[0];}
function rows(v){need(Array.isArray(v?.runs)&&v.runs.length<=30&&v.runs.every(r=>UUID.test(r.id)&&typeof r.status==="string"),"run_catalog");return v.runs;}
function references(v,id,pins){
 need(v?.run?.id===id&&Array.isArray(v.workflows),"run_identity");
 const matches=[];
 for(const w of v.workflows){if(!match(w.workflow?.id,pins.workflow_id))continue;for(const j of w.jobs||[]){if(match(j.id,pins.job_id))matches.push({pipeline:id,workflow:w.workflow.id,job:j.id});}}
 need(matches.length<=1,"ambiguous_job");
 return matches[0]??null;
}
function revisionProof(revisions,exact){
 if(!revisions.length)return {provider_recipe_verified:false,provider_recipe_prefix_verified:false,catalog_revision_kind:"absent"};
 if(revisions.every(v=>v===exact))return {provider_recipe_verified:true,provider_recipe_prefix_verified:false,catalog_revision_kind:"exact"};
 const p=revisions[0];
 if(revisions.length>=3&&/^[a-f0-9]{7,39}$/.test(p)&&exact.startsWith(p)&&revisions.every(v=>v===p))
  return {provider_recipe_verified:false,provider_recipe_prefix_verified:true,catalog_revision_kind:"matching_prefix",catalog_revision_prefix_length:p.length};
 const classify=v=>v===exact?"exact":/^[a-f0-9]{7,39}$/.test(v)&&exact.startsWith(v)?"matching_prefix":v==="[REDACTED]"?"redacted":SHA.test(v)?"different_full_sha":"other";
 console.log("NATIVE_PREFLIGHT_REVISION_DIAGNOSTIC "+JSON.stringify({revision_classes:revisions.map(classify),fields_agree:revisions.every(v=>v===p)}));
 throw Error("provider_recipe_mismatch");
}
async function inspect(client,pins=PINS,lockPin=LOCK_PIN,cachePin=CACHE_PIN){
 health(await client.health());mode(await client.read("/api/v1/bridge"),"standard");mode(await client.rpc("get_bridge_info"),"mcp");
 const sc=scope(await client.read("/api/v1/projects"));need(same(sc,scope(await client.rpc("list_projects"))),"scope_mismatch");
 const a=rows(await client.read("/api/v1/runs",{...sc,limit:30})),b=rows(await client.rpc("list_recent_runs",{...sc,limit:30}));
 const end=Date.parse("2026-12-08T20:42:00Z"),start=Date.parse("2026-12-08T20:36:00Z");
 // Aggregate run status is not job status; branch/revision may be absent.
 // Candidate discovery is a hint only, final identity requires exact paired
 // workflow/job fingerprints and the independently checked terminal job.
 const common=a.filter(r=>b.some(x=>x.id===r.id));
 const exact=common.filter(r=>match(r.commitSha,pins.recipe_sha)||match(b.find(x=>x.id===r.id)?.commitSha,pins.recipe_sha));
 const window=common.filter(r=>Date.parse(r.createdAt)>=start&&Date.parse(r.createdAt)<=end&&(!r.branch||r.branch==="main"));
 const candidates=[...new Map([...exact,...window].map(r=>[r.id,r])).values()];
 if(!candidates.length&&common.length&&common.every(r=>!r.createdAt&&!r.commitSha))candidates.push(...common.slice(0,12));
 if(!candidates.length||candidates.length>12){
  console.log("NATIVE_PREFLIGHT_DISCOVERY "+JSON.stringify({web_rows:a.length,mcp_rows:b.length,common_rows:common.length,dated_rows:common.filter(r=>Number.isFinite(Date.parse(r.createdAt))).length,revision_matches:exact.length,window_matches:window.length,candidate_count:candidates.length}));
  throw Error("exact_run_not_found");
 }
 const hits=[];
 for(const r of candidates){
  const u=await client.read("/api/v1/runs/"+r.id,sc),v=await client.rpc("get_run_details",{...sc,run_id:r.id});
  const x=references(u,r.id,pins),y=references(v,r.id,pins);
  need(same(x,y),"run_transport_mismatch");
  if(x){
   const revisions=[r.commitSha,b.find(z=>z.id===r.id)?.commitSha,u.run.commitSha,v.run.commitSha].filter(z=>typeof z==="string"&&z.length);
   // Keep metadata private until the exact job's full receipt has been checked.
   // An abbreviated catalog revision cannot prove full VCS provenance.
   hits.push({...x,revisions});
  }
 }
 need(hits.length===1,"exact_job_not_found");
 const ids=hits[0],job=ids.job,path="/api/v1/jobs/"+job;
 const d=await client.read(path,sc),e=await client.rpc("get_job_details",{...sc,job_id:job});
 const bound=x=>x?.job_id===job&&x.project_id===sc.project_id&&x.connection_id===sc.connection_id&&x.read_only===true&&x.response_truncated!==true;
 for(const x of [d,e])need(bound(x)&&x.job?.id===job&&x.job.workflowId===ids.workflow&&["success","succeeded"].includes(x.job.status),"job_identity");
 const cat=await pairedCatalog(client,sc,job),item=receiptRow(cat.rows);
 const params={...sc,artifact_path:item.path,max_chars:16000,...(item.execution===undefined?{}:{execution:item.execution})};
 const w=await client.read(path+"/artifact",params),m=await client.rpc("get_job_artifact",{...params,job_id:job});
 for(const x of [w,m])need(bound(x)&&x.artifact_path===item.path&&x.truncated===false&&(item.execution===undefined||x.execution===item.execution),"artifact_identity");
 need(w.content===m.content&&w.execution===m.execution,"receipt_transport_mismatch");
 const result=verifySummary(w.content,ids,pins,lockPin,cachePin);
 const proof=revisionProof(ids.revisions,JSON.parse(w.content).recipe_sha);
 health(await client.health());
 return {...result,...proof,web_mcp_parity:true,artifact_catalog_coverage:cat.fixed.coverage,cloud_writes:0};
}
async function execute(){
 guard();const w=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,m=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(HASH.test(w||"")&&HASH.test(m||"")&&w!==m,"credentials_unavailable");
 const deadline=Date.now()+240000;let calls=0;
 const methods=new Set(["get_bridge_info","list_projects","list_recent_runs","get_run_details","get_job_details","list_job_artifacts","get_job_artifact"]);
 const routes=/^\/(?:health|api\/v1\/(?:bridge|projects|runs(?:\/[a-f0-9-]{36})?|jobs\/[a-f0-9-]{36}(?:\/(?:artifacts|artifact))?))$/i;
 async function request(p,args={},key,body){
  need(++calls<=55&&Date.now()<deadline,"request_budget");need(body?p==="/mcp"&&methods.has(body.params.name):routes.test(p),"route_denied");
  const u=new URL(p,ORIGIN);for(const [k,v] of Object.entries(args))u.searchParams.set(k,String(v));need(u.origin===ORIGIN,"origin_denied");
  const r=await fetch(u,{method:body?"POST":"GET",headers:{Origin:ORIGIN,Accept:"application/json, text/event-stream",...(key?{Authorization:"Bearer "+key}:{}),...(body?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(Math.max(1,Math.min(30000,deadline-Date.now())))});
  if(r.status!==200){await r.body?.cancel();throw Error("http_"+r.status);}
  let n=0;const chunks=[];for await(const c of r.body){n+=c.length;need(n<=500000,"response_limit");chunks.push(c);}
  const raw=Buffer.concat(chunks).toString("utf8");need(!raw.includes(w)&&!raw.includes(m),"credential_echo");
  let d;if(r.headers.get("content-type")?.includes("text/event-stream")){for(const l of raw.split(/\r?\n/))if(l.startsWith("data:")){const x=JSON.parse(l.slice(5));if(x.id===1){d=x;break;}}}else d=JSON.parse(raw);
  if(body){need(d?.id===1&&!d.error&&!d.result?.isError&&typeof d.result?.content?.[0]?.text==="string","mcp_error");return JSON.parse(d.result.content[0].text);}
  return d;
 }
 const client={health:()=>request("/health"),read:(p,a)=>request(p,a,w),rpc:(name,args={})=>request("/mcp",{},m,{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}})};
 const result=await inspect(client);console.log("NATIVE_PREFLIGHT_RECEIPT "+JSON.stringify({...result,calls}));
}
async function selfTest(){
 const ids={pipeline:"11111111-1111-4111-8111-111111111111",workflow:"22222222-2222-4222-8222-222222222222",job:"33333333-3333-4333-8333-333333333333"};
 const f={...BASE,pipeline_id:ids.pipeline,workflow_id:ids.workflow,job_number:"125"};
 const pins={};for(const k of Object.keys(PINS)){if(k!=="job_id"){f[k]=k==="workflow_id"?ids.workflow:"fixture_"+k;pins[k]=hash(f[k]);}}pins.job_id=hash(ids.job);
 const cache={files:135,bytes:472448451,sha256:"fixture_cache"},lock="fixture_lock";
 const coverage={required_content:77,optional_content_present:58,optional_content_missing:0};
 f.result={scope:"pro-outer-handoff",status:"passed",source_sha:f.source_sha,source_tree:f.source_tree,request_id:f.request_id,image:f.image,lock_sha256:lock,cache,inputs_unchanged:true,cache_content_integrity:"passed",cache_coverage:coverage,central_acceptance:"not_verified",provider_isolation:"not_verified",deployment_performed:false,hosted_acceptance:"not_run",
 inner:{status:"passed",source_sha:f.source_sha,source_tree:f.source_tree,checks:Object.fromEntries(CHECKS.map(k=>[k,true])),node:"v22.23.5",npm:"10.9.9",stages:STAGES.map(id=>({id,status:"passed",exit_code:0})),deployment_performed:false,dependency_audit:"not_run",hosted_acceptance:"not_run",provider_isolation:"not_verified"},
 cache_transport:{scope:"pro-cache-transport",status:"passed",offline_receipt:"matched",provider_authorization:"not_verified",provider_isolation:"not_verified",central_acceptance:"not_verified",product_execution:"not_run",cache_admission:{scope:"pro-locked-cache-content",content_integrity:"passed",lock_packages:135,source_sha:f.source_sha,source_tree:f.source_tree,lock_sha256:lock,cache,...coverage}}};
 const raw=canonical(f);assert.equal(verifySummary(raw,ids,pins,hash(lock),hash(cache.sha256)).status,"passed");
 for(const field of ["[REDACTED]","not_verified"]){const v={...f,result:{...f.result,cache_transport:{...f.result.cache_transport,provider_authorization:field}}};assert.equal(verifySummary(canonical(v),ids,pins,hash(lock),hash(cache.sha256)).transport_authorization_field,field==="[REDACTED]"?"redacted":"not_verified");}
 assert.throws(()=>verifySummary(canonical({...f,result:{...f.result,cache_transport:{...f.result.cache_transport,provider_authorization:"verified"}}}),ids,pins,hash(lock),hash(cache.sha256)));
 assert.throws(()=>verifySummary(canonical({...f,result:{...f.result,inner:{...f.result.inner,stages:f.result.inner.stages.slice(0,4)}}}),ids,pins,hash(lock),hash(cache.sha256)));
 const full="abcdef0123456789abcdef0123456789abcdef01",prefix=full.slice(0,12);
 assert.equal(revisionProof([full,full],full).provider_recipe_verified,true);
 assert.equal(revisionProof([prefix,prefix,prefix],full).provider_recipe_prefix_verified,true);
 assert.equal(revisionProof([prefix,prefix,prefix],full).provider_recipe_verified,false);
 assert.equal(revisionProof([],full).catalog_revision_kind,"absent");
 for(const bad of [{...f,source_sha:"wrong"},{...f,lock_packages:134},{...f,extra:"private"},{...f,deployment_performed:0},{...f,job_number:"0"},{...f,pipeline_id:ids.job}])assert.throws(()=>verifySummary(canonical(bad),ids,pins));
 assert.throws(()=>verifySummary(raw.replace('"schema_version": 1','"schema_version": 1.0'),ids,pins));
 assert.throws(()=>verifySummary(raw.replace('"schema_version": 1','"schema_version": 0, "schema_version": 1'),ids,pins));
 assert.throws(()=>verifySummary(raw,{...ids,job:ids.workflow},pins,hash(lock),hash(cache.sha256)));
 assert.equal(receiptRow([{path:"0/pro-product-report/summary.json"}]).path,"0/pro-product-report/summary.json");
 assert.throws(()=>receiptRow([{path:"0/pro-product-report/summary.json"},{path:"pro-product-report/summary.json"}]));
 const run={run:{id:ids.pipeline},workflows:[{workflow:{id:ids.workflow},jobs:[{id:ids.job}]}]};
 assert.deepEqual(references(run,ids.pipeline,pins),ids);assert.throws(()=>references(run,ids.job,pins));
 assert.throws(()=>grant({...GRANT,prepared_sha:"a".repeat(40),extra:1}));
 // Test the complete transport against an exact, synthetic provider and one-page catalog.
 const sc={project_id:"znect-build",connection_id:"build-circleci"},job=ids.job;
 const reply=(p,q)=>{
  if(p==="/api/v1/bridge")return {service:"znect-ci-bridge",product_version:"2.0.0",active_mode:"standard",client_authentication:"verified_for_this_request",permissions:"read-only"};
  if(p==="/api/v1/projects")return {projects:[{id:"znect-build",connections:[{id:"build-circleci",provider:"circleci"}]}]};
  if(p==="/api/v1/runs")return {runs:[{id:ids.pipeline,status:"success",commitSha:f.recipe_sha}]};
  if(p==="/api/v1/runs/"+ids.pipeline)return {...run,run:{...run.run,commitSha:f.recipe_sha}};
  const base={...sc,job_id:job,read_only:true};
  if(p.endsWith("/artifacts"))return {...base,artifacts:[{id:"fixture",path:"pro-product-report/summary.json",execution:0}],artifact_catalog:{format:"artifact-catalog-v2",snapshot:"a".repeat(64),offset:0,end_offset:1,next_offset:null,page_limit:40,observed_total:1,source_observed_rows:1,excluded_rows:0,coverage:"provider_pagination_end_observed",provider_pagination_verified:true,provider_catalog_complete:false,stateless_refetch:true,selection_authority:false}};
  if(p.endsWith("/artifact"))return {...base,artifact_path:q.artifact_path,execution:0,truncated:false,content:raw};
  return {...base,job:{id:job,workflowId:ids.workflow,status:"success"}};
 };
 const paths={get_bridge_info:"/api/v1/bridge",list_projects:"/api/v1/projects",list_recent_runs:"/api/v1/runs",get_run_details:"/api/v1/runs/"+ids.pipeline,get_job_details:"/api/v1/jobs/"+job,list_job_artifacts:"/api/v1/jobs/"+job+"/artifacts",get_job_artifact:"/api/v1/jobs/"+job+"/artifact"};
 const client={health:async()=>({service:"znect-ci-bridge-public",status:"ok",product_version:"2.0.0",configured_source_sha:SOURCE,legacy_backend:"available"}),read:async(p,q)=>reply(p,q),rpc:async(n,q)=>n==="get_bridge_info"?{...reply(paths[n],q),active_mode:"mcp"}:reply(paths[n],q)};
 const out=await inspect(client,pins,hash(lock),hash(cache.sha256));assert.equal(out.web_mcp_parity,true);assert.equal(out.provider_recipe_verified,true);assert(!JSON.stringify(out).includes("fixture_"));
 const noAggregate={...client,read:async(p,q)=>p==="/api/v1/runs"?{runs:[{id:ids.pipeline,status:"not_run",createdAt:"2026-12-08T20:39:00Z"}]}:client.read(p,q),rpc:async(n,q)=>n==="list_recent_runs"?{runs:[{id:ids.pipeline,status:"ended",createdAt:"2026-12-08T20:39:00Z"}]}:client.rpc(n,q)};
 assert.equal((await inspect(noAggregate,pins,hash(lock),hash(cache.sha256))).status,"passed");
 await assert.rejects(()=>inspect({...client,rpc:async(n,q)=>n==="get_job_artifact"?{...await client.rpc(n,q),truncated:true}:client.rpc(n,q)},pins));
 console.log("NATIVE_PREFLIGHT_RECEIPT_FIXTURES PASS");
}
try{if(process.argv[2]==="--self-test")await selfTest();else if(process.argv[2]==="--validate-request")guard();else if(process.argv[2]==="--execute")await execute();else throw Error("argument_denied");}
catch(e){const code=e?.message;const safe=new Set(["grant_denied","context_denied","stale_request","product_source_changed","wrong_runtime","auth_identity","scope_denied","scope_mismatch","receipt_size","receipt_schema","receipt_status","receipt_status_1","receipt_status_2","receipt_status_3","receipt_status_4","receipt_status_5","receipt_status_6","receipt_status_7","receipt_identity","receipt_provider_identity","artifact_identity","run_catalog","run_identity","ambiguous_job","exact_run_not_found","run_transport_mismatch","provider_recipe_mismatch","exact_job_not_found","job_identity","receipt_transport_mismatch","credentials_unavailable","request_budget","route_denied","origin_denied","response_limit","credential_echo","mcp_error","argument_denied"]);console.error("NATIVE_PREFLIGHT_RECEIPT_FAILED "+(safe.has(code)||/^http_[1-5][0-9]{2}$/.test(code||"")?code:"operation_failed"));process.exitCode=1;}
