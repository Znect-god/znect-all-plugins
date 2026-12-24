import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {createHash,generateKeyPairSync,privateDecrypt,createDecipheriv,constants} from "node:crypto";
import {parseSealedGrant,collectSealedReport,selectSealedGrant,sealedPolicyDigest,sessionReportRequestId,validateSealedSessionPolicy,createOwnerRecipeEnrollmentChallenge,completeOwnerRecipeEnrollmentChallenge} from "../scripts/sealed-relay.mjs";
import {parseRelayPolicy,parseRelayRequest,runConfiguredRelay,prepareSessionRelayRequest,ownerArtifactSessionAvailable,readActiveOwnerArtifactReport,prepareReservedOwnerEnrollmentRequest,ownerEnrollmentLogicalKey} from "../scripts/configured-relay.mjs";
import {measureMultipart,sealMultipart,publishMultipart,PART_BYTES,jsonFragments} from "../scripts/sealed-relay-v2.mjs";
import {canonicalEvidence,deriveSealedEvidence} from "../scripts/sealed-report-evidence.mjs";
import {runOwnerEnrollmentPass} from "../scripts/owner-relay-enrollment-scheduler.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex");
const gitSha=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const rsa=generateKeyPairSync("rsa",{modulusLength:3072,publicExponent:65537});
const spki=rsa.publicKey.export({type:"spki",format:"der"}),pem=Buffer.from(rsa.privateKey.export({type:"pkcs8",format:"pem"}));
export function largeFixture({large=true,names={},mode="ok"}={}){
 const runId=uid(1),workflow=uid(2),failed=uid(3),success=uid(4);
 const now=Date.parse("2026-01-02T12:00:00.000Z"),source="a".repeat(40),recipe="b".repeat(40);
 const project=names.project??"example-ci",connection=names.connection??"example-conn",repo=names.repository??"ExampleOrg/PrivateReports",branch=names.branch??"reports",routeId=names.route_id??"owner-central",recipeRepository=names.recipe_repository??"ExampleOrg/Build",sourceRepository=names.source_repository??"ExampleOrg/Product",product=names.product_id??"example-product";
 const route={id:routeId,project_id:project,connection_id:connection,recipe_repository:recipeRepository,targets:["linux-test"],branch_prefixes:[],branches:["main"],mode:"strict",recipe_bindings:[{recipe_sha:recipe,source_sha:source,target:"linux-test",product:{id:product,repository:sourceRepository,source_ref:"main"}}]};
 const policy={version:1,destination:{repository:repo,branch},routes:[route]};
 const q={version:1,request_id:"large-report-001",route_id:routeId,run_id:runId,recipe_sha:recipe,source_sha:source,recipe_branch:"main",target:"linux-test",product_id:product,source_repository:sourceRepository,source_ref:"main",not_before:"2026-01-02T11:00:00.000Z",expires_at:"2026-01-02T13:00:00.000Z"};
 const ctx=parseRelayRequest(JSON.stringify(q),parseRelayPolicy(JSON.stringify(policy)),now);
 const selected={id:runId,projectId:project,branch:"main",commitSha:recipe,createdAt:q.not_before,providerPhase:"ended",status:"failed"};
 const grant=parseSealedGrant(JSON.stringify({schema_version:2,request_id:q.request_id,route_id:routeId,run_id:runId,product_id:product,recipe_sha:recipe,source_sha:source,destination_repository:repo,destination_branch:branch,bridge_origin:names.origin??"https://bridge.example.invalid",expires_at:q.expires_at,recipient_spki:spki.toString("base64"),recipient_sha256:hash(spki)}));
 const pattern='synthetic diagnostic "line" \\ payload\n',tail="конец 😀\n",n=20*1024*1024-Buffer.byteLength(tail);
 const big=large?pattern.repeat(Math.ceil(n/pattern.length)).slice(0,n)+tail:"short diagnostic\n";
 const log=(job,stream)=>job===failed&&stream==="stdout"?big:stream==="stderr"?"":"successful job\n";
 const providerRun={project:{id:project,provider:"circleci"},connection:{id:connection,provider:"circleci"},run:selected,workflows:[{workflow:{id:workflow,runId},jobs_status:"available",jobs_total:2,jobs_truncated:false,jobs:[failed,success].map(id=>({id,projectId:project,workflowId:workflow,runId}))}],diagnostics_summary:{incomplete:false,workflows_total:1,workflows_inspected:1,workflows_truncated:false,jobs_truncated:false,jobs_unavailable:false},network_budget:{limit_reached:false}};
 const base=job=>({job_id:job,project_id:project,connection_id:connection,read_only:true,data_trust:"untrusted_ci_output"});
 const meta=(job,step,execution,stream)=>{const t=log(job,stream),key=JSON.stringify([project,connection,job,step,execution,stream]);return {...base(job),step_num:step,execution,stream,log_view_version:2,coordinate_space:"normalized_redacted_utf16",source_truncated:mode==="prefix",coverage:"provider_response_eof",provider_full_log_verified:false,snapshot:hash("cibridge-log-v2\0"+JSON.stringify(key)+"\0"+t+"\0"+"0"),observed_utf16_units:t.length,observed_end_reached:true,network_budget:{limit_reached:false}};};
 const metadata=[],whole=[],scans=[];
 const read=async(path,p={})=>{
  metadata.push(path);
  if(path==="/api/v1/runs/"+runId)return providerRun;
  const job=path.split("/")[4],op=path.split("/")[5];assert.ok([failed,success].includes(job));
  if(!op)return {...base(job),job:{id:job,projectId:project,workflowId:workflow,runId,status:job===failed?"failed":"success",steps:[{execution:0,actions:[{stepNumber:0}]}]}};
  if(op==="logs"){assert.equal(p.view,"scan");scans.push([job,p.stream]);return {...meta(job,Number(p.step_num),Number(p.execution),p.stream),view:"scan",output:log(job,p.stream).slice(-128)};}
  if(op==="tests")return {...base(job),format:"jsonl",results:'{"name":"fixture"}\n',truncated:false};
  assert.equal(op,"artifacts");const artifacts=job===success?[{id:"item",path:"reports/result.txt",size:5,execution:0}]:[];
  return {...base(job),artifacts,artifact_catalog:{format:"artifact-catalog-v2",provider_pagination_verified:true,provider_catalog_complete:false,coverage:"provider_pagination_end_observed",excluded_rows:0,snapshot:hash(JSON.stringify(["artifact-catalog-v2",project,connection,job,true,artifacts.length,false,artifacts.map(a=>[a,true])])),observed_total:artifacts.length,source_observed_rows:artifacts.length,offset:0,end_offset:artifacts.length,page_limit:40,next_offset:null}};
 };
 const readWholeLog=async(j,step,execution,stream)=>{whole.push([j.job_id,stream]);return {...meta(j.job_id,step,execution,stream),text:log(j.job_id,stream),...(mode==="foreign"?{job_id:uid(9)}:{})};};
 const collect=()=>collectSealedReport(grant,ctx,selected,read,()=>true,[],{readWholeLog});
 const evidence=()=>collectSealedReport(grant,ctx,selected,read,()=>true,[],{evidenceOnly:true});
 return {q,ctx,selected,grant,policy,route,providerRun,privateKeyPem:pem,now,big,whole,scans,metadata,read,readWholeLog,collect,evidence};
}
function decryptor(e){
 const key=privateDecrypt({key:rsa.privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},Buffer.from(e.wrapped_key,"base64")),prefix=Buffer.from(e.nonce_prefix,"base64");
 return (i,cipher)=>{const iv=Buffer.alloc(12);prefix.copy(iv);iv.writeUInt32BE(i,8);const n=cipher.length-16,d=createDecipheriv("aes-256-gcm",key,iv,{authTagLength:16});d.setAAD(Buffer.from(canonicalEvidence([e.header,i,n])));d.setAuthTag(cipher.subarray(-16));return Buffer.concat([d.update(cipher.subarray(0,-16)),d.final()]);};
}
test("actual 20 MiB mixed-job payload, single read per stream, independent scan, exact multipart cryptography",async()=>{
 const f=largeFixture(),p=await f.collect();assert.equal(Buffer.byteLength(f.big),20*1024*1024);assert.equal(f.whole.length,4);assert.equal(f.metadata.filter(x=>x.endsWith("/logs")).length,0);
 const proof=await f.evidence();assert.equal(f.scans.length,4);assert.equal(proof.evidence.sha256,deriveSealedEvidence(p.report).sha256);
 const measured=measureMultipart(p),all=[];assert.equal(measured.sha256,hash(JSON.stringify(p)));assert.ok(measured.parts>=5);
 const envelope=await sealMultipart(f.grant,f.ctx,p,measured,async(entry,bytes)=>{assert.equal(entry.blob_sha,gitSha(bytes));assert.equal(entry.cipher_sha256,hash(bytes));assert.ok(bytes.length<=PART_BYTES+16);all.push(bytes);},()=>true);
 const decrypt=decryptor(envelope),manifest=JSON.parse(decrypt(0xffffffff,Buffer.from(envelope.manifest,"base64")));
 assert.equal(manifest.evidence_sha256,proof.evidence.sha256);assert.equal(manifest.parts.length,all.length);
 const h=createHash("sha256");for(let i=0;i<all.length;i++)h.update(decrypt(i,all[i]));
 assert.equal(h.digest("hex"),measured.sha256);
 const changed=Buffer.from(all[0]);changed[0]^=1;assert.throws(()=>decrypt(0,changed));
 assert.throws(()=>decrypt(1,all[0]));
});
test("fragment serializer preserves JSON escaping, UTF8 boundaries and empty values",()=>{
 const value={a:'"\\\n'+("😀".repeat(17000)),b:[undefined,null,1,true],c:undefined};assert.equal([...jsonFragments(value)].join(""),JSON.stringify(value));
 assert.throws(()=>measureMultipart({x:'"'.repeat(33*1024*1024)}),/sealed_multipart_size_limit/);
});
for(const mode of ["prefix","foreign"])test("large collector rejects "+mode,async()=>assert.rejects(largeFixture({large:false,mode}).collect(),/sealed_(log_incomplete|job_identity)/));
function gitMock(f,mode="ok"){
 const ref=f.ctx.destination.branch,root="ci-reports/v2/"+f.q.route_id+"/"+f.q.request_id+".sealed-v2",base="c".repeat(40),tree="d".repeat(40),newTree="e".repeat(40),commit="f".repeat(40);
 const ancestor=["ci-reports","ci-reports/v2","ci-reports/v2/"+f.q.route_id],before=ancestor.map((path,i)=>({path,mode:"040000",type:"tree",sha:String(i+1).repeat(40)})).concat([{path:"unrelated.txt",mode:"100644",type:"blob",sha:"8".repeat(40)}]);
 const calls=[],blobs=new Map();let added=[],head=base,refReads=0,patches=0;
 const refData=()=>({ref:"refs/heads/"+ref,object:{type:"commit",sha:head}});
 const json=(x,status=200)=>Response.json(x,{status});
 const call=async(path,method="GET",body)=>{
  calls.push([path,method]);if(path==="/git/ref/heads/"+ref){refReads++;return json(mode==="race"&&refReads===2?{...refData(),object:{type:"commit",sha:"9".repeat(40)}}:refData());}
  if(path==="/git/commits/"+base)return json({sha:base,tree:{sha:tree}});
  if(path==="/git/trees/"+tree+"?recursive=1")return json({sha:tree,truncated:false,tree:before});
  if(path==="/git/blobs"&&method==="POST"){const b=Buffer.from(body.content,"base64"),sha=gitSha(b);blobs.set(sha,b);return json({sha:mode==="blob"?"0".repeat(40):sha},201);}
  if(path==="/git/trees"&&method==="POST"){assert.equal(body.base_tree,tree);added=body.tree;assert.ok(added.every(x=>x.path.startsWith(root+"/")&&blobs.has(x.sha)));return json({sha:newTree},201);}
  if(path==="/git/trees/"+newTree+"?recursive=1"){const rows=[...before,{path:root,mode:"040000",type:"tree",sha:"7".repeat(40)},...added];if(mode==="tree")rows.push({path:"foreign.txt",mode:"100644",type:"blob",sha:"6".repeat(40)});return json({sha:newTree,truncated:false,tree:rows});}
  if(path==="/git/commits"&&method==="POST"){assert.equal(body.tree,newTree);assert.deepEqual(body.parents,[base]);return json({sha:commit,tree:{sha:newTree},parents:[{sha:base}]},201);}
  if(path==="/git/refs/heads/"+ref&&method==="PATCH"){assert.equal(head,base);assert.equal(body.force,false);assert.equal(body.sha,commit);patches++;head=commit;return json(refData());}
  throw Error("unexpected git operation");
 };
 return {call,calls,blobs,root,get patches(){return patches;},get head(){return head;}};
}
test("large owner relay uses exact request and atomically publishes all encrypted blobs",async()=>{
 const f=largeFixture({large:false}),g=gitMock(f),ghCalls=[];let prepared=0;
 const fetchImpl=async(url,o)=>{const u=new URL(url),path=u.pathname.slice(("/repos/"+f.ctx.destination.repository).length)+u.search;ghCalls.push([path,o.method]);assert.equal(o.redirect,"manual");
  if(path==="")return Response.json({full_name:f.ctx.destination.repository,private:true,visibility:"private",archived:false,default_branch:"main"});
  if(path==="/branches/"+f.ctx.destination.branch)return Response.json({name:f.ctx.destination.branch});
  if(path.startsWith("/contents/ci-reports/relay-request-v2.json?")){const s=JSON.stringify(f.q);return Response.json({type:"file",path:"ci-reports/relay-request-v2.json",encoding:"base64",sha:gitSha(Buffer.from(s)),size:Buffer.byteLength(s),content:Buffer.from(s).toString("base64")});}
  if(path.startsWith("/contents/"))return new Response(null,{status:404});
  return g.call(path,o.method,o.body?JSON.parse(o.body):undefined);
 };
 const r=await runConfiguredRelay({enabled:true,policyRaw:JSON.stringify(f.policy),now:f.now,githubToken:"synthetic-publisher-credential",fetchImpl,validateRoute:()=>{},readRuns:async()=>{throw Error("rolling catalog denied");},resolveRevision:async()=>f.q.recipe_sha,readDiagnostic:async()=>{throw Error("compact path denied");},sealedGrantRaw:JSON.stringify(f.grant),readFullReport:(_r,p,params)=>f.read(p,params),prepareLargeReport:()=>prepared++,providerRequests:()=>12,readWholeLog:(_r,...args)=>f.readWholeLog(...args)});
 assert.equal(r.status,"published");assert.equal(r.path,g.root+"/manifest.json");assert.equal(prepared,1);assert.equal(f.whole.length,4);assert.equal(g.patches,1);assert.ok(ghCalls.length+12<=48);assert.equal(g.blobs.size,2);
});
for(const mode of ["blob","tree","race","budget"])test("multipart transaction fails closed on "+mode,async()=>{
 const f=largeFixture({large:false}),p=await f.collect(),g=gitMock(f,mode);
 await assert.rejects(publishMultipart({g:f.grant,ctx:f.ctx,payload:p,call:g.call,active:()=>true,verifyDestination:async()=>{},remainingRequests:()=>mode==="budget"?Math.max(0,5-g.calls.length):48-g.calls.length}),/sealed_multipart_/);
 assert.equal(g.patches,0);assert.equal(g.head,"c".repeat(40));
});


