/**
 * Native owner CI Bridge 2.0 build-only adapter for the existing Worker.
 * Default modes never upload, deploy, create resources or read credentials.
 * The separately authorized inactive-only mode reconstructs the exact prior
 * accepted module, verifies the old deployment and uses the existing managed
 * Build authorization for one Wrangler versions-upload invocation, no activation.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, accessSync, constants, mkdtempSync, mkdirSync, readdirSync, lstatSync, realpathSync, existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve, relative, sep, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const BASE="7a3bd680862e1cf37ec99e0d40227d41d3577490", PRIOR_ENGINEERING=51620805946;
const OLD="3d98a90b-62a1-4b0d-9255-57afd6b22391", OLD_SOURCE="1639385177bab7f007c345d800d55148b468f387";
const REQUEST="native-owner-one-shot-20261224-01", WORKER="znect-ci-bridge";
const ROOT_PREFIX="plugins/znect-ci-bridge/", PUBLIC_REPO="https://github.com/Znect-god/znect-all-plugins.git";
const ALLOWED=["documentation/IMPLEMENTATION_ROADMAP.md","deploy/owner/prepare-native-upload.mjs","test/native-owner-upload-plan.node.mjs"];
const PIN={wrangler:"4.160.0",workerd:"1.20261110.1",miniflare:"5.20261110.0-beta",typescript:"5.9.3",vitest:"5.1.0"};
const BLOBS={
 "wrangler.toml":"e684f83db97feb0dddf3a3d6b475f3d48486f89d",
 "src/native-owner-worker.ts":"b29f2af75b743dfe4de483b0f82f5c47443174db",
 "src/index.ts":"288dcf9af784cba4a1f06c719407f34df319488e",
 "package.json":"9eb5c578663c61a9b8f86300a3495d631503b68e",
 "package-lock.json":"46be5d17752d8de8b5ea8bd2956902a8b7f976c2",
 "scripts/configured-relay.mjs":"a69a1030aeb9ea3653eb95967094af5e8cbef2f0",
 "src/configured-relay.ts":"9a34283db96ff23051f3bc818adc0451a4e5e84d",
 "scripts/configured-relay.d.mts":"cead8528411db8bde3091a0f51d0d6a484d5a33d",
 "test/configured-relay-product.node.mjs":"92bb2980b85b3aae47774f83b337fca814ddc83f",
 "test/sealed-relay-v2.node.mjs":"411b6dbb68d5ca19c0cba514345d8e8b7050fc38",
};
// The previous one-shot upload controller stays frozen. This distinct profile
// permits only dry-run of a reviewed product base and its controller/test/map
// direct child, never the prior upload receipt or authorization.
const ENROLLED_BASE="ae3b21feac787f6c868128df130b563f5a2ad36a", ENROLLED_BASE_TREE="f811d1027d21a71f08cb9670823a838aa307bebf";
const ENROLLED_BLOBS=Object.freeze({
 ...BLOBS,
 "scripts/sealed-relay.mjs":"36f0ddbdfa2f0642e736b8dabcfe346430fac88a",
 "scripts/configured-relay.mjs":"08ab8b8bc9ddc74cec206d3523b4b6067f18e503",
 "test/sealed-relay.node.mjs":"57d7b6ec4df91eab58bae65d31c4d4d7e1c32fc3",
 "scripts/owner-relay-control-storage.mjs":"662436c2f62fa6325c62eadb7f74fb11aa3c394f",
 "scripts/owner-relay-control-storage.d.mts":"f13c8c5bebefaa08d4fc8415c4e384751d201a93",
 "test/owner-relay-control-storage.node.mjs":"415972efce1e094839c77086282f2f55d1d3907f",
 "src/events.ts":"8c8b60ec8a6221ab0a4dcc4260c6fd5c6593827d",
 "scripts/stage-edition.mjs":"81ebba7513feff08374e52f97206cb1e194bdc28",
 "scripts/configured-relay.d.mts":"41c120e4f0a57edaad082766d14c1d654aefa978",
 "scripts/sealed-relay-v2.mjs":"8b9524b0b2ab3e807b75d4b9ceb8da192bea8bf1",
 "test/sealed-relay-v2.node.mjs":"c7bc683be3acc94bbe563d03852d933998227576",
 "scripts/owner-relay-enrollment-scheduler.mjs":"11c09fc7e2cb8955dddc8fcbf7070a18b6248a24",
 "src/network-budget.ts":"9ae8a6e3428bb476a324333ace755762257f9d95",
 "src/configured-relay.ts":"769bf5998e2336eb8ae4f0afe7a31830a0e906ea",
 "scripts/owner-relay-enrollment-scheduler.d.mts":"7408ed8c47e0813c15bc31b5bd7f470804f3e7cc",
 "scripts/owner-relay-mailbox.mjs":"a2e18ad5b7d4f9640b2e79f1d87c53a548dcfa40",
 "scripts/owner-relay-mailbox.d.mts":"631c5dc0364d72e7f8c70a8501887727c4003f99",
 "scripts/owner-relay-terminal-selection.mjs":"a3f01180151a8afeeaa5a19587e4f03545819e23",
 "scripts/owner-relay-terminal-selection.d.mts":"49bd12d5cd405985117ac99d6b06e09f17017e58",
 "test/owner-relay-mailbox.node.mjs":"3ae28dca3a9281689ee03551ec73b97fba06b77d",
 "test/owner-relay-network-budget.node.mjs":"259aed2c2c26e71266ee5a09e8c2ff9d523d4b08",
 "test/network-budget.test.ts":"095c4bbc9abc4d95df8a2f8654ddf030da04aa43",
 "test/configured-relay-runtime.test.ts":"48a1e9d2bb4d5a6b9509e83cdc6ca90d2f88ee1d",
 "README_FOR_AI.md":"faacc6f8ed516b0ee19bc58ac8fd986f17928dd7",
 "documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md":"faacc6f8ed516b0ee19bc58ac8fd986f17928dd7",
 "templates/znect-ai/README_FOR_AI.md":"ca20e4fee747296a1d5490143a576590c0fd5639",
 "src/ai-tutor.ts":"90c491a1a72b7026f0f7f996840cf0904a004975",
 "documentation/CONFIGURED_RELAY.md":"716dbb87ab7cee2fc6882142cda65859d72e6d36",
});
const ensure=(ok,code)=>{if(!ok)throw Error(code);};
const LEGACY_PROFILE=Object.freeze({base:BASE,baseTree:null,blobs:Object.freeze(BLOBS),priorEngineeringRun:PRIOR_ENGINEERING});
const ENROLLED_PROFILE=Object.freeze({base:ENROLLED_BASE,baseTree:ENROLLED_BASE_TREE,blobs:ENROLLED_BLOBS,priorEngineeringRun:null});
export function nativeBuildProfile(profile="legacy"){
 ensure(profile==="legacy"||profile==="enrolled","native_owner_build_profile");
 return profile==="legacy"?LEGACY_PROFILE:ENROLLED_PROFILE;
}
const sha40=/^[a-f0-9]{40}$/,sha64=/^[a-f0-9]{64}$/;
const hash=(bytes)=>createHash("sha256").update(bytes).digest("hex");
const gitBlob=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));

function checkExpected({ci,branch,buildSha,expectedHead,expectedTree}){
 ensure(ci==="1"&&branch==="ci-bridge-2.0"&&sha40.test(buildSha||"")&&sha40.test(expectedHead||"")&&sha40.test(expectedTree||"")&&buildSha===expectedHead,"native_owner_expected_pins");
}
export function checkBuildContext(x,profile="legacy") {
 const reviewed=nativeBuildProfile(profile);
 ensure(x&&typeof x==="object","native_owner_context");checkExpected(x);
 ensure(x.head===x.expectedHead&&x.tree===x.expectedTree&&x.parent===reviewed.base&&(reviewed.baseTree===null||x.baseTree===reviewed.baseTree)&&x.baseIsAncestor===true&&x.trackedClean===true,"native_owner_context");
 ensure(Array.isArray(x.changedPaths)&&new Set(x.changedPaths).size===x.changedPaths.length&&same([...x.changedPaths].sort(),[...ALLOWED].sort()),"native_owner_source_drift");
 return x.head;
}

// Git reads emit only fixed local stage codes on errors. A missing direct parent
// in a demonstrably shallow public checkout permits one credential-free fetch
// of the exact reviewed candidate, never a branch move or a blind retry.
export function inspectNativeCheckout(root,env,runGit,profile="legacy"){
 const reviewed=nativeBuildProfile(profile),base=reviewed.base;
 const pin={ci:env.WORKERS_CI,branch:env.WORKERS_CI_BRANCH,buildSha:env.WORKERS_CI_COMMIT_SHA,expectedHead:env.ZNECT_NATIVE_OWNER_EXPECTED_HEAD,expectedTree:env.ZNECT_NATIVE_OWNER_EXPECTED_TREE};
 checkExpected(pin);
 const call=(code,cwd,args,optional=false,timeout=5000)=>{
   let r;try{r=runGit(cwd,args,timeout);}catch{throw Error(code);}
   ensure(r&&Number.isInteger(r.status)&&typeof r.stdout==="string"&&(optional||r.status===0),code);return r;
 };
 const get=(code,cwd,args)=>call(code,cwd,args).stdout.trim();
 const repoRoot=get("native_owner_git_root",root,["rev-parse","--show-toplevel"]);
 ensure(repoRoot.startsWith("/")&&resolve(repoRoot,ROOT_PREFIX)===resolve(root),"native_owner_git_root");
 const identity=()=>{
   const head=get("native_owner_git_head",repoRoot,["rev-parse","--verify","HEAD"]);
   ensure(head===pin.expectedHead,"native_owner_git_head_mismatch");
   const tree=get("native_owner_git_tree",repoRoot,["rev-parse","--verify","HEAD^{tree}"]);
   ensure(tree===pin.expectedTree,"native_owner_git_tree_mismatch");
   const raw=call("native_owner_git_commit",repoRoot,["cat-file","-p",head]).stdout,headerEnd=raw.indexOf("\n\n");
   ensure(headerEnd>=0,"native_owner_git_commit_header");
   const header=raw.slice(0,headerEnd).split("\n"),parents=header.filter(l=>l.startsWith("parent ")),trees=header.filter(l=>l.startsWith("tree "));
   ensure(parents.length===1&&parents[0]==="parent "+base&&trees.length===1&&trees[0]==="tree "+tree,"native_owner_git_parent_mismatch");
   return {head,tree,parent:base};
 };
 const before=identity();
 const shallow=get("native_owner_git_shallow_probe",repoRoot,["rev-parse","--is-shallow-repository"]);
 ensure(shallow==="true"||shallow==="false","native_owner_git_shallow_probe");
 const hasBase=()=>call("native_owner_git_base_probe",repoRoot,["cat-file","-e",base+"^{commit}"],true).status===0;
 const ancestor=()=>call("native_owner_git_ancestry",repoRoot,["merge-base","--is-ancestor",base,before.head],true).status===0;
 let shallowRecovered=false;
 if(!hasBase()||!ancestor()){
   ensure(shallow==="true","native_owner_git_base_unavailable");
   // The public repository requires no credentials. Refuse configured URL
   // rewrites; suppress all raw Git output and keep tracked refs untouched.
   const rewrite=call("native_owner_git_url_config",repoRoot,["config","--local","--includes","--name-only","--get-regexp","^url\\..*\\.insteadof$"],true);
   ensure(rewrite.status===1,"native_owner_git_url_rewrite");
   call("native_owner_git_shallow_fetch_failed",repoRoot,["-c","protocol.allow=never","-c","protocol.https.allow=always","-c","credential.helper=","-c","http.extraHeader=","-c","http.followRedirects=false","-c","http.sslVerify=true","fetch","--depth=2","--no-tags","--no-recurse-submodules","--no-write-fetch-head","--no-auto-gc",PUBLIC_REPO,before.head],false,90000);
   ensure(hasBase()&&ancestor(),"native_owner_git_shallow_base_unavailable");shallowRecovered=true;
 }
 const baseTree=reviewed.baseTree===null?null:get("native_owner_git_base_tree",repoRoot,["rev-parse","--verify",base+"^{tree}"]);
 ensure(baseTree===reviewed.baseTree,"native_owner_git_base_tree_mismatch");
 const status=call("native_owner_git_status",repoRoot,["status","--porcelain","--untracked-files=no"]).stdout;
 const diff=call("native_owner_git_diff",repoRoot,["diff","--name-status","-z","--no-renames",base,before.head,"--"]).stdout;
 const fields=diff.split("\0");ensure(fields.pop()===""&&fields.length%2===0,"native_owner_git_diff_format");
 const paths=[];for(let i=0;i<fields.length;i+=2){ensure(fields[i]==="M"&&fields[i+1].startsWith(ROOT_PREFIX),"native_owner_source_drift");paths.push(fields[i+1].slice(ROOT_PREFIX.length));}
 const after=identity();ensure(same(before,after),"native_owner_git_checkout_drift");
 const ctx={...pin,...after,...(baseTree===null?{}:{baseTree}),baseIsAncestor:true,trackedClean:status.trim()==="",changedPaths:paths,shallowRecovered};
 checkBuildContext(ctx,profile);return ctx;
}
// Canonical Combined config deliberately not reused: it chooses index.ts and
// proposes SETUP_STORE/v2. The existing native owner has only EVENT_STORE and
// already exported ZnectNativeReadV2. This candidate config is for dry run ONLY;
// no migration, lifecycle exports, bindings recreation, routes or credentials.
export function makeBuildConfig(){
 return {name:WORKER,main:"../src/native-owner-worker.ts",compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],keep_vars:true,upload_source_maps:false,durable_objects:{bindings:[{name:"EVENT_STORE",class_name:"BuildEventStore"}]},ratelimits:[{name:"MCP_RATE_LIMITER",namespace_id:"2026111101",simple:{limit:60,period:60}}]};
}

export function bundleReceipt(files,ctx,profile="legacy"){
 const reviewed=nativeBuildProfile(profile);checkBuildContext(ctx,profile);
 ensure(Array.isArray(files)&&files.length===1,"native_owner_module_inventory");
 const f=files[0];
 ensure(f&&["native-owner-worker.js","index.js"].includes(f.name)&&Buffer.isBuffer(f.bytes)&&f.bytes.length>100000&&f.bytes.length<=12*1024*1024,"native_owner_module_invalid");
 return {sourceSha:ctx.head,sourceTree:ctx.tree,reviewedBase:reviewed.base,priorEngineeringRun:reviewed.priorEngineeringRun,...(reviewed.baseTree===null?{}:{reviewedBaseTree:reviewed.baseTree,buildProfile:profile}),moduleSha256:hash(f.bytes),moduleBytes:f.bytes.length,moduleName:f.name};
}
const EXPECTED_BINDINGS=[
 {name:"EVENT_STORE",type:"durable_object_namespace",className:"BuildEventStore",namespaceId:"25b71bc4e4a94fc7b503b8a396821a0e"},
 {name:"MCP_RATE_LIMITER",type:"ratelimit",namespaceId:"2026111101",limit:60,period:60},
 ...["CIRCLECI_TOKEN","MCP_ACCESS_TOKEN","WEB_ACCESS_TOKEN","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_PRIVATE_RELAY_PILOT","ZNECT_PROJECT_REGISTRY","ZNECT_RELAY_POLICY"].map(name=>({name,type:"secret_text"})),
 ...["ZNECT_OWNER_FULL_LOG_EXPORTS","ZNECT_RELAY_SEALED_GRANT"].map(name=>({name,type:"plain_text"})),
];
const sorted=rows=>[...rows].sort((a,b)=>String(a.name).localeCompare(String(b.name)));

// No secret values accepted, no writes, and no transport. Native versions can
// preserve storage only if the exact existing deployment, latest predecessor,
// binding inventory and runtime settings are independently rechecked. This
// method deliberately DOES NOT authorize or execute its suggested command.
export function reviewUploadPlan(p,r,ctx,now) {
 const head=checkBuildContext(ctx);
 ensure(p?.worker===WORKER&&p.currentVersion===OLD&&p.latestVersion===OLD&&p.currentSource===OLD_SOURCE&&same(p.allocation,[{version_id:OLD,percentage:100}]),"native_owner_baseline_drift");
 ensure(p.compatibilityDate==="2026-11-11"&&same(p.compatibilityFlags,["nodejs_compat"])&&Array.isArray(p.bindings)&&same(sorted(p.bindings),sorted(EXPECTED_BINDINGS)),"native_owner_binding_drift");
 ensure(["protected","disabled"].includes(p.versionUrls)&&p.runtimeReviewed===true&&Number.isFinite(now)&&Number.isFinite(p.reviewTime)&&now>=p.reviewTime&&now-p.reviewTime<=600000,"native_owner_runtime_review");
 ensure(p.requestId===REQUEST&&p.candidateHead===head&&p.candidateTree===ctx.tree&&p.controllerEngineeringVerified===true,"native_owner_request_not_reviewed");
 ensure(r?.sourceSha===head&&r.sourceTree===ctx.tree&&r.reviewedBase===BASE&&r.priorEngineeringRun===PRIOR_ENGINEERING&&r.fullCheckPassed===true&&r.guardCheckPassed===true&&sha64.test(r.moduleSha256||"")&&Number.isSafeInteger(r.moduleBytes)&&r.moduleBytes>100000&&r.moduleBytes<=12*1024*1024&&["native-owner-worker.js","index.js"].includes(r.moduleName)&&p.reviewedModuleSha256===r.moduleSha256&&p.reviewedModuleBytes===r.moduleBytes,"native_owner_artifact_not_reviewed");
 return {operation:"versions upload",expectedBaseline:OLD,sourceSha:head,sourceTree:ctx.tree,reviewedBase:BASE,priorEngineeringRun:PRIOR_ENGINEERING,moduleSha256:r.moduleSha256,moduleBytes:r.moduleBytes,
   // A future operator/controller has to prove exact full version metadata and
   // prepare the immutable single-module upload input. No file generated here.
   args:["versions","upload","--config",".native-owner-reviewed/wrangler.upload.json","--no-bundle","--keep-vars","--experimental-auto-create=false","--tag",head,"--message",REQUEST],
   requiresCompleteRuntimeReceipt:true,requiresSeparateOperatorActivation:true,trafficChanged:false,executionAuthorized:false};
}

// package.json and package-lock.json are exact pinned blobs. Explicitly
// verify the four script expansions (and lack of implicit hooks) before
// using their equivalent locked Node entry points. No shell or npm launcher.
const RELAY_TESTS=["test/private-report-relay.node.mjs","test/private-pilot-scheduler.node.mjs","test/configured-relay.node.mjs","test/relay-product-identity.node.mjs","test/configured-relay-product.node.mjs","test/sealed-relay.node.mjs","test/sealed-relay-v2.node.mjs","test/run-report-client.node.mjs"];
const REPAIR_TESTS=["test/repair-contribution.node.mjs"];
const ENROLLED_TESTS=["test/owner-relay-control-storage.node.mjs","test/owner-relay-mailbox.node.mjs","test/owner-relay-network-budget.node.mjs"];
export function pinnedEngineeringPlan(manifest,lock,profile="legacy"){
 nativeBuildProfile(profile);
 const scripts=manifest?.scripts,packages=lock?.packages;
 const expected={typecheck:"tsc --noEmit",test:"vitest run","test:relay":"node --test "+RELAY_TESTS.join(" "),"test:repair":"node --test "+REPAIR_TESTS.join(" "),check:"npm run typecheck && npm run test && npm run test:relay && npm run test:repair"};
 ensure(scripts&&Object.entries(expected).every(([name,script])=>scripts[name]===script&&!Object.hasOwn(scripts,"pre"+name)&&!Object.hasOwn(scripts,"post"+name)),"native_owner_engineering_scripts_drift");
 ensure(packages?.["node_modules/typescript"]?.version===PIN.typescript&&packages?.["node_modules/typescript"]?.bin?.tsc==="bin/tsc"&&packages?.["node_modules/vitest"]?.version===PIN.vitest&&packages?.["node_modules/vitest"]?.bin?.vitest==="vitest.mjs","native_owner_engineering_bin_drift");
 return {typecheck:["node_modules/typescript/bin/tsc","--noEmit"],test:["node_modules/vitest/vitest.mjs","run"],"test:relay":["--test",...RELAY_TESTS],"test:repair":["--test",...REPAIR_TESTS],...(profile==="enrolled"?{"test:enrollment":["--experimental-transform-types","--test",...ENROLLED_TESTS]}:{})};
}
// npm lockfile bin metadata omits the upstream leading "./". The exact
// pinned upstream package manifests use it. Admit only those two literal
// spellings, and require the actual regular entry inside the exact local
// package directory (not a symlink, alias or traversal).
export function verifyInstalledEngineeringBin(root,name,installed){
 const expected=name==="typescript"?{key:"tsc",bin:"bin/tsc"}:name==="vitest"?{key:"vitest",bin:"vitest.mjs"}:undefined;
 ensure(expected,"native_owner_engineering_bin_unknown_package");
 const prefix="native_owner_engineering_bin_"+name+"_";
 ensure(installed?.name===name&&installed?.version===PIN[name],prefix+"package_pin");
 const value=installed?.bin?.[expected.key];
 ensure(typeof value==="string",prefix+"metadata_shape");
 ensure(value===expected.bin||value==="./"+expected.bin,prefix+"metadata_literal");
 let rootReal,modulesReal,pkgReal,manifestReal,fileReal,pkgStat,manifestStat,fileStat;
 try{
  rootReal=realpathSync(root);
  const modules=join(root,"node_modules"),pkg=join(modules,name),manifest=join(pkg,"package.json"),file=join(pkg,expected.bin);
  modulesReal=realpathSync(modules);pkgReal=realpathSync(pkg);manifestReal=realpathSync(manifest);fileReal=realpathSync(file);
  pkgStat=lstatSync(pkg);manifestStat=lstatSync(manifest);fileStat=lstatSync(file);
 }catch{throw Error(prefix+"filesystem");}
 ensure(modulesReal===join(rootReal,"node_modules")&&pkgReal===join(modulesReal,name)&&pkgStat.isDirectory()&&!pkgStat.isSymbolicLink(),prefix+"package_path");
 ensure(manifestReal===join(pkgReal,"package.json")&&manifestStat.isFile()&&!manifestStat.isSymbolicLink(),prefix+"manifest_path");
 ensure(fileReal===join(pkgReal,expected.bin)&&fileStat.isFile()&&!fileStat.isSymbolicLink(),prefix+"entry_path");
 return true;
}
function readReviewed(root,path,blobs){
 const b=readFileSync(join(root,path));ensure(gitBlob(b)===blobs[path],"native_owner_reviewed_blob_drift");return b;
}
function verifyPins(root,profile="legacy"){
 const blobs=nativeBuildProfile(profile).blobs;
 for(const path of Object.keys(blobs))readReviewed(root,path,blobs);
 const m=JSON.parse(readReviewed(root,"package.json",blobs)), l=JSON.parse(readReviewed(root,"package-lock.json",blobs)), p=l.packages;
 ensure(["wrangler","typescript","vitest"].every(name=>m.devDependencies?.[name]===PIN[name]&&p?.[""]?.devDependencies?.[name]===PIN[name])&&Object.entries(PIN).every(([n,v])=>p?.["node_modules/"+n]?.version===v)&&p?.["node_modules/wrangler"]?.dependencies?.workerd===PIN.workerd&&p?.["node_modules/wrangler"]?.dependencies?.miniflare===PIN.miniflare,"native_owner_lock_drift");
 return pinnedEngineeringPlan(m,l,profile);
}
function readGitContext(root,env,profile="legacy"){
 const gitEnv={PATH:env.PATH||"/usr/bin:/bin",LANG:"C",GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_OPTIONAL_LOCKS:"0",GIT_ALLOW_PROTOCOL:"https"};
 return inspectNativeCheckout(root,env,(cwd,args,timeout)=>{
   const r=spawnSync("git",args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout,maxBuffer:2*1024*1024,env:gitEnv});
   if(r.error)throw Error("git_process_failure");
   return {status:r.status,stdout:r.stdout||""};
 },profile);
}
export function classifyCheckOutput(raw,phase,known){
 // Only extract fixed categories, numeric identifiers and paths already known
 // from the exact reviewed public checkout. Never emit raw child output.
 raw=String(raw);if(raw.length>1024*1024)raw=raw.slice(0,512*1024)+"\n"+raw.slice(-512*1024);raw=raw.replace(/\x1b\[[0-9;]*m/g,"");
 const ts=[],files=[],tap=[],categories=[];
 const knownErrors=["AssertionError","TypeError","ReferenceError","SyntaxError","ERR_MODULE_NOT_FOUND","MODULE_NOT_FOUND","ERR_REQUIRE_ESM","ERR_DLOPEN_FAILED","ERR_UNKNOWN_BUILTIN_MODULE","ERR_PACKAGE_PATH_NOT_EXPORTED","ERR_TEST_FAILURE","ENOENT","EACCES","EPERM","ETIMEDOUT","ENOBUFS","ERR_CHILD_PROCESS_STDIO_MAXBUFFER"];
 const limit=40;
 for(const x of knownErrors)if(new RegExp("\\b"+x+"\\b").test(raw))categories.push(x);
 for(const l of raw.split(/\r?\n/)){
   if(phase==="typecheck"&&ts.length<limit){
      const m=l.match(/^([A-Za-z0-9_./-]+)\(([1-9]\d{0,6}),([1-9]\d{0,6})\): error TS([1-9]\d{2,4}):/)||l.match(/^([A-Za-z0-9_./-]+):([1-9]\d{0,6}):([1-9]\d{0,6}) - error TS([1-9]\d{2,4}):/);
      if(m&&known.has(m[1]))ts.push({file:m[1],line:Number(m[2]),column:Number(m[3]),code:Number(m[4])});
      else {const g=l.match(/^error TS([1-9]\d{2,4}):/);if(g)ts.push({code:Number(g[1])});}
   }
   if(phase==="test"&&files.length<limit){
      const m=l.match(/^\s*FAIL\s+([A-Za-z0-9_./-]+)(?:\s|$)/);
      if(m&&known.has(m[1])&&!files.includes(m[1]))files.push(m[1]);
   }
   if((phase==="test:relay"||phase==="test:repair"||phase==="test:enrollment"||phase==="guard")&&tap.length<limit){
      const m=l.match(/^not ok ([1-9]\d{0,6})(?:\s|$)/);
      if(m&&!tap.includes(Number(m[1])))tap.push(Number(m[1]));
   }
 }
 return {ts,files,tap,categories};
}
function checkProcessStatus(r){
 return {status:Number.isInteger(r?.status)&&r.status>=0&&r.status<=255?r.status:null,signal:["SIGTERM","SIGKILL","SIGABRT","SIGINT"].includes(r?.signal)?r.signal:null,error:["ENOENT","EACCES","EPERM","ETIMEDOUT","ENOBUFS","ERR_CHILD_PROCESS_STDIO_MAXBUFFER"].includes(r?.error?.code)?r.error.code:r?.error?"PROCESS_ERROR":null};
}
const checkPassed=r=>!!r&&!r.error&&r.status===0;
const safeCheckOutput=(r,phase,known)=>({...checkProcessStatus(r),stdout_chars:typeof r?.stdout==="string"?r.stdout.length:0,stderr_chars:typeof r?.stderr==="string"?r.stderr.length:0,...classifyCheckOutput((r?.stdout||"")+"\n"+(r?.stderr||""),phase,known)});
const diagnosticEmit=(kind,data)=>console.log("NATIVE_OWNER_DIAG_"+kind+" "+JSON.stringify(data));
// Exact package.json check remains four sequential scripts. The enrolled dry-run
// adds its concrete native suites under the same deadline; no phase is skipped.
export function runEngineeringChecks(run,known,emit=diagnosticEmit,now=Date.now,profile="legacy"){
 nativeBuildProfile(profile);const deadline=now()+240000;
 for(const phase of ["typecheck","test","test:relay","test:repair",...(profile==="enrolled"?["test:enrollment"]:[])]){
  const remaining=deadline-now();
  if(remaining<=0){emit("FAILED",{phase,error:"ETIMEDOUT"});throw Error("native_owner_full_check_failed");}
  const start=now();let r;
  try{r=run(phase,remaining);}catch{emit("FAILED",{phase,error:"PROCESS_ERROR"});throw Error("native_owner_full_check_failed");}
  if(!checkPassed(r)){emit("FAILED",{phase,elapsed_ms:now()-start,...safeCheckOutput(r,phase,known)});throw Error("native_owner_full_check_failed");}
  emit("PASS",{phase,elapsed_ms:now()-start});
 }
 return true;
}
function readDiagnosticPaths(root,env){
 const gitEnv={PATH:env.PATH||"/usr/bin:/bin",LANG:"C",GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_OPTIONAL_LOCKS:"0",GIT_ALLOW_PROTOCOL:"https"};
 const r=spawnSync("git",["ls-files","-z","--","src","test","scripts"],{cwd:root,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:10000,maxBuffer:2*1024*1024,env:gitEnv});
 ensure(checkPassed(r),"native_owner_diagnostic_paths");
 const paths=new Set((r.stdout||"").split("\0").map(x=>x.startsWith(ROOT_PREFIX)?x.slice(ROOT_PREFIX.length):x).filter(x=>/^(src|test|scripts)\/[A-Za-z0-9_./-]+\.(?:ts|mts|js|mjs|cts|cjs)$/.test(x)&&!x.includes("..")));
 ensure(paths.size>0,"native_owner_diagnostic_paths");return paths;
}
// Runtime-test staging deliberately rejects output inside the source checkout.
// Keep the temporary private HOME/TMPDIR outside the entire verified Git tree;
// the separate generated Wrangler config/bundle must retain its relative entry.
const outsideCheckout=(root,path)=>{const r=relative(root,path);return r===".."||r.startsWith(".."+sep)||isAbsolute(r);};
const samePrivateDirectory=(path,st)=>st.isDirectory()&&!st.isSymbolicLink()&&typeof process.getuid==="function"&&st.uid===process.getuid()&&(st.mode&0o077)===0&&realpathSync(path)===path;
export function withNativeCheckScratch(repoRoot,tempBase,operation){
 let root,base;
 try{root=realpathSync(repoRoot);base=realpathSync(tempBase);}catch{throw Error("native_owner_scratch_base");}
 ensure(outsideCheckout(root,base),"native_owner_scratch_inside_source");
 const baseStat=lstatSync(tempBase);
 ensure(baseStat.isDirectory()&&!baseStat.isSymbolicLink()&&base===resolve(tempBase),"native_owner_scratch_base_alias");
 let scratch,initial;
 try{scratch=mkdtempSync(join(base,"znect-native-owner-check-"));initial=lstatSync(scratch);}
 catch{throw Error("native_owner_scratch_create");}
 // The fresh mkdtemp path is exclusively ours; never delete an aliased or
 // replaced path, including if a child unexpectedly changes the filesystem.
 try{
  ensure(outsideCheckout(root,scratch)&&samePrivateDirectory(scratch,initial),"native_owner_scratch_identity");
  return operation(scratch);
 }finally{
  let current;try{current=lstatSync(scratch);}catch{throw Error("native_owner_scratch_cleanup_identity");}
  ensure(samePrivateDirectory(scratch,current)&&current.dev===initial.dev&&current.ino===initial.ino,"native_owner_scratch_cleanup_identity");
  try{rmSync(scratch,{recursive:true,force:false});}catch{throw Error("native_owner_scratch_cleanup");}
 }
}

// Accepted product source is immutable; only this operator controller, its
// guard test and roadmap may change in a direct child. Do not mistake a new
// controller commit for a fresh full engineering acceptance of the runtime.
export const NATIVE_ACCEPTED_RECEIPT=Object.freeze({
 buildId:"2e264296-02f9-493d-9178-2f65614c7734",sourceSha:"7a3bd680862e1cf37ec99e0d40227d41d3577490",sourceTree:"4f53256b120d54b9661da2934eb1d36967fa2be1",
 reviewedBase:"15de2f29e61babd9afedc95c8722ac759212b01e",moduleName:"native-owner-worker.js",moduleBytes:2588220,moduleSha256:"e8aac83eca37092af90a848fab60c341cf50b2fa1c08f07c16984e5d2fae34ae"
});
const UPLOAD_REQUEST="native-owner-inactive-20261224-01";
// Locked Wrangler internally retries transient API failures. No wrapper
// retry is permitted; a strict single-HTTP-POST requirement cannot use it.
const UPLOAD_RETRY_POLICY="accept_locked_wrangler_builtin_retries";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const accountPattern=/^[a-f0-9]{32}$/;
function exactUtc(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))return NaN;
 const t=Date.parse(value);return Number.isFinite(t)&&new Date(t).toISOString()===value?t:NaN;
}
// Dashboard timestamps are displayed to a second; a full deployment UUID is
// preferred, otherwise require an exact visible UTC second and prove a unique
// matching latest deployment with the provider before any upload.
function exactUtcSecond(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value))return NaN;
 const t=Date.parse(value);return Number.isFinite(t)&&new Date(t).toISOString().replace(".000Z","Z")===value?t:NaN;
}
function providerDeploymentTime(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|\+00:00)$/.test(value))return NaN;
 return Date.parse(value);
}
// Operator constructs this witness only AFTER independently checking the
// current browser dashboard. Digest is an integrity/explicit scope guard,
// not an assertion that the source code independently observed the browser.
export function nativeInactiveReviewWitness(v){
 ensure(v&&accountPattern.test(v.accountId||"")&&sha40.test(v.candidateHead||"")&&sha40.test(v.candidateTree||""),"native_owner_upload_review_identity");
 const explicitId=uuid.test(v.deploymentId||"")&&!v.deploymentSeenAt,visibleSecond=!v.deploymentId&&Number.isFinite(exactUtcSecond(v.deploymentSeenAt));
 ensure(explicitId||visibleSecond,"native_owner_upload_review_deployment_identity");
 const reviewed=exactUtc(v.reviewedAt),expires=exactUtc(v.expiresAt);
 ensure(Number.isFinite(reviewed)&&Number.isFinite(expires)&&expires>reviewed&&expires-reviewed<=900000,"native_owner_upload_review_window");
 ensure(v.retryPolicy===UPLOAD_RETRY_POLICY,"native_owner_upload_provider_retry_not_accepted");
 return {schema:1,requestId:UPLOAD_REQUEST,operation:"inactive_version_upload_only",oneInvocation:true,providerRetryPolicy:v.retryPolicy,
  accountId:v.accountId,worker:WORKER,deploymentIdentityMode:explicitId?"uuid":"visible_second",activeDeployment:explicitId?v.deploymentId:null,deploymentVisibleSecond:visibleSecond?v.deploymentSeenAt:null,activeVersion:OLD,latestVersion:OLD,activeSource:OLD_SOURCE,
  allocation:[{version_id:OLD,percentage:100}],compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],bindings:sorted(EXPECTED_BINDINGS),
  versionUrls:"disabled",normalWorkerUrl:"enabled",previewBuilds:"disabled",cron:"* * * * *",noOtherBuildsOrOperator:true,
  acceptedReceipt:NATIVE_ACCEPTED_RECEIPT,candidateHead:v.candidateHead,candidateTree:v.candidateTree,reviewedAt:v.reviewedAt,expiresAt:v.expiresAt};
}
export function nativeInactiveReviewDigest(v){return hash(Buffer.from(JSON.stringify(canon(nativeInactiveReviewWitness(v))),"utf8"));}
function verifyInactiveAuthorization(a,ctx,now){
 checkBuildContext(ctx);
 ensure(ctx.parent===NATIVE_ACCEPTED_RECEIPT.sourceSha&&a?.values?.candidateHead===ctx.head&&a.values.candidateTree===ctx.tree&&uuid.test(a.buildUuid||""),"native_owner_upload_context");
 ensure(a.requestId===UPLOAD_REQUEST&&a.confirmation==="inactive_only"&&a.values.retryPolicy===UPLOAD_RETRY_POLICY,"native_owner_upload_not_authorized");
 ensure(typeof a.digest==="string"&&sha64.test(a.digest)&&a.digest===nativeInactiveReviewDigest(a.values),"native_owner_upload_review_digest");
 const review=exactUtc(a.values.reviewedAt),expiry=exactUtc(a.values.expiresAt);
 ensure(Number.isFinite(now)&&now>=review&&now-review<=600000&&now<expiry,"native_owner_upload_review_expired");
 return a;
}
export function readNativeInactiveApproval(env,ctx,now=Date.now()){
 ensure(env.WORKERS_CI==="1"&&env.WORKERS_CI_BRANCH===ctx.branch&&env.WORKERS_CI_COMMIT_SHA===ctx.head&&env.ZNECT_NATIVE_OWNER_EXPECTED_HEAD===ctx.head&&env.ZNECT_NATIVE_OWNER_EXPECTED_TREE===ctx.tree,"native_owner_upload_context");
 const a={requestId:env.ZNECT_NATIVE_UPLOAD_REQUEST_ID,confirmation:env.ZNECT_NATIVE_UPLOAD_CONFIRMATION,buildUuid:env.WORKERS_CI_BUILD_UUID,digest:env.ZNECT_NATIVE_UPLOAD_REVIEW_DIGEST,
  values:{accountId:env.ZNECT_NATIVE_UPLOAD_ACCOUNT_ID,deploymentId:env.ZNECT_NATIVE_UPLOAD_DEPLOYMENT_ID,deploymentSeenAt:env.ZNECT_NATIVE_UPLOAD_DEPLOYED_AT,reviewedAt:env.ZNECT_NATIVE_UPLOAD_REVIEWED_AT,expiresAt:env.ZNECT_NATIVE_UPLOAD_EXPIRES_AT,
   retryPolicy:env.ZNECT_NATIVE_UPLOAD_PROVIDER_RETRY_POLICY,candidateHead:ctx.head,candidateTree:ctx.tree}};
 return verifyInactiveAuthorization(a,ctx,now);
}
export function requireAcceptedNativeArtifact(receipt,ctx){
 checkBuildContext(ctx);
 const accepted=NATIVE_ACCEPTED_RECEIPT;
 ensure(ctx.parent===accepted.sourceSha&&receipt?.sourceSha===ctx.head&&receipt.sourceTree===ctx.tree&&receipt.reviewedBase===accepted.sourceSha&&receipt.moduleName===accepted.moduleName&&receipt.moduleBytes===accepted.moduleBytes&&receipt.moduleSha256===accepted.moduleSha256,"native_owner_upload_module_mismatch");
 return accepted;
}
export function makeInactiveUploadConfig(){
 return {...makeBuildConfig(),main:"bundle/"+NATIVE_ACCEPTED_RECEIPT.moduleName,no_bundle:true,send_metrics:false};
}
// Use only the provider-managed Build authentication; never propagate random
// environment values, operator descriptors, or runtime provider credentials.
// A missing managed token is a blocker, not a reason to request/copy another.
export function nativeUploadChildEnv(offline,parent,approval){
 const token=parent.CLOUDFLARE_API_TOKEN,account=approval.values.accountId;
 ensure(typeof token==="string"&&token.length>0&&(!parent.CLOUDFLARE_ACCOUNT_ID||parent.CLOUDFLARE_ACCOUNT_ID===account),"native_owner_upload_build_auth_unavailable");
 ensure(!parent.WRANGLER_CI_OVERRIDE_NAME||parent.WRANGLER_CI_OVERRIDE_NAME===WORKER,"native_owner_upload_worker_override");
 // Copy only the known credential-free environment, not arbitrary fields.
 const env={PATH:offline.PATH,HOME:offline.HOME,XDG_CONFIG_HOME:offline.XDG_CONFIG_HOME,LANG:offline.LANG,TMPDIR:offline.TMPDIR,CI:"1",WRANGLER_SEND_METRICS:"false",
  CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:"false",CLOUDFLARE_INCLUDE_PROCESS_ENV:"false",npm_config_offline:"true",CLOUDFLARE_API_TOKEN:token,CLOUDFLARE_ACCOUNT_ID:account};
 if(parent.WRANGLER_CI_OVERRIDE_NAME===WORKER)env.WRANGLER_CI_OVERRIDE_NAME=WORKER;
 return env;
}
// Wrangler returns full JSON for version metadata. Discard values/identities
// during parsing; only the approved non-secret structural fields are used.
function readInactiveJson(run,args,code){
 let r;try{r=run(args,false);}catch{throw Error(code);}
 ensure(checkPassed(r)&&typeof r.stdout==="string"&&r.stdout.length>0&&r.stdout.length<=8*1024*1024,code);
 let value;try{value=JSON.parse(r.stdout,(k,v)=>["text","value","json","author_email","author_id","secret","token","password","modules","source_maps"].includes(k)?undefined:v);}catch{throw Error(code);}
 return value;
}
function inactiveReadArgs(config,command){return [...command,"--name",WORKER,"--json","--config",config];}
function uploadMessage(a){return UPLOAD_REQUEST+" controller="+a.values.candidateHead+" build="+a.buildUuid;}
function versionListRows(rows,expectedMessage){
 ensure(Array.isArray(rows)&&rows.length>0&&rows.length<=100,"native_owner_upload_versions_shape");
 let prior=-Infinity;const ids=new Set();
 return rows.map(v=>{
  const id=v?.id,t=Date.parse(v?.metadata?.created_on||"");
  ensure(uuid.test(id||"")&&Number.isFinite(t)&&t>=prior&&!ids.has(id),"native_owner_upload_versions_shape");
  prior=t;ids.add(id);
  return {id,time:t,tag:v.annotations?.["workers/tag"]===NATIVE_ACCEPTED_RECEIPT.sourceSha,request:typeof v.annotations?.["workers/message"]==="string"&&v.annotations["workers/message"].startsWith(UPLOAD_REQUEST),messageMatch:v.annotations?.["workers/message"]===expectedMessage};
 });
}
const activeOldTraffic=d=>d?.strategy==="percentage"&&same(d.versions,[{version_id:OLD,percentage:100}]);
function readInactiveSnapshot(run,config,approval,anchor){
 const d=readInactiveJson(run,inactiveReadArgs(config,["deployments","status"]),"native_owner_upload_deployment_read");
 const time=providerDeploymentTime(d?.created_on);
 ensure(uuid.test(d?.id||"")&&Number.isFinite(time)&&activeOldTraffic(d),"native_owner_upload_active_drift");
 const createdOn=new Date(time).toISOString(), expectedId=approval.values.deploymentId;
 if(expectedId)ensure(d.id===expectedId,"native_owner_upload_active_drift");
 else{
  const seen=exactUtcSecond(approval.values.deploymentSeenAt);
  ensure(Number.isFinite(seen)&&Math.floor(time/1000)*1000===seen,"native_owner_upload_visible_second_drift");
  if(!anchor){
   // The pinned CLI returns up to ten most recent deployments sorted by
   // created_on. Refuse an ambiguous same-second or inconsistent latest row.
   const rows=readInactiveJson(run,inactiveReadArgs(config,["deployments","list"]),"native_owner_upload_deployment_list_read");
   ensure(Array.isArray(rows)&&rows.length>0&&rows.length<=10,"native_owner_upload_deployment_list_shape");
   let prior=-Infinity;const ids=new Set(),matches=[];
   for(const row of rows){
    const t=providerDeploymentTime(row?.created_on);
    ensure(uuid.test(row?.id||"")&&Number.isFinite(t)&&t>=prior&&!ids.has(row.id),"native_owner_upload_deployment_list_shape");prior=t;ids.add(row.id);
    if(Math.floor(t/1000)*1000===seen)matches.push(row);
   }
   ensure(matches.length===1&&matches[0].id===d.id&&providerDeploymentTime(matches[0].created_on)===time&&activeOldTraffic(matches[0])&&rows.at(-1).id===d.id,"native_owner_upload_deployment_second_ambiguous");
  }
 }
 if(anchor)ensure(d.id===anchor.deploymentId&&createdOn===anchor.createdOn,"native_owner_upload_active_drift");
 const versions=versionListRows(readInactiveJson(run,inactiveReadArgs(config,["versions","list"]),"native_owner_upload_versions_read"),uploadMessage(approval));
 return {deploymentId:d.id,createdOn,versions};
}
function normalizedInactiveVersion(v,id){
 ensure(v?.id===id&&Array.isArray(v.resources?.bindings),"native_owner_upload_version_shape");
 const rt=v.resources.script_runtime,script=v.resources.script;
 ensure(rt?.compatibility_date==="2026-11-11"&&same(rt.compatibility_flags,["nodejs_compat"])&&(!rt.containers||same(rt.containers,[]))&&typeof script?.etag==="string"&&script.etag.length>0&&script.etag.length<=200,"native_owner_upload_runtime_drift");
 const rows=v.resources.bindings.map(b=>{
  if(b?.type==="durable_object_namespace"){
   ensure((b.script_name===undefined||b.script_name===WORKER)&&(b.environment===undefined||b.environment==="production"),"native_owner_upload_binding_drift");
   return {name:b.name,type:b.type,className:b.class_name,namespaceId:b.namespace_id};
  }
  if(b?.type==="ratelimit")return {name:b.name,type:b.type,namespaceId:b.namespace_id,limit:b.simple?.limit,period:b.simple?.period};
  ensure(b?.type==="secret_text"||b?.type==="plain_text","native_owner_upload_binding_drift");
  return {name:b.name,type:b.type};
 });
 ensure(same(sorted(rows),sorted(EXPECTED_BINDINGS)),"native_owner_upload_binding_drift");
 const limits=rt.limits??null;
 ensure(limits===null||(typeof limits==="object"&&!Array.isArray(limits)&&Object.values(limits).every(x=>Number.isSafeInteger(x)&&x>=0)),"native_owner_upload_runtime_limits_shape");
 const handlers=script.handlers??null;
 ensure(handlers===null||(Array.isArray(handlers)&&handlers.every(x=>typeof x==="string"&&/^[A-Za-z0-9_]{1,60}$/.test(x))),"native_owner_upload_handlers_shape");
 return {etag:script.etag,settings:{compatibilityDate:rt.compatibility_date,compatibilityFlags:rt.compatibility_flags,usageModel:rt.usage_model??null,limits,placement:script.placement_mode??null,handlers:handlers===null?null:[...handlers].sort()},bindings:sorted(rows)};
}
function readInactiveVersion(run,config,id){return normalizedInactiveVersion(readInactiveJson(run,inactiveReadArgs(config,["versions","view",id]),"native_owner_upload_version_read"),id);}
const inactiveEmit=(kind,data)=>console.log("NATIVE_OWNER_INACTIVE_"+kind+" "+JSON.stringify(data));
function reportedUploadId(r){
 if(!checkPassed(r)||typeof r.stdout!=="string")return null;
 const s=r.stdout.replace(/\x1b\[[0-9;]*m/g,"");
 if(s.includes("Version Preview URL:")||s.includes("Version Preview Alias URL:"))return null;
 const rows=s.split(/\r?\n/).map(x=>/^Worker Version ID:\s*([a-f0-9-]+)\s*$/.exec(x)).filter(Boolean);
 return rows.length===1&&uuid.test(rows[0][1])?rows[0][1]:null;
}
// At most ONE local upload invocation. The locked provider's own retry
// semantics require an explicit operator acknowledgment above. A failed or
// ambiguous invocation is reconciled with read-only metadata, never retried.
export function runNativeInactiveUpload({ctx,approval,receipt,config,verifyArtifact,run,emit=inactiveEmit,now=Date.now}){
 verifyInactiveAuthorization(approval,ctx,now());requireAcceptedNativeArtifact(receipt,ctx);
 ensure(typeof config==="string"&&isAbsolute(config)&&config.endsWith("/wrangler.native-owner-upload.json")&&typeof verifyArtifact==="function"&&typeof run==="function","native_owner_upload_config");
 const before=readInactiveSnapshot(run,config,approval);
 ensure(before.versions.at(-1)?.id===OLD&&!before.versions.some(v=>v.tag||v.request),"native_owner_upload_latest_or_replay");
 const oldVersion=readInactiveVersion(run,config,OLD);
 ensure(verifyArtifact()===true,"native_owner_upload_module_mismatch");verifyInactiveAuthorization(approval,ctx,now());
 const msg=uploadMessage(approval),beforeIds=new Set(before.versions.map(v=>v.id));
 // Save only safe metadata in the build log, before the one invocation.
 emit("ATTEMPT",{requestId:UPLOAD_REQUEST,buildUuid:approval.buildUuid,sourceSha:NATIVE_ACCEPTED_RECEIPT.sourceSha,controllerSha:ctx.head,moduleSha256:NATIVE_ACCEPTED_RECEIPT.moduleSha256,previousVersion:OLD,activationAuthorized:false});
 let reported=null;
 try{
  reported=reportedUploadId(run(["versions","upload","--config",config,"--no-bundle","--keep-vars","--experimental-auto-create=false","--tag",NATIVE_ACCEPTED_RECEIPT.sourceSha,"--message",msg],true));
 }catch{/* write state is unknown; no retry */}
 let observed=null;
 try{
  const after=readInactiveSnapshot(run,config,approval,before),added=after.versions.filter(v=>!beforeIds.has(v.id));
  if(added.length===1&&added[0].tag&&added[0].request&&added[0].messageMatch)observed=added[0].id;
  ensure(reported!==null&&observed===reported&&after.versions.at(-1)?.id===reported,"native_owner_upload_reconcile_required");
  const oldAgain=readInactiveVersion(run,config,OLD),fresh=readInactiveVersion(run,config,reported);
  ensure(same(oldAgain,oldVersion)&&same(fresh.settings,oldVersion.settings)&&same(fresh.bindings,oldVersion.bindings)&&verifyArtifact()===true,"native_owner_upload_postflight_drift");
 }catch{
  emit("RECONCILE_REQUIRED",{requestId:UPLOAD_REQUEST,buildUuid:approval.buildUuid,reportedVersion:reported,observedVersion:observed,activationAuthorized:false,noRetry:true});
  throw Error("native_owner_upload_reconcile_required");
 }
 const result={requestId:UPLOAD_REQUEST,buildUuid:approval.buildUuid,acceptedBuild:NATIVE_ACCEPTED_RECEIPT.buildId,sourceSha:NATIVE_ACCEPTED_RECEIPT.sourceSha,sourceTree:NATIVE_ACCEPTED_RECEIPT.sourceTree,controllerSha:ctx.head,controllerTree:ctx.tree,
  versionId:reported,previousVersion:OLD,priorDeployment:before.deploymentId,priorDeploymentCreatedOn:before.createdOn,moduleSha256:NATIVE_ACCEPTED_RECEIPT.moduleSha256,moduleBytes:NATIVE_ACCEPTED_RECEIPT.moduleBytes,uploadInvocations:1,newDeployableVersionsObserved:1,
  bindingMetadataMatch:true,trafficChanged:false,activationAuthorized:false,serverModuleDigestVerified:false,browserPostflightRequired:true,providerRetryPolicy:UPLOAD_RETRY_POLICY};
 emit("RECEIPT",result);return result;
}

