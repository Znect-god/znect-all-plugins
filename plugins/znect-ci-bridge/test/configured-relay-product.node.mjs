import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseRelayPolicy,parseRelayRequest,prepareOneShotRelayRequest,selectConfiguredRun,buildConfiguredReport,prepareRelayRequest,verifyConfiguredRevision} from '../scripts/configured-relay.mjs';
const common={project_id:'znect-build',connection_id:'circleci-main',recipe_repository:'Znect-god/znect-build',targets:['android-debug'],mode:'observed'};
const forge={...common,id:'forge-android',branch_prefixes:['requests/forge/'],product:{id:'znect-forge',repository:'Znect-god/znect-forge',source_ref:'work/forge'}};
const clock={...common,id:'clockwork-android',branch_prefixes:['requests/clockwork/'],product:{id:'znect-clockwork',repository:'Znect-god/znect-clockwork',source_ref:'work/clockwork'}};
const policy=routes=>parseRelayPolicy(JSON.stringify({version:1,destination:{repository:'Znect-god/znect-build',branch:'ci-reports'},routes}));
const now=Date.parse('2026-12-02T12:00:00.000Z');
const q={version:1,request_id:'clockwork-test-001',route_id:clock.id,target:'android-debug',recipe_sha:'a'.repeat(40),recipe_branch:'requests/clockwork/test',not_before:'2026-12-02T11:00:00.000Z',expires_at:'2026-12-02T13:00:00.000Z',product_id:clock.product.id,source_repository:clock.product.repository,source_ref:clock.product.source_ref,source_sha:'b'.repeat(40),run_id:'123e4567-e89b-42d3-a456-426614174001'};
const parse=(r,p=policy([forge,clock]),t=now)=>parseRelayRequest(JSON.stringify(r),p,t);
test('same physical provider, distinct products and exact request binding',()=>{assert.equal(parse(q).route.product.id,'znect-clockwork');assert.equal(parse(q).route.project_id,'znect-build');});
test('route spoofing and missing product identity fail closed',()=>{for(const patch of [{route_id:forge.id,recipe_branch:'requests/forge/test'},{product_id:forge.product.id},{source_repository:forge.product.repository},{source_ref:forge.product.source_ref}])assert.throws(()=>parse({...q,...patch}));for(const key of ['product_id','source_repository','source_ref','source_sha','run_id']){const r={...q};delete r[key];assert.throws(()=>parse(r));}});
test('overlapping provider branches cannot select different products even in same sink',()=>{assert.throws(()=>policy([{...forge,branch_prefixes:[],branches:['main']},{...clock,branch_prefixes:[],branches:['main']}]));assert.throws(()=>policy([forge,{...clock,branch_prefixes:['requests/forge/sub/']}]));});
test('legacy policy preserved, bound product cannot fall back to unbound legacy route',()=>{const {product,...legacy}=clock;const p=policy([legacy]);const {product_id,source_repository,source_ref,...r}=q;assert.ok(parse(r,p));assert.throws(()=>parse(q,p));assert.throws(()=>policy([clock,{...legacy,id:'legacy-clockwork'}]));});
test('expired request still returns null, never activates legacy',()=>{assert.equal(parse(q,policy([forge,clock]),Date.parse(q.expires_at)),null);});