function sessionFixture(){
 const f=largeFixture({large:false}),policy=structuredClone(f.policy),route=policy.routes[0],otherRecipe="c".repeat(40),otherSource="d".repeat(40);
 route.recipe_bindings.push({recipe_sha:otherRecipe,source_sha:otherSource,target:f.q.target,product:{id:"other-approved-product",repository:"ExampleOrg/OtherApproved",source_ref:"main"}});
 const g={schema_version:3,kind:"owner_recipe_session",session_id:"owner-session-fixture-001",not_before:"2026-01-02T11:45:00.000Z",expires_at:"2026-01-02T12:45:00.000Z",policy_sha256:sealedPolicyDigest(policy),bindings:[{route_id:route.id,recipe_sha:f.q.recipe_sha},{route_id:route.id,recipe_sha:otherRecipe}],recipient_spki:f.grant.recipient_spki,recipient_sha256:f.grant.recipient_sha256,bridge_origin:f.grant.bridge_origin,destination_repository:f.ctx.destination.repository,destination_branch:f.ctx.destination.branch};
 const receipt=(runId=f.q.run_id,recipe=f.q.recipe_sha)=>({project:f.providerRun.project,connection:f.providerRun.connection,project_slug:"gh/"+route.recipe_repository,run:{...f.selected,id:runId,commitSha:recipe},pipeline:{id:runId,project_slug:"gh/"+route.recipe_repository,vcs:{branch:"main",revision:recipe}}});
 const prepare=(runId=f.q.run_id,recipe=f.q.recipe_sha,r=receipt(runId,recipe),grant=g,p=policy,now=f.now)=>prepareSessionRelayRequest(JSON.stringify(p),JSON.stringify(grant),JSON.stringify({route_id:route.id,recipe_sha:recipe,run_id:runId}),JSON.stringify(r),now);
 return {f,policy,route,g,receipt,prepare,otherRecipe,otherSource};
}
test("owner session selects two explicitly approved product pins, deterministic per-run requests, unchanged recipient",async()=>{
 const x=sessionFixture(),first=await x.prepare(),second=await x.prepare(uid(8),x.otherRecipe);
 assert.equal(first.request_id,sessionReportRequestId(x.g.session_id,x.route.id,x.f.q.recipe_sha,x.f.q.run_id));assert.deepEqual(first,await x.prepare());
 assert.notEqual(first.request_id,second.request_id);assert.equal(second.product_id,"other-approved-product");assert.equal(second.source_sha,x.otherSource);assert.equal(second.source_repository,"ExampleOrg/OtherApproved");
 for(const q of [first,second]){
  const ctx=parseRelayRequest(JSON.stringify(q),x.policy,x.f.now),g=selectSealedGrant(parseSealedGrant(JSON.stringify(x.g)),ctx,x.policy,x.f.now);
  assert.equal(g.schema_version,2);assert.equal(g.run_id,q.run_id);assert.equal(g.recipient_sha256,x.g.recipient_sha256);assert.equal(g.expires_at,x.g.expires_at);
 }
});
test("session grant requires exact policy, same destination and approved strict recipe pins",async()=>{
 const x=sessionFixture(),g=parseSealedGrant(JSON.stringify(x.g));assert.doesNotThrow(()=>validateSealedSessionPolicy(g,x.policy));
 for(const patch of [{bindings:[{route_id:x.route.id,recipe_sha:"0".repeat(40)}]},{destination_repository:"Other/Private"},{destination_branch:"foreign"},{policy_sha256:"0".repeat(64)}])assert.throws(()=>validateSealedSessionPolicy({...g,...patch},x.policy),/sealed_session_scope_rejected/);
 for(const patch of [{expires_at:"2026-01-02T13:00:00.000Z"},{bindings:[...g.bindings,g.bindings[0]]},{recipient_sha256:"0".repeat(64)},{recipient_spki:"forged"},{extra:true}])assert.throws(()=>parseSealedGrant(JSON.stringify({...g,...patch})));
 const changed=structuredClone(x.policy);changed.routes[0].targets.push("other-target");
 const q=await x.prepare(),ctx=parseRelayRequest(JSON.stringify(q),x.policy,x.f.now);
 assert.throws(()=>selectSealedGrant(g,ctx,changed,x.f.now),/sealed_session_scope_rejected/);
});
test("session request rejects expired grant, forged ID, wrong recipient session and substituted provider identity",async()=>{
 const x=sessionFixture(),g=parseSealedGrant(JSON.stringify(x.g)),q=await x.prepare(),ctx=parseRelayRequest(JSON.stringify(q),x.policy,x.f.now);
 for(const now of [Date.parse(g.not_before)-1,Date.parse(g.expires_at)])assert.throws(()=>selectSealedGrant(g,ctx,x.policy,now),/sealed_session_scope_rejected/);
 for(const patch of [{sealed_session_id:"foreign-session"},{request_id:"forged-request-001"},{expires_at:"2026-01-02T12:30:00.000Z"}])assert.throws(()=>selectSealedGrant(g,{...ctx,request:{...q,...patch}},x.policy,x.f.now),/sealed_session_scope_rejected/);
 assert.throws(()=>selectSealedGrant(null,ctx,x.policy,x.f.now),/sealed_session_scope_rejected/);
 assert.throws(()=>selectSealedGrant(x.f.grant,ctx,x.policy,x.f.now),/sealed_session_scope_rejected/);
 assert.equal(selectSealedGrant(g,x.f.ctx,x.policy,x.f.now),null);
 assert.equal(selectSealedGrant(x.f.grant,x.f.ctx,x.f.policy,x.f.now),x.f.grant);
 await assert.rejects(x.prepare(uid(9),x.f.q.recipe_sha,x.receipt()),/Invalid configured relay/);
 const foreign=x.receipt();foreign.pipeline.project_slug="gh/Foreign/Repo";await assert.rejects(x.prepare(x.f.q.run_id,x.f.q.recipe_sha,foreign),/provider identity mismatch/);
 const different=x.receipt();different.connection.provider="github";await assert.rejects(x.prepare(x.f.q.run_id,x.f.q.recipe_sha,different),/Invalid configured relay/);
});
test("session relay publishes only explicitly selected run and refuses compact collision before provider access",async()=>{
 const x=sessionFixture(),q=await x.prepare(),f=x.f;f.q=q;f.ctx=parseRelayRequest(JSON.stringify(q),x.policy,f.now);
 const g=gitMock(f),ghCalls=[];let prepared=0,compactCollision=false,existingManifest=null;
 const fetchImpl=async(url,o)=>{const u=new URL(url),path=u.pathname.slice(("/repos/"+f.ctx.destination.repository).length)+u.search;ghCalls.push([path,o.method]);assert.equal(o.redirect,"manual");
  if(path==="")return Response.json({full_name:f.ctx.destination.repository,private:true,visibility:"private",archived:false,default_branch:"main"});
  if(path==="/branches/"+f.ctx.destination.branch)return Response.json({name:f.ctx.destination.branch});
  if(path.startsWith("/contents/ci-reports/relay-request-v2.json?")){const s=JSON.stringify(q);return Response.json({type:"file",path:"ci-reports/relay-request-v2.json",encoding:"base64",sha:gitSha(Buffer.from(s)),size:Buffer.byteLength(s),content:Buffer.from(s).toString("base64")});}
  if(existingManifest&&path.startsWith("/contents/"+g.root+"/manifest.json?"))return Response.json({type:"file",path:g.root+"/manifest.json",encoding:"base64",sha:gitSha(existingManifest),size:existingManifest.length,content:existingManifest.toString("base64")});
  if(path.startsWith("/contents/"))return new Response(null,{status:compactCollision&&path.includes(q.request_id+".json?")?200:404});
  return g.call(path,o.method,o.body?JSON.parse(o.body):undefined);
 };
 const invoke=grant=>runConfiguredRelay({enabled:true,policyRaw:JSON.stringify(x.policy),now:f.now,githubToken:"synthetic-publisher-credential",fetchImpl,validateRoute:()=>{},readRuns:async()=>{throw Error("rolling catalog denied");},resolveRevision:async()=>q.recipe_sha,readDiagnostic:async()=>{throw Error("compact path denied");},sealedGrantRaw:grant,readFullReport:(_r,p,params)=>f.read(p,params),prepareLargeReport:()=>prepared++,providerRequests:()=>12,readWholeLog:(_r,...args)=>f.readWholeLog(...args)});
 await assert.rejects(invoke(undefined),/sealed_session_scope_rejected/);assert.equal(prepared,0);
 compactCollision=true;await assert.rejects(invoke(JSON.stringify(x.g)),/sealed_session_request_collision/);assert.equal(prepared,0);assert.equal(f.metadata.length,0);
 compactCollision=false;const result=await invoke(JSON.stringify(x.g));assert.equal(result.status,"published");assert.equal(g.patches,1);assert.equal(f.whole.length,4);assert.equal(prepared,1);
 existingManifest=[...g.blobs.values()].find(b=>{try{return JSON.parse(b.toString("utf8")).header?.kind==="cibridge_sealed_report_multipart";}catch{return false;}});
 assert.ok(existingManifest);const callsBefore=f.metadata.length;
 const repeat=await invoke(JSON.stringify(x.g));assert.equal(repeat.status,"already_exists");assert.equal(g.patches,1);assert.equal(prepared,1);assert.equal(f.metadata.length,callsBefore);
});

