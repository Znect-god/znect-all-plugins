import test from "node:test";
import assert from "node:assert/strict";
let sut;
try { sut = await import("../deploy/owner/prepare-native-upload.mjs"); } catch (e) { if (e.code !== "ERR_MODULE_NOT_FOUND") throw e; }
const need = (name) => { assert.equal(typeof sut?.[name], "function", "missing native owner guard " + name); return sut[name]; };
const BASE="70e4c4b3db41f13d86dc21153f44f39dd36cb03f", OLD="3d98a90b-62a1-4b0d-9255-57afd6b22391", OLD_SOURCE="1639385177bab7f007c345d800d55148b468f387";
const changes=["scripts/configured-relay.mjs","src/configured-relay.ts","scripts/configured-relay.d.mts","test/configured-relay-product.node.mjs","test/sealed-relay-v2.node.mjs","documentation/IMPLEMENTATION_ROADMAP.md","deploy/owner/prepare-native-upload.mjs","test/native-owner-upload-plan.node.mjs"];
const context={ci:"1",branch:"ci-bridge-2.0",head:"a".repeat(40),buildSha:"a".repeat(40),expectedHead:"a".repeat(40),tree:"b".repeat(40),expectedTree:"b".repeat(40),parent:BASE,baseIsAncestor:true,trackedClean:true,changedPaths:changes};
const bindings=[
 {name:"EVENT_STORE",type:"durable_object_namespace",className:"BuildEventStore",namespaceId:"25b71bc4e4a94fc7b503b8a396821a0e"},
 {name:"MCP_RATE_LIMITER",type:"ratelimit",namespaceId:"2026111101",limit:60,period:60},
 ...["CIRCLECI_TOKEN","MCP_ACCESS_TOKEN","WEB_ACCESS_TOKEN","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_PRIVATE_RELAY_PILOT","ZNECT_PROJECT_REGISTRY","ZNECT_RELAY_POLICY"].map(name=>({name,type:"secret_text"})),
 ...["ZNECT_OWNER_FULL_LOG_EXPORTS","ZNECT_RELAY_SEALED_GRANT"].map(name=>({name,type:"plain_text"})),
];
const receipt={sourceSha:context.head,sourceTree:context.tree,reviewedBase:BASE,priorEngineeringRun:51620805946,moduleSha256:"b".repeat(64),moduleBytes:2_544_077,moduleName:"native-owner-worker.js",fullCheckPassed:true,guardCheckPassed:true};
const now=1_798_130_000_000;
const proof={worker:"znect-ci-bridge",currentVersion:OLD,latestVersion:OLD,currentSource:OLD_SOURCE,allocation:[{version_id:OLD,percentage:100}],compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],bindings,versionUrls:"protected",runtimeReviewed:true,reviewTime:now,requestId:"native-owner-one-shot-20261224-01",candidateHead:context.head,candidateTree:context.tree,controllerEngineeringVerified:true,reviewedModuleSha256:receipt.moduleSha256,reviewedModuleBytes:receipt.moduleBytes};
test("guard restricts Builds to one exact reviewed parent, commit, full tree and all eight paths",()=>{const f=need("checkBuildContext");assert.equal(f(context),context.head);for(const wrong of [{branch:"main"},{ci:"0"},{buildSha:"c".repeat(40)},{expectedHead:"c".repeat(40)},{expectedTree:"c".repeat(40)},{tree:"c".repeat(40)},{parent:"c".repeat(40)},{baseIsAncestor:false},{trackedClean:false},{changedPaths:[...changes,"src/index.ts"]},{changedPaths:[...changes.slice(0,7)]},{changedPaths:[...changes,changes[0]]}])assert.throws(()=>f({...context,...wrong}));});
test("native config uses named entry, existing DO/limiter and no routes, migrations or credentials",()=>{const c=need("makeBuildConfig")();assert.equal(c.name,"znect-ci-bridge");assert.equal(c.main,"../src/native-owner-worker.ts");assert.equal(c.keep_vars,true);assert.deepEqual(c.durable_objects.bindings,[{name:"EVENT_STORE",class_name:"BuildEventStore"}]);assert.deepEqual(c.ratelimits,[{name:"MCP_RATE_LIMITER",namespace_id:"2026111101",simple:{limit:60,period:60}}]);for(const k of ["migrations","exports","vars","secrets","triggers","routes","workers_dev","preview_urls","services"])assert.equal(Object.hasOwn(c,k),false);});
test("receipts bind the reviewed candidate commit/tree and one genuine native module",()=>{const f=need("bundleReceipt"), m=Buffer.alloc(100_001,65), got=f([{name:"native-owner-worker.js",bytes:m}],context);assert.equal(got.sourceSha,context.head);assert.equal(got.sourceTree,context.tree);assert.equal(got.reviewedBase,BASE);assert.equal(got.priorEngineeringRun,51620805946);assert.equal(Object.hasOwn(got,"fullCheckPassed"),false);assert.equal(got.moduleBytes,m.length);assert.match(got.moduleSha256,/^[a-f0-9]{64}$/);assert.throws(()=>f([],context));assert.throws(()=>f([{name:"index.js",bytes:Buffer.alloc(10)}],context));assert.throws(()=>f([{name:"native-owner-worker.js",bytes:m},{name:"extra.js",bytes:m}],context));assert.throws(()=>f([{name:"../native-owner-worker.js",bytes:m}],context));assert.throws(()=>f([{name:"index.js",bytes:m}],{...context,expectedTree:"f".repeat(40)}));});
test("upload plan requires exact old version 100%, complete preserved inventory, current protected URL and reviewed module",()=>{const f=need("reviewUploadPlan"), p=f(proof,receipt,context,now);assert.equal(p.operation,"versions upload");assert.equal(p.trafficChanged,false);assert.equal(p.expectedBaseline,OLD);assert.equal(p.moduleSha256,receipt.moduleSha256);assert.equal(p.sourceSha,context.head);assert.equal(p.sourceTree,context.tree);assert.equal(p.executionAuthorized,false);for(const wrong of [{currentVersion:"f".repeat(36)},{latestVersion:"f".repeat(36)},{currentSource:"f".repeat(40)},{allocation:[{version_id:OLD,percentage:99}]},{versionUrls:"public"},{runtimeReviewed:false},{reviewTime:now-600001},{reviewedModuleSha256:"e".repeat(64)},{reviewedModuleBytes:1},{controllerEngineeringVerified:false},{candidateHead:"b".repeat(40)},{candidateTree:"f".repeat(40)},{bindings:bindings.slice(1)},{bindings:[...bindings,{name:"SETUP_STORE",type:"durable_object_namespace"}]},{bindings:bindings.map(x=>x.name==="EVENT_STORE"?{...x,namespaceId:"f".repeat(32)}:x)},{bindings:bindings.map(x=>x.name==="CIRCLECI_TOKEN"?{...x,value:"fixture-never-consume"}:x)}])assert.throws(()=>f({...proof,...wrong},receipt,context,now));for(const bad of [{fullCheckPassed:false},{guardCheckPassed:false},{sourceTree:"f".repeat(40)}])assert.throws(()=>f(proof,{...receipt,...bad},context,now));});
test("reviewed plans cannot activate, modify production config or run upload",()=>{const p=need("reviewUploadPlan")(proof,receipt,context,now);assert.ok(p.args.includes("--no-bundle"));assert.ok(p.args.includes("--keep-vars"));assert.ok(p.args.includes("--experimental-auto-create=false"));assert.deepEqual(p.args.slice(0,2),["versions","upload"]);assert.ok(!p.args.includes("deploy"));assert.equal(p.requiresSeparateOperatorActivation,true);assert.equal(p.executionAuthorized,false);});