const shared={...common,id:'central-main',branches:['main'],branch_prefixes:[],recipe_bindings:[
 {recipe_sha:'a'.repeat(40),source_sha:'b'.repeat(40),target:'android-debug',product:clock.product},
 {recipe_sha:'c'.repeat(40),source_sha:'d'.repeat(40),target:'android-debug',product:forge.product}
]};
const sharedQ={...q,route_id:shared.id,recipe_branch:'main'};
test('one shared branch permits only distinct operator-approved immutable recipe identities',()=>{
 const p=policy([forge,clock,shared]);
 assert.equal(parse(sharedQ,p).route.id,shared.id);
 assert.equal(parse({...sharedQ,recipe_sha:'c'.repeat(40),source_sha:'d'.repeat(40),product_id:forge.product.id,source_repository:forge.product.repository,source_ref:forge.product.source_ref},p).route.id,shared.id);
 for(const patch of [{recipe_sha:'e'.repeat(40)},{source_sha:'d'.repeat(40)},{product_id:forge.product.id},{source_repository:forge.product.repository},{source_ref:forge.product.source_ref},{source_path:'app'},{run_id:undefined},{recipe_branch:'requests/clockwork/test'},{target:'source-readonly'}])assert.throws(()=>parse({...sharedQ,...patch},p));
});
test('shared branch has no ambiguous recipe or legacy fallback',()=>{
 for(const bad of [{...shared,product:forge.product},{...shared,recipe_bindings:[]},{...shared,branches:['main','other']},{...shared,branch_prefixes:['requests/']},{...shared,recipe_bindings:[...shared.recipe_bindings,{...shared.recipe_bindings[1],recipe_sha:'a'.repeat(40)}]},{...shared,recipe_bindings:[{...shared.recipe_bindings[0],target:'other-target'}]}])assert.throws(()=>policy([bad]));
 const {recipe_bindings,...legacy}=shared;
 assert.throws(()=>policy([shared,{...legacy,id:'legacy-main'}]));
 assert.throws(()=>policy([shared,{...shared,id:'other-main'}]));
 assert.throws(()=>policy([shared,{...forge,branches:['main'],branch_prefixes:[]}]));
});
test('shared recipe pins need an exact provider run and independent full revision lookup',async()=>{
 const ctx=parse(sharedQ,policy([shared])),run={id:sharedQ.run_id,projectId:shared.project_id,branch:'main',commitSha:sharedQ.recipe_sha,createdAt:'2026-12-02T11:30:00.000Z',status:'failed',providerPhase:'ended'};
 const data=rows=>({project:{id:shared.project_id,provider:'circleci'},runs:rows});
 assert.equal((await selectConfiguredRun(ctx,now,data([run]))).status,'missing_revision');
 assert.equal((await selectConfiguredRun(ctx,now,data([run]),async()=>run.commitSha)).status,'ready');
 assert.equal((await selectConfiguredRun(ctx,now,data([{...run,id:'123e4567-e89b-42d3-a456-426614174002'}]),async()=>run.commitSha)).status,'awaiting_run');
 await assert.rejects(selectConfiguredRun(ctx,now,data([run]),async()=> 'c'.repeat(40)));
 const report=buildConfiguredReport(ctx,run,{project:{id:shared.project_id,provider:'circleci'},connection:{id:shared.connection_id},run,data_trust:'untrusted_ci_output',diagnostics_summary:{incomplete:true},workflows:[]});
 assert.equal(report.product_binding_kind,'operator_recipe_pin');
 assert.equal(report.requested_product_id,clock.product.id);
 assert.equal(report.source_sha_verified,false);
 assert.equal(report.provenance_verified,false);
});