test("existing CLI prepares session request from trusted receipt without recipient key or manual product labels",()=>{
 const x=sessionFixture(),now=Date.now(),g={...x.g,not_before:new Date(now-60000).toISOString(),expires_at:new Date(now+20*60*1000).toISOString()},r=x.receipt();
 r.run.createdAt=new Date(now-120000).toISOString();
 const dir=mkdtempSync(join(tmpdir(),"znect-session-request-")),save=(name,v)=>{const path=join(dir,name);writeFileSync(path,JSON.stringify(v),{mode:0o600});return path;};
 try{
  const args=[fileURLToPath(new URL("../scripts/prepare-relay-request.mjs",import.meta.url)),"--session",save("policy.json",x.policy),save("session.json",g),save("selection.json",{route_id:x.route.id,recipe_sha:x.f.q.recipe_sha,run_id:x.f.q.run_id}),save("receipt.json",r)];
  const p=spawnSync(process.execPath,args,{encoding:"utf8",timeout:10000});assert.equal(p.status,0,p.stderr);const q=JSON.parse(p.stdout);
  assert.equal(q.request_id,sessionReportRequestId(g.session_id,x.route.id,x.f.q.recipe_sha,x.f.q.run_id));assert.equal(q.not_before,r.run.createdAt);assert.equal(q.expires_at,g.expires_at);assert.equal(q.product_id,x.f.q.product_id);assert.equal(q.source_sha,x.f.q.source_sha);assert.equal(q.sealed_session_id,g.session_id);assert.ok(!p.stdout.includes(g.recipient_spki));assert.ok(!p.stdout.includes(g.recipient_sha256));
  const bad={...g,policy_sha256:"0".repeat(64)};writeFileSync(args[3],JSON.stringify(bad));const deny=spawnSync(process.execPath,args,{encoding:"utf8",timeout:10000});assert.notEqual(deny.status,0);assert.equal(deny.stdout,"");
 }finally{rmSync(dir,{recursive:true,force:true});}
});


