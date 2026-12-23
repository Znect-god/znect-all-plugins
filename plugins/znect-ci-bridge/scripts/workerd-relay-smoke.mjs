// Real bundled Worker + local workerd; all external requests are intercepted.
// No actual CircleCI/GitHub credentials, account access, deployment or CI mutations.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {browserAcceptance} from "./browser-acceptance.mjs";
import {resolve,dirname} from "node:path";
import miniflare from "miniflare";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const FixtureResponse=miniflare.Response??globalThis.Response;
const [bundle,edition]=process.argv.slice(2);
assert.ok(bundle&&["combined","standard"].includes(edition),"Specify bundle path and edition");
const web="fixture-web-access-only",circle="fixture-circle-read-only",publisher="fixture-private-publisher-only";
const uuid=n=>"123e4567-e89b-42d3-a456-"+String(n).padStart(12,"0");
const routes=["north-demo","river-demo"].map((id,i)=>({
 id,project_id:id,connection_id:"fixture-ci",recipe_repository:i?"SampleOrg/River":"SampleOrg/North",
 targets:["verify"],branches:["main"],branch_prefixes:[],mode:"strict",...(i?{destination_id:"river-reports"}:{})
}));
const fixtures=routes.map((r,i)=>{
 const project=uuid(100+i*10),run=uuid(101+i*10),workflow=uuid(102+i*10),job=uuid(103+i*10),sha=(i?"b":"a").repeat(40);
 return {r,project,run,workflow,job,sha,slug:"gh/"+r.recipe_repository,
   runResource:{id:run,references:{project:{id:project},event:{attributes:{vcs:{branch:"main",revision:sha}}}},
     attributes:{phase:"ended",current_outcome:"failed",created_at:new Date(Date.now()-60000).toISOString()}},
   request:{version:1,request_id:r.id+"-acceptance-001",route_id:r.id,target:"verify",recipe_sha:sha,recipe_branch:"main",run_id:run,
     not_before:new Date(Date.now()-120000).toISOString(),expires_at:new Date(Date.now()+3600000).toISOString()}};
});
// 198 additional independent registrations establish catalog scalability without
// triggering additional provider requests or changing the two exercised scopes.
const extra=Array.from({length:198},(_,i)=>({id:"extra-project-"+i,project_id:"extra-project-"+i,connection_id:"fixture-ci",
 recipe_repository:"SampleOrg/Extra-"+i,targets:["verify"],branches:["main"],branch_prefixes:[],mode:"strict"}));
