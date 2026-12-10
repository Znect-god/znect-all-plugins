import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync,privateDecrypt,createDecipheriv,constants} from "node:crypto";
import {parseSealedGrant,collectSealedReport} from "../scripts/sealed-relay.mjs";
import {parseRelayPolicy,parseRelayRequest,runConfiguredRelay} from "../scripts/configured-relay.mjs";
import {measureMultipart,sealMultipart,publishMultipart,PART_BYTES,jsonFragments} from "../scripts/sealed-relay-v2.mjs";
import {canonicalEvidence,deriveSealedEvidence} from "../scripts/sealed-report-evidence.mjs";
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
  if(path.startsWith("/contents/ci-reports/relay-request-v2.json?")){const s=JSON.stringify(f.q);return Response.json({type:"file",path:"ci-reports/relay-request-v2.json",encoding:"base64",sha:f.q.recipe_sha,size:Buffer.byteLength(s),content:Buffer.from(s).toString("base64")});}
  if(path.startsWith("/contents/"))return new Response(null,{status:404});
  return g.call(path,o.method,o.body?JSON.parse(o.body):undefined);
 };
 const r=await runConfiguredRelay({enabled:true,policyRaw:JSON.stringify(f.policy),now:f.now,githubToken:"synthetic-publisher-credential",fetchImpl,validateRoute:()=>{},readRuns:async()=>{throw Error("rolling catalog denied");},resolveRevision:async()=>f.q.recipe_sha,readDiagnostic:async()=>{throw Error("compact path denied");},sealedGrantRaw:JSON.stringify(f.grant),readFullReport:(_r,p,params)=>f.read(p,params),prepareLargeReport:()=>prepared++,providerRequests:()=>12,readWholeLog:(_r,...args)=>f.readWholeLog(...args)});
 assert.equal(r.status,"published");assert.equal(r.path,g.root+"/manifest.json");assert.equal(prepared,1);assert.equal(f.whole.length,4);assert.equal(g.patches,1);assert.ok(ghCalls.length+12<=48);assert.equal(g.blobs.size,2);
});
for(const mode of ["blob","tree","race","budget"])test("multipart transaction fails closed on "+mode,async()=>{
 const f=largeFixture({large:false}),p=await f.collect(),g=gitMock(f,mode);
 await assert.rejects(publishMultipart({g:f.grant,ctx:f.ctx,payload:p,call:g.call,active:()=>true,remainingRequests:()=>mode==="budget"?Math.max(0,5-g.calls.length):48-g.calls.length}),/sealed_multipart_/);
 assert.equal(g.patches,0);assert.equal(g.head,"c".repeat(40));
});