test("owner binary authorization requires active session and the exact private published encrypted report",async()=>{
 const x=sessionFixture(),f=x.f,q=await x.prepare(),ctx=parseRelayRequest(JSON.stringify(q),x.policy,f.now),grant=selectSealedGrant(x.g,ctx,x.policy,f.now);
 const payload=await collectSealedReport(grant,ctx,f.selected,f.read,()=>true,[],{readWholeLog:f.readWholeLog});
 const envelope=await sealMultipart(grant,ctx,payload,measureMultipart(payload),async()=>{},()=>true);
 const manifest="ci-reports/v2/"+q.route_id+"/"+q.request_id+".sealed-v2/manifest.json",inbox="ci-reports/relay-request-v2.json",calls=[];
 const file=(path,value)=>{const b=Buffer.from(JSON.stringify(value)+"\n");return Response.json({type:"file",path,encoding:"base64",sha:((mode==="inbox-digest"&&path===inbox)||(mode==="manifest-digest"&&path===manifest))?"0".repeat(40):gitSha(b),size:b.length,content:b.toString("base64")});};
 let mode="ok";
 const fetchImpl=async(url,o)=>{
  const u=new URL(url),base="/repos/"+ctx.destination.repository;assert.equal(u.origin,"https://api.github.com");assert.ok(u.pathname.startsWith(base));assert.equal(o.method,"GET");assert.equal(o.redirect,"manual");calls.push(u.pathname);
  const p=u.pathname.slice(base.length);
  if(p==="")return Response.json({full_name:ctx.destination.repository,private:mode!=="public",visibility:mode==="public"?"public":"private",archived:false,default_branch:"main"});
  if(p==="/branches/"+ctx.destination.branch)return Response.json({name:mode==="branch"?"foreign":ctx.destination.branch});
  assert.equal(u.searchParams.get("ref"),ctx.destination.branch);
  if(p==="/contents/"+inbox)return file(inbox,mode==="inbox"?{...q,run_id:uid(9)}:q);
  assert.equal(p,"/contents/"+manifest);
  if(mode==="missing")return new Response(null,{status:404});
  if(mode==="redirect")return new Response(null,{status:302,headers:{location:"https://other.invalid"}});
  return file(manifest,mode==="header"?{...envelope,header:{...envelope.header,run_id:uid(9)}}:envelope);
 };
 const opts={policyRaw:JSON.stringify(x.policy),grantRaw:JSON.stringify(x.g),origin:x.g.bridge_origin,now:f.now,githubToken:"synthetic-publisher-credential",signal:new AbortController().signal,fetchImpl};
 assert.equal(ownerArtifactSessionAvailable(opts.policyRaw,opts.grantRaw,opts.origin,opts.now),true);
 assert.equal(ownerArtifactSessionAvailable(opts.policyRaw,JSON.stringify(f.grant),opts.origin,opts.now),false);
 const a=await readActiveOwnerArtifactReport(opts);assert.deepEqual(a.request,q);assert.equal(a.manifest_sha256,envelope.manifest_sha256);assert.equal(calls.length,4);
 for(const wrong of ["public","branch","inbox","missing","redirect","header","inbox-digest","manifest-digest"]){mode=wrong;await assert.rejects(readActiveOwnerArtifactReport(opts));}
 const before=calls.length;
 for(const patch of [{origin:"https://other.invalid"},{now:Date.parse(x.g.expires_at)},{grantRaw:JSON.stringify(f.grant)},{policyRaw:JSON.stringify(f.policy)},{signal:AbortSignal.abort()}])await assert.rejects(readActiveOwnerArtifactReport({...opts,...patch}));
 assert.equal(calls.length,before);
});