const allRoutes=[...routes,...extra];
const registry={version:1,projects:allRoutes.map(r=>({id:r.project_id,name:r.id,repositories:[{fullName:r.recipe_repository}],components:[],connections:[{id:r.connection_id,provider:"circleci",projectSlug:"gh/"+r.recipe_repository}]}))};
function fragmented(name,raw){
 assert.ok(Buffer.byteLength(raw)>5120);
 const parts=raw.match(/[\s\S]{1,4000}/g);
 assert.ok(parts.length<=16&&parts.every(x=>Buffer.byteLength(x)<=4096));
 return {[name]:"@parts:"+parts.length,...Object.fromEntries(parts.map((value,i)=>[name+"_PART_"+String(i+1).padStart(2,"0"),value]))};
}
const dest="SampleOrg/PrivateReports",ref="reports",root="/repos/"+dest,inbox="ci-reports/relay-request-v2.json";
const secondary={id:"river-reports",repository:"SampleOrg/RiverPrivateReports",branch:"reports-river"};
const policy={version:1,destination:{repository:dest,branch:ref},report_destinations:[secondary,{id:"unused-reports",repository:"SampleOrg/UnusedPrivateReports",branch:"reports"}],routes:allRoutes};
// Miniflare v5 uses outboundService, not the removed fetchMock API.
const handlers=[],unexpected=[];
let binaryFixtureActive=false,comparisonFixtureActive=false,artifactPagingFixtureActive=false;
// Host-side wall clock is independent of the bundled Worker's expiry gate.
let expiryProbe=null;
const baseline={run:uuid(150),workflow:uuid(151),job:uuid(152)};
const baselineResource={...fixtures[0].runResource,id:baseline.run,attributes:{...fixtures[0].runResource.attributes,created_at:new Date(Date.now()-180000).toISOString()}};
const binaryFixturePath="build/cibridge-fixture.bin",binaryFixtureBytes=new Uint8Array([0,255,1,128,42,19]);
const largeFixtureSize=9*1024*1024,largeFixtureBlock=new Uint8Array(64*1024);
for(let i=0;i<largeFixtureBlock.length;i++)largeFixtureBlock[i]=(i*17+31)&255;
const largeFixtureHash=()=>{const h=createHash("sha256");for(let i=0;i<largeFixtureSize;i+=largeFixtureBlock.length)h.update(largeFixtureBlock);return h.digest("hex");};
function fixturePool(origin){
 return {intercept(criteria){return {reply(fn){handlers.push({origin,criteria,fn});return {persist(){}};}};}};
}
const gh=fixturePool("https://api.github.com"),ci=fixturePool("https://circleci.com");
async function outboundService(request){
 const url=new URL(request.url),path=url.pathname+url.search;
 if(binaryFixtureActive&&request.method==="GET"&&url.origin==="https://circleci.com"&&url.pathname==="/api/v3/jobs/"+fixtures[0].job+"/artifacts"&&request.headers.get("authorization")==="Bearer "+circle){
  providerCalls++;return new FixtureResponse(JSON.stringify({data:[{attributes:{path:binaryFixturePath,size:binaryFixtureBytes.length,execution:0,url:"https://fixture.s3.amazonaws.com/fixture.bin?signature=private"}},{attributes:{path:"build/large-fixture.apk",size:largeFixtureSize,execution:0,url:"https://fixture.s3.amazonaws.com/large.apk"}}],page:{next:null}}),{headers:{"content-type":"application/json"}});
 }
 if(binaryFixtureActive&&request.method==="GET"&&url.href==="https://fixture.s3.amazonaws.com/fixture.bin?signature=private"&&!request.headers.has("authorization")&&!request.headers.has("circle-token")){
  providerCalls++;return new FixtureResponse(binaryFixtureBytes,{headers:{"content-length":String(binaryFixtureBytes.length),"content-type":"text/html","x-private-header":"fixture"}});
 }
 if(binaryFixtureActive&&request.method==="GET"&&url.href==="https://fixture.s3.amazonaws.com/large.apk"&&!request.headers.has("authorization")&&!request.headers.has("circle-token")){
  providerCalls++;let n=0;return new FixtureResponse(new ReadableStream({pull(c){if(n===largeFixtureSize){c.close();return;}n+=largeFixtureBlock.length;c.enqueue(largeFixtureBlock.slice());}},{highWaterMark:0}),{headers:{"content-length":String(largeFixtureSize)}});
 }
 const h=handlers.find(({origin,criteria:c})=>origin===url.origin&&c.method===request.method&&
   (typeof c.path==="function"?c.path(path):c.path===path)&&Object.entries(c.headers??{}).every(([k,v])=>request.headers.get(k)===v));
 if(!h){unexpected.push(request.method+" "+url.origin+path);return new FixtureResponse("Unexpected fixture request",{status:500});}
 if(expiryProbe&&url.origin==="https://circleci.com"){
   if(Date.now()>=expiryProbe.deadline)expiryProbe.providerReadsAfterExpiry++;
   if(request.method==="GET"&&url.pathname==="/api/v3/runs"&&url.searchParams.get("filter[project_id]")===fixtures[0].project&&!expiryProbe.delayed){
     assert.ok(Date.now()<expiryProbe.deadline,"Expiry fixture must reach the provider list while grant is valid");
     expiryProbe.delayed=true;
     await new Promise(resolve=>setTimeout(resolve,Math.max(0,expiryProbe.deadline-Date.now())+150));
     assert.ok(Date.now()>=expiryProbe.deadline,"Provider fixture must actually cross the expiry deadline");
   }
 }
 const result=h.fn({body:request.method==="PUT"?await request.text():undefined});
 return new FixtureResponse(result.data,{status:result.statusCode,headers:result.responseOptions.headers});
}
const headers={"content-type":"application/json"};
const result=(statusCode,data)=>({statusCode,data:typeof data==="string"?data:JSON.stringify(data),responseOptions:{headers}});
const file=(path,data,raw=false)=>{const s=raw?data:JSON.stringify(data);return {type:"file",path,encoding:"base64",sha:createHash("sha1").update("blob "+Buffer.byteLength(s)+"\0").update(s).digest("hex"),size:Buffer.byteLength(s),content:Buffer.from(s).toString("base64")};};
const query=(path,params)=>path+"?"+new URLSearchParams(params);
let selected=0,providerCalls=0,puts=0,secondaryChecks=0;
const written=new Map();
const getGh=(path,fn)=>gh.intercept({method:"GET",path,headers:{authorization:"Bearer "+publisher}}).reply(()=>fn()).persist();
getGh(root,()=>result(200,{full_name:dest,private:true,visibility:"private",archived:false,default_branch:"main"}));
getGh(root+"/branches/"+ref,()=>result(200,{name:ref}));
getGh(root+"/contents/"+inbox+"?ref="+ref,()=>result(200,file(inbox,fixtures[selected].request)));
const secondaryRoot="/repos/"+secondary.repository;
getGh(secondaryRoot,()=>{assert.equal(selected,1);secondaryChecks++;return result(200,{full_name:secondary.repository,private:true,visibility:"private",archived:false,default_branch:"main"});});
getGh(secondaryRoot+"/branches/"+secondary.branch,()=>result(200,{name:secondary.branch}));
for(const f of fixtures){
 const path="ci-reports/v2/"+f.r.id+"/"+f.request.request_id+".json";
 const outputRoot=f.r.destination_id?secondaryRoot:root,outputRef=f.r.destination_id?secondary.branch:ref;
 getGh(outputRoot+"/contents/"+path+"?ref="+outputRef,()=>written.has(path)?result(200,file(path,written.get(path),true)):result(404,""));
 gh.intercept({method:"PUT",path:outputRoot+"/contents/"+path,headers:{authorization:"Bearer "+publisher}}).reply(options=>{
   const body=JSON.parse(String(options.body)),report=JSON.parse(Buffer.from(body.content,"base64").toString("utf8"));
   assert.equal(body.branch,outputRef);assert.equal(report.report_destination_id,f.r.destination_id);assert.equal(body.sha,undefined);assert.equal(written.has(path),false);
   assert.equal(report.route_id,f.r.id);assert.equal(report.project_id,f.r.project_id);assert.equal(report.run_id,f.run);assert.equal(report.recipe_sha,f.sha);
   assert.equal(report.status,"failed");assert.equal(report.raw_logs_included,false);assert.equal(report.source_sha_verified,false);
   assert.ok(!JSON.stringify(report).includes("fixture-sensitive-value"));
   if(f===fixtures[0]){
     assert.ok(report.workflows[0]?.failed_jobs[0]?.error_codes.includes("repository_inaccessible"),"Expected verified failed-job log classification");
   }else{
     assert.equal(report.diagnostics_status,"unavailable");assert.equal(report.diagnostics_error,"rate_limited");assert.equal(report.diagnostics_partial,true);assert.deepEqual(report.workflows,[]);
   }
   const raw=Buffer.from(body.content,"base64");written.set(path,raw.toString("utf8"));puts++;
   return result(201,{content:{path,sha:createHash("sha1").update("blob "+raw.length+"\0").update(raw).digest("hex")},commit:{sha:"d".repeat(40)}});
 }).persist();
 const getCi=(path,value,code=200,extra={})=>ci.intercept({method:"GET",path,headers:{authorization:"Bearer "+circle}}).reply(()=>{
   providerCalls++;const out=result(code,typeof value==="function"?value():value);return {...out,responseOptions:{headers:{...headers,...extra}}};
 }).persist();
 getCi(query("/api/v3/projects",{"filter[slug]":f.slug}),{data:[{id:f.project,attributes:{slug:f.slug}}]});
 getCi(query("/api/v3/runs",{"filter[project_id]":f.project,"page[limit]":"20"}),()=>({data:comparisonFixtureActive&&f===fixtures[0]?[f.runResource,baselineResource]:[f.runResource],page:{next:null}}));
 getCi(query("/api/v3/runs",{"filter[project_id]":f.project,"page[limit]":"5"}),()=>({data:comparisonFixtureActive&&f===fixtures[0]?[f.runResource,baselineResource]:[f.runResource],page:{next:null}}));
 getCi("/api/v3/runs/"+f.run,{data:f.runResource});
 ci.intercept({method:"GET",path:"/api/v2/pipeline/"+f.run,headers:{"circle-token":circle}}).reply(()=>{
   providerCalls++;return result(200,{id:f.run,project_slug:f.slug,vcs:{branch:"main",revision:f.sha}});
 }).persist();
 const workflowPath=p=>p.startsWith("/api/v3/workflows?")&&new URLSearchParams(p.split("?")[1]).get("filter[run_id]")===f.run;
 if(f===fixtures[1]){getCi(workflowPath,{error:"fixture quota"},429,{"retry-after":"60"});continue;}
 getCi(workflowPath,{data:[{id:f.workflow,references:{run:{id:f.run}},attributes:{name:"verify",phase:"ended",current_outcome:"failed"}}],page:{next:null}});
 const job={id:f.job,references:{project:{id:f.project},workflow:{id:f.workflow}},attributes:{name:"verify",phase:"completed",outcome:"failed",started_at:"2026-01-01T00:00:00Z",ended_at:"2026-01-01T00:00:03Z"}};
 getCi(query("/api/v3/jobs",{"filter[workflow_id]":f.workflow}),{data:[job]});
 getCi("/api/v3/jobs/"+f.job,{data:{...job,attributes:{...job.attributes,parallel_executions:[[{name:"Verify source",num:2,type:"run",phase:"completed",outcome:"failed",exit_code:1}]]}}});
 getCi(query("/api/v3/jobs/"+f.job+"/stdout",{"filter[step_num]":"2","filter[execution]":"0"}),"REPOSITORY_HTTP_404\nAssertionError\nfixture-sensitive-value\n<img src=x onerror=window.fixtureExecuted=true>\n");
 getCi(query("/api/v3/jobs/"+f.job+"/stderr",{"filter[step_num]":"2","filter[execution]":"0"}),"fixture-sensitive-value");
 getCi("/api/v3/jobs/"+f.job+"/tests","");
 getCi("/api/v3/jobs/"+f.job+"/artifacts",()=>({data:edition==="combined"&&comparisonFixtureActive&&f===fixtures[0]?[{attributes:{path:"build/catalog-fixture.apk",size:4096,execution:0,url:"https://fixture.s3.amazonaws.com/catalog.apk"}},{attributes:{path:"reports/catalog-fixture.txt",size:17,execution:0,url:"https://fixture.s3.amazonaws.com/catalog.txt"}},...Array.from({length:artifactPagingFixtureActive?119:0},(_,i)=>({attributes:{path:"build/extra-"+String(i).padStart(3,"0")+".zip",size:i+1,execution:0}}))]:[],page:{next:null}}));
 if(f===fixtures[0]){
  const baselineJob={...job,id:baseline.job,references:{project:{id:f.project},workflow:{id:baseline.workflow}},attributes:{...job.attributes,ended_at:"2026-01-01T00:00:02Z"}};
  getCi("/api/v3/runs/"+baseline.run,{data:baselineResource});
  getCi(p=>p.startsWith("/api/v3/workflows?")&&new URLSearchParams(p.split("?")[1]).get("filter[run_id]")===baseline.run,{data:[{id:baseline.workflow,references:{run:{id:baseline.run}},attributes:{name:"verify",phase:"ended",current_outcome:"failed"}}],page:{next:null}});
  getCi(query("/api/v3/jobs",{"filter[workflow_id]":baseline.workflow}),{data:[baselineJob]});
  getCi("/api/v3/jobs/"+baseline.job,{data:{...baselineJob,attributes:{...baselineJob.attributes,parallel_executions:[[{name:"Verify source",num:2,type:"run",phase:"completed",outcome:"failed",exit_code:1}]]}}});
  getCi(query("/api/v3/jobs/"+baseline.job+"/stdout",{"filter[step_num]":"2","filter[execution]":"0"}),"REPOSITORY_HTTP_404\nAssertionError\n");
  getCi(query("/api/v3/jobs/"+baseline.job+"/stderr",{"filter[step_num]":"2","filter[execution]":"0"}),"");
  getCi("/api/v3/jobs/"+baseline.job+"/tests","");
 }
}
const bindings={WEB_ACCESS_TOKEN:web,MCP_ACCESS_TOKEN:"fixture-mcp-only",CIRCLECI_TOKEN:circle,ZNECT_PRIVATE_RELAY_GITHUB_TOKEN:publisher,
 ...fragmented("ZNECT_RELAY_POLICY",JSON.stringify(policy)),...fragmented("ZNECT_PROJECT_REGISTRY",JSON.stringify(registry)),ZNECT_PRIVATE_RELAY_ENABLED:"true"};