const intentFrom=r=>Object.fromEntries(Object.entries(r).filter(([k])=>!["version","not_before"].includes(k)));
const receiptFor=(r,route)=>({project:{id:route.project_id,provider:"circleci"},connection:{id:route.connection_id},project_slug:"gh/"+route.recipe_repository,run:{id:r.run_id,projectId:route.project_id,branch:r.recipe_branch,commitSha:r.recipe_sha.slice(0,7),createdAt:"2026-12-02T11:30:00.000Z",status:"failed",providerPhase:"ended"},pipeline:{id:r.run_id,project_slug:"gh/"+route.recipe_repository,vcs:{branch:r.recipe_branch,revision:r.recipe_sha}}});
const prepare=(p,i,r,t=now)=>prepareRelayRequest(JSON.stringify(p),JSON.stringify(i),JSON.stringify(r),t);
test("prepare exact bound or shared request without a product default",async()=>{
 for(const [request,route,routes] of [[q,clock,[forge,clock]],[sharedQ,shared,[forge,clock,shared]]]){
  const p=policy(routes),receipt=receiptFor(request,route),result=await prepare(p,intentFrom(request),receipt);
  assert.deepEqual(result,{...request,not_before:receipt.run.createdAt});
  assert.equal(parse(result,p).route.id,route.id);
  for(const key of ["route_id","run_id","product_id","source_repository","source_ref","source_sha","recipe_sha","expires_at"]){
   const intent=intentFrom(request);delete intent[key];await assert.rejects(prepare(p,intent,receipt),key);
  }
  for(const patch of [{product_id:forge.product.id},{source_repository:forge.product.repository},{source_ref:"main"},{source_path:"other"},{recipe_sha:"f".repeat(40)},{recipe_branch:"wrong"},{target:"other"},{destination:"forbidden"},{not_before:request.not_before}]){
   await assert.rejects(prepare(p,{...intentFrom(request),...patch},receipt));
  }
 }
});
test("producer reuses legacy contract only when explicitly selected; never guesses a product",async()=>{
 const {product,...legacy}=clock,p=policy([legacy]);
 const {product_id,source_repository,source_ref,...request}=q;
 assert.deepEqual(await prepare(p,intentFrom(request),receiptFor(request,legacy)),{...request,not_before:"2026-12-02T11:30:00.000Z"});
 await assert.rejects(prepare(p,intentFrom(q),receiptFor(q,legacy)));
});
test("producer rejects foreign, nonterminal, future, stale and inconsistent observations",async()=>{
 const p=policy([clock]),intent=intentFrom(q);
 for(const change of [r=>r.project.id="other",r=>r.project.provider="other",r=>r.connection.id="other",r=>r.project_slug="gh/other/repo",r=>r.run.id="123e4567-e89b-42d3-a456-426614174002",r=>r.run.branch="other",r=>r.run.projectId="other",r=>r.run.createdAt="2026-12-02T13:00:00.000Z",r=>r.run.createdAt="2026-11-30T12:00:00.000Z",r=>r.run.status="running",r=>r.run.providerPhase="started",r=>r.pipeline.id="123e4567-e89b-42d3-a456-426614174002",r=>r.pipeline.vcs.revision="f".repeat(40),r=>r.pipeline.project_slug="gh/other/repo",r=>r.extra=true]){
  const r=receiptFor(q,clock);change(r);await assert.rejects(prepare(p,intent,r));
 }
 await assert.rejects(prepare(p,intent,receiptFor(q,clock),Date.parse(q.expires_at)));
 await assert.rejects(prepare(p,{...intent,expires_at:"2026-12-04T12:00:00.000Z"},receiptFor(q,clock)));
});
test("opaque provider requires corroborating repository values, not name or artifact labels",async()=>{
 const p=policy([clock]),r=receiptFor(q,clock);r.project_slug=r.pipeline.project_slug="circleci/org-id/project-id";
 const intent=intentFrom(q);await assert.rejects(prepare(p,intent,r));
 r.values={"pipeline.id":q.run_id,"pipeline.git.repo_owner":"Znect-god","pipeline.git.repo_name":"znect-build","pipeline.git.branch":q.recipe_branch,"pipeline.git.revision":q.recipe_sha};
 assert.equal((await prepare(p,intent,r)).run_id,q.run_id);
 r.values["pipeline.git.repo_name"]="znect-forge";await assert.rejects(prepare(p,intent,r));
});