const buildEnv={WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:context.head,ZNECT_NATIVE_OWNER_EXPECTED_HEAD:context.head,ZNECT_NATIVE_OWNER_EXPECTED_TREE:context.tree};
const root="/checkout/plugins/znect-ci-bridge";
function gitFixture({shallow=false,missing=false,badHead=false,badParent=false,badTree=false,outside=false,dirty=false,fetchFails=false,rewrite=false}={}){
 const calls=[];let fetched=false;
 const run=(cwd,args,timeout)=>{calls.push({cwd,args,timeout});const ok=stdout=>({status:0,stdout});
  if(args[0]==="rev-parse"&&args[1]==="--show-toplevel")return ok("/checkout");
  if(args[0]==="rev-parse"&&args[1]==="--verify")return ok(args[2]==="HEAD"?(badHead?"f".repeat(40):context.head):(badTree?"f".repeat(40):context.tree));
  if(args[0]==="cat-file"&&args[1]==="-p")return ok("tree "+context.tree+"\nparent "+(badParent?"f".repeat(40):BASE)+"\nauthor Fixture <fixture@example.invalid> 1 +0000\n\nfixture");
  if(args[0]==="rev-parse"&&args[1]==="--is-shallow-repository")return ok(shallow?"true":"false");
  if(args[0]==="cat-file"&&args[1]==="-e")return {status:missing&&!fetched?128:0,stdout:""};
  if(args[0]==="merge-base")return {status:missing&&!fetched?1:0,stdout:""};
  if(args[0]==="config")return {status:rewrite?0:1,stdout:""};
  if(args.includes("fetch")){if(fetchFails)return {status:128,stdout:""};fetched=true;return ok("");}
  if(args[0]==="diff")return ok([...changes.map(x=>"M\0plugins/znect-ci-bridge/"+x+"\0"),...(outside?["M\0README.md\0"]:[])].join(""));
  if(args[0]==="status")return ok(dirty?" M plugins/znect-ci-bridge/package.json":"");
  throw Error("unexpected fixture Git call");
 };
 return {run,calls};
}
test("native checkout verifier does not fetch with a complete reviewed checkout",()=>{const f=need("inspectNativeCheckout"),x=gitFixture(),r=f(root,buildEnv,x.run);assert.equal(r.head,context.head);assert.equal(r.tree,context.tree);assert.equal(r.shallowRecovered,false);assert.deepEqual(r.changedPaths.sort(),[...changes].sort());assert.equal(x.calls.filter(c=>c.args.includes("fetch")).length,0);});
test("native checkout verifier recovers a genuine shallow missing exact parent only once with read-only public fetch",()=>{
 const f=need("inspectNativeCheckout"),x=gitFixture({shallow:true,missing:true}),r=f(root,buildEnv,x.run),calls=x.calls.filter(c=>c.args.includes("fetch"));assert.equal(r.shallowRecovered,true);assert.equal(calls.length,1);const a=calls[0].args;assert.ok(a.includes("https://github.com/Znect-god/znect-all-plugins.git"));assert.ok(a.includes(context.head));assert.ok(a.includes("--depth=2"));assert.ok(a.includes("--no-tags"));assert.ok(a.includes("--no-recurse-submodules"));assert.ok(a.includes("--no-write-fetch-head"));assert.ok(!a.includes("--force"));assert.ok(!a.includes("push"));
});
test("native checkout verifier refuses unknown pins, nonshallow missing base, wrong parent/tree/head, unrelated paths, dirty trees, and failed fetch",()=>{
 const f=need("inspectNativeCheckout");
 for(const bad of [{badHead:true},{badParent:true},{badTree:true},{missing:true},{outside:true},{dirty:true}]){const x=gitFixture(bad);assert.throws(()=>f(root,buildEnv,x.run));assert.equal(x.calls.filter(c=>c.args.includes("fetch")).length,0);}
 const rewritten=gitFixture({shallow:true,missing:true,rewrite:true});assert.throws(()=>f(root,buildEnv,rewritten.run),/native_owner_git_url_rewrite/);assert.equal(rewritten.calls.filter(c=>c.args.includes("fetch")).length,0);
 const denied=gitFixture({shallow:true,missing:true,fetchFails:true});assert.throws(()=>f(root,buildEnv,denied.run),/native_owner_git_shallow_fetch_failed/);assert.equal(denied.calls.filter(c=>c.args.includes("fetch")).length,1);
 const noPins=gitFixture();assert.throws(()=>f(root,{...buildEnv,ZNECT_NATIVE_OWNER_EXPECTED_HEAD:undefined},noPins.run));assert.equal(noPins.calls.length,0);
});