// Compact, explicit alternate encoding for the exact same browser witness.
// I1R means schema 1 / inactive-only / accepted stock Wrangler retry policy.
// No field is a default authorization: all pins, times and the attested digest
// are supplied; the ordinary approval validator still checks every fact.
const compactFields=["ZNECT_NATIVE_OWNER_EXPECTED_HEAD","ZNECT_NATIVE_OWNER_EXPECTED_TREE","ZNECT_NATIVE_UPLOAD_REQUEST_ID","ZNECT_NATIVE_UPLOAD_CONFIRMATION","ZNECT_NATIVE_UPLOAD_PROVIDER_RETRY_POLICY","ZNECT_NATIVE_UPLOAD_ACCOUNT_ID","ZNECT_NATIVE_UPLOAD_DEPLOYMENT_ID","ZNECT_NATIVE_UPLOAD_DEPLOYED_AT","ZNECT_NATIVE_UPLOAD_REVIEWED_AT","ZNECT_NATIVE_UPLOAD_EXPIRES_AT","ZNECT_NATIVE_UPLOAD_REVIEW_DIGEST"];
export function makeNativeUploadCompact(v){
 const witness=nativeInactiveReviewWitness(v);
 ensure(witness.deploymentIdentityMode==="visible_second","native_owner_upload_compact_identity");
 const deployed=exactUtcSecond(v.deploymentSeenAt)/1000,reviewed=exactUtc(v.reviewedAt),expires=exactUtc(v.expiresAt);
 ensure(/^[1-9]\d{9}$/.test(String(deployed))&&/^[1-9]\d{12}$/.test(String(reviewed))&&/^[1-9]\d{12}$/.test(String(expires)),"native_owner_upload_compact_time");
 return ["I1R",v.candidateHead,v.candidateTree,v.accountId,deployed,reviewed,expires,nativeInactiveReviewDigest(v)].join(".");
}
export function nativeUploadGuardEnvironment(env,mode){
 const packed=env.ZNECT_NATIVE_UPLOAD_COMPACT;
 if(packed===undefined)return env; // original fully explicit mode is retained
 ensure(mode==="--upload-only"&&typeof packed==="string"&&packed.length<=240&&!compactFields.some(k=>env[k]!==undefined),"native_owner_upload_compact_mode_or_mix");
 const m=/^I1R\.([a-f0-9]{40})\.([a-f0-9]{40})\.([a-f0-9]{32})\.([1-9]\d{9})\.([1-9]\d{12})\.([1-9]\d{12})\.([a-f0-9]{64})$/.exec(packed);
 ensure(m,"native_owner_upload_compact_shape");
 const [,head,tree,account,second,review,expiry,digest]=m;
 const seconds=Number(second),reviewed=Number(review),expires=Number(expiry);
 ensure([seconds,reviewed,expires].every(Number.isSafeInteger),"native_owner_upload_compact_time");
 const seen=new Date(seconds*1000).toISOString().replace(".000Z","Z"),reviewedAt=new Date(reviewed).toISOString(),expiresAt=new Date(expires).toISOString();
 // Do not copy the parent environment (which may contain unrelated secrets).
 // These are only the unchanged CI identity and non-secret explicit scope.
 const derived={PATH:env.PATH,WORKERS_CI:env.WORKERS_CI,WORKERS_CI_BRANCH:env.WORKERS_CI_BRANCH,WORKERS_CI_COMMIT_SHA:env.WORKERS_CI_COMMIT_SHA,WORKERS_CI_BUILD_UUID:env.WORKERS_CI_BUILD_UUID,
  ZNECT_NATIVE_OWNER_EXPECTED_HEAD:head,ZNECT_NATIVE_OWNER_EXPECTED_TREE:tree,ZNECT_NATIVE_UPLOAD_REQUEST_ID:UPLOAD_REQUEST,ZNECT_NATIVE_UPLOAD_CONFIRMATION:"inactive_only",
  ZNECT_NATIVE_UPLOAD_PROVIDER_RETRY_POLICY:UPLOAD_RETRY_POLICY,ZNECT_NATIVE_UPLOAD_ACCOUNT_ID:account,ZNECT_NATIVE_UPLOAD_DEPLOYED_AT:seen,
  ZNECT_NATIVE_UPLOAD_REVIEWED_AT:reviewedAt,ZNECT_NATIVE_UPLOAD_EXPIRES_AT:expiresAt,ZNECT_NATIVE_UPLOAD_REVIEW_DIGEST:digest};
 ensure(nativeInactiveReviewDigest({accountId:account,deploymentSeenAt:seen,reviewedAt,expiresAt,retryPolicy:UPLOAD_RETRY_POLICY,candidateHead:head,candidateTree:tree})===digest,"native_owner_upload_review_digest");
 return derived;
}
function main(args){
 ensure(args.length===1&&["--preflight","--build-only","--upload-only","--preflight-enrolled","--build-only-enrolled"].includes(args[0]),"native_owner_mode_denied");
 const profile=["--preflight-enrolled","--build-only-enrolled"].includes(args[0])?"enrolled":"legacy";
 const reviewed=nativeBuildProfile(profile);
 // The new profile is deliberately read-only and cannot accept old upload authorization.
 if(profile==="enrolled")ensure(process.env.ZNECT_NATIVE_UPLOAD_COMPACT===undefined&&compactFields.slice(2).every(k=>process.env[k]===undefined),"native_owner_enrolled_upload_denied");
 const [major,minor]=process.versions.node.split(".").map(Number);
 ensure(major>22||(major===22&&minor>=18),"native_owner_node_pin");
 const root=fileURLToPath(new URL("../../",import.meta.url));
 const guardEnv=nativeUploadGuardEnvironment(process.env,args[0]);
 const ctx=readGitContext(root,guardEnv,profile);checkBuildContext(ctx,profile);const engineeringPlan=verifyPins(root,profile);
 if(ctx.shallowRecovered)console.log("NATIVE_OWNER_SHALLOW_BASE_RECOVERED");
 if(args[0]==="--preflight"||args[0]==="--preflight-enrolled"){console.log("NATIVE_OWNER_PREFLIGHT_PASS "+JSON.stringify({sourceSha:ctx.head,sourceTree:ctx.tree,reviewedBase:reviewed.base,...(reviewed.baseTree===null?{}:{reviewedBaseTree:reviewed.baseTree,buildProfile:profile}),noCloudWrites:true}));return;}
 const approval=args[0]==="--upload-only"?readNativeInactiveApproval(guardEnv,ctx):undefined;
 for(const [name,v] of Object.entries(PIN)){
   const installed=JSON.parse(readFileSync(join(root,"node_modules",name,"package.json"),"utf8"));
   ensure(installed.name===name&&installed.version===v,"native_owner_installed_pin");
   if(name==="typescript"||name==="vitest")verifyInstalledEngineeringBin(root,name,installed);
 }
 const executable=join(root,"node_modules",".bin","wrangler");accessSync(executable,constants.X_OK);
 ensure(!existsSync(join(root,".wrangler","deploy","config.json")),"native_owner_config_redirect");
 const stage=mkdtempSync(join(root,".native-owner-stage-")), out=join(stage,"bundle");mkdirSync(out,{mode:0o700});
 const config=join(stage,"wrangler.native-owner.json");
 writeFileSync(config,JSON.stringify(makeBuildConfig(),null,2)+"\n",{flag:"wx",mode:0o600});
 // No provider/Cloudflare credentials are forwarded, and no production
 // process environment is inherited. This pinned command is dry-run only.
 withNativeCheckScratch(resolve(root,"../.."),tmpdir(),scratch=>{
 const offlineEnv={PATH:process.env.PATH||"/usr/bin:/bin",HOME:scratch,XDG_CONFIG_HOME:scratch,LANG:"C.UTF-8",TMPDIR:scratch,CI:"1",WRANGLER_SEND_METRICS:"false",CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:"false",CLOUDFLARE_INCLUDE_PROCESS_ENV:"false",npm_config_offline:"true"};
 const known=readDiagnosticPaths(root,process.env);
 const runCheck=(bin,args,timeout,env=offlineEnv)=>spawnSync(bin,args,{cwd:root,encoding:"utf8",env,stdio:["ignore","pipe","pipe"],timeout,maxBuffer:8*1024*1024});
 // Reproduce npm run local binary discovery without its failing launcher.
 const engineeringEnv={...offlineEnv,PATH:join(root,"node_modules",".bin")+":"+offlineEnv.PATH};
 if(!approval){runEngineeringChecks((phase,timeout)=>runCheck(process.execPath,engineeringPlan[phase],timeout,engineeringEnv),known,diagnosticEmit,Date.now,profile);console.log("NATIVE_OWNER_ENGINEERING_CHECK_PASS");}
 else console.log("NATIVE_OWNER_PRIOR_ENGINEERING_RECEIPT "+JSON.stringify(NATIVE_ACCEPTED_RECEIPT));
 const guard=runCheck(process.execPath,["--test","test/native-owner-upload-plan.node.mjs"],240000);
 if(!checkPassed(guard)){diagnosticEmit("FAILED",{phase:"guard",...safeCheckOutput(guard,"guard",known)});throw Error("native_owner_guard_check_failed");}
 console.log("NATIVE_OWNER_GUARD_CHECK_PASS");
 // Confirm checks did not change any tracked source before the credential-free build.
 const rechecked=readGitContext(root,guardEnv,profile);ensure(rechecked.head===ctx.head&&rechecked.tree===ctx.tree,"native_owner_git_checkout_drift");verifyPins(root,profile);
 const run=spawnSync(executable,["versions","upload","--dry-run","--config",config,"--outdir",out,"--experimental-auto-create=false"],{cwd:root,encoding:"utf8",env:offlineEnv,stdio:["ignore","pipe","pipe"],timeout:120000,maxBuffer:2*1024*1024});
 if(!checkPassed(run)){diagnosticEmit("FAILED",{phase:"native_bundle",...safeCheckOutput(run,"native_bundle",known)});throw Error("native_owner_offline_bundle_failed");} // do not print raw stderr/stdout
 const entries=readdirSync(out).filter(n=>n!=="README.md");
 const files=entries.map(name=>{const f=join(out,name),st=lstatSync(f);ensure(st.isFile()&&!st.isSymbolicLink(),"native_owner_bundle_file");return {name,bytes:readFileSync(f)};});
 const receipt=bundleReceipt(files,ctx,profile);
 if(!approval){
   const evidence={...receipt,fullCheckPassed:true,guardCheckPassed:true};
   writeFileSync(join(stage,"receipt.json"),JSON.stringify({...evidence,cloudWrites:0,activationAuthorized:false},null,2)+"\n",{flag:"wx",mode:0o600});
   console.log("NATIVE_OWNER_BUILD_ONLY_RECEIPT "+JSON.stringify({...evidence,cloudWrites:0,activated:false}));return;
 }
 ensure(profile==="legacy","native_owner_enrolled_upload_denied");
 // Only here, after the exact prior module digest is reproduced, can the
 // upload mode use the existing managed Build auth. No production provider
 // token or arbitrary environment key is handed to the native tool.
 requireAcceptedNativeArtifact(receipt,ctx);
 const checkedAgain=readGitContext(root,guardEnv);ensure(checkedAgain.head===ctx.head&&checkedAgain.tree===ctx.tree,"native_owner_git_checkout_drift");verifyPins(root);
 verifyInactiveAuthorization(approval,ctx,Date.now());
 // Upload only an independent regular-file copy of the exact accepted
 // module. Do not hand Wrangler the earlier dry-run README or other files.
 const canonicalStage=realpathSync(stage),uploadRoot=join(canonicalStage,"verified-upload"),uploadBundle=join(uploadRoot,"bundle");
 mkdirSync(uploadRoot,{mode:0o700});mkdirSync(uploadBundle,{mode:0o700});
 const modulePath=join(uploadBundle,NATIVE_ACCEPTED_RECEIPT.moduleName),uploadConfig=join(uploadRoot,"wrangler.native-owner-upload.json");
 const uploadConfiguration=makeInactiveUploadConfig();
 writeFileSync(modulePath,files[0].bytes,{flag:"wx",mode:0o600});
 writeFileSync(uploadConfig,JSON.stringify(uploadConfiguration,null,2)+"\n",{flag:"wx",mode:0o600});
 const verifyArtifact=()=>{
   for(const p of [uploadRoot,uploadBundle])ensure(samePrivateDirectory(p,lstatSync(p)),"native_owner_upload_file_identity");
   ensure(same(readdirSync(uploadBundle),[NATIVE_ACCEPTED_RECEIPT.moduleName]),"native_owner_upload_file_identity");
   for(const p of [modulePath,uploadConfig]){const st=lstatSync(p);ensure(st.isFile()&&!st.isSymbolicLink()&&realpathSync(p)===p&&st.uid===process.getuid(),"native_owner_upload_file_identity");}
   const bytes=readFileSync(modulePath);
   return bytes.length===NATIVE_ACCEPTED_RECEIPT.moduleBytes&&hash(bytes)===NATIVE_ACCEPTED_RECEIPT.moduleSha256&&same(JSON.parse(readFileSync(uploadConfig,"utf8")),uploadConfiguration);
 };
 ensure(verifyArtifact()===true,"native_owner_upload_module_mismatch");
 const authEnv=nativeUploadChildEnv(offlineEnv,process.env,approval);
 const runWrangler=(args,write)=>spawnSync(executable,args,{cwd:root,encoding:"utf8",env:authEnv,stdio:["ignore","pipe","pipe"],timeout:write?120000:30000,maxBuffer:8*1024*1024});
 const evidence=runNativeInactiveUpload({ctx,approval,receipt,config:uploadConfig,verifyArtifact,run:runWrangler});
 writeFileSync(join(stage,"inactive-receipt.json"),JSON.stringify(evidence,null,2)+"\n",{flag:"wx",mode:0o600});
 });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{main(process.argv.slice(2));}catch(e){console.error("NATIVE_OWNER_BUILD_BLOCKED "+(/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed_inspect"));process.exitCode=1;}
}