const apiRoute={...shared,recipe_bindings:shared.recipe_bindings,api_bindings:[{recipe_sha:'e'.repeat(40),target:'android-debug',build_profile:'debug',products:[clock.product,forge.product]}]};
const apiQ={...sharedQ,recipe_sha:'e'.repeat(40),build_request_id:'actual-build-001'};
const apiReceipt=(request=apiQ)=>{const r=receiptFor(request,apiRoute);r.pipeline.trigger={type:'api'};r.pipeline.trigger_parameters={request_id:request.build_request_id,project_id:request.product_id,source_repository:request.source_repository,source_ref:request.source_ref,source_sha:request.source_sha,build_target:request.target,build_profile:'debug',run_central_build:'true'};return r;};
test('shared API recipe requires exact explicit provider parameters for each product',async()=>{
 const p=policy([forge,clock,apiRoute]);
 for(const request of [apiQ,{...apiQ,product_id:forge.product.id,source_repository:forge.product.repository,source_ref:forge.product.source_ref,source_sha:'f'.repeat(40),build_request_id:'actual-build-002'}]){
  const receipt=apiReceipt(request),ctx=parse(request,p);
  assert.equal((await prepare(p,intentFrom(request),receipt)).product_id,request.product_id);
  const resolve=(run,route,q)=>verifyConfiguredRevision({run,route,request:q,pipeline:receipt.pipeline,projectSlug:receipt.project_slug});
  const data={project:receipt.project,runs:[receipt.run]};
  await assert.rejects(selectConfiguredRun(ctx,now,data,async()=>request.recipe_sha));
  const result=await selectConfiguredRun(ctx,now,data,resolve);assert.equal(result.status,'ready');assert.equal(result.run.api_request_verified,true);
  const diag={project:receipt.project,connection:receipt.connection,run:result.run,data_trust:'untrusted_ci_output',diagnostics_summary:{incomplete:true},workflows:[]};
  const report=buildConfiguredReport(ctx,result.run,diag);assert.equal(report.api_request_verified,true);assert.equal(report.product_binding_kind,'provider_api_parameters');assert.equal(report.requested_build_request_id,request.build_request_id);assert.equal(report.provenance_verified,false);assert.equal(report.source_sha_verified,false);
  assert.throws(()=>buildConfiguredReport(ctx,{...result.run,api_request_verified:false},diag));
 }
});
test('API route blocks absent, mismatched and non-API parameter evidence',async()=>{
 const p=policy([apiRoute]),i=intentFrom(apiQ);
 for(const key of Object.keys(apiReceipt().pipeline.trigger_parameters)){
  const r=apiReceipt();delete r.pipeline.trigger_parameters[key];await assert.rejects(prepare(p,i,r),key);
  const wrong=apiReceipt();wrong.pipeline.trigger_parameters[key]='other';await assert.rejects(prepare(p,i,wrong),key);
 }
 for(const change of [r=>delete r.pipeline.trigger_parameters,r=>r.pipeline.trigger.type='push',r=>delete r.pipeline.trigger,r=>r.pipeline.trigger_parameters.source_path='subtree',r=>r.pipeline.id='123e4567-e89b-42d3-a456-426614174002']){
  const r=apiReceipt();change(r);await assert.rejects(prepare(p,i,r));
 }
 for(const patch of [{build_request_id:undefined},{build_request_id:'../bad'},{product_id:'other-product'},{recipe_sha:'f'.repeat(40)}])assert.throws(()=>parse({...apiQ,...patch},p));
});
test('API policy pins reviewed recipes without conflicting or subtree bindings',()=>{
 const api=apiRoute.api_bindings[0];
 for(const patch of [{api_bindings:[{...api,recipe_sha:shared.recipe_bindings[0].recipe_sha}]},{api_bindings:[{...api,products:[clock.product,clock.product]}]},{api_bindings:[{...api,products:[{...clock.product,source_path:'app'}]}]},{api_bindings:[]},{api_bindings:[{...api,build_profile:'../bad'}]}])assert.throws(()=>policy([{...apiRoute,...patch}]));
 assert.throws(()=>policy([apiRoute,{...forge,branch_prefixes:[],branches:['main']}]));
 assert.throws(()=>parse({...sharedQ,build_request_id:'not-api'},policy([apiRoute])));
});