test("multipart private destination is revalidated before writing objects and before publishing the branch ref",async()=>{
 for(const driftAt of [2,3]){
  const f=largeFixture({large:false}),g=gitMock(f);let metaReads=0;
  const fetchImpl=async(url,o)=>{const u=new URL(url),p=u.pathname.slice(("/repos/"+f.ctx.destination.repository).length)+u.search;
   if(p===""){const changed=++metaReads===driftAt;return Response.json({full_name:f.ctx.destination.repository,private:!changed,visibility:changed?"public":"private",archived:false,default_branch:"main"});}
   if(p==="/branches/"+f.ctx.destination.branch)return Response.json({name:f.ctx.destination.branch});
   if(p.startsWith("/contents/ci-reports/relay-request-v2.json?")){const s=JSON.stringify(f.q),b=Buffer.from(s);return Response.json({type:"file",path:"ci-reports/relay-request-v2.json",encoding:"base64",sha:gitSha(b),size:b.length,content:b.toString("base64")});}
   if(p.startsWith("/contents/"))return new Response(null,{status:404});
   return g.call(p,o.method,o.body?JSON.parse(o.body):undefined);
  };
  await assert.rejects(runConfiguredRelay({enabled:true,policyRaw:JSON.stringify(f.policy),now:f.now,githubToken:"synthetic-publisher-credential",fetchImpl,validateRoute:()=>{},readRuns:async()=>{throw Error("rolling catalog denied");},resolveRevision:async()=>f.q.recipe_sha,readDiagnostic:async()=>{throw Error("compact path denied");},sealedGrantRaw:JSON.stringify(f.grant),readFullReport:(_r,p,params)=>f.read(p,params),prepareLargeReport:()=>{},providerRequests:()=>12,readWholeLog:(_r,...args)=>f.readWholeLog(...args)}),/destination refused/);
  assert.equal(metaReads,driftAt);assert.equal(g.patches,0);assert.equal(g.head,"c".repeat(40));assert.equal(g.blobs.size,driftAt===2?0:2);
 }
});

