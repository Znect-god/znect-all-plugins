import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync,unlinkSync,lstatSync,existsSync,realpathSync} from "node:fs";
import {join,relative,sep} from "node:path";
import {spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
let sut;
try { sut = await import("../deploy/owner/prepare-native-upload.mjs"); } catch (e) { if (e.code !== "ERR_MODULE_NOT_FOUND") throw e; }
const need = (name) => { assert.equal(typeof sut?.[name], "function", "missing native owner guard " + name); return sut[name]; };
const BASE="7a3bd680862e1cf37ec99e0d40227d41d3577490", OLD="3d98a90b-62a1-4b0d-9255-57afd6b22391", OLD_SOURCE="1639385177bab7f007c345d800d55148b468f387";
const changes=["documentation/IMPLEMENTATION_ROADMAP.md","deploy/owner/prepare-native-upload.mjs","test/native-owner-upload-plan.node.mjs"];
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
test("guard restricts Builds to one exact reviewed parent, commit, full tree and exactly three diagnostic paths",()=>{const f=need("checkBuildContext");assert.equal(f(context),context.head);for(const wrong of [{branch:"main"},{ci:"0"},{buildSha:"c".repeat(40)},{expectedHead:"c".repeat(40)},{expectedTree:"c".repeat(40)},{tree:"c".repeat(40)},{parent:"c".repeat(40)},{baseIsAncestor:false},{trackedClean:false},{changedPaths:[...changes,"src/index.ts"]},{changedPaths:[...changes.slice(0,-1)]},{changedPaths:[...changes,changes[0]]}])assert.throws(()=>f({...context,...wrong}));});
test("native config uses named entry, existing DO/limiter and no routes, migrations or credentials",()=>{const c=need("makeBuildConfig")();assert.equal(c.name,"znect-ci-bridge");assert.equal(c.main,"../src/native-owner-worker.ts");assert.equal(c.keep_vars,true);assert.deepEqual(c.durable_objects.bindings,[{name:"EVENT_STORE",class_name:"BuildEventStore"}]);assert.deepEqual(c.ratelimits,[{name:"MCP_RATE_LIMITER",namespace_id:"2026111101",simple:{limit:60,period:60}}]);for(const k of ["migrations","exports","vars","secrets","triggers","routes","workers_dev","preview_urls","services"])assert.equal(Object.hasOwn(c,k),false);});
test("receipts bind the reviewed candidate commit/tree and one genuine native module",()=>{const f=need("bundleReceipt"), m=Buffer.alloc(100_001,65), got=f([{name:"native-owner-worker.js",bytes:m}],context);assert.equal(got.sourceSha,context.head);assert.equal(got.sourceTree,context.tree);assert.equal(got.reviewedBase,BASE);assert.equal(got.priorEngineeringRun,51620805946);assert.equal(Object.hasOwn(got,"fullCheckPassed"),false);assert.equal(got.moduleBytes,m.length);assert.match(got.moduleSha256,/^[a-f0-9]{64}$/);assert.throws(()=>f([],context));assert.throws(()=>f([{name:"index.js",bytes:Buffer.alloc(10)}],context));assert.throws(()=>f([{name:"native-owner-worker.js",bytes:m},{name:"extra.js",bytes:m}],context));assert.throws(()=>f([{name:"../native-owner-worker.js",bytes:m}],context));assert.throws(()=>f([{name:"index.js",bytes:m}],{...context,expectedTree:"f".repeat(40)}));});
test("upload plan requires exact old version 100%, complete preserved inventory, current protected URL and reviewed module",()=>{const f=need("reviewUploadPlan"), p=f(proof,receipt,context,now);assert.equal(p.operation,"versions upload");assert.equal(p.trafficChanged,false);assert.equal(p.expectedBaseline,OLD);assert.equal(p.moduleSha256,receipt.moduleSha256);assert.equal(p.sourceSha,context.head);assert.equal(p.sourceTree,context.tree);assert.equal(p.executionAuthorized,false);for(const wrong of [{currentVersion:"f".repeat(36)},{latestVersion:"f".repeat(36)},{currentSource:"f".repeat(40)},{allocation:[{version_id:OLD,percentage:99}]},{versionUrls:"public"},{runtimeReviewed:false},{reviewTime:now-600001},{reviewedModuleSha256:"e".repeat(64)},{reviewedModuleBytes:1},{controllerEngineeringVerified:false},{candidateHead:"b".repeat(40)},{candidateTree:"f".repeat(40)},{bindings:bindings.slice(1)},{bindings:[...bindings,{name:"SETUP_STORE",type:"durable_object_namespace"}]},{bindings:bindings.map(x=>x.name==="EVENT_STORE"?{...x,namespaceId:"f".repeat(32)}:x)},{bindings:bindings.map(x=>x.name==="CIRCLECI_TOKEN"?{...x,value:"fixture-never-consume"}:x)}])assert.throws(()=>f({...proof,...wrong},receipt,context,now));for(const bad of [{fullCheckPassed:false},{guardCheckPassed:false},{sourceTree:"f".repeat(40)}])assert.throws(()=>f(proof,{...receipt,...bad},context,now));});
test("reviewed plans cannot activate, modify production config or run upload",()=>{const p=need("reviewUploadPlan")(proof,receipt,context,now);assert.ok(p.args.includes("--no-bundle"));assert.ok(p.args.includes("--keep-vars"));assert.ok(p.args.includes("--experimental-auto-create=false"));assert.deepEqual(p.args.slice(0,2),["versions","upload"]);assert.ok(!p.args.includes("deploy"));assert.equal(p.requiresSeparateOperatorActivation,true);assert.equal(p.executionAuthorized,false);});


const buildEnv={WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:context.head,ZNECT_NATIVE_OWNER_EXPECTED_HEAD:context.head,ZNECT_NATIVE_OWNER_EXPECTED_TREE:context.tree};
const root="/checkout/plugins/znect-ci-bridge";
function gitFixture({shallow=false,missing=false,badHead=false,badParent=false,badTree=false,outside=false,dirty=false,fetchFails=false,rewrite=false,parent=BASE,parentTree=context.tree,wrongBaseTree=false}={}){
 const calls=[];let fetched=false;
 const run=(cwd,args,timeout)=>{calls.push({cwd,args,timeout});const ok=stdout=>({status:0,stdout});
  if(args[0]==="rev-parse"&&args[1]==="--show-toplevel")return ok("/checkout");
  if(args[0]==="rev-parse"&&args[1]==="--verify")return ok(args[2]===parent+"^{tree}"?(wrongBaseTree?"f".repeat(40):parentTree):args[2]==="HEAD"?(badHead?"f".repeat(40):context.head):(badTree?"f".repeat(40):context.tree));
  if(args[0]==="cat-file"&&args[1]==="-p")return ok("tree "+context.tree+"\nparent "+(badParent?"f".repeat(40):parent)+"\nauthor Fixture <fixture@example.invalid> 1 +0000\n\nfixture");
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

test("child output diagnostic reveals only fixed categories, known public paths, TS numbers and TAP ordinals",()=>{
 const f=need("classifyCheckOutput"),known=new Set(["src/configured-relay.ts","test/native-owner.test.ts"]);
 const cases=[
  ["typecheck","src/configured-relay.ts(123,7): error TS2345: NEVER_SHOW_SECRET\nerror TS2589: NEVER_SHOW_SECRET\n../../private.txt(1,1): error TS1234: NEVER_SHOW_SECRET",{ts:[{file:"src/configured-relay.ts",line:123,column:7,code:2345},{code:2589}],files:[],tap:[],categories:[]}],
  ["test"," FAIL  test/native-owner.test.ts > NEVER_SHOW_SECRET\nAssertionError: expected NEVER_SHOW_SECRET\n FAIL  test/NEVER_SHOW_SECRET.ts > NEVER_SHOW_SECRET",{ts:[],files:["test/native-owner.test.ts"],tap:[],categories:["AssertionError"]}],
  ["test:relay","not ok 18 - NEVER_SHOW_SECRET\n  error: NEVER_SHOW_SECRET\n  code: ERR_TEST_FAILURE\nnot ok 1000000000 - NEVER_SHOW_SECRET",{ts:[],files:[],tap:[18],categories:["ERR_TEST_FAILURE"]}],
  ["test","Error [ERR_MODULE_NOT_FOUND]: NEVER_SHOW_SECRET\nnpm ERR! code EACCES\nNEVER_SHOW_SECRET",{ts:[],files:[],tap:[],categories:["ERR_MODULE_NOT_FOUND","EACCES"]}],
 ];
 for(const [phase,raw,want] of cases){const got=f(raw,phase,known);assert.deepEqual(got,want);assert.ok(!JSON.stringify(got).includes("NEVER_SHOW_SECRET"));}
});
test("four exact engineering phases share one 240-second deadline, stop on first failure, and never leak child data",()=>{
 const f=need("runEngineeringChecks"),known=new Set(["src/configured-relay.ts","test/native-owner.test.ts"]),start=1000;
 let tick=start,calls=[],events=[];
 const emit=(kind,data)=>events.push({kind,data}),now=()=>tick;
 const success=(phase,timeout)=>{calls.push({phase,timeout});tick+=2000;return {status:0,stdout:"NEVER_SHOW_SECRET",stderr:"NEVER_SHOW_SECRET"};};
 assert.equal(f(success,known,emit,now),true);
 assert.deepEqual(calls,[{phase:"typecheck",timeout:240000},{phase:"test",timeout:238000},{phase:"test:relay",timeout:236000},{phase:"test:repair",timeout:234000}]);
 assert.deepEqual(events.map(x=>[x.kind,x.data.phase]),calls.map(x=>["PASS",x.phase]));
 assert.ok(!JSON.stringify(events).includes("NEVER_SHOW_SECRET"));
 tick=start;calls=[];events=[];
 assert.throws(()=>f((phase,timeout)=>{if(phase==="test"){calls.push({phase,timeout});tick+=1000;return {status:1,stdout:"FAIL test/native-owner.test.ts > NEVER_SHOW_SECRET",stderr:"AssertionError: NEVER_SHOW_SECRET"};}return success(phase,timeout);},known,emit,now),/native_owner_full_check_failed/);
 assert.deepEqual(calls,[{phase:"typecheck",timeout:240000},{phase:"test",timeout:238000}]);
 assert.equal(events.at(-1).kind,"FAILED");assert.deepEqual(events.at(-1).data.files,["test/native-owner.test.ts"]);assert.deepEqual(events.at(-1).data.categories,["AssertionError"]);assert.ok(!JSON.stringify(events).includes("NEVER_SHOW_SECRET"));
 tick=start;calls=[];events=[];
 assert.throws(()=>f((phase,timeout)=>{calls.push({phase,timeout});tick+=240000;return {status:0};},known,emit,now),/native_owner_full_check_failed/);
 assert.deepEqual(calls,[{phase:"typecheck",timeout:240000}]);assert.deepEqual(events.at(-1),{kind:"FAILED",data:{phase:"test",error:"ETIMEDOUT"}});
 tick=start;calls=[];events=[];
 assert.throws(()=>f(()=>{throw Error("NEVER_SHOW_SECRET");},known,emit,now),/native_owner_full_check_failed/);
 assert.deepEqual(events,[{kind:"FAILED",data:{phase:"typecheck",error:"PROCESS_ERROR"}}]);
});

// Guarded equivalence to the checked-in package/lock contract rather than
// trusting arbitrary npm lifecycle commands or dropping one of the suites.
test("direct Node plan reproduces all exact pinned package checks and rejects drift",()=>{
 const f=need("pinnedEngineeringPlan");
 const scripts={typecheck:"tsc --noEmit",test:"vitest run","test:relay":"node --test test/private-report-relay.node.mjs test/private-pilot-scheduler.node.mjs test/configured-relay.node.mjs test/relay-product-identity.node.mjs test/configured-relay-product.node.mjs test/sealed-relay.node.mjs test/sealed-relay-v2.node.mjs test/run-report-client.node.mjs","test:repair":"node --test test/repair-contribution.node.mjs",check:"npm run typecheck && npm run test && npm run test:relay && npm run test:repair"};
 const manifest={scripts},lock={packages:{"node_modules/typescript":{version:"5.9.3",bin:{tsc:"bin/tsc"}},"node_modules/vitest":{version:"5.1.0",bin:{vitest:"vitest.mjs"}}}};
 const plan=f(manifest,lock);
 assert.deepEqual(plan,{typecheck:["node_modules/typescript/bin/tsc","--noEmit"],test:["node_modules/vitest/vitest.mjs","run"],"test:relay":scripts["test:relay"].split(" ").slice(1),"test:repair":scripts["test:repair"].split(" ").slice(1)});
 assert.deepEqual(plan["test:relay"].slice(1),["test/private-report-relay.node.mjs","test/private-pilot-scheduler.node.mjs","test/configured-relay.node.mjs","test/relay-product-identity.node.mjs","test/configured-relay-product.node.mjs","test/sealed-relay.node.mjs","test/sealed-relay-v2.node.mjs","test/run-report-client.node.mjs"]);
 for(const wrong of [{check:"npm run typecheck"},{typecheck:"tsc"},{test:"vitest"},{precheck:"node ./other.mjs"},{"posttest:relay":"node ./other.mjs"},{"test:relay":"node --test test/sealed-relay-v2.node.mjs"},{"test:repair":"true"}])assert.throws(()=>f({scripts:{...scripts,...wrong}},lock),/native_owner_engineering_scripts_drift/);
 for(const wrong of [{version:"5.9.2"},{bin:{tsc:"other"}}])assert.throws(()=>f(manifest,{packages:{...lock.packages,"node_modules/typescript":{...lock.packages["node_modules/typescript"],...wrong}}}),/native_owner_engineering_bin_drift/);
 assert.throws(()=>f(manifest,{packages:{...lock.packages,"node_modules/vitest":{version:"5.1.0",bin:{vitest:"other"}}}}),/native_owner_engineering_bin_drift/);
});
test("direct compiler diagnostic accepts canonical pretty TS coordinates without printing ANSI or diagnostic text",()=>{
 const f=need("classifyCheckOutput"),raw="\x1b[96msrc/configured-relay.ts\x1b[0m:\x1b[93m123\x1b[0m:\x1b[93m7\x1b[0m - \x1b[91merror\x1b[0m TS2345: NEVER_SHOW_SECRET";
 const got=f(raw,"typecheck",new Set(["src/configured-relay.ts"]));
 assert.deepEqual(got.ts,[{file:"src/configured-relay.ts",line:123,column:7,code:2345}]);assert.ok(!JSON.stringify(got).includes("NEVER_SHOW_SECRET"));
});

test("pinned installed bin accepts lock-normalized and upstream leading-dot spellings only and exact regular entry",()=>{
 const f=need("verifyInstalledEngineeringBin"),root=mkdtempSync(join(tmpdir(),"native-owner-bin-fixture-"));
 try{
  const variants=[{name:"typescript",version:"5.9.3",key:"tsc",bin:"bin/tsc"},{name:"vitest",version:"5.1.0",key:"vitest",bin:"vitest.mjs"}];
  for(const p of variants){
   const pkg=join(root,"node_modules",p.name),entry=join(pkg,p.bin),manifest=join(pkg,"package.json");
   mkdirSync(pkg,{recursive:true});if(p.name==="typescript")mkdirSync(join(pkg,"bin"));
   writeFileSync(entry,"// fixture regular file\n");
   const metadata={name:p.name,version:p.version,bin:{[p.key]:"./"+p.bin}};
   writeFileSync(manifest,JSON.stringify(metadata));
   assert.equal(f(root,p.name,metadata),true);
   assert.equal(f(root,p.name,{...metadata,bin:{[p.key]:p.bin}}),true);
   for(const bad of ["././"+p.bin,"../"+p.bin,p.bin+" ","/"+p.bin,p.bin.replace("/","\\"),"other"]){if(bad===p.bin)continue;assert.throws(()=>f(root,p.name,{...metadata,bin:{[p.key]:bad}}),/metadata_literal/);}
   for(const bad of [null,7,{},[]])assert.throws(()=>f(root,p.name,{...metadata,bin:{[p.key]:bad}}),/metadata_shape/);
   assert.throws(()=>f(root,p.name,{...metadata,version:"wrong"}),/package_pin/);
   const other=join(root,p.name+"-other");writeFileSync(other,"// separate file\n");
   unlinkSync(entry);symlinkSync(other,entry);assert.throws(()=>f(root,p.name,metadata),/entry_path/);
   unlinkSync(entry);writeFileSync(entry,"// restored fixture\n");
   unlinkSync(manifest);symlinkSync(other,manifest);assert.throws(()=>f(root,p.name,metadata),/manifest_path/);
   unlinkSync(manifest);writeFileSync(manifest,JSON.stringify(metadata));
   assert.equal(f(root,p.name,metadata),true);
  }
  assert.throws(()=>f(root,"other",{}),/unknown_package/);
  const pkg=join(root,"node_modules","vitest"),alias=join(root,"aliased-vitest");mkdirSync(alias);writeFileSync(join(alias,"package.json"),"{}");writeFileSync(join(alias,"vitest.mjs"),"// separate fixture\n");
  rmSync(pkg,{recursive:true});symlinkSync(alias,pkg,"dir");assert.throws(()=>f(root,"vitest",{name:"vitest",version:"5.1.0",bin:{vitest:"./vitest.mjs"}}),/package_path/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test("native check scratch isolates actual child tmpdir from source staging and cleans it on success or failure",()=>{
 const f=need("withNativeCheckScratch"),fixture=mkdtempSync(join(realpathSync(tmpdir()),"native-owner-temp-fixture-"));
 try{
  const repo=join(fixture,"repo"),pkg=join(repo,"plugins","znect-ci-bridge"),outside=join(fixture,"outside"),inside=join(pkg,"internal-stage");
  mkdirSync(inside,{recursive:true});mkdirSync(outside);
  const oldDestination=join(inside,"znect-product-fixture","product"),oldRelative=relative(pkg,oldDestination);
  assert.ok(oldRelative!==""&&!oldRelative.startsWith(".."+sep)&&oldRelative!=="..","old internal TMPDIR violates stage-product outside-source guard");
  assert.throws(()=>f(repo,inside,()=>assert.fail("nested source accepted")),/native_owner_scratch_inside_source/);
  const alias=join(fixture,"inside-alias");symlinkSync(inside,alias,"dir");assert.throws(()=>f(repo,alias,()=>assert.fail("nested alias accepted")),/native_owner_scratch_inside_source/);
  const externalAlias=join(fixture,"external-alias");symlinkSync(outside,externalAlias,"dir");assert.throws(()=>f(repo,externalAlias,()=>assert.fail("external alias accepted")),/native_owner_scratch_base_alias/);
  let scratch;
  const got=f(repo,outside,path=>{
   scratch=path;const st=lstatSync(path);assert.equal(st.uid,process.getuid());assert.equal(st.mode&0o077,0);assert.equal(realpathSync(path),path);assert.ok(!st.isSymbolicLink());
   const child=spawnSync(process.execPath,["-e","const fs=require('node:fs'),path=require('node:path'),os=require('node:os');const d=fs.mkdtempSync(path.join(os.tmpdir(),'znect-product-'));process.stdout.write(JSON.stringify({tmp:os.tmpdir(),dest:path.join(d,'product')}));"],{env:{PATH:process.env.PATH||"/usr/bin:/bin",TMPDIR:path},encoding:"utf8"});
   assert.equal(child.status,0);const {tmp,dest}=JSON.parse(child.stdout);assert.equal(tmp,path);
   const rel=relative(pkg,dest);assert.ok(rel===".."||rel.startsWith(".."+sep),"actual child staging destination must be outside source");
   return "fixture_pass";
  });
  assert.equal(got,"fixture_pass");assert.equal(existsSync(scratch),false,"scratch cleaned after successful callback");
  assert.throws(()=>f(repo,outside,path=>{scratch=path;writeFileSync(join(path,"fixture"),"temporary");throw Error("fixture_failure");}),/fixture_failure/);
  assert.equal(existsSync(scratch),false,"scratch cleaned on callback failure");
  const other=join(fixture,"other");mkdirSync(other);writeFileSync(join(other,"keep"),"keep");
  assert.throws(()=>f(repo,outside,path=>{scratch=path;rmSync(path,{recursive:true});symlinkSync(other,path,"dir");}),/native_owner_scratch_cleanup_identity/);
  assert.equal(existsSync(join(other,"keep")),true,"cleanup never follows a replaced directory alias");
 }finally{rmSync(fixture,{recursive:true,force:true});}
});

const inactiveAccount="a".repeat(32),inactiveDeployment="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",inactiveBuild="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",inactiveVersion="cccccccc-cccc-4ccc-8ccc-cccccccccccc",historicVersion="dddddddd-dddd-4ddd-8ddd-dddddddddddd",otherVersion="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const inactiveNow=1798130000000,reviewedAt=new Date(inactiveNow-1000).toISOString(),expiresAt=new Date(inactiveNow+300000).toISOString();
const deployedVisibleSecond="2026-12-24T17:53:49Z",deployedProviderTime="2026-12-24T17:53:49.123456Z";
const inactiveConfig="/checkout/.native-owner-stage-fixture/verified-upload/wrangler.native-owner-upload.json";
const inactiveValues={accountId:inactiveAccount,deploymentId:inactiveDeployment,reviewedAt,expiresAt,retryPolicy:"accept_locked_wrangler_builtin_retries",candidateHead:context.head,candidateTree:context.tree};
function inactiveEnvironment(overrides={}){
 const digest=need("nativeInactiveReviewDigest")(inactiveValues);
 return {...buildEnv,WORKERS_CI_BUILD_UUID:inactiveBuild,ZNECT_NATIVE_UPLOAD_REQUEST_ID:"native-owner-inactive-20261224-01",ZNECT_NATIVE_UPLOAD_CONFIRMATION:"inactive_only",
  ZNECT_NATIVE_UPLOAD_REVIEW_DIGEST:digest,ZNECT_NATIVE_UPLOAD_ACCOUNT_ID:inactiveAccount,ZNECT_NATIVE_UPLOAD_DEPLOYMENT_ID:inactiveDeployment,ZNECT_NATIVE_UPLOAD_REVIEWED_AT:reviewedAt,ZNECT_NATIVE_UPLOAD_EXPIRES_AT:expiresAt,ZNECT_NATIVE_UPLOAD_PROVIDER_RETRY_POLICY:inactiveValues.retryPolicy,...overrides};
}
function inactiveApproval(){return need("readNativeInactiveApproval")(inactiveEnvironment(),context,inactiveNow);}
function inactiveTimeApproval(){const values={...inactiveValues,deploymentId:undefined,deploymentSeenAt:deployedVisibleSecond};return need("readNativeInactiveApproval")(inactiveEnvironment({ZNECT_NATIVE_UPLOAD_DEPLOYMENT_ID:undefined,ZNECT_NATIVE_UPLOAD_DEPLOYED_AT:deployedVisibleSecond,ZNECT_NATIVE_UPLOAD_REVIEW_DIGEST:need("nativeInactiveReviewDigest")(values)}),context,inactiveNow);}
function acceptedModuleReceipt(){const p=sut.NATIVE_ACCEPTED_RECEIPT;return {sourceSha:context.head,sourceTree:context.tree,reviewedBase:BASE,moduleName:p.moduleName,moduleBytes:p.moduleBytes,moduleSha256:p.moduleSha256};}
test("inactive authorization binds exact accepted source, whole controller tree, short browser review, explicit provider retry choice and one build",()=>{
 const f=need("readNativeInactiveApproval"),a=inactiveApproval(),w=need("nativeInactiveReviewWitness")(inactiveValues);
 assert.equal(a.buildUuid,inactiveBuild);assert.equal(w.activeVersion,OLD);assert.equal(w.latestVersion,OLD);assert.equal(w.activeDeployment,inactiveDeployment);
 assert.equal(w.acceptedReceipt.sourceSha,BASE);assert.equal(w.acceptedReceipt.sourceTree,"4f53256b120d54b9661da2934eb1d36967fa2be1");
 assert.equal(w.acceptedReceipt.buildId,"2e264296-02f9-493d-9178-2f65614c7734");assert.equal(w.operation,"inactive_version_upload_only");assert.equal(w.versionUrls,"disabled");
 assert.deepEqual(w.allocation,[{version_id:OLD,percentage:100}]);assert.deepEqual(w.bindings,[...bindings].sort((a,b)=>a.name.localeCompare(b.name)));
 for(const bad of [{ZNECT_NATIVE_UPLOAD_PROVIDER_RETRY_POLICY:undefined},{ZNECT_NATIVE_UPLOAD_PROVIDER_RETRY_POLICY:"strict_single_post"},{ZNECT_NATIVE_UPLOAD_CONFIRMATION:"deploy"},{ZNECT_NATIVE_UPLOAD_REQUEST_ID:"other"},{ZNECT_NATIVE_UPLOAD_REVIEW_DIGEST:"f".repeat(64)},{WORKERS_CI_BUILD_UUID:"not-a-build"},{WORKERS_CI_COMMIT_SHA:"f".repeat(40)},{ZNECT_NATIVE_OWNER_EXPECTED_TREE:"f".repeat(40)},{ZNECT_NATIVE_UPLOAD_ACCOUNT_ID:"f".repeat(32)},{ZNECT_NATIVE_UPLOAD_DEPLOYMENT_ID:otherVersion},{ZNECT_NATIVE_UPLOAD_EXPIRES_AT:new Date(inactiveNow+3600000).toISOString()}])assert.throws(()=>f(inactiveEnvironment(bad),context,inactiveNow));
 assert.throws(()=>f(inactiveEnvironment(),context,inactiveNow+300000),/review_expired/);
 assert.throws(()=>f(inactiveEnvironment(),{...context,parent:"f".repeat(40)},inactiveNow));
 assert.throws(()=>need("nativeInactiveReviewWitness")({...inactiveValues,expiresAt:new Date(inactiveNow+3600000).toISOString()}),/review_window/);
});
test("inactive upload exact accepted module and generated config; only provider-managed build auth crosses process boundary",()=>{
 const f=need("requireAcceptedNativeArtifact"),r=acceptedModuleReceipt(),a=inactiveApproval();
 assert.equal(f(r,context).moduleSha256,"e8aac83eca37092af90a848fab60c341cf50b2fa1c08f07c16984e5d2fae34ae");
 assert.equal(f(r,context).moduleBytes,2588220);
 for(const bad of [{moduleSha256:"f".repeat(64)},{moduleBytes:2588221},{moduleName:"index.js"},{sourceSha:"f".repeat(40)},{sourceTree:"f".repeat(40)},{reviewedBase:"f".repeat(40)}])assert.throws(()=>f({...r,...bad},context),/module_mismatch/);
 const cfg=need("makeInactiveUploadConfig")();assert.equal(cfg.name,"znect-ci-bridge");assert.equal(cfg.main,"bundle/native-owner-worker.js");assert.equal(cfg.no_bundle,true);assert.equal(cfg.keep_vars,true);
 assert.deepEqual(cfg.durable_objects.bindings,[{name:"EVENT_STORE",class_name:"BuildEventStore"}]);assert.deepEqual(cfg.ratelimits,[{name:"MCP_RATE_LIMITER",namespace_id:"2026111101",simple:{limit:60,period:60}}]);
 for(const k of ["migrations","exports","vars","secrets","routes","workers_dev","preview_urls","triggers","services","assets","containers"])assert.equal(Object.hasOwn(cfg,k),false);
 const auth=need("nativeUploadChildEnv"),offline={PATH:"/usr/bin",HOME:"/private-fixture",XDG_CONFIG_HOME:"/private-fixture",TMPDIR:"/private-fixture",LANG:"C.UTF-8",OTHER_SECRET:"NEVER_SHOW_SECRET"},parent={CLOUDFLARE_API_TOKEN:"fixture-managed-token",CLOUDFLARE_ACCOUNT_ID:inactiveAccount,WRANGLER_CI_OVERRIDE_NAME:"znect-ci-bridge",CIRCLECI_TOKEN:"NEVER_SHOW_SECRET",ZNECT_RELAY_POLICY:"NEVER_SHOW_SECRET",GITHUB_TOKEN:"NEVER_SHOW_SECRET",OTHER_SECRET:"NEVER_SHOW_SECRET"};
 const e=auth(offline,parent,a);assert.equal(e.CLOUDFLARE_API_TOKEN,"fixture-managed-token");assert.equal(e.CLOUDFLARE_ACCOUNT_ID,inactiveAccount);assert.equal(e.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV,"false");assert.equal(e.WRANGLER_CI_OVERRIDE_NAME,"znect-ci-bridge");assert.ok(!JSON.stringify(e).includes("NEVER_SHOW_SECRET"));
 assert.throws(()=>auth(offline,{...parent,CLOUDFLARE_API_TOKEN:undefined},a),/build_auth_unavailable/);
 assert.throws(()=>auth(offline,{...parent,CLOUDFLARE_ACCOUNT_ID:"b".repeat(32)},a),/build_auth_unavailable/);
 assert.throws(()=>auth(offline,{...parent,WRANGLER_CI_OVERRIDE_NAME:"different-worker"},a),/worker_override/);
});
function fixtureVersion(id,wrong){
 const rows=bindings.map(b=>b.type==="durable_object_namespace"?{name:b.name,type:b.type,class_name:b.className,namespace_id:b.namespaceId,script_name:"znect-ci-bridge",environment:"production"}:b.type==="ratelimit"?{name:b.name,type:b.type,namespace_id:b.namespaceId,simple:{limit:b.limit,period:b.period}}:{name:b.name,type:b.type,text:"NEVER_SHOW_SECRET"});
 if(wrong==="namespace")rows.find(b=>b.name==="EVENT_STORE").namespace_id="f".repeat(32);
 if(wrong==="missing_secret")rows.splice(rows.findIndex(b=>b.name==="CIRCLECI_TOKEN"),1);
 if(wrong==="limiter")rows.find(b=>b.name==="MCP_RATE_LIMITER").simple.limit=61;
 if(wrong==="foreign_script")rows.find(b=>b.name==="EVENT_STORE").script_name="different";
 return {id,resources:{bindings:rows,script:{etag:id===OLD?"old-etag":"new-etag",handlers:["scheduled","fetch"]},script_runtime:{compatibility_date:wrong==="compat"?"2026-01-01":"2026-11-11",compatibility_flags:["nodejs_compat"],usage_model:"standard",limits:{cpu_ms:30000}}}};
}
function nativeInactiveFixture({beforeDrift=false,latestDrift=false,priorRequest=false,wrongBefore=null,wrongAfter=null,postDrift=false,ambiguous=false,missingNew=false,duplicate=false,preview=false,timestamp=false,createdDrift=false,ambiguousSecond=false,listDrift=false,postDeploymentDrift=false}={}){
 let uploads=0;const calls=[],events=[],a=timestamp?inactiveTimeApproval():inactiveApproval(),msg="native-owner-inactive-20261224-01 controller="+context.head+" build="+inactiveBuild;
 const ok=body=>({status:0,stdout:JSON.stringify(body),stderr:"NEVER_SHOW_SECRET"});
 const row=(id,second,tag,message)=>({id,metadata:{created_on:"2026-12-24T18:00:"+String(second).padStart(2,"0")+".000Z",author_email:"NEVER_SHOW_SECRET"},annotations:{"workers/tag":tag,"workers/message":message}});
 const run=(args,write)=>{
  calls.push({args,write});const [family,command]=args;
  if(family==="deployments"&&command==="status"){
   assert.equal(write,false);
   return ok({id:uploads&&postDeploymentDrift?otherVersion:inactiveDeployment,created_on:createdDrift?"2026-12-24T17:53:50.001Z":deployedProviderTime,strategy:"percentage",versions:[{version_id:beforeDrift||(uploads&&postDrift)?otherVersion:OLD,percentage:100}],author_email:"NEVER_SHOW_SECRET"});
  }
  if(family==="deployments"&&command==="list"){
   assert.equal(write,false);const make=(id,created_on)=>({id,created_on,strategy:"percentage",versions:[{version_id:OLD,percentage:100}],author_email:"NEVER_SHOW_SECRET"});
   const rows=[make(historicVersion,"2026-12-24T17:53:48.000Z")];if(ambiguousSecond)rows.push(make(otherVersion,"2026-12-24T17:53:49.100Z"));
   rows.push(make(listDrift?otherVersion:inactiveDeployment,deployedProviderTime));return ok(rows);
  }
  if(family==="versions"&&command==="list"){
   assert.equal(write,false);const rows=[row(historicVersion,1,null,priorRequest?"native-owner-inactive-20261224-01 existing":null),row(OLD,2)];
   if(latestDrift&&!uploads)rows.push(row(otherVersion,3));
   if(uploads&&!missingNew){rows.push(row(inactiveVersion,4,BASE,msg));if(duplicate)rows.push(row(otherVersion,5,BASE,msg));}
   return ok(rows);
  }
  if(family==="versions"&&command==="view"){
   assert.equal(write,false);return ok(fixtureVersion(args[2],args[2]===OLD?wrongBefore:wrongAfter));
  }
  if(family==="versions"&&command==="upload"){
   assert.equal(write,true);uploads++;
   return {status:ambiguous?1:0,stdout:ambiguous?"NEVER_SHOW_SECRET":"Worker Version ID: "+inactiveVersion+(preview?"\nVersion Preview URL: NEVER_SHOW_SECRET":""),stderr:"NEVER_SHOW_SECRET"};
  }
  assert.fail("unexpected native command");
 };
 const emit=(kind,data)=>events.push({kind,data});
 return {run,emit,calls,events,approval:a,uploads:()=>uploads};
}
function executeInactiveFixture(x,extra={}){return need("runNativeInactiveUpload")({ctx:context,approval:x.approval,receipt:acceptedModuleReceipt(),config:inactiveConfig,verifyArtifact:()=>true,run:x.run,emit:x.emit,now:()=>inactiveNow,...extra});}
test("one guarded upload invocation uses exact inactive native arguments, leaves allocation, verifies structural metadata and never exposes values",()=>{
 const x=nativeInactiveFixture(),r=executeInactiveFixture(x);
 assert.equal(x.uploads(),1);assert.equal(r.versionId,inactiveVersion);assert.equal(r.previousVersion,OLD);assert.equal(r.sourceSha,BASE);assert.equal(r.uploadInvocations,1);assert.equal(r.newDeployableVersionsObserved,1);
 assert.equal(r.bindingMetadataMatch,true);assert.equal(r.trafficChanged,false);assert.equal(r.activationAuthorized,false);assert.equal(r.serverModuleDigestVerified,false);assert.equal(r.browserPostflightRequired,true);
 const writes=x.calls.filter(c=>c.write);assert.equal(writes.length,1);assert.deepEqual(writes[0].args,["versions","upload","--config",inactiveConfig,"--no-bundle","--keep-vars","--experimental-auto-create=false","--tag",BASE,"--message","native-owner-inactive-20261224-01 controller="+context.head+" build="+inactiveBuild]);
 assert.ok(x.calls.every(c=>!c.args.includes("deploy")&&!c.args.includes("delete")&&!c.args.includes("--secrets-file")&&!c.args.includes("--preview-alias")));
 assert.ok(!JSON.stringify(x.events).includes("NEVER_SHOW_SECRET"));
});
test("stale authorization, artifact, active/latest/replayed version, or binding drift stop before any upload",()=>{
 for(const bad of [{beforeDrift:true},{latestDrift:true},{priorRequest:true},{wrongBefore:"namespace"},{wrongBefore:"foreign_script"},{wrongBefore:"missing_secret"},{wrongBefore:"limiter"},{wrongBefore:"compat"}]){
  const x=nativeInactiveFixture(bad);assert.throws(()=>executeInactiveFixture(x));assert.equal(x.uploads(),0);
 }
 const x=nativeInactiveFixture();assert.throws(()=>executeInactiveFixture(x,{receipt:{...acceptedModuleReceipt(),moduleSha256:"f".repeat(64)}}),/module_mismatch/);assert.equal(x.calls.length,0);
 const y=nativeInactiveFixture();assert.throws(()=>executeInactiveFixture(y,{verifyArtifact:()=>false}),/module_mismatch/);assert.equal(y.uploads(),0);
 const z=nativeInactiveFixture();let n=0;assert.throws(()=>executeInactiveFixture(z,{now:()=>n++?inactiveNow+300000:inactiveNow}),/review_expired/);assert.equal(z.uploads(),0);
});
test("ambiguous response, unexpected URL, duplicate version, missing version or postflight drift never trigger another upload or activation",()=>{
 for(const bad of [{ambiguous:true},{ambiguous:true,missingNew:true},{duplicate:true},{missingNew:true},{preview:true},{postDrift:true},{wrongAfter:"namespace"},{wrongAfter:"compat"}]){
  const x=nativeInactiveFixture(bad);assert.throws(()=>executeInactiveFixture(x),/reconcile_required/);
  assert.equal(x.uploads(),1);assert.equal(x.events.at(-1).kind,"RECONCILE_REQUIRED");assert.equal(x.events.at(-1).data.noRetry,true);assert.equal(x.events.at(-1).data.activationAuthorized,false);
  assert.ok(!JSON.stringify(x.events).includes("NEVER_SHOW_SECRET"));assert.ok(x.calls.every(c=>!c.args.includes("deploy")&&!c.args.includes("delete")));
 }
});

test("browser-visible UTC second is an explicit alternate identity: unique provider row captures the real deployment UUID; no guesses",()=>{
 const f=need("nativeInactiveReviewWitness"),values={...inactiveValues,deploymentId:undefined,deploymentSeenAt:deployedVisibleSecond},w=f(values);
 assert.equal(w.deploymentIdentityMode,"visible_second");assert.equal(w.activeDeployment,null);assert.equal(w.deploymentVisibleSecond,deployedVisibleSecond);
 assert.throws(()=>f({...values,deploymentId:inactiveDeployment}),/review_deployment_identity/);
 assert.throws(()=>f({...values,deploymentSeenAt:"2026-12-24T17:53:49.000Z"}),/review_deployment_identity/);
 assert.throws(()=>f({...values,deploymentSeenAt:undefined}),/review_deployment_identity/);
 const x=nativeInactiveFixture({timestamp:true}),r=executeInactiveFixture(x);
 assert.equal(r.priorDeployment,inactiveDeployment);assert.equal(r.priorDeploymentCreatedOn,"2026-12-24T17:53:49.123Z");assert.equal(x.uploads(),1);
 assert.equal(x.calls.filter(c=>c.args[0]==="deployments"&&c.args[1]==="list").length,1);
 for(const bad of [{createdDrift:true},{ambiguousSecond:true},{listDrift:true}]){
  const n=nativeInactiveFixture({timestamp:true,...bad});assert.throws(()=>executeInactiveFixture(n),/visible_second_drift|deployment_second_ambiguous/);assert.equal(n.uploads(),0);
 }
 const n=nativeInactiveFixture({timestamp:true,postDeploymentDrift:true});assert.throws(()=>executeInactiveFixture(n),/reconcile_required/);assert.equal(n.uploads(),1);assert.equal(n.events.at(-1).data.noRetry,true);
});

test("compact inactive descriptor stays under 400 command characters and preserves all exact explicit approval fields",()=>{
 const make=need("makeNativeUploadCompact"),expand=need("nativeUploadGuardEnvironment"),read=need("readNativeInactiveApproval");
 const values={...inactiveValues,deploymentId:undefined,deploymentSeenAt:deployedVisibleSecond};
 const packed=make(values),command="ZNECT_NATIVE_UPLOAD_COMPACT="+packed+" npm_config_offline=true node deploy/owner/prepare-native-upload.mjs --upload-only";
 assert.ok(command.length<400);assert.ok(packed.startsWith("I1R."));assert.ok(/^[A-Za-z0-9.]+$/.test(packed));
 const parent={WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:context.head,WORKERS_CI_BUILD_UUID:inactiveBuild,PATH:"/usr/bin",ZNECT_NATIVE_UPLOAD_COMPACT:packed,CIRCLECI_TOKEN:"NEVER_SHOW_SECRET",CLOUDFLARE_API_TOKEN:"NEVER_SHOW_SECRET"};
 const e=expand(parent,"--upload-only"),a=read(e,context,inactiveNow);
 assert.equal(a.buildUuid,inactiveBuild);assert.equal(a.values.accountId,inactiveAccount);assert.equal(a.values.deploymentSeenAt,deployedVisibleSecond);assert.equal(a.values.candidateHead,context.head);assert.equal(a.values.candidateTree,context.tree);
 assert.equal(a.values.reviewedAt,reviewedAt);assert.equal(a.values.expiresAt,expiresAt);assert.equal(a.values.retryPolicy,"accept_locked_wrangler_builtin_retries");
 assert.deepEqual(a,inactiveTimeApproval());assert.ok(!JSON.stringify(e).includes("NEVER_SHOW_SECRET"));
 assert.throws(()=>expand(parent,"--build-only"),/compact_mode_or_mix/);
 assert.throws(()=>expand({...parent,ZNECT_NATIVE_OWNER_EXPECTED_HEAD:context.head},"--upload-only"),/compact_mode_or_mix/);
 assert.throws(()=>expand({...parent,ZNECT_NATIVE_UPLOAD_CONFIRMATION:"inactive_only"},"--upload-only"),/compact_mode_or_mix/);
 for(const bad of [packed.slice(0,-1),packed+".x",packed.replace("I1R.","I1."),packed.replace("I1R.","i1r."),packed.replace(context.head,"f".repeat(40)),packed.replace(context.tree,"f".repeat(40)),packed.slice(0,-1)+(packed.endsWith("f")?"e":"f")])assert.throws(()=>expand({...parent,ZNECT_NATIVE_UPLOAD_COMPACT:bad},"--upload-only"));
 const wrongCommit=expand({...parent,WORKERS_CI_COMMIT_SHA:"f".repeat(40)},"--upload-only");assert.throws(()=>read(wrongCommit,context,inactiveNow),/upload_context/);
 assert.throws(()=>read(e,context,inactiveNow+300000),/review_expired/);
 assert.throws(()=>make({...values,retryPolicy:"strict_single_post"}),/provider_retry_not_accepted/);
 assert.throws(()=>make({...values,deploymentId:inactiveDeployment}),/review_deployment_identity/);
});

const ENROLLED_BASE="ae3b21feac787f6c868128df130b563f5a2ad36a", ENROLLED_TREE="f811d1027d21a71f08cb9670823a838aa307bebf";
const enrolledCtx={...context,parent:ENROLLED_BASE,baseTree:ENROLLED_TREE};

test("enrolled build-only profile pins exact reviewed parent/tree and rejects prior upload context",()=>{
 const check=need("checkBuildContext"),profile=need("nativeBuildProfile")("enrolled");
 assert.equal(profile.base,ENROLLED_BASE);assert.equal(profile.baseTree,ENROLLED_TREE);
 assert.equal(profile.blobs["src/configured-relay.ts"],"769bf5998e2336eb8ae4f0afe7a31830a0e906ea");
 assert.equal(profile.blobs["test/owner-relay-control-storage.node.mjs"],"415972efce1e094839c77086282f2f55d1d3907f");
 assert.equal(profile.blobs["test/owner-relay-mailbox.node.mjs"],"3ae28dca3a9281689ee03551ec73b97fba06b77d");
 assert.equal(profile.blobs["test/owner-relay-network-budget.node.mjs"],"259aed2c2c26e71266ee5a09e8c2ff9d523d4b08");
 assert.equal(profile.blobs["package-lock.json"],"46be5d17752d8de8b5ea8bd2956902a8b7f976c2");
 assert.equal(profile.blobs["README_FOR_AI.md"],"faacc6f8ed516b0ee19bc58ac8fd986f17928dd7");
 assert.equal(profile.blobs["documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md"],profile.blobs["README_FOR_AI.md"]);
 assert.equal(profile.blobs["templates/znect-ai/README_FOR_AI.md"],"ca20e4fee747296a1d5490143a576590c0fd5639");
 assert.equal(profile.blobs["src/ai-tutor.ts"],"90c491a1a72b7026f0f7f996840cf0904a004975");
 assert.equal(Object.keys(profile.blobs).length,34);
 assert.equal(Object.isFrozen(profile),true);assert.equal(Object.isFrozen(profile.blobs),true);
 assert.equal(check(enrolledCtx,"enrolled"),context.head);assert.equal(check(context),context.head);
 assert.throws(()=>check(enrolledCtx),/native_owner_context/);
 assert.throws(()=>check(context,"enrolled"),/native_owner_context/);
 assert.throws(()=>check({...enrolledCtx,baseTree:"f".repeat(40)},"enrolled"),/native_owner_context/);
 assert.throws(()=>check({...enrolledCtx,changedPaths:[...changes,"src/index.ts"]},"enrolled"),/native_owner_source_drift/);
 assert.throws(()=>check(enrolledCtx,{}),/native_owner_build_profile/);
 const fresh=need("bundleReceipt")([{name:"native-owner-worker.js",bytes:Buffer.alloc(100_001)}],enrolledCtx,"enrolled");
 assert.equal(fresh.reviewedBase,ENROLLED_BASE);assert.equal(fresh.reviewedBaseTree,ENROLLED_TREE);assert.equal(fresh.priorEngineeringRun,null);assert.equal(fresh.buildProfile,"enrolled");
 assert.throws(()=>need("reviewUploadPlan")(proof,fresh,enrolledCtx,now),/native_owner_context/);
 assert.throws(()=>need("requireAcceptedNativeArtifact")(fresh,enrolledCtx),/native_owner_context/);
 assert.throws(()=>need("readNativeInactiveApproval")(buildEnv,enrolledCtx,now),/native_owner_context/);
});

test("enrolled checkout verifies exact parent object tree and only controller modifications; no wrong-parent fetch",()=>{
 const f=need("inspectNativeCheckout"),opts={parent:ENROLLED_BASE,parentTree:ENROLLED_TREE};
 const good=gitFixture({...opts,shallow:true,missing:true}),r=f(root,buildEnv,good.run,"enrolled");
 assert.equal(r.parent,ENROLLED_BASE);assert.equal(r.baseTree,ENROLLED_TREE);assert.equal(r.shallowRecovered,true);
 assert.equal(good.calls.filter(x=>x.args.includes("fetch")).length,1);
 for(const bad of [{wrongBaseTree:true},{badParent:true},{outside:true},{dirty:true}]){const x=gitFixture({...opts,...bad});assert.throws(()=>f(root,buildEnv,x.run,"enrolled"));assert.equal(x.calls.filter(c=>c.args.includes("fetch")).length,0);}
 const stale=gitFixture({shallow:true,missing:true});assert.throws(()=>f(root,buildEnv,stale.run,"enrolled"),/native_owner_git_parent_mismatch/);assert.equal(stale.calls.filter(c=>c.args.includes("fetch")).length,0);
});

test("enrolled engineering plan retains all four exact checks and runs three new native suites within same deadline",()=>{
 const scripts={typecheck:"tsc --noEmit",test:"vitest run","test:relay":"node --test test/private-report-relay.node.mjs test/private-pilot-scheduler.node.mjs test/configured-relay.node.mjs test/relay-product-identity.node.mjs test/configured-relay-product.node.mjs test/sealed-relay.node.mjs test/sealed-relay-v2.node.mjs test/run-report-client.node.mjs","test:repair":"node --test test/repair-contribution.node.mjs",check:"npm run typecheck && npm run test && npm run test:relay && npm run test:repair"};
 const manifest={scripts},lock={packages:{"node_modules/typescript":{version:"5.9.3",bin:{tsc:"bin/tsc"}},"node_modules/vitest":{version:"5.1.0",bin:{vitest:"vitest.mjs"}}}};
 const plan=need("pinnedEngineeringPlan")(manifest,lock,"enrolled"),legacy=need("pinnedEngineeringPlan")(manifest,lock);
 assert.deepEqual({...plan,"test:enrollment":undefined},{...legacy,"test:enrollment":undefined});
 assert.deepEqual(plan["test:enrollment"],["--experimental-transform-types","--test","test/owner-relay-control-storage.node.mjs","test/owner-relay-mailbox.node.mjs","test/owner-relay-network-budget.node.mjs"]);
 const calls=[],events=[];let tick=2000;
 const run=(phase,timeout)=>{calls.push({phase,timeout});tick+=2000;return {status:0,stdout:"NEVER_SHOW_SECRET",stderr:""};};
 assert.equal(need("runEngineeringChecks")(run,new Set(),(kind,data)=>events.push({kind,data}),()=>tick,"enrolled"),true);
 assert.deepEqual(calls.map(x=>x.phase),["typecheck","test","test:relay","test:repair","test:enrollment"]);
 assert.equal(calls.at(-1).timeout,232000);assert.equal(events.length,5);assert.ok(!JSON.stringify(events).includes("NEVER_SHOW_SECRET"));
 const failed=[];tick=2000;
 assert.throws(()=>need("runEngineeringChecks")((phase,timeout)=>phase==="test:enrollment"?{status:1,stdout:"not ok 3 - NEVER_SHOW_SECRET",stderr:"ERR_TEST_FAILURE"}:run(phase,timeout),new Set(),(kind,data)=>failed.push({kind,data}),()=>tick,"enrolled"),/native_owner_full_check_failed/);
 assert.deepEqual(failed.at(-1).data.tap,[3]);assert.ok(!JSON.stringify(failed).includes("NEVER_SHOW_SECRET"));
});

const API_ACCEPTED="85827b2acf4868ee9ad3311924de640a252d81cc",API_TREE="d76b5cba6cddb262cb6ef9456d8a581ff058806a",API_PREVIOUS="d852860f-fa9b-4c16-8173-206a8f3f7ce0",API_LATEST="2a3c2004-dddd-4ddd-8ddd-dddddddddddd";
const API_CONTROLLER_BASE="b35dcc6166dac2aa6f423b87ea0cde80eaddec6e",API_CONTROLLER_TREE="5d18580fe735ac7f56ccdb8d04952616728dd696";
const API_PROFILE="enrolled-api",API_REQUEST="native-owner-inactive-api-20261225-01",API_WORKER_ID="f".repeat(32),API_DEPLOYED="2026-12-24T20:31:21.597Z",API_LATEST_AT="2026-12-24T19:48:37.123Z",API_LATEST_MESSAGE="Add variable: ZNECT_RELAY_ONE_SHOT_SCOPE",API_MODULE_HASH="f01671a37bf366639ff4a33ea8488782f31f686bdd0146659d8a47fd4d2007c6";
const apiCtx={...context,parent:API_CONTROLLER_BASE,baseTree:API_CONTROLLER_TREE};
const apiNow=Date.parse("2026-12-24T23:40:00Z");
function apiValues(){return {accountId:inactiveAccount,reviewedAt:new Date(apiNow-1000).toISOString(),expiresAt:new Date(apiNow+300000).toISOString(),candidateHead:context.head,candidateTree:context.tree};}
function apiReceipt(){return {sourceSha:context.head,sourceTree:context.tree,reviewedBase:API_CONTROLLER_BASE,reviewedBaseTree:API_CONTROLLER_TREE,buildProfile:API_PROFILE,moduleName:"native-owner-worker.js",moduleBytes:2668459,moduleSha256:API_MODULE_HASH};}
function apiApproval(){
 const v=apiValues(),packed=need("makeApiUploadCompact")(v),e=need("apiUploadGuardEnvironment")({WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:context.head,WORKERS_CI_BUILD_UUID:inactiveBuild,PATH:"/usr/bin",ZNECT_NATIVE_API_UPLOAD_COMPACT:packed,CLOUDFLARE_API_TOKEN:"NEVER_SHOW_SECRET"},"--upload-only-enrolled-api");
 return need("readApiInactiveApproval")(e,apiCtx,apiNow);
}
test("specific-predecessor API controller exact accepted source, module and short distinct compact approval, no legacy cross-use",()=>{
 const check=need("checkBuildContext"),profile=need("nativeBuildProfile")(API_PROFILE);
 assert.equal(profile.base,API_CONTROLLER_BASE);assert.equal(profile.baseTree,API_CONTROLLER_TREE);assert.equal(Object.keys(profile.blobs).length,34);assert.equal(check(apiCtx,API_PROFILE),context.head);
 assert.throws(()=>check(apiCtx),/native_owner_context/);assert.throws(()=>check(apiCtx,"enrolled"),/native_owner_context/);
 const fixture=gitFixture({parent:API_CONTROLLER_BASE,parentTree:API_CONTROLLER_TREE,shallow:true,missing:true});assert.equal(need("inspectNativeCheckout")(root,buildEnv,fixture.run,API_PROFILE).baseTree,API_CONTROLLER_TREE);
 const p=need("requireApiArtifact")(apiReceipt(),apiCtx);assert.equal(p.buildId,"4389c54a-d819-4241-92d0-d7e61a9f9224");assert.equal(p.moduleSha256,API_MODULE_HASH);assert.equal(p.moduleBytes,2668459);assert.equal(p.cloudWrites,0);assert.equal(p.activated,false);
 for(const bad of [{moduleSha256:"f".repeat(64)},{moduleBytes:2668460},{moduleName:"index.js"},{reviewedBaseTree:"f".repeat(40)},{reviewedBase:BASE},{buildProfile:"enrolled"}])assert.throws(()=>need("requireApiArtifact")({...apiReceipt(),...bad},apiCtx),/module_mismatch/);
 assert.throws(()=>need("requireAcceptedNativeArtifact")(apiReceipt(),apiCtx),/native_owner_context/);
 const v=apiValues(),w=need("apiInactiveWitness")(v),packed=need("makeApiUploadCompact")(v);assert.equal(w.activeVersion,API_PREVIOUS);assert.equal(w.latestPrefix,"2a3c2004");assert.equal(w.activeDeploymentSecond,"2026-12-24T20:31:21Z");assert.equal(w.latestCreatedSecond,"2026-12-24T19:48:37Z");assert.equal(w.requestId,API_REQUEST);assert.equal(w.deploy,false);assert.equal(w.onePost,true);
 assert.ok(packed.startsWith("A1."));assert.ok(("ZNECT_NATIVE_API_UPLOAD_COMPACT="+packed+" npm_config_offline=true node deploy/owner/prepare-native-upload.mjs --upload-only-enrolled-api").length<400);
 const parent={WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:context.head,WORKERS_CI_BUILD_UUID:inactiveBuild,PATH:"/usr/bin",ZNECT_NATIVE_API_UPLOAD_COMPACT:packed,CLOUDFLARE_API_TOKEN:"NEVER_SHOW_SECRET"};
 const e=need("apiUploadGuardEnvironment")(parent,"--upload-only-enrolled-api"),a=need("readApiInactiveApproval")(e,apiCtx,apiNow);
 assert.equal(a.requestId,API_REQUEST);assert.ok(!JSON.stringify(e).includes("NEVER_SHOW_SECRET"));
 assert.throws(()=>need("apiUploadGuardEnvironment")(parent,"--upload-only"));assert.throws(()=>need("apiUploadGuardEnvironment")({...parent,ZNECT_NATIVE_UPLOAD_COMPACT:"legacy"},"--upload-only-enrolled-api"));
 assert.throws(()=>need("readApiInactiveApproval")(e,apiCtx,apiNow+300000),/expired/);
});
function apiFixture({badWorker=false,preview=false,badDeployment=false,ambiguousDeployment=false,badLatest=false,badLatestMessage=false,badBinding=false,badLatestMigration=false,priorReport=false,postAmbiguous=false,postDrift=false,postBinding=false,duplicate=false,missingNew=false}={}){
 const calls=[],events=[];let writes=0,uploadedPlan=null;const a=apiApproval();
 const beforeRows=[{id:API_LATEST,number:8,metadata:{created_on:API_LATEST_AT,source:"dash"}},{id:API_PREVIOUS,number:7,metadata:{created_on:"2026-12-24T19:36:07.000Z",source:"wrangler"}}];
 const cleanBindings=fixtureVersion(API_PREVIOUS,badBinding?"namespace":null).resources.bindings;
 const message=API_REQUEST+" controller="+context.head+" build="+inactiveBuild;
 const version=(id,num,at,tag,msg,rows)=>({id,number:num,created_on:at,urls:[],annotations:{"workers/tag":tag,"workers/message":msg},bindings:rows,main_module:"native-owner-worker.js",compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"v1",limits:{cpu_ms:30000}});
 const read=async(role,workerId,versionId)=>{
  calls.push({role,workerId,versionId});
  if(role==="worker")return {id:API_WORKER_ID,name:badWorker?"different-worker":"znect-ci-bridge",deployed_on:API_DEPLOYED,subdomain:{enabled:true,previews_enabled:preview}};
  if(role==="deployments")return {deployments:[{id:inactiveDeployment,created_on:API_DEPLOYED,strategy:"percentage",versions:[{version_id:badDeployment||(writes&&postDrift)?otherVersion:API_PREVIOUS,percentage:100}]},...(ambiguousDeployment?[{id:otherVersion,created_on:"2026-12-24T20:31:21.100Z",strategy:"percentage",versions:[{version_id:API_PREVIOUS,percentage:100}]}]:[])]};
  if(role==="schedules")return {schedules:[{cron:"* * * * *"}]};
  if(role==="versions"){
   const rows=beforeRows.map(x=>({...x}));if(priorReport)rows.push({id:historicVersion,number:6,metadata:{created_on:"2026-12-24T19:35:00Z",source:"api"},annotations:{"workers/tag":API_ACCEPTED}});
   if(writes&&!missingNew){rows.unshift({id:inactiveVersion,number:9,metadata:{created_on:"2026-12-24T23:33:00.000Z",source:"api"}});if(duplicate)rows.unshift({id:otherVersion,number:10,metadata:{created_on:"2026-12-24T23:33:01.000Z",source:"api"}});}
   return {items:rows};
  }
  if(role==="active")return version(API_PREVIOUS,7,"2026-12-24T19:36:07.000Z",BASE,"prior clean",cleanBindings);
  if(role==="latest"){
   if(writes&&!missingNew)return version(inactiveVersion,9,"2026-12-24T23:33:00.000Z",API_ACCEPTED,message,postBinding?fixtureVersion(inactiveVersion,"namespace").resources.bindings:cleanBindings);
   const v=version(badLatest?otherVersion:API_LATEST,8,API_LATEST_AT,null,badLatestMessage?"different":API_LATEST_MESSAGE,[...cleanBindings,{name:"ZNECT_RELAY_ONE_SHOT_SCOPE",type:"plain_text",text:"NEVER_SHOW_SECRET"}]);if(badLatestMigration)v.migration_tag="v2";return v;
  }
  if(role==="created")return {...version(inactiveVersion,9,"2026-12-24T23:33:00.000Z",API_ACCEPTED,message,cleanBindings),verifiedOwnModule:true};
  assert.fail("unexpected read");
 };
 const post=async(workerId,plan)=>{writes++;uploadedPlan=plan;assert.equal(workerId,API_WORKER_ID);if(postAmbiguous)throw Error("NEVER_SHOW_SECRET");return {id:inactiveVersion};};
 return {a,read,post,calls,events,emit:(kind,data)=>events.push({kind,data}),writes:()=>writes,plan:()=>uploadedPlan};
}
async function runApiFixture(f,extra={}){return need("runApiInactiveUpload")({ctx:apiCtx,approval:f.a,receipt:apiReceipt(),verifyArtifact:()=>true,read:f.read,post:f.post,emit:f.emit,now:()=>apiNow,...extra});}
test("specific-predecessor API plan inherits only twelve active bindings and exactly one inactive write, verifies unchanged traffic",async()=>{
 const x=apiFixture(),r=await runApiFixture(x);assert.equal(x.writes(),1);assert.equal(r.previousVersion,API_PREVIOUS);assert.equal(r.priorLatestVersion,API_LATEST);assert.equal(r.sourceSha,API_ACCEPTED);assert.equal(r.requestId,API_REQUEST);
 assert.equal(r.trafficChanged,false);assert.equal(r.activationAuthorized,false);assert.equal(r.serverModuleDigestVerified,true);assert.equal(r.bindingMetadataMatch,true);
 const p=x.plan();assert.equal(p.main_module,"native-owner-worker.js");assert.equal(p.compatibility_date,"2026-11-11");assert.deepEqual(p.compatibility_flags,["nodejs_compat"]);assert.deepEqual(p.limits,{cpu_ms:30000});
 assert.deepEqual(p.bindings,[...bindings].sort((a,b)=>a.name.localeCompare(b.name)).map(b=>({name:b.name,type:"inherit",version_id:API_PREVIOUS})));
 for(const k of ["keep_bindings","env","migrations","exports","secrets","deploy","assets","containers"])assert.equal(Object.hasOwn(p,k),false);
 assert.ok(!JSON.stringify(p).includes("NEVER_SHOW_SECRET"));assert.ok(!JSON.stringify(x.events).includes("NEVER_SHOW_SECRET"));
});
test("specific-predecessor API refuses unknown latest/active/binding/guard before write and reconciles ambiguous once",async()=>{
 for(const bad of [{badWorker:true},{preview:true},{badDeployment:true},{ambiguousDeployment:true},{badLatest:true},{badLatestMessage:true},{badBinding:true},{badLatestMigration:true},{priorReport:true}]){
  const x=apiFixture(bad);await assert.rejects(runApiFixture(x));assert.equal(x.writes(),0);
 }
 const m=apiFixture();await assert.rejects(runApiFixture(m,{receipt:{...apiReceipt(),moduleSha256:"f".repeat(64)}}),/module_mismatch/);assert.equal(m.calls.length,0);
 for(const bad of [{postAmbiguous:true},{missingNew:true},{duplicate:true},{postDrift:true},{postBinding:true}]){
  const x=apiFixture(bad);await assert.rejects(runApiFixture(x),/reconcile_required/);assert.equal(x.writes(),1);assert.equal(x.events.at(-1).data.noRetry,true);assert.equal(x.events.at(-1).data.activationAuthorized,false);assert.ok(!JSON.stringify(x.events).includes("NEVER_SHOW_SECRET"));
 }
});
test("API transport uses only fixed official paths, managed bearer and refuses wrong module before POST",async()=>{
 const calls=[],a=apiApproval(),fetchImpl=async(url,init)=>{calls.push({url,method:init.method,redirect:init.redirect,auth:init.headers.Authorization});return Response.json({success:true,errors:[],result:{id:API_WORKER_ID,name:"znect-ci-bridge",subdomain:{enabled:true,previews_enabled:false},author_email:"NEVER_SHOW_SECRET",text:"NEVER_SHOW_SECRET"}});};
 const t=need("createApiInactiveTransport")({approval:a,authEnv:{CLOUDFLARE_API_TOKEN:"fixture-managed",CLOUDFLARE_ACCOUNT_ID:inactiveAccount},moduleBytes:Buffer.alloc(10),fetchImpl});
 const w=await t.read("worker");assert.equal(w.id,API_WORKER_ID);assert.ok(!JSON.stringify(w).includes("NEVER_SHOW_SECRET"));assert.equal(calls[0].url,"https://api.cloudflare.com/client/v4/accounts/"+inactiveAccount+"/workers/workers/znect-ci-bridge");
 assert.equal(calls[0].method,"GET");assert.equal(calls[0].redirect,"error");assert.equal(calls[0].auth,"Bearer fixture-managed");
 await assert.rejects(t.read("other"),/route/);await assert.rejects(t.post(API_WORKER_ID,{}),/module_mismatch/);assert.equal(calls.length,1);
 assert.throws(()=>need("createApiInactiveTransport")({approval:a,authEnv:{CLOUDFLARE_API_TOKEN:"fixture",CLOUDFLARE_ACCOUNT_ID:"b".repeat(32)},moduleBytes:Buffer.alloc(10),fetchImpl}),/auth/);
});

test("asynchronous owner scratch exists throughout successful and rejected API operations; only exact private scratch is removed",async()=>{
 const f=need("withNativeCheckScratch"),fixture=mkdtempSync(join(tmpdir(),"native-owner-async-scratch-")),repo=join(fixture,"repo"),outside=join(fixture,"tmp");
 mkdirSync(repo);mkdirSync(outside);let scratch;
 try{
  const result=await f(repo,outside,async path=>{scratch=path;await Promise.resolve();assert.equal(existsSync(path),true);writeFileSync(join(path,"fixture"),"temporary");return "pass";});
  assert.equal(result,"pass");assert.equal(existsSync(scratch),false);
  await assert.rejects(f(repo,outside,async path=>{scratch=path;await Promise.resolve();assert.equal(existsSync(path),true);throw Error("fixture_async_failure");}),/fixture_async_failure/);
  assert.equal(existsSync(scratch),false);
 }finally{rmSync(fixture,{recursive:true,force:true});}
});

test("pinned Wrangler versions-list direct array is ascending; exact sanitized projection reverses it without admitting arbitrary envelopes",()=>{
 const f=need("normalizeApiWranglerVersions");
 const row=(id,number,created_on,source,tag)=>({id,number,metadata:{created_on,source,author_email:"NEVER_SHOW_SECRET"},annotations:{"workers/tag":tag},resources:{bindings:[{name:"NEVER_SHOW_SECRET",text:"NEVER_SHOW_SECRET"}]}});
 const older=row(API_PREVIOUS,7,"2026-12-24T19:36:07.000Z","wrangler",BASE),latest=row(API_LATEST,8,API_LATEST_AT,"dash",null);
 const got=f([older,latest]);assert.deepEqual(got.items.map(x=>x.id),[API_LATEST,API_PREVIOUS]);assert.equal(got.items[0].number,8);assert.equal(got.items[0].metadata.source,"dash");assert.ok(!JSON.stringify(got).includes("NEVER_SHOW_SECRET"));
 for(const bad of [{items:[older,latest]},[],[latest,older],[older,older],[older,{...latest,number:undefined}],Array(11).fill(older)])assert.throws(()=>f(bad),/versions/);
});
test("separate P1 preflight compact never authorizes POST and read-only transport has no post capability",async()=>{
 const v=apiValues(),p=need("makeApiPreflightCompact")(v);assert.ok(p.startsWith("P1."));
 const parent={WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:context.head,WORKERS_CI_BUILD_UUID:inactiveBuild,PATH:"/usr/bin",ZNECT_NATIVE_API_UPLOAD_COMPACT:p};
 const e=need("apiUploadGuardEnvironment")(parent,"--preflight-enrolled-api-controller"),a=need("readApiPreflightApproval")(e,apiCtx,apiNow);
 assert.throws(()=>need("apiUploadGuardEnvironment")(parent,"--upload-only-enrolled-api"));assert.throws(()=>need("readApiInactiveApproval")(e,apiCtx,apiNow));
 const w=need("apiPreflightWitness")(v);assert.equal(w.onePost,false);assert.equal(w.noCloudWrites,true);assert.equal(w.activeVersion,API_PREVIOUS);assert.equal(w.latestPrefix,"2a3c2004");
 const f=apiFixture(),r=await need("runApiReadOnlyPreflight")({ctx:apiCtx,approval:a,read:f.read,now:()=>apiNow,emit:f.emit});
 assert.equal(r.preflightPassed,true);assert.equal(r.latestVersion,API_LATEST);assert.equal(r.activeVersion,API_PREVIOUS);assert.equal(r.cloudWrites,0);assert.equal(r.activationAuthorized,false);assert.equal(f.writes(),0);
 const shapes=[],t=need("createApiInactiveTransport")({approval:a,authEnv:{CLOUDFLARE_API_TOKEN:"fixture-managed",CLOUDFLARE_ACCOUNT_ID:inactiveAccount},readOnly:true,versionListReader:()=>[],shapeEmit:(kind,data)=>shapes.push({kind,data}),fetchImpl:async()=>assert.fail("no network in fixture")});
 assert.equal(Object.hasOwn(t,"post"),false);assert.equal(typeof t.read,"function");
 await assert.rejects(t.read("versions"),/wrangler_versions_shape/);assert.deepEqual(shapes,[{kind:"PREFLIGHT_WRANGLER_SHAPE",data:{rowsKind:"array",rowCount:0,allIdsValid:true,allNumbersValid:true,allTimesValid:true}}]);
});
test("preflight and transport shape diagnostics expose only fixed categories and avoid unverified response adaptation",()=>{
 const f=need("apiSafeShape"),v={id:API_PREVIOUS,number:7,created_on:"2026-12-24T19:36:07Z",urls:[],annotations:{"workers/tag":BASE,"workers/message":"NEVER_SHOW_SECRET"},main_module:"native-owner-worker.js",compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],bindings:fixtureVersion(API_PREVIOUS,null).resources.bindings,env:{sample:"NEVER_SHOW_SECRET"}};
 const d=f("active",v);assert.equal(d.resultKind,"object");assert.equal(d.bindingCount,12);assert.equal(d.bindingProjectionPass,true);assert.equal(d.mainModuleMatch,true);assert.ok(!JSON.stringify(d).includes("NEVER_SHOW_SECRET"));
 const bad=f("latest",{...v,bindings:[]});assert.equal(bad.bindingProjectionPass,false);assert.equal(bad.bindingCount,0);
});

const RECON_CONTROLLER="313c59d89a187d3539935a4296c40711f751b09a",RECON_TREE="d6fc0e3dccb39b7fac4f485ceb42d9f267ddb0bc",RECON_PROFILE="enrolled-api-reconcile";
const RECON_WORKER="f5f61280063a47ba9e1f1e441c28ccd2",RECON_DEPLOYMENT="d557e6f0-f4d9-42e9-bc55-895075ba0999",RECON_DEPLOYED="2026-12-24T20:31:21.951Z";
const RECON_PRIOR="2a3c2004-cf7f-47a0-9c55-00ddbad97720",RECON_CREATED="246f5027-b8a2-4b50-b4b4-394801d31246",RECON_CREATED_AT="2026-12-24T23:55:56.123Z";
const RECON_BUILD="34584a9a-5d1a-4eca-974a-ef7dbf29b357",RECON_UPLOAD_MESSAGE=API_REQUEST+" controller="+RECON_CONTROLLER+" build="+RECON_BUILD;
const reconCtx={...context,parent:RECON_CONTROLLER,baseTree:RECON_TREE},reconNow=Date.parse("2026-12-25T00:02:00Z");
function reconValues(){return {...apiValues(),reviewedAt:new Date(reconNow-1000).toISOString(),expiresAt:new Date(reconNow+300000).toISOString()};}
function reconApproval(){
 const packed=need("makeApiReconcileCompact")(reconValues()),env=need("apiUploadGuardEnvironment")({WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:context.head,WORKERS_CI_BUILD_UUID:inactiveBuild,PATH:"/usr/bin",ZNECT_NATIVE_API_UPLOAD_COMPACT:packed,CLOUDFLARE_API_TOKEN:"NEVER_SHOW_SECRET"},"--reconcile-enrolled-api-controller");
 return need("readApiReconcileApproval")(env,reconCtx,reconNow);
}
function reconFixture(overrides={}){
 const calls=[],events=[],clean=fixtureVersion(API_PREVIOUS,null).resources.bindings;
 const make=(id,number,created_on,tag,message,bindings)=>({id,number,created_on,urls:[],annotations:{"workers/tag":tag,"workers/message":message},bindings,main_module:"native-owner-worker.js",compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"v1",limits:{cpu_ms:30000}});
 const active=make(API_PREVIOUS,7,"2026-12-24T19:36:07.000Z",BASE,"previous clean",clean),stale=make(RECON_PRIOR,8,API_LATEST_AT,null,API_LATEST_MESSAGE,[...clean,{name:"ZNECT_RELAY_ONE_SHOT_SCOPE",type:"plain_text",text:"NEVER_SHOW_SECRET"}]);
 const candidate=make(RECON_CREATED,9,RECON_CREATED_AT,API_ACCEPTED,RECON_UPLOAD_MESSAGE,clean);
 const row=(v,source)=>({id:v.id,number:v.number,metadata:{created_on:v.created_on,source},annotations:v.annotations});
 const roles={worker:{id:RECON_WORKER,name:"znect-ci-bridge",deployed_on:RECON_DEPLOYED,subdomain:{enabled:true,previews_enabled:false}},deployments:{deployments:[{id:RECON_DEPLOYMENT,created_on:RECON_DEPLOYED,strategy:"percentage",versions:[{version_id:API_PREVIOUS,percentage:100}]}]},schedules:{schedules:[{cron:"* * * * *"}]},versions:{items:[row(candidate,"api"),row(stale,"dash"),row(active,"wrangler")]},active,stale,latest:candidate,created:{...candidate,verifiedOwnModule:true}};
 const read=async(role,id,versionId)=>{calls.push({role,id,versionId});assert.ok(Object.hasOwn(roles,role),"unexpected route "+role);return overrides[role]?overrides[role](roles[role]):roles[role];};
 const emit=(kind,data)=>events.push({kind,data});
 return {calls,events,read,emit};
}
const runRecon=f=>need("runApiReadOnlyReconciliation")({ctx:reconCtx,approval:reconApproval(),read:f.read,now:()=>reconNow,emit:f.emit});
test("R1 reconciliation uses distinct read-only direct-child profile; frozen A1 cannot authorize this child",()=>{
 const profile=need("nativeBuildProfile")(RECON_PROFILE);assert.equal(profile.base,RECON_CONTROLLER);assert.equal(profile.baseTree,RECON_TREE);assert.equal(Object.keys(profile.blobs).length,34);assert.equal(need("checkBuildContext")(reconCtx,RECON_PROFILE),context.head);assert.throws(()=>need("checkBuildContext")(reconCtx,API_PROFILE),/native_owner_context/);
 const values=reconValues(),p=need("makeApiReconcileCompact")(values),w=need("apiReconcileWitness")(values);
 assert.ok(p.startsWith("R1."));assert.equal(w.existingVersion,RECON_CREATED);assert.equal(w.uploadBuild,RECON_BUILD);assert.equal(w.onePost,false);assert.equal(w.noCloudWrites,true);assert.equal(w.activeDeployment,RECON_DEPLOYMENT);
 const command="ZNECT_NATIVE_API_UPLOAD_COMPACT="+p+" npm_config_offline=true node deploy/owner/prepare-native-upload.mjs --reconcile-enrolled-api-controller";assert.ok(command.length<400);
 const parent={WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:context.head,WORKERS_CI_BUILD_UUID:inactiveBuild,PATH:"/usr/bin",ZNECT_NATIVE_API_UPLOAD_COMPACT:p};
 for(const mode of ["--upload-only-enrolled-api","--preflight-enrolled-api-controller"])assert.throws(()=>need("apiUploadGuardEnvironment")(parent,mode));
 assert.throws(()=>need("readApiReconcileApproval")(need("apiUploadGuardEnvironment")(parent,"--reconcile-enrolled-api-controller"),reconCtx,reconNow+300000),/expired/);
});
test("R1 exact previously created version reconciles module witness and twelve clean bindings with zero writes",async()=>{
 const x=reconFixture(),r=await runRecon(x);
 assert.equal(r.versionId,RECON_CREATED);assert.equal(r.uploadBuild,RECON_BUILD);assert.equal(r.activeVersion,API_PREVIOUS);assert.equal(r.activeDeployment,RECON_DEPLOYMENT);assert.equal(r.priorLatestVersion,RECON_PRIOR);
 assert.equal(r.sourceSha,API_ACCEPTED);assert.equal(r.moduleSha256,API_MODULE_HASH);assert.equal(r.moduleBytes,2668459);assert.equal(r.bindingCount,12);assert.equal(r.bindingMetadataMatch,true);assert.equal(r.serverModuleDigestVerified,true);assert.equal(r.reconciled,true);assert.equal(r.cloudWrites,0);assert.equal(r.activationAuthorized,false);assert.equal(r.noRetry,true);
 assert.equal(x.calls.filter(c=>c.role==="created"&&c.id===RECON_WORKER&&c.versionId===RECON_CREATED).length,1);assert.equal(x.calls.filter(c=>c.role==="stale"&&c.id===RECON_WORKER&&c.versionId===RECON_PRIOR).length,1);
 assert.ok(!JSON.stringify(x.events).includes("NEVER_SHOW_SECRET"));
});
test("R1 refuses altered deployment, current latest, grant/binding, candidate identity and module proof",async()=>{
 for(const bad of [
  {worker:v=>({...v,id:"a".repeat(32)})},
  {worker:v=>({...v,subdomain:{enabled:true,previews_enabled:true}})},
  {deployments:v=>({deployments:[{...v.deployments[0],id:inactiveDeployment}]})},
  {versions:v=>({...v,items:[v.items[1],v.items[2]]})},
  {versions:v=>({...v,items:[{...v.items[0],annotations:{"workers/tag":BASE}},...v.items.slice(1)]})},
  {stale:v=>({...v,id:otherVersion})},
  {latest:v=>({...v,bindings:[...v.bindings,{name:"ZNECT_RELAY_ONE_SHOT_SCOPE",type:"plain_text"}]})},
  {created:v=>({...v,verifiedOwnModule:false})},
  {created:v=>({...v,bindings:fixtureVersion(RECON_CREATED,"namespace").resources.bindings})},
  {created:v=>({...v,annotations:{"workers/tag":API_ACCEPTED,"workers/message":"NEVER_SHOW_SECRET"}})},
 ]){const x=reconFixture(bad);await assert.rejects(runRecon(x));assert.ok(!x.events.some(e=>e.kind==="RECONCILE_RECEIPT"));assert.ok(!JSON.stringify(x.events).includes("NEVER_SHOW_SECRET"));}
});
test("R1 transport is fixed GET only, exact existing version module read, no arbitrary route or replay",async()=>{
 const calls=[],a=reconApproval(),fetchImpl=async(url,init)=>{calls.push({url,method:init.method,redirect:init.redirect});return Response.json({success:true,errors:[],result:url.endsWith("/znect-ci-bridge")?{id:RECON_WORKER,name:"znect-ci-bridge",subdomain:{enabled:true,previews_enabled:false}}:{id:RECON_CREATED,modules:[{name:"native-owner-worker.js",content_type:"application/javascript+module",content_base64:"YQ=="}],text:"NEVER_SHOW_SECRET"}});};
 const t=need("createApiInactiveTransport")({approval:a,authEnv:{CLOUDFLARE_API_TOKEN:"fixture-managed",CLOUDFLARE_ACCOUNT_ID:inactiveAccount},readOnly:true,fetchImpl,versionListReader:()=>[]});
 assert.equal(Object.hasOwn(t,"post"),false);assert.throws(()=>need("createApiInactiveTransport")({approval:a,authEnv:{CLOUDFLARE_API_TOKEN:"fixture",CLOUDFLARE_ACCOUNT_ID:inactiveAccount},fetchImpl}),/scope/);
 await t.read("worker");await assert.rejects(t.read("created",RECON_WORKER,otherVersion),/route/);await assert.rejects(t.read("stale",RECON_WORKER,otherVersion),/route/);await assert.rejects(t.read("created",RECON_WORKER,RECON_CREATED),/module_mismatch/);
 assert.equal(calls.length,2);assert.ok(calls.every(x=>x.method==="GET"&&x.redirect==="error"));assert.equal(calls[1].url,"https://api.cloudflare.com/client/v4/accounts/"+inactiveAccount+"/workers/workers/"+RECON_WORKER+"/versions/"+RECON_CREATED+"?include=modules");
});

const RECON_R2_BASE="a408083f639a2c5c614e83a4a5eac7b29e5b3eb7",RECON_R2_TREE="c95e1eb010f9d92994fa13bda24244b73dda2912",RECON_R2_PROFILE="enrolled-api-reconcile-r2",RECON_R2_MODE="--reconcile-enrolled-api-controller-r2";
const reconR2Ctx={...context,parent:RECON_R2_BASE,baseTree:RECON_R2_TREE};
function reconR2Approval(){
 const p=need("makeApiReconcileR2Compact")(reconValues()),env=need("apiUploadGuardEnvironment")({WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:context.head,WORKERS_CI_BUILD_UUID:inactiveBuild,PATH:"/usr/bin",ZNECT_NATIVE_API_UPLOAD_COMPACT:p},RECON_R2_MODE);
 return need("readApiReconcileR2Approval")(env,reconR2Ctx,reconNow);
}
function removeDeferredTag(v){const {migration_tag:discard,...without}=v;return without;}
function reconR2Fixture(overrides={}){
 const changes={...overrides};
 for(const role of ["latest","created"]){const f=overrides[role];changes[role]=v=>{const x=removeDeferredTag(v);return f?f(x):x;};}
 return reconFixture(changes);
}
const runReconR2=f=>need("runApiReadOnlyReconciliation")({ctx:reconR2Ctx,approval:reconR2Approval(),read:f.read,now:()=>reconNow,emit:f.emit});
test("R2 exact new direct child and distinct scope allow only read-only verification of the created version",()=>{
 const profile=need("nativeBuildProfile")(RECON_R2_PROFILE);assert.equal(profile.base,RECON_R2_BASE);assert.equal(profile.baseTree,RECON_R2_TREE);assert.equal(Object.keys(profile.blobs).length,34);assert.equal(need("checkBuildContext")(reconR2Ctx,RECON_R2_PROFILE),context.head);assert.throws(()=>need("checkBuildContext")(reconR2Ctx,RECON_PROFILE),/native_owner_context/);
 const values=reconValues(),p=need("makeApiReconcileR2Compact")(values),w=need("apiReconcileR2Witness")(values);
 assert.ok(p.startsWith("R2."));assert.equal(w.existingVersion,RECON_CREATED);assert.equal(w.uploadBuild,RECON_BUILD);assert.equal(w.uploadController,RECON_CONTROLLER);assert.equal(w.reconciliationParent,RECON_R2_BASE);assert.equal(w.onePost,false);assert.equal(w.noCloudWrites,true);
 const parent={WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-2.0",WORKERS_CI_COMMIT_SHA:context.head,WORKERS_CI_BUILD_UUID:inactiveBuild,PATH:"/usr/bin",ZNECT_NATIVE_API_UPLOAD_COMPACT:p};
 for(const mode of ["--upload-only-enrolled-api","--preflight-enrolled-api-controller","--reconcile-enrolled-api-controller"])assert.throws(()=>need("apiUploadGuardEnvironment")(parent,mode));
 assert.throws(()=>need("apiUploadGuardEnvironment")({...parent,ZNECT_NATIVE_API_UPLOAD_COMPACT:need("makeApiReconcileCompact")(values)},RECON_R2_MODE));
 assert.ok(("ZNECT_NATIVE_API_UPLOAD_COMPACT="+p+" npm_config_offline=true node deploy/owner/prepare-native-upload.mjs "+RECON_R2_MODE).length<400);
 const a=reconR2Approval(),t=need("createApiInactiveTransport")({approval:a,authEnv:{CLOUDFLARE_API_TOKEN:"fixture-managed",CLOUDFLARE_ACCOUNT_ID:inactiveAccount},readOnly:true,fetchImpl:async()=>assert.fail("no network in fixture"),versionListReader:()=>[]});
 assert.equal(Object.hasOwn(t,"post"),false);assert.throws(()=>need("createApiInactiveTransport")({approval:a,authEnv:{CLOUDFLARE_API_TOKEN:"fixture",CLOUDFLARE_ACCOUNT_ID:inactiveAccount},fetchImpl:async()=>assert.fail("no network")}),/scope/);
});
test("R2 accepts documented deferred tag only in exact never-deployed new version; no pending migration or lifecycle",async()=>{
 const x=reconR2Fixture(),r=await runReconR2(x);
 assert.equal(r.versionId,RECON_CREATED);assert.equal(r.activeVersion,API_PREVIOUS);assert.equal(r.serverModuleDigestVerified,true);assert.equal(r.bindingMetadataMatch,true);
 assert.equal(r.reconciled,true);assert.equal(r.migrationTagDeferredUntilDeployment,true);assert.equal(r.noPendingMigrations,true);assert.equal(r.noLifecycleReconciliation,true);assert.equal(r.fieldsMatch,true);assert.equal(r.exportsMatch,true);
 assert.equal(r.cloudWrites,0);assert.equal(r.activationAuthorized,false);assert.equal(r.noRetry,true);
 const list=x.events.find(e=>e.kind==="RECONCILE_SHAPE"&&e.data.role==="versions");assert.equal(list.data.createdFirstMatch,true);assert.equal(list.data.priorLatestSecondMatch,true);assert.equal(list.data.createdTagMessageMatch,true);
 const proof=x.events.find(e=>e.kind==="RECONCILE_RUNTIME_CHECK");assert.equal(proof.data.activeStaleTagMatch,true);assert.equal(proof.data.migrationTagDeferredUntilDeployment,true);assert.equal(proof.data.noPendingMigrations,true);assert.equal(proof.data.noLifecycleReconciliation,true);assert.ok(!JSON.stringify(x.events).includes("NEVER_SHOW_SECRET"));
 const empty=reconR2Fixture({latest:v=>({...v,migrations:{steps:[],new_classes:[]},exports_reconciliation:{created:[],deleted:[]}}),created:v=>({...v,migrations:{},exports_reconciliation:{warnings:[]}})});assert.equal((await runReconR2(empty)).reconciled,true);
});
test("R2 rejects actual or unexplained lifecycle operations, wrong prior tag, different config or any inventory drift",async()=>{
 for(const bad of [
  {active:v=>({...v,migration_tag:undefined})},
  {stale:v=>({...v,migration_tag:"v2"})},
  {latest:v=>({...v,migration_tag:"v1"})},
  {created:v=>({...v,migration_tag:null})},
  {latest:v=>({...v,migrations:{new_tag:"v2"}})},
  {created:v=>({...v,migrations:{steps:[{new_classes:["NEVER_SHOW_SECRET"]}]}})},
  {created:v=>({...v,migrations:{unknown:[]}})},
  {latest:v=>({...v,exports_reconciliation:{created:["NEVER_SHOW_SECRET"]}})},
  {created:v=>({...v,exports_reconciliation:{unrecognized:[]}})},
  {latest:v=>({...v,limits:{cpu_ms:30001}})},
  {created:v=>({...v,limits:{cpu_ms:30001}})},
  {latest:v=>({...v,exports:{default:{type:"worker"}}})},
  {deployments:v=>({deployments:[...v.deployments,{id:otherVersion,created_on:"2026-12-24T20:30:21.000Z",strategy:"percentage",versions:[{version_id:RECON_CREATED,percentage:100}]}]})},
  {versions:v=>({...v,items:[v.items[1],v.items[2]]})},
 ]) {const x=reconR2Fixture(bad);await assert.rejects(runReconR2(x));assert.ok(!x.events.some(e=>e.kind==="RECONCILE_RECEIPT"));assert.ok(!JSON.stringify(x.events).includes("NEVER_SHOW_SECRET"));}
});

const ARTIFACT_BUILD_PROFILE="enrolled-artifact",ARTIFACT_BUILD_BASE="4162dfcafe152223b260af91f1226280dc826495",ARTIFACT_BUILD_TREE="4ce94cf8d404dd22ed5937c45273e6639043cd27";
const artifactBuildContext={...context,parent:ARTIFACT_BUILD_BASE,baseTree:ARTIFACT_BUILD_TREE};
const artifactPins={
 "scripts/owner-enrolled-artifact.mjs": "c0dd2616e622e2be4c55d3b699d8ee1362cb2356",
 "scripts/owner-relay-control-storage.mjs": "a53b0d115bb95acd716c20a1f579ee32cc60a8db",
 "scripts/owner-enrolled-artifact-scheduler.mjs": "cd4b6b45fc2a28b790357a694fc9fe2ed8b92a64",
 "test/owner-enrolled-artifact.node.mjs": "9ac9e59df71b6a4242917786b9a874570659ebff",
 "src/configured-relay.ts": "4ec70f7f43719431ea1ee6adadaeac00fdcb0a71",
 "src/events.ts": "31aae06fbb6dc545cb54ab40aee47a5e2244a777",
 "scripts/owner-relay-control-storage.d.mts": "cd93715c0d25e5c35084aa3791ef868f1faa090c",
 "scripts/owner-enrolled-artifact-scheduler.d.mts": "3baf97c9a93012d8a9c76843f5bb54b9941ef761",
 "package.json": "0da434aebc35cd4ca0ce36fedc82747e1d5b0e97",
 "editions/standard/package.json": "87f2ca2e7e0763ced44b8879528366f0a93e1b9b",
 "scripts/stage-edition.mjs": "dc5e6f5f3e55ad429194be6d9e27415a82b06d63",
 "scripts/verify-product.mjs": "a038dcc913731f00f5b6fd2caf7288888c5d205f",
 "test/product-package.test.ts": "a78e379133640ebaacfbbfeeb03324d989e3f576",
 "scripts/test-owner-enrolled-artifact.mjs": "5a4f1f5ff2df6278d7afb66b64b8ae8a22b11f23",
 "README_FOR_AI.md": "0da540b13d3b57e1302d82d6ec8fd7dec427a25b",
 "documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md": "0da540b13d3b57e1302d82d6ec8fd7dec427a25b",
 "templates/znect-ai/README_FOR_AI.md": "dfa3009796c0c2a1b0b45c62814c77efd79aa81c",
 "src/ai-tutor.ts": "6e417b0df73ff2c6f0c4723c2f6ef8dad3162efa",
 "documentation/CONFIGURED_RELAY.md": "932ab50fde082958e25e4529bb71556f08afdcaa",
 "src/providers/circleci.ts": "0741245b44b3c8af8cf6814f73c71c95abc4b27c",
 "src/circleci-v3.ts": "8125efe5a65aa6385e662a09668c38f9fa3d055d",
 "src/read-api.ts": "facc1dde96b4b40baf4b6e7458661d825366836e",
 "tsconfig.json": "9eaef5ed9cde397796c3d94c886a9562d8d403b5",
 "test/ai-tutor.test.ts": "a3850cceda0c2a1a497b41b016221212b860cc83"
};
test("AB1 immutable product base and exact artifact dependency pins are unique to the new dry-run profile",()=>{
 const f=need("nativeBuildProfile"),p=f(ARTIFACT_BUILD_PROFILE),old=f(RECON_R2_PROFILE);
 assert.equal(p.base,ARTIFACT_BUILD_BASE);assert.equal(p.baseTree,ARTIFACT_BUILD_TREE);assert.equal(p.buildOnly,true);assert.equal(p.priorEngineeringRun,null);
 assert.equal(Object.keys(old.blobs).length,34);assert.deepEqual(p.blobs,{...old.blobs,...artifactPins});assert.ok(Object.isFrozen(p)&&Object.isFrozen(p.blobs));assert.equal(old.blobs["package.json"],"9eb5c578663c61a9b8f86300a3495d631503b68e");
 const check=need("checkBuildContext");assert.equal(check(artifactBuildContext,ARTIFACT_BUILD_PROFILE),context.head);
 for(const wrong of [{parent:RECON_R2_BASE},{baseTree:context.tree},{branch:"main"},{trackedClean:false},{changedPaths:[...changes,"src/events.ts"]},{changedPaths:changes.slice(0,2)}])assert.throws(()=>check({...artifactBuildContext,...wrong},ARTIFACT_BUILD_PROFILE));
 for(const mode of ["legacy","enrolled","enrolled-api","enrolled-api-reconcile",RECON_R2_PROFILE])assert.throws(()=>check(artifactBuildContext,mode),/native_owner_context/);
 const fixture=gitFixture({shallow:true,missing:true,parent:ARTIFACT_BUILD_BASE,parentTree:ARTIFACT_BUILD_TREE}),r=need("inspectNativeCheckout")(root,buildEnv,fixture.run,ARTIFACT_BUILD_PROFILE);assert.equal(r.shallowRecovered,true);assert.equal(r.baseTree,ARTIFACT_BUILD_TREE);
});
test("AB1 exact package contract adds the portable artifact launcher without dropping any native check",()=>{
 const f=need("pinnedEngineeringPlan"),scripts={typecheck:"tsc --noEmit",test:"vitest run","test:relay":"node --test test/private-report-relay.node.mjs test/private-pilot-scheduler.node.mjs test/configured-relay.node.mjs test/relay-product-identity.node.mjs test/configured-relay-product.node.mjs test/sealed-relay.node.mjs test/sealed-relay-v2.node.mjs test/run-report-client.node.mjs","test:repair":"node --test test/repair-contribution.node.mjs","test:enrolled-artifact":"node scripts/test-owner-enrolled-artifact.mjs",check:"npm run typecheck && npm run test && npm run test:relay && npm run test:repair && npm run test:enrolled-artifact"};
 const lock={packages:{"node_modules/typescript":{version:"5.9.3",bin:{tsc:"bin/tsc"}},"node_modules/vitest":{version:"5.1.0",bin:{vitest:"vitest.mjs"}}}},plan=f({scripts},lock,ARTIFACT_BUILD_PROFILE);
 assert.deepEqual(Object.keys(plan),["typecheck","test","test:relay","test:repair","test:enrollment","test:enrolled-artifact"]);
 assert.deepEqual(plan["test:relay"],scripts["test:relay"].split(" ").slice(1));assert.deepEqual(plan["test:enrollment"],["--experimental-transform-types","--test","test/owner-relay-control-storage.node.mjs","test/owner-relay-mailbox.node.mjs","test/owner-relay-network-budget.node.mjs"]);assert.deepEqual(plan["test:enrolled-artifact"],["scripts/test-owner-enrolled-artifact.mjs"]);
 for(const wrong of [{check:scripts.check.replace(" && npm run test:enrolled-artifact","")},{"test:enrolled-artifact":"true"},{"pretest:enrolled-artifact":"node other.mjs"},{"posttest:enrolled-artifact":"node other.mjs"},{"test:relay":"true"},{"test:repair":"true"}])assert.throws(()=>f({scripts:{...scripts,...wrong}},lock,ARTIFACT_BUILD_PROFILE),/native_owner_engineering_scripts_drift/);
 assert.throws(()=>f({scripts},lock,RECON_R2_PROFILE),/native_owner_engineering_scripts_drift/);
});
test("AB1 artifact suite is mandatory under the original bounded deadline; diagnostics never emit child output",()=>{
 const f=need("runEngineeringChecks"),known=new Set(["test/owner-enrolled-artifact.node.mjs"]);let time=1000,calls=[],events=[];
 const now=()=>time,emit=(kind,data)=>events.push({kind,data}),success=(phase,timeout)=>{calls.push({phase,timeout});time+=2000;return {status:0,stdout:"NEVER_SHOW_SECRET"};};
 assert.equal(f(success,known,emit,now,ARTIFACT_BUILD_PROFILE),true);
 assert.deepEqual(calls.map(x=>x.phase),["typecheck","test","test:relay","test:repair","test:enrollment","test:enrolled-artifact"]);assert.equal(calls.at(-1).timeout,230000);assert.equal(events.at(-1).data.phase,"test:enrolled-artifact");
 time=1000;calls=[];events=[];
 assert.throws(()=>f((phase,timeout)=>{if(phase==="test:enrolled-artifact"){calls.push({phase,timeout});return {status:1,stdout:"not ok 12 - NEVER_SHOW_SECRET",stderr:"AssertionError: NEVER_SHOW_SECRET"};}return success(phase,timeout);},known,emit,now,ARTIFACT_BUILD_PROFILE),/native_owner_full_check_failed/);
 assert.equal(events.at(-1).kind,"FAILED");assert.deepEqual(events.at(-1).data.tap,[12]);assert.deepEqual(events.at(-1).data.categories,["AssertionError"]);assert.ok(!JSON.stringify(events).includes("NEVER_SHOW_SECRET"));
});
test("AB1 dry-run context strips parent credentials and refuses every historical upload scope",()=>{
 const env={...buildEnv,PATH:"/usr/bin",CLOUDFLARE_API_TOKEN:"NEVER_SHOW_SECRET",CIRCLECI_TOKEN:"NEVER_SHOW_SECRET",ZNECT_RELAY_POLICY:"NEVER_SHOW_SECRET",WORKERS_CI_BUILD_UUID:inactiveBuild};const guard=need("artifactBuildOnlyEnvironment");
 const got=guard(env);assert.deepEqual(got,{...buildEnv,PATH:"/usr/bin"});
 for(const key of ["ZNECT_NATIVE_UPLOAD_COMPACT","ZNECT_NATIVE_API_UPLOAD_COMPACT","ZNECT_NATIVE_UPLOAD_REQUEST_ID","ZNECT_NATIVE_UPLOAD_CONFIRMATION","ZNECT_NATIVE_API_UPLOAD_FUTURE_SCOPE"])assert.throws(()=>guard({...env,[key]:"refused"}),/native_owner_artifact_upload_denied/);
 assert.throws(()=>need("readApiInactiveApproval")(env,artifactBuildContext));assert.throws(()=>need("readNativeInactiveApproval")(env,artifactBuildContext));
 const r=need("bundleReceipt")([{name:"native-owner-worker.js",bytes:Buffer.alloc(100001,65)}],artifactBuildContext,ARTIFACT_BUILD_PROFILE);assert.equal(r.buildProfile,ARTIFACT_BUILD_PROFILE);assert.equal(r.reviewedBase,ARTIFACT_BUILD_BASE);assert.equal(r.reviewedBaseTree,ARTIFACT_BUILD_TREE);
});

const ARTIFACT_ACCEPTED="b769573c52fddd8d1da5f9270aa592dab85acf57", ARTIFACT_ACCEPTED_TREE="0172d3cb9e930cff18034090e55953624f420a26", ARTIFACT_NEW_FIXTURE="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ARTIFACT_MESSAGE_FIXTURE="fixture-only-not-an-upload-authorization";
async function artifactReviewFixture(){
 const f=reconR2Fixture(),roles={};
 for(const name of ["worker","deployments","schedules","versions","active","stale","latest","created"])roles[name]=await f.read(name);
 roles.previous=roles.created;delete roles.created;return roles;
}
function artifactReviewAfter(before){
 const after=structuredClone(before),id=ARTIFACT_NEW_FIXTURE,created_on="2026-12-25T00:50:01.123Z",annotations={"workers/tag":ARTIFACT_ACCEPTED,"workers/message":ARTIFACT_MESSAGE_FIXTURE};
 after.latest={...after.previous,id,number:10,created_on,annotations};after.created={...after.latest};
 after.versions.items.unshift({id,number:10,metadata:{created_on,source:"api"},annotations});return after;
}
test("AFP offline reviewed module receipt and preflight require exact current active/deployment/latest, prior stale and clean inventory",async()=>{
 const receipt=need("reviewedArtifactModuleReceipt")(),baseline=need("reviewArtifactUploadBaseline"),before=await artifactReviewFixture();
 assert.equal(receipt.buildId,"fce01025-e247-4f66-9e07-da2f85ef3538");assert.equal(receipt.sourceSha,ARTIFACT_ACCEPTED);assert.equal(receipt.sourceTree,ARTIFACT_ACCEPTED_TREE);assert.equal(receipt.moduleBytes,2720982);assert.equal(receipt.moduleSha256,"f347ca179bdf81ffab41146b88db9165d74c2a802fb0b923f30f9ff340740d3f");
 const r=baseline(before);assert.equal(r.activeVersion,API_PREVIOUS);assert.equal(r.latestVersion,RECON_CREATED);assert.equal(r.activeDeployment,RECON_DEPLOYMENT);assert.equal(r.bindingCount,12);assert.equal(r.metadataOnly,true);assert.equal(r.executionAuthorized,false);assert.equal(r.activationAuthorized,false);assert.equal(r.cloudWrites,0);
 assert.ok(!JSON.stringify(r).includes("NEVER_SHOW_SECRET"));
 const bad=[
  x=>{x.worker.id=otherVersion;},
  x=>{x.worker.subdomain.previews_enabled=true;},
  x=>{x.deployments.deployments[0].id=otherVersion;},
  x=>{x.deployments.deployments[0].created_on="2026-12-24T20:31:21.900Z";},
  x=>{x.schedules.schedules.push({cron:"0 0 * * *"});},
  x=>{x.versions.items.reverse();},
  x=>{x.versions.items[0].metadata.source="dash";},
  x=>{x.versions.items[1].annotations={"workers/message":"wrong"};},
  x=>{x.latest.migration_tag=null;},
  x=>{x.previous.migrations={steps:[{new_classes:["NEVER_SHOW_SECRET"]}]};},
  x=>{x.latest.exports_reconciliation={unknown:[]};},
  x=>{x.latest.bindings=[...x.latest.bindings,{name:"ZNECT_RELAY_ENROLLMENT",type:"plain_text",text:"NEVER_SHOW_SECRET"}];},
  x=>{x.active.migration_tag="other";},
  x=>{x.versions.items[2].annotations={"workers/tag":ARTIFACT_ACCEPTED};},
  x=>{x.previous.id=otherVersion;},
 ];
 for(const mutate of bad){const x=structuredClone(before);mutate(x);assert.throws(()=>baseline(x));}
});
test("AFP offline postflight accepts one exact never-deployed new clean metadata row without activation or module claim",async()=>{
 const before=await artifactReviewFixture(),after=artifactReviewAfter(before),f=need("reviewArtifactUploadResult");
 const r=f(before,after,{candidateId:ARTIFACT_NEW_FIXTURE,expectedMessage:ARTIFACT_MESSAGE_FIXTURE});
 assert.equal(r.versionId,ARTIFACT_NEW_FIXTURE);assert.equal(r.activeVersion,API_PREVIOUS);assert.equal(r.priorLatestVersion,RECON_CREATED);assert.equal(r.bindingCount,12);assert.equal(r.deferredMigrationTag,true);assert.equal(r.noPendingMigrations,true);assert.equal(r.noLifecycleReconciliation,true);assert.equal(r.unchangedDeployment,true);assert.equal(r.newVersionMetadataMatch,true);
 assert.equal(r.serverModuleDigestVerified,false);assert.equal(r.executionAuthorized,false);assert.equal(r.activationAuthorized,false);assert.equal(r.noRetry,true);assert.equal(r.cloudWrites,0);assert.ok(!JSON.stringify(r).includes("NEVER_SHOW_SECRET"));
});
test("AFP offline postflight refuses uncertain ID, duplicate creation, changed predecessor/traffic and migration/permission drift",async()=>{
 const before=await artifactReviewFixture(),f=need("reviewArtifactUploadResult"),expected={candidateId:ARTIFACT_NEW_FIXTURE,expectedMessage:ARTIFACT_MESSAGE_FIXTURE};
 for(const wrong of [{candidateId:null},{candidateId:RECON_CREATED},{expectedMessage:"wrong"},{expectedMessage:RECON_UPLOAD_MESSAGE}])assert.throws(()=>f(before,artifactReviewAfter(before),{...expected,...wrong}));
 for(const mutate of [
  x=>{x.versions.items[0].metadata.source="dash";},
  x=>{x.versions.items.unshift({...x.versions.items[0],id:otherVersion,number:11});},
  x=>{x.versions.items[1].annotations["workers/tag"]="e".repeat(40);},
  x=>{x.versions.items[2].metadata.created_on="2026-12-24T19:48:37.999Z";},
  x=>{x.deployments.deployments[0].versions=[{version_id:ARTIFACT_NEW_FIXTURE,percentage:100}];},
  x=>{x.latest.migration_tag="v1";},
  x=>{x.created.migration_tag=null;},
  x=>{x.created.migrations={new_classes:["NEVER_SHOW_SECRET"]};},
  x=>{x.latest.exports_reconciliation={warnings:["NEVER_SHOW_SECRET"]};},
  x=>{x.latest.limits={cpu_ms:30001};},
  x=>{x.created.bindings=x.created.bindings.slice(1);},
  x=>{x.created.id=otherVersion;},
 ]){const x=artifactReviewAfter(before);mutate(x);assert.throws(()=>f(before,x,expected));}
 assert.throws(()=>f(before,before,expected)); // a delayed provider list/read cannot authorize retry
});
test("AFP exact byte matcher fails closed on absent, wrong-size and equal-length wrong module bytes; no upload capability",()=>{
 const f=need("matchesReviewedArtifactModule");
 assert.equal(f(undefined),false);assert.equal(f(Buffer.alloc(2668459)),false);assert.equal(f(Buffer.alloc(2720982)),false);assert.equal(f(new Uint8Array(2720982)),false);
 const r=need("reviewedArtifactModuleReceipt")();assert.ok(Object.isFrozen(r));assert.equal(r.cloudWrites,0);assert.equal(r.activated,false);
});

const A2_PROFILE="enrolled-artifact-api",A2_MODE="--artifact-api-a2",P2_MODE="--artifact-api-p2",A2_RESTORE="--build-only-artifact-api";
const a2Ctx={...context,parent:ARTIFACT_ACCEPTED,baseTree:ARTIFACT_ACCEPTED_TREE};
const p2Build="11111111-1111-4111-8111-111111111111",a2Build="22222222-2222-4222-8222-222222222222",a2Now=Date.parse("2026-12-25T05:10:00.000Z");
const baseA2Values=()=>({accountId:inactiveAccount,candidateHead:context.head,candidateTree:context.tree,reviewedAt:new Date(a2Now-1000).toISOString(),expiresAt:new Date(a2Now+300000).toISOString()});
function artifactA2Approval(mode,state,overrides={}){
 const values={...baseA2Values(),...(mode===A2_MODE?{preflightBuild:p2Build,preflightSha256:state,preflightCompletedAt:new Date(a2Now-2000).toISOString()}:{}),...overrides};
 const compact=need("makeArtifactApiCompact")(values,mode),env=need("artifactApiGuardEnvironment")({WORKERS_CI:"1",WORKERS_CI_BRANCH:context.branch,WORKERS_CI_COMMIT_SHA:context.head,WORKERS_CI_BUILD_UUID:mode===A2_MODE?a2Build:p2Build,PATH:"/usr/bin",ZNECT_NATIVE_ARTIFACT_COMPACT:compact},mode);
 return need("readArtifactApiApproval")(env,a2Ctx,mode,a2Now);
}
function a2LocalReceipt(){
 const r=need("reviewedArtifactModuleReceipt")();
 return {...r,sourceSha:context.head,sourceTree:context.tree,reviewedBase:ARTIFACT_ACCEPTED,reviewedBaseTree:ARTIFACT_ACCEPTED_TREE,buildProfile:A2_PROFILE};
}
test("A2/P2 controller-only profile pins AB1 receipt/product, separate current scope and positive fresh preflight digest",()=>{
 const f=need("nativeBuildProfile"),p=f(A2_PROFILE);assert.equal(p.base,ARTIFACT_ACCEPTED);assert.equal(p.baseTree,ARTIFACT_ACCEPTED_TREE);assert.deepEqual(p.blobs,f(ARTIFACT_BUILD_PROFILE).blobs);assert.equal(Object.keys(p.blobs).length,47);assert.equal(need("checkBuildContext")(a2Ctx,A2_PROFILE),context.head);
 for(const old of ["legacy","enrolled","enrolled-api","enrolled-api-reconcile",RECON_R2_PROFILE,ARTIFACT_BUILD_PROFILE])assert.throws(()=>need("checkBuildContext")(a2Ctx,old));
 const digest="e".repeat(64),v={...baseA2Values(),preflightBuild:p2Build,preflightSha256:digest,preflightCompletedAt:new Date(a2Now-2000).toISOString()},p2=need("makeArtifactApiCompact")(baseA2Values(),P2_MODE),a2=need("makeArtifactApiCompact")(v,A2_MODE);
 assert.ok(p2.startsWith("P2."));assert.ok(a2.startsWith("A2."));assert.ok(("ZNECT_NATIVE_ARTIFACT_COMPACT="+a2+" npm_config_offline=true node deploy/owner/prepare-native-upload.mjs "+A2_MODE).length<400);
 const guard=need("artifactApiGuardEnvironment"),env={WORKERS_CI:"1",WORKERS_CI_BRANCH:context.branch,WORKERS_CI_COMMIT_SHA:context.head,WORKERS_CI_BUILD_UUID:a2Build,PATH:"/usr/bin",ZNECT_NATIVE_ARTIFACT_COMPACT:a2,CLOUDFLARE_API_TOKEN:"NEVER_SHOW_SECRET"};
 const a=artifactA2Approval(A2_MODE,digest);assert.equal(a.values.preflightBuild,p2Build);assert.equal(a.values.preflightSha256,digest);assert.equal(a.values.preflightCompletedAt,new Date(a2Now-2000).toISOString());assert.ok(!JSON.stringify(guard(env,A2_MODE)).includes("NEVER_SHOW_SECRET"));
 for(const bad of [{ZNECT_NATIVE_ARTIFACT_COMPACT:p2},{ZNECT_NATIVE_ARTIFACT_COMPACT:a2.slice(0,-1)+"!"},{ZNECT_NATIVE_API_UPLOAD_COMPACT:"old"},{ZNECT_NATIVE_UPLOAD_COMPACT:"old"},{ZNECT_NATIVE_OWNER_EXPECTED_HEAD:context.head}])assert.throws(()=>guard({...env,...bad},A2_MODE));
 assert.throws(()=>guard(env,P2_MODE));assert.throws(()=>guard(env,A2_RESTORE));assert.throws(()=>need("artifactBuildOnlyEnvironment")(env));
 assert.throws(()=>need("readArtifactApiApproval")(guard(env,A2_MODE),{...a2Ctx,parent:RECON_R2_BASE},A2_MODE,a2Now));assert.throws(()=>need("readArtifactApiApproval")(guard(env,A2_MODE),a2Ctx,A2_MODE,a2Now+600001));
 assert.throws(()=>artifactA2Approval(A2_MODE,digest,{preflightBuild:a2Build}));for(const at of [new Date(a2Now-660000).toISOString(),new Date(a2Now+1000).toISOString(),undefined])assert.throws(()=>artifactA2Approval(A2_MODE,digest,{preflightCompletedAt:at}));assert.throws(()=>need("makeArtifactApiCompact")(baseA2Values(),A2_MODE));
 const r=need("requireArtifactApiArtifact")(a2LocalReceipt(),a2Ctx);assert.equal(r.sourceSha,ARTIFACT_ACCEPTED);assert.throws(()=>need("requireArtifactApiArtifact")({...a2LocalReceipt(),moduleSha256:"f".repeat(64)},a2Ctx));
});
async function a2Fixture({badBefore,badAfter,postThrows=false,noNew=false,reported=true,serverMismatch=false}={}){
 const before=await artifactReviewFixture(),after=artifactReviewAfter(before),calls=[],events=[];let writes=0,uploadedPlan=null;
 const makeMessage=()=>need("artifactApiUploadMessage")(artifactA2Approval(A2_MODE,"e".repeat(64)));
 after.latest.annotations["workers/message"]=makeMessage();after.created.annotations["workers/message"]=makeMessage();after.versions.items[0].annotations["workers/message"]=makeMessage();after.created.verifiedOwnModule=!serverMismatch;
 if(badBefore)badBefore(before);if(badAfter)badAfter(after);
 const read=async role=>{calls.push(role);const row=writes&&!noNew?after:before;if(!Object.hasOwn(row,role))throw Error("fixture route absent");return structuredClone(row[role]);};
 const post=async(id,plan)=>{writes++;uploadedPlan={id,plan};if(postThrows)throw Error("NEVER_SHOW_SECRET");return reported?{id:ARTIFACT_NEW_FIXTURE}:{};};
 const emit=(kind,data)=>events.push({kind,data});
 return {before,after,calls,events,read,post,emit,writes:()=>writes,plan:()=>uploadedPlan};
}
const a2State=async before=>need("artifactApiStateDigest")(before);
test("P2 read-only preflight locks complete verified baseline to actual Build identity, no POST",async()=>{
 const x=await a2Fixture(),a=artifactA2Approval(P2_MODE);
 const r=await need("runArtifactApiPreflight")({ctx:a2Ctx,approval:a,read:x.read,emit:x.emit,now:()=>a2Now});
 assert.equal(r.preflightPassed,true);assert.equal(r.buildUuid,p2Build);assert.equal(r.stateSha256,await a2State(x.before));assert.equal(r.preflightCompletedAt,new Date(a2Now).toISOString());assert.equal(r.activeVersion,API_PREVIOUS);assert.equal(r.latestVersion,RECON_CREATED);assert.equal(r.bindingCount,12);assert.equal(r.cloudWrites,0);assert.equal(x.writes(),0);
 const transport=need("createArtifactApiTransport")({approval:a,authEnv:{CLOUDFLARE_API_TOKEN:"fixture-managed",CLOUDFLARE_ACCOUNT_ID:inactiveAccount},readOnly:true,fetchImpl:async()=>assert.fail("no network in fixture"),versionListReader:()=>[]});
 assert.equal(Object.hasOwn(transport,"post"),false);assert.throws(()=>need("createArtifactApiTransport")({approval:a,authEnv:{CLOUDFLARE_API_TOKEN:"fixture",CLOUDFLARE_ACCOUNT_ID:inactiveAccount},readOnly:false,fetchImpl:async()=>assert.fail()}));
});
test("A2 one exact scoped POST inherits active clean 12, checks prior full P2 snapshot and immediate R2 metadata+server witness",async()=>{
 const x=await a2Fixture(),a=artifactA2Approval(A2_MODE,await a2State(x.before));
 const r=await need("runArtifactApiInactiveUpload")({ctx:a2Ctx,approval:a,receipt:a2LocalReceipt(),verifyArtifact:()=>true,read:x.read,post:x.post,emit:x.emit,now:()=>a2Now});
 assert.equal(x.writes(),1);assert.equal(x.plan().id,RECON_WORKER);const p=x.plan().plan;assert.equal(p.bindings.length,12);assert.ok(p.bindings.every(b=>b.type==="inherit"&&b.version_id===API_PREVIOUS));assert.equal(p.annotations["workers/tag"],ARTIFACT_ACCEPTED);assert.equal(p.annotations["workers/message"],need("artifactApiUploadMessage")(a));
 for(const k of ["migrations","triggers","routes","secrets","vars","deploy","urls","exports_reconciliation"])assert.equal(Object.hasOwn(p,k),false);
 assert.equal(r.versionId,ARTIFACT_NEW_FIXTURE);assert.equal(r.sourceSha,ARTIFACT_ACCEPTED);assert.equal(r.moduleSha256,"f347ca179bdf81ffab41146b88db9165d74c2a802fb0b923f30f9ff340740d3f");assert.equal(r.serverModuleDigestVerified,true);assert.equal(r.deferredMigrationTag,true);assert.equal(r.unchangedDeployment,true);assert.equal(r.uploadInvocations,1);assert.equal(r.activationAuthorized,false);assert.equal(r.noRetry,true);assert.ok(!JSON.stringify(x.events).includes("NEVER_SHOW_SECRET"));
});
test("A2 fails before dispatch on baseline/receipt/scope drift and consumes only one attempt after ambiguity",async()=>{
 const run=(x,a,overrides={})=>need("runArtifactApiInactiveUpload")({ctx:a2Ctx,approval:a,receipt:a2LocalReceipt(),verifyArtifact:()=>true,read:x.read,post:x.post,emit:x.emit,now:()=>a2Now,...overrides});
 const good=await a2Fixture(),digest=await a2State(good.before),scope=artifactA2Approval(A2_MODE,digest);
 for(const x of [await a2Fixture({badBefore:b=>{b.latest.migration_tag=null;}}),await a2Fixture({badBefore:b=>{b.versions.items[2].annotations["workers/message"]="changed";}})]){await assert.rejects(run(x,scope));assert.equal(x.writes(),0);}
 const stale=await a2Fixture();await assert.rejects(run(stale,artifactA2Approval(A2_MODE,"e".repeat(64))));assert.equal(stale.writes(),0);
 const badReceipt=await a2Fixture();await assert.rejects(run(badReceipt,scope,{receipt:{...a2LocalReceipt(),moduleBytes:1}}));assert.equal(badReceipt.writes(),0);
 for(const x of [await a2Fixture({postThrows:true}),await a2Fixture({reported:false}),await a2Fixture({noNew:true}),await a2Fixture({serverMismatch:true}),await a2Fixture({badAfter:b=>{b.latest.migrations={steps:["NEVER_SHOW_SECRET"]};}})]){await assert.rejects(run(x,scope),/native_owner_artifact_api_reconcile_required/);assert.equal(x.writes(),1);assert.equal(x.events.filter(e=>e.kind==="ATTEMPT").length,1);const blocked=x.events.find(e=>e.kind==="RECONCILE_REQUIRED");assert.equal(blocked.data.noRetry,true);assert.equal(blocked.data.activationAuthorized,false);assert.ok(!JSON.stringify(x.events).includes("NEVER_SHOW_SECRET"));}
});
test("P2 transport permits fixed GET routes only, rejects mismatch and no unmanaged module upload",async()=>{
 const a=artifactA2Approval(P2_MODE),x=await a2Fixture(),calls=[];
 const response=r=>new Response(JSON.stringify({success:true,errors:[],result:r}),{status:200,headers:{"Content-Type":"application/json"}});
 const fetchImpl=async(url,init)=>{calls.push({url,method:init.method,redirect:init.redirect});const u=new URL(url);assert.equal(u.origin,"https://api.cloudflare.com");assert.equal(init.method,"GET");assert.equal(init.redirect,"error");if(u.pathname.endsWith("/workers/znect-ci-bridge"))return response(x.before.worker);if(u.pathname.endsWith("/deployments"))return response(x.before.deployments);if(u.pathname.endsWith("/schedules"))return response(x.before.schedules);if(u.pathname.endsWith("/latest"))return response(x.before.latest);if(u.pathname.endsWith(API_PREVIOUS))return response(x.before.active);if(u.pathname.endsWith(RECON_PRIOR))return response(x.before.stale);if(u.pathname.endsWith(RECON_CREATED))return response(x.before.previous);assert.fail("unexpected fixed URL");};
 const authEnv={CLOUDFLARE_API_TOKEN:"fixture-managed",CLOUDFLARE_ACCOUNT_ID:inactiveAccount};
 const transport=need("createArtifactApiTransport")({approval:a,authEnv,readOnly:true,fetchImpl,versionListReader:()=>[...x.before.versions.items].reverse()});
 const r=await need("runArtifactApiPreflight")({ctx:a2Ctx,approval:a,read:transport.read,emit:()=>{},now:()=>a2Now});assert.equal(r.preflightPassed,true);assert.ok(calls.length>=7);assert.equal(Object.hasOwn(transport,"post"),false);
 await assert.rejects(transport.read("created",RECON_WORKER,ARTIFACT_NEW_FIXTURE));await assert.rejects(transport.read("active",RECON_WORKER,RECON_CREATED));
 assert.throws(()=>need("createArtifactApiTransport")({approval:artifactA2Approval(A2_MODE,"e".repeat(64)),authEnv,moduleBytes:Buffer.alloc(2720982),fetchImpl,versionListReader:()=>[]}));
});