// The optional host-only one-shot descriptor cannot redefine the installation or its destination.
const oneNow=Date.parse("2026-12-24T17:50:00.000Z");
const oneOldProduct={id:"old-product",repository:"ExampleOrg/Old",source_ref:"work/old"};
const oneOldPin={recipe_sha:"a".repeat(40),source_sha:"b".repeat(40),target:"old-target",product:oneOldProduct};
const oneRoute={id:"central-main",project_id:"central-ci",connection_id:"primary",recipe_repository:"ExampleOrg/Build",targets:["old-target"],mode:"strict",branches:["main"],branch_prefixes:[],recipe_bindings:[oneOldPin]};
const oneOther={id:"other-route",project_id:"other-ci",connection_id:"other",recipe_repository:"ExampleOrg/Other",targets:["check"],mode:"strict",branches:["main"],branch_prefixes:[]};
const oneBase=()=>parseRelayPolicy(JSON.stringify({version:1,destination:{repository:"ExampleOrg/Reports",branch:"reports"},routes:[oneRoute,oneOther]}));
const oneRequest={version:1,request_id:"owner-example-20261224-01",route_id:"central-main",target:"node-check",recipe_sha:"c".repeat(40),recipe_branch:"main",source_sha:"d".repeat(40),product_id:"new-product",source_repository:"ExampleOrg/New",source_ref:"work/new",source_path:"src/project",run_id:"123e4567-e89b-42d3-a456-426614174021",not_before:"2026-12-24T12:00:00.000Z",expires_at:"2026-12-24T18:00:00.000Z"};
const oneGrant={schema_version:2,request_id:oneRequest.request_id,route_id:oneRequest.route_id,run_id:oneRequest.run_id,product_id:oneRequest.product_id,recipe_sha:oneRequest.recipe_sha,source_sha:oneRequest.source_sha,destination_repository:"ExampleOrg/Reports",destination_branch:"reports",bridge_origin:"https://bridge.example.test",expires_at:oneRequest.expires_at,recipient_sha256:"e".repeat(64),recipient_spki:"synthetic"};
const oneScope={version:1,kind:"sealed_private_one_shot",issued_at:"2026-12-24T17:46:00.000Z",publisher:"configured_private_contents",project_id:oneRoute.project_id,connection_id:oneRoute.connection_id,recipe_repository:oneRoute.recipe_repository,inbox_repository:"ExampleOrg/Reports",inbox_branch:"reports",destination_repository:oneGrant.destination_repository,destination_branch:oneGrant.destination_branch,bridge_origin:oneGrant.bridge_origin,recipient_sha256:oneGrant.recipient_sha256,request:oneRequest};
const one=(p=oneBase(),scope=oneScope,r=oneRequest,g=oneGrant,t=oneNow)=>prepareOneShotRelayRequest(JSON.stringify(r),p,g,scope===undefined?undefined:JSON.stringify(scope),t);
test("one-shot admits one host-authorized sealed recipe in memory, without changing any existing route",()=>{
 const p=oneBase(),before=JSON.stringify(p);
 assert.throws(()=>parseRelayRequest(JSON.stringify(oneRequest),p,oneNow));
 const x=one(p);
 assert.equal(x.oneShot,true);assert.equal(x.ctx.request.request_id,oneRequest.request_id);
 assert.equal(x.ctx.route.recipe_bindings.length,2);
 assert.deepEqual(x.ctx.route.recipe_bindings[0],oneOldPin);
 assert.deepEqual(x.ctx.route.recipe_bindings[1],{recipe_sha:oneRequest.recipe_sha,source_sha:oneRequest.source_sha,target:oneRequest.target,product:{id:oneRequest.product_id,repository:oneRequest.source_repository,source_ref:oneRequest.source_ref,source_path:oneRequest.source_path}});
 assert.deepEqual(x.policy.routes[1],p.routes[1]);assert.equal(JSON.stringify(p),before);
 assert.throws(()=>parseRelayRequest(JSON.stringify({...oneRequest,request_id:"different-request-01"}),p,oneNow));
});
test("one-shot does not grant another caller, product, request or destination",()=>{
 for(const patch of [{request_id:"another-request-01"},{source_sha:"f".repeat(40)},{source_repository:"ExampleOrg/Other"},{source_ref:"work/other"},{source_path:"other"},{target:"old-target"},{run_id:"123e4567-e89b-42d3-a456-426614174022"},{product_id:"other-product"},{recipe_sha:"f".repeat(40)},{recipe_branch:"other"},{build_request_id:"evil"}])
   assert.throws(()=>one(oneBase(),oneScope,{...oneRequest,...patch}));
 for(const patch of [{project_id:"other-ci"},{connection_id:"other"},{recipe_repository:"ExampleOrg/Other"},{inbox_repository:"ExampleOrg/Other"},{inbox_branch:"another"},{destination_branch:"another"},{destination_repository:"ExampleOrg/Other"},{publisher:"different-publisher"},{bridge_origin:"https://elsewhere.test"},{recipient_sha256:"f".repeat(64)},{issued_at:"2026-12-24T17:00:00.000Z"}])
   assert.throws(()=>one(oneBase(),{...oneScope,...patch}));
});
test("one-shot must have the exact grant and not run after expiry",()=>{
 for(const patch of [{schema_version:1},{request_id:"another-request-01"},{recipient_sha256:"f".repeat(64)},{route_id:"other-route"},{source_sha:"f".repeat(40)},{expires_at:"2026-12-24T17:59:59.000Z"}])
   assert.throws(()=>one(oneBase(),oneScope,oneRequest,{...oneGrant,...patch}));
 assert.throws(()=>one(oneBase(),oneScope,oneRequest,null));
 assert.throws(()=>one(oneBase(),oneScope,oneRequest,oneGrant,Date.parse(oneRequest.expires_at)));
 assert.throws(()=>one(oneBase(),oneScope,oneRequest,oneGrant,Date.parse("2026-12-24T17:45:59.000Z")));
 assert.throws(()=>one(oneBase(),{...oneScope,unexpected:true}));
});
test("one-shot preserves independent authorized requests and default behavior",()=>{
 const p=oneBase(),r={...oneRequest,request_id:"prior-request-001",target:oneOldPin.target,recipe_sha:oneOldPin.recipe_sha,source_sha:oneOldPin.source_sha,product_id:oneOldProduct.id,source_repository:oneOldProduct.repository,source_ref:oneOldProduct.source_ref};delete r.source_path;
 const x=one(p,oneScope,r);
 assert.equal(x.oneShot,false);assert.equal(x.policy,p);assert.deepEqual(x.ctx,parseRelayRequest(JSON.stringify(r),p,oneNow));
 const z=prepareOneShotRelayRequest(JSON.stringify(r),p,null,undefined,oneNow);assert.equal(z.oneShot,false);assert.deepEqual(z.ctx,x.ctx);
 assert.throws(()=>prepareOneShotRelayRequest(JSON.stringify(oneRequest),p,oneGrant,undefined,oneNow));
});
test("one-shot rejects unavailable, observed and conflicting baseline routes",()=>{
 const p=oneBase();
 assert.throws(()=>one({...p,routes:[p.routes[1]]}));
 assert.throws(()=>one({...p,routes:[{...p.routes[0],mode:"observed"},p.routes[1]]}));
 assert.throws(()=>one({...p,routes:[{...p.routes[0],recipe_bindings:[...p.routes[0].recipe_bindings,{...oneOldPin,recipe_sha:oneRequest.recipe_sha}]},p.routes[1]]}));
 assert.throws(()=>one({...p,routes:[{...p.routes[0],api_bindings:[{recipe_sha:oneRequest.recipe_sha,target:"old-target",build_profile:"debug",products:[oneOldProduct]}]},p.routes[1]]}));
 const ok=one(p).policy,again=one(ok);
 assert.equal(again.ctx.route.recipe_bindings.length,2);
});
