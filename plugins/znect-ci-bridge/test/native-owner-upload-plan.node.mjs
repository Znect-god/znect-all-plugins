import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync,unlinkSync,lstatSync,existsSync,realpathSync} from "node:fs";
import {join,relative,sep} from "node:path";
import {spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
let sut;
try { sut = await import("../deploy/owner/prepare-native-upload.mjs"); } catch (e) { if (e.code !== "ERR_MODULE_NOT_FOUND") throw e; }
const need = (name) => { assert.equal(typeof sut?.[name], "function", "missing native owner guard " + name); return sut[name]; };
const BASE="15de2f29e61babd9afedc95c8722ac759212b01e", OLD="3d98a90b-62a1-4b0d-9255-57afd6b22391", OLD_SOURCE="1639385177bab7f007c345d800d55148b468f387";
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