const options={modules:[{type:"ESModule",path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat",...(edition==="standard"?["enable_request_signal"]:[])],bindings:{...bindings,...(edition==="standard"?{STANDARD_ARTIFACT_DOWNLOADS:"true",ARTIFACT_QUOTA_KEY:"4".repeat(64)}:{})},...(edition==="standard"?{durableObjects:{ARTIFACT_QUOTA_STORE:{className:"PublicQuotaStore",useSQLite:true}}}:{}),outboundService,cf:false,
 ratelimits:{[edition==="standard"?"API_RATE_LIMITER":"MCP_RATE_LIMITER"]:{namespace_id:"1234567",simple:{limit:60,period:60}}}};
// The locked v5 runtime requires migrated workers-array/module configuration.
assert.equal(typeof convertV4MiniflareOptions,"function");
const mf=new Miniflare(convertV4MiniflareOptions(options));
try{
 const local="http://localhost",request=(path,token,method="GET")=>mf.dispatchFetch(local+path,{method,headers:token?{authorization:"Bearer "+token}:{}});
 const health=await request("/health");assert.equal(health.status,200);assert.equal((await health.json()).service,"znect-ci-bridge");
 for(const token of [undefined,"wrong-fixture-token"]){const denied=await request("/api/v1/projects",token);assert.equal(denied.status,401);await denied.text();}
 const projects=await request("/api/v1/projects",web);assert.equal(projects.status,200);
 assert.deepEqual((await projects.json()).projects.map(x=>x.id).sort(),allRoutes.map(x=>x.project_id).sort());
 const deniedWrite=await request("/api/v1/projects",web,"POST");assert.equal(deniedWrite.status,405);await deniedWrite.text();
 assert.equal(providerCalls,0);assert.equal(puts,0);
 const worker=await mf.getWorker();
 for(selected=0;selected<fixtures.length;selected++){
   const before=puts;
   assert.equal((await worker.scheduled({cron:"* * * * *"})).outcome,"ok");
   assert.equal(puts,before+1);
   const count=providerCalls;
   assert.equal((await worker.scheduled({cron:"* * * * *"})).outcome,"ok");
   assert.equal(providerCalls,count,"Duplicate request must not read provider again");assert.equal(puts,before+1);
 }
 assert.equal(written.size,2);assert.equal(secondaryChecks,3);
 assert.deepEqual(unexpected,[],"All outbound requests must match the isolated fixture allowlist");
 console.log(JSON.stringify({edition,workerd:true,registered_projects:200,exercised_projects:2,report_repositories_exercised:2,unused_repository_calls:0,private_reports:written.size,duplicate_writes:0,auth_denial:true,write_denial:true,
   classified_failed_job:true,rate_limit_report:true,provider_fixture_calls:providerCalls,external_network:false,live_verified:false}));
 // Repeat only a synthetic request with an empty fixture sink. The real
 // scheduled handler must reach an authorized provider list, wait past the
 // grant deadline in intercepted HTTP I/O, then start no revision, diagnostics
 // or report publication. No provider credentials or real network are used.
 selected=0;
 const expiryFixture=fixtures[0],expiryPath="ci-reports/v2/"+expiryFixture.r.id+"/"+expiryFixture.request.request_id+".json";
 const priorReport=written.get(expiryPath),priorExpiry=expiryFixture.request.expires_at;
 assert.ok(priorReport,"Expected prior synthetic fixture report");
 const writesBeforeExpiry=puts,readsBeforeExpiry=providerCalls;
 expiryProbe={deadline:Date.now()+5000,delayed:false,providerReadsAfterExpiry:0};
 expiryFixture.request.expires_at=new Date(expiryProbe.deadline).toISOString();
 written.delete(expiryPath);
 try{
   assert.equal((await worker.scheduled({cron:"* * * * *"})).outcome,"ok");
   assert.equal(expiryProbe.delayed,true,"Expiry fixture did not cross deadline during provider I/O");
   assert.ok(providerCalls>readsBeforeExpiry,"Expiry fixture did not exercise the provider");
   assert.equal(expiryProbe.providerReadsAfterExpiry,0,"No subsequent provider request may start after the delayed list");
   assert.equal(puts,writesBeforeExpiry,"Expired grant must not dispatch a report PUT");
   assert.equal(written.has(expiryPath),false,"Expired grant must not publish a report");
   assert.deepEqual(unexpected,[]);
   console.log(JSON.stringify({edition,e8_expiry_during_provider_io:true,provider_list_crossed_deadline:true,subsequent_provider_reads:0,new_report_puts:0,external_network:false,live_verified:false}));
 }finally{
   expiryFixture.request.expires_at=priorExpiry;written.set(expiryPath,priorReport);expiryProbe=null;
 }
 if(edition==="standard"){
  binaryFixtureActive=true;
  const info=await request("/api/v1/bridge",web);assert.equal(info.status,200);assert.equal((await info.json()).artifact_download?.format,"opaque-binary-v1");
  const artifactRoute="/api/v1/jobs/"+fixtures[0].job+"/artifact-download?"+new URLSearchParams({project_id:fixtures[0].r.id,connection_id:"fixture-ci",artifact_path:binaryFixturePath,execution:"0"});
  const denied=await request(artifactRoute,"wrong-fixture-token");assert.equal(denied.status,401);await denied.body?.cancel();
  const file=await request(artifactRoute,web);assert.equal(file.status,200);assert.equal(file.headers.get("content-length"),String(binaryFixtureBytes.length));assert.equal(file.headers.get("x-private-header"),null);
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()),binaryFixtureBytes);
  console.log(JSON.stringify({e3_independent_standard_binary:true,bytes:binaryFixtureBytes.length,exact_bytes:true,private_header_removed:true,external_network:false}));
  // Exercise native issue/redeem in the real Worker before Chromium. Never
  // log the opaque ticket, auth headers, or response bodies on failure.
  const nativeOrigin="https://native-fixture.test",nativeScope={project_id:fixtures[0].r.id,connection_id:"fixture-ci",job_id:fixtures[0].job,artifact_path:binaryFixturePath,execution:0};
  const issued=await mf.dispatchFetch(nativeOrigin+"/artifact-transfer/ticket",{method:"POST",headers:{origin:nativeOrigin,authorization:"Bearer "+web,"content-type":"application/json","sec-fetch-site":"same-origin"},body:JSON.stringify(nativeScope)});
  const issuedData=await issued.json();
  assert.equal(issued.status,201,"Native issue stage: "+(["issue_scope","issue_catalog","issue_seal"].includes(issuedData.stage)?issuedData.stage:"unspecified"));
  assert.equal(issuedData.format,"native-post-v1");
  const redeemed=await mf.dispatchFetch(nativeOrigin+"/artifact-transfer/redeem",{method:"POST",headers:{origin:nativeOrigin,"content-type":"application/x-www-form-urlencoded","sec-fetch-site":"same-origin"},body:"ticket="+issuedData.ticket});
  assert.equal(redeemed.status,200,"Native redeem failed");
  assert.equal(redeemed.headers.get("content-length"),String(binaryFixtureBytes.length));
  assert.deepEqual(new Uint8Array(await redeemed.arrayBuffer()),binaryFixtureBytes);
  console.log(JSON.stringify({e3_native_workerd:true,exact_bytes:true,external_network:false}));
 }
 if(process.env.CIBRIDGE_BROWSER_ACCEPTANCE==="1"){
   comparisonFixtureActive=true;
   await browserAcceptance(mf,{edition,web,mcp:"fixture-mcp-only",comparisonFixture:{baseline:baseline.run,current:fixtures[0].run},setArtifactPagingFixture:enabled=>{artifactPagingFixtureActive=enabled===true;},projectCount:allRoutes.length,firstProject:fixtures[0].r.id,secondProject:fixtures[1].r.id,...(binaryFixtureActive?{binaryFixture:{filename:"cibridge-fixture.bin",bytes:[...binaryFixtureBytes],largeFilename:"large-fixture.apk",largeSize:largeFixtureSize,largeHash:largeFixtureHash()}}:{})});
   comparisonFixtureActive=false;
   assert.deepEqual(unexpected,[],"Browser fixture requests must remain inside the outbound allowlist");
 }
 binaryFixtureActive=false;
}finally{await mf.dispose();}


