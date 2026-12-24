/**
 * Native owner CI Bridge 2.0 build-only adapter for the existing Worker.
 * This module never executes an upload or deploy, obtains credentials, creates
 * resources, changes bindings, or reads provider/Cloudflare secrets.
 * The reviewed upload plan is inert metadata for a separate, explicitly
 * authorized native Versions upload controller after the actual module receipt.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, accessSync, constants, mkdtempSync, mkdirSync, readdirSync, lstatSync, existsSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE="37d42de6cf77db409ddbe2d3d8553af2f2c2f9d5", ENGINEERING=51620805946;
const OLD="4ba07f07-b6a2-4496-912a-10d70649c584", OLD_SOURCE="1639385177bab7f007c345d800d55148b468f387";
const REQUEST="native-owner-37d42de-20261224-01", WORKER="znect-ci-bridge";
const ALLOWED=["deploy/owner/prepare-native-upload.mjs","test/native-owner-upload-plan.node.mjs","documentation/IMPLEMENTATION_ROADMAP.md"];
const PIN={wrangler:"4.160.0",workerd:"1.20261110.1",miniflare:"5.20261110.0-beta"};
const BLOBS={
 "wrangler.toml":"e684f83db97feb0dddf3a3d6b475f3d48486f89d",
 "src/native-owner-worker.ts":"b29f2af75b743dfe4de483b0f82f5c47443174db",
 "src/index.ts":"288dcf9af784cba4a1f06c719407f34df319488e",
 "package.json":"9eb5c578663c61a9b8f86300a3495d631503b68e",
 "package-lock.json":"46be5d17752d8de8b5ea8bd2956902a8b7f976c2",
};
const ensure=(ok,code)=>{if(!ok)throw Error(code);};
const sha40=/^[a-f0-9]{40}$/,sha64=/^[a-f0-9]{64}$/;
const hash=(bytes)=>createHash("sha256").update(bytes).digest("hex");
const gitBlob=bytes=>createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));

export function checkBuildContext(x) {
 ensure(x?.ci==="1"&&x.branch==="ci-bridge-2.0"&&sha40.test(x.head||"")&&x.head===x.buildSha&&x.baseIsAncestor===true&&x.trackedClean===true,"native_owner_context");
 ensure(Array.isArray(x.changedPaths)&&new Set(x.changedPaths).size===x.changedPaths.length&&x.changedPaths.every(p=>ALLOWED.includes(p))&&ALLOWED.slice(0,2).every(p=>x.changedPaths.includes(p)),"native_owner_source_drift");
 return x.head;
}

// Canonical Combined config deliberately not reused: it chooses index.ts and
// proposes SETUP_STORE/v2. The existing native owner has only EVENT_STORE and
// already exported ZnectNativeReadV2. This candidate config is for dry run ONLY;
// no migration, lifecycle exports, bindings recreation, routes or credentials.
export function makeBuildConfig(){
 return {name:WORKER,main:"../src/native-owner-worker.ts",compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],keep_vars:true,upload_source_maps:false,durable_objects:{bindings:[{name:"EVENT_STORE",class_name:"BuildEventStore"}]},ratelimits:[{name:"MCP_RATE_LIMITER",namespace_id:"2026111101",simple:{limit:60,period:60}}]};
}

export function bundleReceipt(files){
 ensure(Array.isArray(files)&&files.length===1,"native_owner_module_inventory");
 const f=files[0];
 ensure(f&&["native-owner-worker.js","index.js"].includes(f.name)&&Buffer.isBuffer(f.bytes)&&f.bytes.length>100000&&f.bytes.length<=12*1024*1024,"native_owner_module_invalid");
 return {sourceSha:SOURCE,engineeringRun:ENGINEERING,moduleSha256:hash(f.bytes),moduleBytes:f.bytes.length,moduleName:f.name};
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
 ensure(p.requestId===REQUEST&&p.candidateHead===head&&p.controllerEngineeringVerified===true,"native_owner_request_not_reviewed");
 ensure(r?.sourceSha===SOURCE&&r.engineeringRun===ENGINEERING&&sha64.test(r.moduleSha256||"")&&Number.isSafeInteger(r.moduleBytes)&&r.moduleBytes>100000&&r.moduleBytes<=12*1024*1024&&["native-owner-worker.js","index.js"].includes(r.moduleName)&&p.reviewedModuleSha256===r.moduleSha256&&p.reviewedModuleBytes===r.moduleBytes,"native_owner_artifact_not_reviewed");
 return {operation:"versions upload",expectedBaseline:OLD,sourceSha:SOURCE,engineeringRun:ENGINEERING,moduleSha256:r.moduleSha256,moduleBytes:r.moduleBytes,
   // A future operator/controller has to prove exact full version metadata and
   // prepare the immutable single-module upload input. No file generated here.
   args:["versions","upload","--config",".native-owner-reviewed/wrangler.upload.json","--no-bundle","--keep-vars","--experimental-auto-create=false","--tag",SOURCE,"--message",REQUEST],
   requiresCompleteRuntimeReceipt:true,requiresSeparateOperatorActivation:true,trafficChanged:false,executionAuthorized:false};
}

function readReviewed(root,path){
 const b=readFileSync(join(root,path));ensure(gitBlob(b)===BLOBS[path],"native_owner_reviewed_blob_drift");return b;
}
function verifyPins(root){
 for(const path of Object.keys(BLOBS))readReviewed(root,path);
 const m=JSON.parse(readReviewed(root,"package.json")), l=JSON.parse(readReviewed(root,"package-lock.json")), p=l.packages;
 ensure(m.devDependencies?.wrangler===PIN.wrangler&&p?.[""]?.devDependencies?.wrangler===PIN.wrangler&&Object.entries(PIN).every(([n,v])=>p?.["node_modules/"+n]?.version===v)&&p?.["node_modules/wrangler"]?.dependencies?.workerd===PIN.workerd&&p?.["node_modules/wrangler"]?.dependencies?.miniflare===PIN.miniflare,"native_owner_lock_drift");
}
function readGitContext(root,env){
 const git=args=>execFileSync("git",args,{cwd:root,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:5000,env:{PATH:env.PATH||"/usr/bin:/bin",LANG:"C",GIT_TERMINAL_PROMPT:"0",GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null"}}).trim();
 const head=git(["rev-parse","--verify","HEAD"]);let base=false;
 try{git(["merge-base","--is-ancestor",SOURCE,head]);base=true;}catch{}
 const paths=git(["diff","--name-only","--relative",SOURCE+".."+head,"--","."]).split("\n").filter(Boolean);
 return {ci:env.WORKERS_CI,branch:env.WORKERS_CI_BRANCH,head,buildSha:env.WORKERS_CI_COMMIT_SHA,baseIsAncestor:base,trackedClean:git(["status","--porcelain","--untracked-files=no"])==="",changedPaths:paths};
}
function main(args){
 ensure(args.length===1&&["--preflight","--build-only"].includes(args[0]),"native_owner_mode_denied");
 const [major,minor]=process.versions.node.split(".").map(Number);
 ensure(major>22||(major===22&&minor>=12),"native_owner_node_pin");
 const root=fileURLToPath(new URL("../../",import.meta.url));
 checkBuildContext(readGitContext(root,process.env));verifyPins(root);
 if(args[0]==="--preflight"){console.log("NATIVE_OWNER_PREFLIGHT_PASS source="+SOURCE+" engine="+ENGINEERING+" no_cloud_writes=true");return;}
 for(const [name,v] of Object.entries(PIN)){
   const installed=JSON.parse(readFileSync(join(root,"node_modules",name,"package.json"),"utf8"));
   ensure(installed.name===name&&installed.version===v,"native_owner_installed_pin");
 }
 const executable=join(root,"node_modules",".bin","wrangler");accessSync(executable,constants.X_OK);
 ensure(!existsSync(join(root,".wrangler","deploy","config.json")),"native_owner_config_redirect");
 const stage=mkdtempSync(join(root,".native-owner-stage-")), out=join(stage,"bundle");mkdirSync(out,{mode:0o700});
 const config=join(stage,"wrangler.native-owner.json");
 writeFileSync(config,JSON.stringify(makeBuildConfig(),null,2)+"\n",{flag:"wx",mode:0o600});
 // No provider/Cloudflare credentials are forwarded, and no production
 // process environment is inherited. This pinned command is dry-run only.
 const offlineEnv={PATH:process.env.PATH||"/usr/bin:/bin",HOME:stage,XDG_CONFIG_HOME:stage,LANG:"C.UTF-8",TMPDIR:stage,CI:"1",WRANGLER_SEND_METRICS:"false",CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:"false",CLOUDFLARE_INCLUDE_PROCESS_ENV:"false",npm_config_offline:"true"};
 const run=spawnSync(executable,["versions","upload","--dry-run","--config",config,"--outdir",out,"--experimental-auto-create=false"],{cwd:root,encoding:"utf8",env:offlineEnv,stdio:["ignore","pipe","pipe"],timeout:120000,maxBuffer:2*1024*1024});
 ensure(!run.error&&run.status===0,"native_owner_offline_bundle_failed"); // do not print raw stderr/stdout
 const entries=readdirSync(out).filter(n=>n!=="README.md");
 const files=entries.map(name=>{const f=join(out,name),st=lstatSync(f);ensure(st.isFile()&&!st.isSymbolicLink(),"native_owner_bundle_file");return {name,bytes:readFileSync(f)};});
 const receipt=bundleReceipt(files);
 writeFileSync(join(stage,"receipt.json"),JSON.stringify({...receipt,cloudWrites:0,activationAuthorized:false},null,2)+"\n",{flag:"wx",mode:0o600});
 console.log("NATIVE_OWNER_BUILD_ONLY_RECEIPT "+JSON.stringify({...receipt,cloudWrites:0,activated:false}));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{main(process.argv.slice(2));}catch(e){console.error("NATIVE_OWNER_BUILD_BLOCKED "+(/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed_inspect"));process.exitCode=1;}
}