// Exercise the existing sealed producer entry point, not just its pure policy helper.
test("host one-shot overlay admits exactly one sealed product and denies altered/expired requests before provider or publication",async()=>{
 const make=()=>{
  const f=largeFixture({large:false});
  f.q={...f.q,expires_at:"2026-01-02T12:10:00.000Z"};
  f.grant={...f.grant,expires_at:f.q.expires_at};
  f.ctx=parseRelayRequest(JSON.stringify(f.q),parseRelayPolicy(JSON.stringify(f.policy)),f.now);
  const p=structuredClone(f.policy),r=p.routes[0];
  r.targets=["retained-target"];
  r.recipe_bindings=[{recipe_sha:"7".repeat(40),source_sha:"8".repeat(40),target:"retained-target",product:{id:"retained-product",repository:"ExampleOrg/Retained",source_ref:"main"}}];
  const s={version:1,kind:"sealed_private_one_shot",issued_at:"2026-01-02T11:58:00.000Z",publisher:"configured_private_contents",project_id:r.project_id,connection_id:r.connection_id,recipe_repository:r.recipe_repository,inbox_repository:p.destination.repository,inbox_branch:p.destination.branch,destination_repository:f.grant.destination_repository,destination_branch:f.grant.destination_branch,bridge_origin:f.grant.bridge_origin,recipient_sha256:f.grant.recipient_sha256,request:f.q};
  const g=gitMock(f),ghCalls=[];let prepared=0,validated=0,provider=0;
  const invoke=async({scope=s,request=f.q,grant=f.grant,now=f.now}={})=>{
   const fetchImpl=async(url,o)=>{const u=new URL(url),path=u.pathname.slice(("/repos/"+f.ctx.destination.repository).length)+u.search;ghCalls.push([path,o.method]);assert.equal(o.redirect,"manual");
    if(path==="")return Response.json({full_name:f.ctx.destination.repository,private:true,visibility:"private",archived:false,default_branch:"main"});
    if(path==="/branches/"+f.ctx.destination.branch)return Response.json({name:f.ctx.destination.branch});
    if(path.startsWith("/contents/ci-reports/relay-request-v2.json?")){const b=Buffer.from(JSON.stringify(request));return Response.json({type:"file",path:"ci-reports/relay-request-v2.json",encoding:"base64",sha:gitSha(b),size:b.length,content:b.toString("base64")});}
    if(path.startsWith("/contents/"))return new Response(null,{status:404});
    return g.call(path,o.method,o.body?JSON.parse(o.body):undefined);
   };
   return runConfiguredRelay({enabled:true,policyRaw:JSON.stringify(p),now,githubToken:"synthetic-publisher-credential",fetchImpl,validateRoute:()=>validated++,readRuns:async()=>{throw Error("compact catalog denied");},resolveRevision:async()=>f.q.recipe_sha,readDiagnostic:async()=>{throw Error("compact diagnostics denied");},sealedGrantRaw:grant===null?undefined:JSON.stringify(grant),oneShotScopeRaw:scope===null?undefined:JSON.stringify(scope),readFullReport:(_r,path,params)=>{provider++;return f.read(path,params);},prepareLargeReport:()=>prepared++,providerRequests:()=>12,readWholeLog:(_r,...args)=>f.readWholeLog(...args)});
  };
  return {f,p,s,g,ghCalls,invoke,counts:()=>({prepared,validated,provider})};
 };
 const a=make(),prior=JSON.stringify(a.p),result=await a.invoke();
 assert.equal(result.status,"published");assert.equal(result.path,a.g.root+"/manifest.json");assert.equal(a.g.patches,1);assert.equal(a.g.blobs.size,2);assert.equal(a.f.whole.length,4);assert.equal(JSON.stringify(a.p),prior);
 for(const mode of ["missing-scope","missing-grant","changed-request","changed-route","expired"]){
  const b=make(),args=mode==="missing-scope"?{scope:null}:mode==="missing-grant"?{grant:null}:mode==="changed-request"?{request:{...b.f.q,source_sha:"9".repeat(40)}}:mode==="changed-route"?{scope:{...b.s,connection_id:"other-conn"}}:{now:Date.parse(b.f.q.expires_at)};
  await assert.rejects(b.invoke(args));
  assert.deepEqual(b.counts(),{prepared:0,validated:0,provider:0});assert.equal(b.f.whole.length,0);assert.equal(b.g.patches,0);assert.ok(b.ghCalls.every(([,method])=>method==="GET"));
 }
});

 
function reservedFixture(){
 const x=sessionFixture();
 const prepare=async()=>{
  const q=await x.prepare(),f=x.f;f.q=q;f.ctx=parseRelayRequest(JSON.stringify(q),x.policy,f.now);
  const grant=x.g,logical_key=hash("fictional-reservation-run"),claim={schema_version:1,kind:"owner_enrolled_report_reservation",logical_key,enrollment_sha256:"1".repeat(64),lease_id:"2".repeat(64),policy_sha256:sealedPolicyDigest(x.policy),request_id:q.request_id,request_sha256:sealedPolicyDigest(q),grant_sha256:sealedPolicyDigest(grant),expires_at:q.expires_at};
  const reservation={status:"reserved",logical_key,grant,request:q,claim,reservation_id:"3".repeat(64),claim_sha256:sealedPolicyDigest(claim)};
  const g=gitMock(f),ghCalls=[],checks=[];let prepared=0;
  const fetchImpl=async(url,o)=>{const u=new URL(url),path=u.pathname.slice(("/repos/"+f.ctx.destination.repository).length)+u.search;ghCalls.push([path,o.method]);assert.equal(o.redirect,"manual");
   if(path==="")return Response.json({full_name:f.ctx.destination.repository,private:true,visibility:"private",archived:false,default_branch:"main"});
   if(path==="/branches/"+f.ctx.destination.branch)return Response.json({name:f.ctx.destination.branch});
   assert.ok(!path.includes("relay-request-v2.json"),"reserved mode must not read or write operational inbox");
   if(path.startsWith("/contents/"))return new Response(null,{status:404});
   return g.call(path,o.method,o.body?JSON.parse(o.body):undefined);
  };
  const opts={enabled:true,policyRaw:JSON.stringify(x.policy),now:f.now,githubToken:"synthetic-publisher-credential",fetchImpl,validateRoute:()=>{},readRuns:async()=>{throw Error("rolling catalog denied");},resolveRevision:async()=>q.recipe_sha,readDiagnostic:async()=>{throw Error("compact path denied");},readFullReport:(_r,p,params)=>f.read(p,params),prepareLargeReport:()=>prepared++,providerRequests:()=>12,readWholeLog:(_r,...args)=>f.readWholeLog(...args),hostReservation:reservation,hostPriorGithubRequests:2,hostRestrictProviderRequests:async max=>({max_provider_requests:max}),
   assertHostReservation:async(...a)=>{checks.push(a);assert.deepEqual(a,[logical_key,reservation.reservation_id,reservation.claim_sha256]);return {status:"authorized"};}};
  return {x,q,f,g,ghCalls,checks,opts,reservation,get prepared(){return prepared}};
 };
 return prepare();
}
test("enrolled host reserved relay publishes exact sealed payload without operational inbox and returns verified manifest blob",async()=>{
 const x=await reservedFixture(),r=await runConfiguredRelay(x.opts);
 assert.equal(r.status,"published");assert.equal(r.path,x.g.root+"/manifest.json");assert.ok(/^[a-f0-9]{40}$/.test(r.manifest_blob_sha));
 const env=JSON.parse(x.g.blobs.get(r.manifest_blob_sha).toString("utf8")),dec=decryptor(env),manifest=JSON.parse(dec(0xffffffff,Buffer.from(env.manifest,"base64")));
 const payload=JSON.parse(Buffer.concat(manifest.parts.map((p,i)=>dec(i,x.g.blobs.get(p.blob_sha)))).toString("utf8"));
 assert.equal(payload.report.report_scope.request_id,x.q.request_id);assert.equal(payload.report.coverage.streams_read,4);assert.equal(payload.report.jobs[0].actions[0].streams.some(v=>v.text==="short diagnostic\n"),true);
 assert.equal(x.g.patches,1);assert.equal(x.prepared,1);assert.ok(x.checks.length>10);assert.ok(x.ghCalls.length+12+2<=48);
});
test("enrolled host reserved relay denies mutated claim/grant/receipt or compact fallback before provider and writes",async()=>{
 for(const mode of ["source","grant","claim","old-scope","missing-authority","over-budget"]){
  const x=await reservedFixture(),o={...x.opts};
  if(mode==="source")o.hostReservation={...x.reservation,request:{...x.q,source_sha:"9".repeat(40)}};
  if(mode==="grant")o.hostReservation={...x.reservation,grant:{...x.reservation.grant,expires_at:"2026-01-02T12:50:00.000Z"}};
  if(mode==="claim")o.hostReservation={...x.reservation,claim:{...x.reservation.claim,lease_id:"4".repeat(64)}};
  if(mode==="old-scope")o.sealedGrantRaw=JSON.stringify(x.x.g);
  if(mode==="missing-authority")o.assertHostReservation=async()=>({status:"denied"});
  if(mode==="over-budget")o.hostPriorGithubRequests=40;
  await assert.rejects(runConfiguredRelay(o),/sealed_enrollment_reservation_inactive|sealed_multipart_budget/);
  assert.equal(x.f.metadata.length,0);assert.equal(x.g.patches,0);assert.ok(x.ghCalls.every(([,method])=>method==="GET"));
 }
});
test("enrolled host reservation revoked during provider read or before final ref write fails closed",async()=>{
 const x=await reservedFixture();let revoked=false;
 await assert.rejects(runConfiguredRelay({...x.opts,readFullReport:async(...args)=>{const data=await x.opts.readFullReport(...args);revoked=true;return data;},assertHostReservation:async()=>({status:revoked?"denied":"authorized"})}),/sealed_enrollment_reservation_inactive/);
 assert.equal(x.f.whole.length,0);assert.equal(x.g.patches,0);assert.ok(x.ghCalls.every(([,method])=>method==="GET"));
 const y=await reservedFixture();
 await assert.rejects(runConfiguredRelay({...y.opts,assertHostReservation:async()=>({status:y.g.calls.some(([p,m])=>p==="/git/commits"&&m==="POST")?"denied":"authorized"})}),/sealed_enrollment_reservation_inactive/);
 assert.equal(y.g.patches,0);assert.equal(y.g.head,"c".repeat(40));assert.ok(y.g.blobs.size>0); // encrypted objects only, not published
});
 