// Second, fresh runtime: encrypted SQLite configuration and first-run routing.
// Outbound traffic stays in the already defined CircleCI-only fixture allowlist.
const setupAdmin="a".repeat(64),setupWeb="b".repeat(64),setupMcp="c".repeat(64);
const managed=new Miniflare(convertV4MiniflareOptions({...options,
 bindings:{ZNECT_SETUP_ADMIN_TOKEN:setupAdmin},
 durableObjects:{SETUP_STORE:{className:"SetupConfigurationStore",useSQLite:true}}
}));
try{
 const origin="https://bridge.test",post=(payload,token=setupAdmin)=>managed.dispatchFetch(origin+"/setup/complete",{method:"POST",headers:{origin,authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(payload)});
 const first=await managed.dispatchFetch(origin+"/",{redirect:"manual"});assert.equal(first.status,303);assert.equal(first.headers.get("location"),origin+"/setup");
 const page=await managed.dispatchFetch(origin+"/setup");assert.equal(page.status,200);const firstRunHtml=await page.text();assert.ok(firstRunHtml.includes("setup-complete"));
 const payload={circleToken:circle,webToken:setupWeb,...(edition==="combined"?{mcpToken:setupMcp}:{}),projects:fixtures.map(f=>({name:f.r.id,repository:"https://github.com/"+f.r.recipe_repository,circleProject:f.slug}))};
 // The setup probes use page[limit]=1, not the existing scheduled fixture's 20.
 for(const f of fixtures)ci.intercept({method:"GET",path:query("/api/v3/runs",{"filter[project_id]":f.project,"page[limit]":"1"}),headers:{authorization:"Bearer "+circle}}).reply(()=>result(200,{data:[f.runResource],page:{next:null}})).persist();
 assert.equal((await post(payload,"wrong")).status,401);
 const saved=await post(payload);assert.equal(saved.status,201,await saved.clone().text());assert.deepEqual(await saved.json(),{configured:true,next:"/"});
 assert.equal((await post(payload)).status,409);
 const dashboard=await managed.dispatchFetch(origin+"/");assert.equal(dashboard.status,200);
 const listed=await managed.dispatchFetch(origin+"/api/v1/projects",{headers:{authorization:"Bearer "+setupWeb}});
 assert.equal(listed.status,200);const list=await listed.text();assert.deepEqual(JSON.parse(list).projects.map(x=>x.id),["project-1","project-2"]);assert.ok(!list.includes(circle)&&!list.includes(setupWeb));

 const sessionHeaders={origin,"x-znect-browser":"1","sec-fetch-site":"same-origin"};
 const browserLogin=await managed.dispatchFetch(origin+"/browser/session?mode=web",{method:"POST",headers:{...sessionHeaders,authorization:"Bearer "+setupWeb}});
 assert.equal(browserLogin.status,201,await browserLogin.clone().text());
 const browserCookie=browserLogin.headers.get("set-cookie").split(";")[0];
 assert.equal((await managed.dispatchFetch(origin+"/browser/api/v1/projects",{headers:{...sessionHeaders,cookie:browserCookie}})).status,200);
 assert.equal((await managed.dispatchFetch(origin+"/api/v1/projects",{headers:{cookie:browserCookie}})).status,401);
 const store=await managed.getDurableObjectNamespace("SETUP_STORE");
 const stored=await store.get(store.idFromName("configuration-v1")).fetch("https://setup-store/configuration");
 const encrypted=await stored.text();assert.equal(stored.status,200);assert.ok(!encrypted.includes(circle)&&!encrypted.includes(setupWeb)&&!encrypted.includes(setupMcp));
 if(edition==="combined"){const mcpPage=await managed.dispatchFetch(origin+"/connect/mcp");assert.equal(mcpPage.status,200);assert.ok((await mcpPage.text()).includes("mcp-connect"));}
 else assert.equal((await managed.dispatchFetch(origin+"/mcp")).status,404);
 const manageRequest=(path,payload,token=setupAdmin)=>managed.dispatchFetch(origin+"/setup/manage/"+path,{method:"POST",headers:{origin,authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(payload)});
 assert.equal((await manageRequest("read",{},setupWeb)).status,401);
 const metadata=await manageRequest("read",{});assert.equal(metadata.status,200);const meta=await metadata.json();
 assert.equal(meta.projects.length,2);assert.ok(!JSON.stringify(meta).includes(circle)&&!JSON.stringify(meta).includes(setupWeb));
 const changedWeb="d".repeat(64),update={revision:meta.revision,projects:meta.projects.map((p,i)=>({...p,name:i===0?"Renamed fixture":p.name})),removeIds:[],webToken:changedWeb};
 const updated=await manageRequest("save",update);assert.equal(updated.status,200,await updated.clone().text());
 assert.equal((await manageRequest("save",update)).status,409);
 assert.equal((await managed.dispatchFetch(origin+"/api/v1/projects",{headers:{authorization:"Bearer "+setupWeb}})).status,401);
 assert.equal((await managed.dispatchFetch(origin+"/browser/session?mode=web",{headers:{...sessionHeaders,cookie:browserCookie}})).status,401);
 const newList=await managed.dispatchFetch(origin+"/api/v1/projects",{headers:{authorization:"Bearer "+changedWeb}});assert.equal(newList.status,200);
 assert.equal((await newList.json()).projects[0].name,"Renamed fixture");
 if(process.env.CIBRIDGE_BROWSER_ACCEPTANCE==="1"){
  const managePage=await managed.dispatchFetch(origin+"/setup/manage");assert.equal(managePage.status,200);
  await browserAcceptance(managed,{edition,managedWeb:changedWeb,managedMcp:edition==="combined"?setupMcp:undefined,managedPages:{"/__setup-test":firstRunHtml,"/__manage-test":await managePage.text()}});
 }
 assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({edition,managed_setup_workerd:true,encrypted_sqlite:true,first_write_wins:true,configuration_update:true,stale_update_denied:true,old_access_token_revoked:true,projects:2,anonymous_setup_denied:true,dashboard_available:true,external_network:false,live_verified:false}));
}finally{await managed.dispose();}


// Separate mixed static catalog: same authenticated Bridge key, two CI
// providers on one project and another GitHub-only project.
const mixedToken="github_pat_fixture_mixed_read_only",mixedToken2="github_pat_fixture_second_read_only";
const mixedRegistry={version:1,projects:[{...registry.projects[0],connections:[...registry.projects[0].connections,{id:"github-north",provider:"github-actions",repository:registry.projects[0].repositories[0].fullName,repositoryId:910}]},{id:"github-only",name:"GitHub only",repositories:[{fullName:"SampleOrg/GitOnly"}],connections:[{id:"github-only-ci",provider:"github-actions",repository:"SampleOrg/GitOnly",repositoryId:911}]}]};
const mixedCredentials=JSON.stringify({version:1,connections:[{projectId:mixedRegistry.projects[0].id,connectionId:"github-north",token:mixedToken},{projectId:"github-only",connectionId:"github-only-ci",token:mixedToken2}]});
let mixedReads=0;
const mixedOutbound=async request=>{
 const u=new URL(request.url),owner=request.headers.get("authorization")==="Bearer "+mixedToken?0:request.headers.get("authorization")==="Bearer "+mixedToken2?1:-1;
 if(u.origin==="https://api.github.com"&&owner>=0&&request.method==="GET"){
  const repository=mixedRegistry.projects[owner].repositories[0].fullName,root="/repos/"+repository;
  if(u.pathname!==root&&!u.pathname.startsWith(root+"/")){unexpected.push("mixed foreign repo");return new FixtureResponse("denied",{status:403});}
  const repo={id:910+owner,full_name:repository},run={id:920+owner,run_attempt:1,workflow_id:5,repository:repo,status:"completed",conclusion:"success",head_branch:"main"};
  mixedReads++;
  if(u.pathname===root)return new FixtureResponse(JSON.stringify(repo),{headers});
  if(u.pathname===root+"/actions/runs")return new FixtureResponse(JSON.stringify({total_count:1,workflow_runs:[run]}),{headers});
  if(u.pathname===root+"/actions/runs/"+run.id+"/attempts/1")return new FixtureResponse(JSON.stringify(run),{headers});
 }
 return outboundService(request);
};
if(process.env.CIBRIDGE_BROWSER_ACCEPTANCE==="1"){
 const mixed=new Miniflare(convertV4MiniflareOptions({...options,bindings:{CIRCLECI_TOKEN:circle,WEB_ACCESS_TOKEN:web,MCP_ACCESS_TOKEN:"fixture-mcp-only",ZNECT_PROJECT_REGISTRY:JSON.stringify(mixedRegistry),ZNECT_GITHUB_ACTIONS_ENABLED:"true",ZNECT_GITHUB_ACTIONS_CREDENTIALS:mixedCredentials},outboundService:mixedOutbound}));
 try{
  await browserAcceptance(mixed,{edition,web,mixedCase:{firstProject:mixedRegistry.projects[0].id,secondProject:"github-only",mcp:"fixture-mcp-only"}});
  assert.ok(mixedReads>=(edition==="combined"?8:4));assert.deepEqual(unexpected,[]);
  console.log(JSON.stringify({e5_mixed_provider_chromium:true,edition,mixed_reads:mixedReads,external_network:false,android_device_verified:false}));
 }finally{await mixed.dispose();}
}
