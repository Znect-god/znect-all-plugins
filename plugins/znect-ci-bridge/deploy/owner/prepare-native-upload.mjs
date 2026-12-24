/**
 * Native owner CI Bridge 2.0 build-only adapter for the existing Worker.
 * This module never executes an upload or deploy, obtains credentials, creates
 * resources, changes bindings, or reads provider/Cloudflare secrets.
 * The reviewed upload plan is inert metadata for a separate, explicitly
 * authorized native Versions upload controller after the actual module receipt.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, accessSync, constants, mkdtempSync, mkdirSync, readdirSync, lstatSync, realpathSync, existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve, relative, sep, isAbsolute } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const BASE="15de2f29e61babd9afedc95c8722ac759212b01e", PRIOR_ENGINEERING=51620805946;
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
const ensure=(ok,code)=>{if(!ok)throw Error(code);};
const sha40=/^[a-f0-9]{40}$/,sha64=/^[a-f0-9]{64}$/;
const hash=(bytes)=>createHash("sha256").update(bytes).digest("hex");
const gitBlob=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));

function checkExpected({ci,branch,buildSha,expectedHead,expectedTree}){
 ensure(ci==="1"&&branch==="ci-bridge-2.0"&&sha40.test(buildSha||"")&&sha40.test(expectedHead||"")&&sha40.test(expectedTree||"")&&buildSha===expectedHead,"native_owner_expected_pins");
}
export function checkBuildContext(x) {
 ensure(x&&typeof x==="object","native_owner_context");checkExpected(x);
 ensure(x.head===x.expectedHead&&x.tree===x.expectedTree&&x.parent===BASE&&x.baseIsAncestor===true&&x.trackedClean===true,"native_owner_context");
 ensure(Array.isArray(x.changedPaths)&&new Set(x.changedPaths).size===x.changedPaths.length&&same([...x.changedPaths].sort(),[...ALLOWED].sort()),"native_owner_source_drift");
 return x.head;
}

// Git reads emit only fixed local stage codes on errors. A missing direct parent
// in a demonstrably shallow public checkout permits one credential-free fetch
// of the exact reviewed candidate, never a branch move or a blind retry.
export function inspectNativeCheckout(root,env,runGit){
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
   ensure(parents.length===1&&parents[0]==="parent "+BASE&&trees.length===1&&trees[0]==="tree "+tree,"native_owner_git_parent_mismatch");
   return {head,tree,parent:BASE};
 };
 const before=identity();
 const shallow=get("native_owner_git_shallow_probe",repoRoot,["rev-parse","--is-shallow-repository"]);
 ensure(shallow==="true"||shallow==="false","native_owner_git_shallow_probe");
 const hasBase=()=>call("native_owner_git_base_probe",repoRoot,["cat-file","-e",BASE+"^{commit}"],true).status===0;
 const ancestor=()=>call("native_owner_git_ancestry",repoRoot,["merge-base","--is-ancestor",BASE,before.head],true).status===0;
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
 const status=call("native_owner_git_status",repoRoot,["status","--porcelain","--untracked-files=no"]).stdout;
 const diff=call("native_owner_git_diff",repoRoot,["diff","--name-status","-z","--no-renames",BASE,before.head,"--"]).stdout;
 const fields=diff.split("\0");ensure(fields.pop()===""&&fields.length%2===0,"native_owner_git_diff_format");
 const paths=[];for(let i=0;i<fields.length;i+=2){ensure(fields[i]==="M"&&fields[i+1].startsWith(ROOT_PREFIX),"native_owner_source_drift");paths.push(fields[i+1].slice(ROOT_PREFIX.length));}
 const after=identity();ensure(same(before,after),"native_owner_git_checkout_drift");
 const ctx={...pin,...after,baseIsAncestor:true,trackedClean:status.trim()==="",changedPaths:paths,shallowRecovered};
 checkBuildContext(ctx);return ctx;
}
// Canonical Combined config deliberately not reused: it chooses index.ts and
// proposes SETUP_STORE/v2. The existing native owner has only EVENT_STORE and
// already exported ZnectNativeReadV2. This candidate config is for dry run ONLY;
// no migration, lifecycle exports, bindings recreation, routes or credentials.
export function makeBuildConfig(){
 return {name:WORKER,main:"../src/native-owner-worker.ts",compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],keep_vars:true,upload_source_maps:false,durable_objects:{bindings:[{name:"EVENT_STORE",class_name:"BuildEventStore"}]},ratelimits:[{name:"MCP_RATE_LIMITER",namespace_id:"2026111101",simple:{limit:60,period:60}}]};
}

export function bundleReceipt(files,ctx){
 checkBuildContext(ctx);
 ensure(Array.isArray(files)&&files.length===1,"native_owner_module_inventory");
 const f=files[0];
 ensure(f&&["native-owner-worker.js","index.js"].includes(f.name)&&Buffer.isBuffer(f.bytes)&&f.bytes.length>100000&&f.bytes.length<=12*1024*1024,"native_owner_module_invalid");
 return {sourceSha:ctx.head,sourceTree:ctx.tree,reviewedBase:BASE,priorEngineeringRun:PRIOR_ENGINEERING,moduleSha256:hash(f.bytes),moduleBytes:f.bytes.length,moduleName:f.name};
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
export function pinnedEngineeringPlan(manifest,lock){
 const scripts=manifest?.scripts,packages=lock?.packages;
 const expected={typecheck:"tsc --noEmit",test:"vitest run","test:relay":"node --test "+RELAY_TESTS.join(" "),"test:repair":"node --test "+REPAIR_TESTS.join(" "),check:"npm run typecheck && npm run test && npm run test:relay && npm run test:repair"};
 ensure(scripts&&Object.entries(expected).every(([name,script])=>scripts[name]===script&&!Object.hasOwn(scripts,"pre"+name)&&!Object.hasOwn(scripts,"post"+name)),"native_owner_engineering_scripts_drift");
 ensure(packages?.["node_modules/typescript"]?.version===PIN.typescript&&packages?.["node_modules/typescript"]?.bin?.tsc==="bin/tsc"&&packages?.["node_modules/vitest"]?.version===PIN.vitest&&packages?.["node_modules/vitest"]?.bin?.vitest==="vitest.mjs","native_owner_engineering_bin_drift");
 return {typecheck:["node_modules/typescript/bin/tsc","--noEmit"],test:["node_modules/vitest/vitest.mjs","run"],"test:relay":["--test",...RELAY_TESTS],"test:repair":["--test",...REPAIR_TESTS]};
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
function readReviewed(root,path){
 const b=readFileSync(join(root,path));ensure(gitBlob(b)===BLOBS[path],"native_owner_reviewed_blob_drift");return b;
}
function verifyPins(root){
 for(const path of Object.keys(BLOBS))readReviewed(root,path);
 const m=JSON.parse(readReviewed(root,"package.json")), l=JSON.parse(readReviewed(root,"package-lock.json")), p=l.packages;
 ensure(["wrangler","typescript","vitest"].every(name=>m.devDependencies?.[name]===PIN[name]&&p?.[""]?.devDependencies?.[name]===PIN[name])&&Object.entries(PIN).every(([n,v])=>p?.["node_modules/"+n]?.version===v)&&p?.["node_modules/wrangler"]?.dependencies?.workerd===PIN.workerd&&p?.["node_modules/wrangler"]?.dependencies?.miniflare===PIN.miniflare,"native_owner_lock_drift");
 return pinnedEngineeringPlan(m,l);
}
function readGitContext(root,env){
 const gitEnv={PATH:env.PATH||"/usr/bin:/bin",LANG:"C",GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_OPTIONAL_LOCKS:"0",GIT_ALLOW_PROTOCOL:"https"};
 return inspectNativeCheckout(root,env,(cwd,args,timeout)=>{
   const r=spawnSync("git",args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout,maxBuffer:2*1024*1024,env:gitEnv});
   if(r.error)throw Error("git_process_failure");
   return {status:r.status,stdout:r.stdout||""};
 });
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
   if((phase==="test:relay"||phase==="test:repair"||phase==="guard")&&tap.length<limit){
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
// Exact package.json check is four sequential npm scripts. Preserve its total
// 240-second deadline and stop at the first failure, now with safe evidence.
export function runEngineeringChecks(run,known,emit=diagnosticEmit,now=Date.now){
 const deadline=now()+240000;
 for(const phase of ["typecheck","test","test:relay","test:repair"]){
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
function main(args){
 ensure(args.length===1&&["--preflight","--build-only"].includes(args[0]),"native_owner_mode_denied");
 const [major,minor]=process.versions.node.split(".").map(Number);
 ensure(major>22||(major===22&&minor>=18),"native_owner_node_pin");
 const root=fileURLToPath(new URL("../../",import.meta.url));
 const ctx=readGitContext(root,process.env);checkBuildContext(ctx);const engineeringPlan=verifyPins(root);
 if(ctx.shallowRecovered)console.log("NATIVE_OWNER_SHALLOW_BASE_RECOVERED");
 if(args[0]==="--preflight"){console.log("NATIVE_OWNER_PREFLIGHT_PASS "+JSON.stringify({sourceSha:ctx.head,sourceTree:ctx.tree,reviewedBase:BASE,noCloudWrites:true}));return;}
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
 runEngineeringChecks((phase,timeout)=>runCheck(process.execPath,engineeringPlan[phase],timeout,engineeringEnv),known);
 console.log("NATIVE_OWNER_ENGINEERING_CHECK_PASS");
 const guard=runCheck(process.execPath,["--test","test/native-owner-upload-plan.node.mjs"],240000);
 if(!checkPassed(guard)){diagnosticEmit("FAILED",{phase:"guard",...safeCheckOutput(guard,"guard",known)});throw Error("native_owner_guard_check_failed");}
 console.log("NATIVE_OWNER_GUARD_CHECK_PASS");
 // Confirm checks did not change any tracked source before the credential-free build.
 const rechecked=readGitContext(root,process.env);ensure(rechecked.head===ctx.head&&rechecked.tree===ctx.tree,"native_owner_git_checkout_drift");verifyPins(root);
 const run=spawnSync(executable,["versions","upload","--dry-run","--config",config,"--outdir",out,"--experimental-auto-create=false"],{cwd:root,encoding:"utf8",env:offlineEnv,stdio:["ignore","pipe","pipe"],timeout:120000,maxBuffer:2*1024*1024});
 if(!checkPassed(run)){diagnosticEmit("FAILED",{phase:"native_bundle",...safeCheckOutput(run,"native_bundle",known)});throw Error("native_owner_offline_bundle_failed");} // do not print raw stderr/stdout
 const entries=readdirSync(out).filter(n=>n!=="README.md");
 const files=entries.map(name=>{const f=join(out,name),st=lstatSync(f);ensure(st.isFile()&&!st.isSymbolicLink(),"native_owner_bundle_file");return {name,bytes:readFileSync(f)};});
 const receipt={...bundleReceipt(files,ctx),fullCheckPassed:true,guardCheckPassed:true};
 writeFileSync(join(stage,"receipt.json"),JSON.stringify({...receipt,cloudWrites:0,activationAuthorized:false},null,2)+"\n",{flag:"wx",mode:0o600});
 console.log("NATIVE_OWNER_BUILD_ONLY_RECEIPT "+JSON.stringify({...receipt,cloudWrites:0,activated:false}));
 });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{main(process.argv.slice(2));}catch(e){console.error("NATIVE_OWNER_BUILD_BLOCKED "+(/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed_inspect"));process.exitCode=1;}
}