function hostSchedulerFixture(){
 const x=sessionFixture(),f=x.f;
 const enrollment={schema_version:1,kind:"owner_recipe_enrollment",enrollment_id:"scheduler-test-enrollment",not_before:"2026-01-02T11:00:00.000Z",expires_at:"2026-01-04T11:00:00.000Z",revoked:false,policy_sha256:sealedPolicyDigest(parseRelayPolicy(JSON.stringify(x.policy))),bindings:x.g.bindings,recipient_spki:x.g.recipient_spki,recipient_sha256:x.g.recipient_sha256,bridge_origin:x.g.bridge_origin,destination_repository:x.g.destination_repository,destination_branch:x.g.destination_branch};
 const hostEnrollmentRaw=JSON.stringify(enrollment),policyRaw=JSON.stringify(x.policy),digest=sealedPolicyDigest(enrollment),clock=()=>f.now;
 let installed=false,challenge=null,lease=null,proofOffered=false,selectOffered=false,providerCalls=0,mailboxCalls=0,publishedChallenge=null,challengeWrites=0,receiptReads=0,revoked=false,inactive=false,g=null;
 const ledger=new Map(),outcomes=[],reads=[],control={
  status:async()=>inactive?{status:"inactive",enrollment_sha256:digest}:installed?{status:"active",enrollment_sha256:digest,custody:lease?{lease_id:lease.lease_id,expires_at:lease.expires_at}:null}:{status:"uninitialized"},
  install:async prev=>{assert.equal(prev,null);installed=true;return {status:"installed",enrollment_sha256:digest};},
  issueChallenge:async()=>{if(!challenge)challenge=await createOwnerRecipeEnrollmentChallenge({hostEnrollmentRaw,policy:parseRelayPolicy(policyRaw),clock});return challenge.challenge;},
  prove:async (id,proof)=>{
    assert.equal(id,challenge.challenge.header.challenge_id);
    lease=await completeOwnerRecipeEnrollmentChallenge({hostEnrollmentRaw,policy:parseRelayPolicy(policyRaw),hostChallengeState:challenge.hostState,responseSha256:proof,clock,consumeChallenge:async claim=>({status:"consumed",claim_sha256:sealedPolicyDigest(claim),consumed_at:new Date(f.now).toISOString()})});
    return {status:"proved",lease_id:lease.lease_id,expires_at:lease.expires_at};
  },
  lookup:async selection=>{const key=ownerEnrollmentLogicalKey(enrollment,selection);return {status:ledger.has(key)?ledger.get(key).state==="published"?"already_published":"reconcile_required":"new",logical_key:key};},
  prepare:async (id,selection,receipt)=>{
    assert.equal(id,lease.lease_id);const r=await prepareReservedOwnerEnrollmentRequest({hostEnrollmentRaw,policyRaw,hostCustodyLease:lease,selectionRaw:JSON.stringify(selection),receiptRaw:JSON.stringify(receipt),clock,reserve:async c=>{if(ledger.has(c.logical_key))return {status:"reconcile_required",logical_key:c.logical_key};ledger.set(c.logical_key,{state:"reserved",claim:c});return {status:"reserved",logical_key:c.logical_key,claim_sha256:sealedPolicyDigest(c),reservation_id:hash("synthetic-reservation"+c.logical_key),reserved_at:new Date(f.now).toISOString()};}});
    if(r.status==="reserved"){f.q=r.request;f.ctx=parseRelayRequest(JSON.stringify(f.q),x.policy,f.now);g=gitMock(f);}
    return r;
  },
  assertReservation:async(key,id,claim)=>({status:(!revoked&&ledger.get(key)?.state==="reserved"&&id===hash("synthetic-reservation"+key)&&claim===sealedPolicyDigest(ledger.get(key).claim))?"authorized":"denied"}),
  recordOutcome:async(key,id,claim,o)=>{assert.equal(id,hash("synthetic-reservation"+key));assert.equal(claim,sealedPolicyDigest(ledger.get(key).claim));outcomes.push(o);ledger.get(key).state=o.status;return {status:o.status==="published"?"published":"reconcile_required"};}
 };
 const mailbox={
  githubRequestsUsed:()=>mailboxCalls,
  putChallenge:async ({challenge:c,challenge_sha256,enrollment_sha256})=>{mailboxCalls++;assert.equal(enrollment_sha256,digest);const status=publishedChallenge===null?"stored":"already_exists";if(publishedChallenge===null){publishedChallenge=c;challengeWrites++;}else assert.deepEqual(publishedChallenge,c);return {status,challenge_id:c.header.challenge_id,challenge_sha256};},
  readProof:async meta=>{mailboxCalls++;if(!proofOffered)return null;const c=publishedChallenge,label=Buffer.from(canonicalEvidence(c.header)),nonce=privateDecrypt({key:rsa.privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256",oaepLabel:label},Buffer.from(c.wrapped,"base64"));const proof=hash(Buffer.concat([label,Buffer.from([0]),nonce]));nonce.fill(0);return {version:1,kind:"owner_recipe_recipient_proof",...meta,response_sha256:proof};},
  readSelection:async()=>{mailboxCalls++;return selectOffered?{version:1,kind:"owner_recipe_report_selection",enrollment_sha256:digest,route_id:x.route.id,recipe_sha:f.q.recipe_sha,run_id:f.q.run_id}:null;}
 };
 const readProviderReceipt=async()=>{providerCalls++;receiptReads++;return x.receipt();};
 const fetchImpl=async(url,o)=>{const u=new URL(url),path=u.pathname.slice(("/repos/"+f.ctx.destination.repository).length)+u.search;reads.push([path,o.method]);assert.equal(o.redirect,"manual");
  if(path==="")return Response.json({full_name:f.ctx.destination.repository,private:true,visibility:"private",archived:false,default_branch:"main"});
  if(path==="/branches/"+f.ctx.destination.branch)return Response.json({name:f.ctx.destination.branch});
  assert.ok(!path.includes("relay-request-v2.json"));if(path.startsWith("/contents/"))return new Response(null,{status:404});
  return g.call(path,o.method,o.body?JSON.parse(o.body):undefined);
 };
 const relay={githubToken:"synthetic-publisher-credential",fetchImpl,validateRoute:()=>{},readRuns:async()=>{throw Error("rolling catalog denied");},resolveRevision:async()=>{providerCalls++;return f.q.recipe_sha;},readDiagnostic:async()=>{throw Error("compact path denied");},readFullReport:(_r,p,params)=>{providerCalls++;return f.read(p,params);},prepareLargeReport:()=>{},providerRequests:()=>providerCalls,restrictProviderRequests:async max=>({max_provider_requests:max}),readWholeLog:(_r,...args)=>{providerCalls++;return f.readWholeLog(...args);}};
 const run=()=>{providerCalls=0;mailboxCalls=0;return runOwnerEnrollmentPass({hostEnrollmentRaw,policyRaw,expectedPrevious:null,clock,control,mailbox,readProviderReceipt,relay});};
 return {run,setProof:()=>{proofOffered=true;},setSelection:()=>{selectOffered=true;},setRevoked:()=>{revoked=true;},setInactive:()=>{inactive=true;},mailbox,relay,outcomes,reads,get receiptReads(){return receiptReads;},get challengeWrites(){return challengeWrites;},get g(){return g;}};
}
test("enrolled host scheduler idempotent challenge, proof, exact terminal selection, actual sealed publication and duplicate before provider read",async()=>{
 const s=hostSchedulerFixture();
 assert.equal((await s.run()).status,"awaiting_recipient_proof");
 assert.equal((await s.run()).status,"awaiting_recipient_proof");assert.equal(s.challengeWrites,1);assert.equal(s.receiptReads,0);
 s.setProof();assert.equal((await s.run()).status,"awaiting_selection");assert.equal(s.receiptReads,0);
 s.setSelection();assert.equal((await s.run()).status,"published");assert.equal(s.receiptReads,1);assert.equal(s.g.patches,1);assert.equal(s.outcomes[0].status,"published");assert.ok(s.g.blobs.has(s.outcomes[0].manifest_blob_sha));
 const count=s.reads.length;assert.equal((await s.run()).status,"already_published");assert.equal(s.receiptReads,1);assert.equal(s.reads.length,count);
});
test("enrolled host scheduler reports ambiguous reservation without retry; foreign proof/selection never reaches provider",async()=>{
 const x=hostSchedulerFixture();const origProof=x.mailbox.readProof;
 x.mailbox.readProof=async meta=>({...meta,version:1,kind:"owner_recipe_recipient_proof",recipient_sha256:"f".repeat(64),response_sha256:"0".repeat(64)});
 await assert.rejects(x.run(),/owner_enrollment_proof_scope/);assert.equal(x.receiptReads,0);
 x.mailbox.readProof=origProof;x.setProof();assert.equal((await x.run()).status,"awaiting_selection");
 const origSelection=x.mailbox.readSelection;x.mailbox.readSelection=async meta=>({version:1,kind:"owner_recipe_report_selection",enrollment_sha256:meta.enrollment_sha256,route_id:"foreign-route",recipe_sha:"0".repeat(40),run_id:uid(1)});
 await assert.rejects(x.run(),/sealed_enrollment_selection/);assert.equal(x.receiptReads,0);
 x.mailbox.readSelection=origSelection;x.setSelection();x.setRevoked();
 assert.equal((await x.run()).status,"reconcile_required");assert.equal(x.receiptReads,1);assert.equal(x.outcomes[0].status,"ambiguous");assert.equal(x.g.patches,0);
 assert.equal((await x.run()).status,"reconcile_required");assert.equal(x.receiptReads,1);
});

 
test("enrolled host reserved provider maximum is acknowledged before reads and aggregate drift halts before publication",async()=>{
 const x=await reservedFixture(),maxima=[];let observed=12,called=0;
 await assert.rejects(runConfiguredRelay({...x.opts,providerRequests:()=>observed,hostRestrictProviderRequests:async maximum=>{maxima.push(maximum);return {max_provider_requests:maximum};},readFullReport:async(...a)=>{called++;const result=await x.opts.readFullReport(...a);observed=41;return result;}}),/sealed_multipart_budget/);
 assert.equal(called,1);assert.equal(maxima.length,1);assert.ok(maxima[0]<=40);assert.equal(x.g.patches,0);assert.ok(x.ghCalls.every(([,method])=>method==="GET"));
 const y=await reservedFixture();let touched=0;
 await assert.rejects(runConfiguredRelay({...y.opts,hostRestrictProviderRequests:async maximum=>({max_provider_requests:maximum+1}),readFullReport:async()=>{touched++;throw Error("unexpected provider read");}}),/sealed_multipart_budget/);
 assert.equal(touched,0);assert.equal(y.g.patches,0);
 const z=await reservedFixture();let n=12,capBefore=0;
 await assert.rejects(runConfiguredRelay({...z.opts,hostPriorGithubRequests:20,providerRequests:()=>n,hostRestrictProviderRequests:async maximum=>{capBefore=maximum;return {max_provider_requests:maximum};},readFullReport:async(...a)=>{const r=await z.opts.readFullReport(...a);n=capBefore+1;return r;}}),/sealed_multipart_budget/);
 assert.ok(capBefore<40);assert.equal(z.g.patches,0);
});

 
test("enrolled host scheduler checks live custody again after async selection and before independent receipt",async()=>{
 const x=hostSchedulerFixture();x.setProof();assert.equal((await x.run()).status,"awaiting_selection");x.setSelection();
 const select=x.mailbox.readSelection;x.mailbox.readSelection=async meta=>{const s=await select(meta);x.setInactive();return s;};
 await assert.rejects(x.run(),/owner_enrollment_pass_rejected|owner_enrollment_custody_unconfirmed/);
 assert.equal(x.receiptReads,0);assert.equal(x.outcomes.length,0);
});
