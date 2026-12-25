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
const API_BUILD_PROFILE=Object.freeze({base:"b35dcc6166dac2aa6f423b87ea0cde80eaddec6e",baseTree:"5d18580fe735ac7f56ccdb8d04952616728dd696",blobs:ENROLLED_BLOBS,priorEngineeringRun:null});
// A1 has already created exactly one version. A distinct reviewed child is
// permitted to reconcile only that existing result; A1's direct parent stays frozen.
const API_RECONCILE_PROFILE=Object.freeze({base:"313c59d89a187d3539935a4296c40711f751b09a",baseTree:"d6fc0e3dccb39b7fac4f485ceb42d9f267ddb0bc",blobs:ENROLLED_BLOBS,priorEngineeringRun:null});
const API_RECONCILE_R2_PROFILE=Object.freeze({base:"a408083f639a2c5c614e83a4a5eac7b29e5b3eb7",baseTree:"c95e1eb010f9d92994fa13bda24244b73dda2912",blobs:ENROLLED_BLOBS,priorEngineeringRun:null});
// Separate, build-only review of the exact product tree adding the opt-in
// enrolled artifact route. All historical upload/reconciliation profiles and
// their old package/receipt contracts remain frozen. No write scope is added.
const ARTIFACT_PROFILE="enrolled-artifact",ARTIFACT_BUILD_MODE="--build-only-enrolled-artifact";
const ARTIFACT_BLOBS=Object.freeze({
 ...ENROLLED_BLOBS,
 "scripts/owner-enrolled-artifact.mjs":"c0dd2616e622e2be4c55d3b699d8ee1362cb2356",
 "scripts/owner-relay-control-storage.mjs":"a53b0d115bb95acd716c20a1f579ee32cc60a8db",
 "scripts/owner-enrolled-artifact-scheduler.mjs":"cd4b6b45fc2a28b790357a694fc9fe2ed8b92a64",
 "test/owner-enrolled-artifact.node.mjs":"9ac9e59df71b6a4242917786b9a874570659ebff",
 "src/configured-relay.ts":"4ec70f7f43719431ea1ee6adadaeac00fdcb0a71",
 "src/events.ts":"31aae06fbb6dc545cb54ab40aee47a5e2244a777",
 "scripts/owner-relay-control-storage.d.mts":"cd93715c0d25e5c35084aa3791ef868f1faa090c",
 "scripts/owner-enrolled-artifact-scheduler.d.mts":"3baf97c9a93012d8a9c76843f5bb54b9941ef761",
 "package.json":"0da434aebc35cd4ca0ce36fedc82747e1d5b0e97",
 "editions/standard/package.json":"87f2ca2e7e0763ced44b8879528366f0a93e1b9b",
 "scripts/stage-edition.mjs":"dc5e6f5f3e55ad429194be6d9e27415a82b06d63",
 "scripts/verify-product.mjs":"a038dcc913731f00f5b6fd2caf7288888c5d205f",
 "test/product-package.test.ts":"a78e379133640ebaacfbbfeeb03324d989e3f576",
 "scripts/test-owner-enrolled-artifact.mjs":"5a4f1f5ff2df6278d7afb66b64b8ae8a22b11f23",
 "README_FOR_AI.md":"0da540b13d3b57e1302d82d6ec8fd7dec427a25b",
 "documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md":"0da540b13d3b57e1302d82d6ec8fd7dec427a25b",
 "templates/znect-ai/README_FOR_AI.md":"dfa3009796c0c2a1b0b45c62814c77efd79aa81c",
 "src/ai-tutor.ts":"6e417b0df73ff2c6f0c4723c2f6ef8dad3162efa",
 "documentation/CONFIGURED_RELAY.md":"932ab50fde082958e25e4529bb71556f08afdcaa",
 "src/providers/circleci.ts":"0741245b44b3c8af8cf6814f73c71c95abc4b27c",
 "src/circleci-v3.ts":"8125efe5a65aa6385e662a09668c38f9fa3d055d",
 "src/read-api.ts":"facc1dde96b4b40baf4b6e7458661d825366836e",
 "tsconfig.json":"9eaef5ed9cde397796c3d94c886a9562d8d403b5",
 "test/ai-tutor.test.ts":"a3850cceda0c2a1a497b41b016221212b860cc83",
});
const ARTIFACT_BUILD_PROFILE=Object.freeze({base:"4162dfcafe152223b260af91f1226280dc826495",baseTree:"4ce94cf8d404dd22ed5937c45273e6639043cd27",blobs:ARTIFACT_BLOBS,priorEngineeringRun:null,buildOnly:true});
const ARTIFACT_API_PROFILE="enrolled-artifact-api",ARTIFACT_API_P2="--artifact-api-p2",ARTIFACT_API_A2="--artifact-api-a2",ARTIFACT_API_RESTORE="--build-only-artifact-api";
const ARTIFACT_API_BUILD_PROFILE=Object.freeze({base:"b769573c52fddd8d1da5f9270aa592dab85acf57",baseTree:"0172d3cb9e930cff18034090e55953624f420a26",blobs:ARTIFACT_BLOBS,priorEngineeringRun:null});
const artifactEngineeringProfile=profile=>profile===ARTIFACT_PROFILE||profile===ARTIFACT_API_PROFILE;
export function nativeBuildProfile(profile="legacy"){
 ensure(profile==="legacy"||profile==="enrolled"||profile==="enrolled-api"||profile==="enrolled-api-reconcile"||profile==="enrolled-api-reconcile-r2"||profile===ARTIFACT_PROFILE||profile===ARTIFACT_API_PROFILE,"native_owner_build_profile");
 return profile==="legacy"?LEGACY_PROFILE:profile==="enrolled"?ENROLLED_PROFILE:profile==="enrolled-api"?API_BUILD_PROFILE:profile==="enrolled-api-reconcile"?API_RECONCILE_PROFILE:profile===ARTIFACT_PROFILE?ARTIFACT_BUILD_PROFILE:profile===ARTIFACT_API_PROFILE?ARTIFACT_API_BUILD_PROFILE:API_RECONCILE_R2_PROFILE;
}
// Strict projection of the new build-only environment. Refuse even a stale
// upload authorization variable name without reading its value; never copy
// any managed token or unrelated runtime policy into this mode.
export function artifactBuildOnlyEnvironment(env){
 ensure(env&&typeof env==="object"&&!Object.keys(env).some(k=>k.startsWith("ZNECT_NATIVE_UPLOAD_")||k.startsWith("ZNECT_NATIVE_API_UPLOAD_")||k==="ZNECT_NATIVE_ARTIFACT_COMPACT"),"native_owner_artifact_upload_denied");
 return {WORKERS_CI:env.WORKERS_CI,WORKERS_CI_BRANCH:env.WORKERS_CI_BRANCH,WORKERS_CI_COMMIT_SHA:env.WORKERS_CI_COMMIT_SHA,ZNECT_NATIVE_OWNER_EXPECTED_HEAD:env.ZNECT_NATIVE_OWNER_EXPECTED_HEAD,ZNECT_NATIVE_OWNER_EXPECTED_TREE:env.ZNECT_NATIVE_OWNER_EXPECTED_TREE,PATH:env.PATH};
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
 if(artifactEngineeringProfile(profile)){expected["test:enrolled-artifact"]="node scripts/test-owner-enrolled-artifact.mjs";expected.check+=" && npm run test:enrolled-artifact";}
 ensure(scripts&&Object.entries(expected).every(([name,script])=>scripts[name]===script&&!Object.hasOwn(scripts,"pre"+name)&&!Object.hasOwn(scripts,"post"+name)),"native_owner_engineering_scripts_drift");
 ensure(packages?.["node_modules/typescript"]?.version===PIN.typescript&&packages?.["node_modules/typescript"]?.bin?.tsc==="bin/tsc"&&packages?.["node_modules/vitest"]?.version===PIN.vitest&&packages?.["node_modules/vitest"]?.bin?.vitest==="vitest.mjs","native_owner_engineering_bin_drift");
 return {typecheck:["node_modules/typescript/bin/tsc","--noEmit"],test:["node_modules/vitest/vitest.mjs","run"],"test:relay":["--test",...RELAY_TESTS],"test:repair":["--test",...REPAIR_TESTS],...(profile!=="legacy"?{"test:enrollment":["--experimental-transform-types","--test",...ENROLLED_TESTS]}:{}),...(artifactEngineeringProfile(profile)?{"test:enrolled-artifact":["scripts/test-owner-enrolled-artifact.mjs"]}:{})};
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
   if((phase==="test:relay"||phase==="test:repair"||phase==="test:enrollment"||phase==="test:enrolled-artifact"||phase==="guard")&&tap.length<limit){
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
// Historical package checks remain frozen. The enrolled builds add their
// concrete native suites under the same deadline; artifact admission requires
// every earlier check and its own exact portable suite.
export function runEngineeringChecks(run,known,emit=diagnosticEmit,now=Date.now,profile="legacy"){
 nativeBuildProfile(profile);const deadline=now()+240000;
 for(const phase of ["typecheck","test","test:relay","test:repair",...(profile!=="legacy"?["test:enrollment"]:[]),...(artifactEngineeringProfile(profile)?["test:enrolled-artifact"]:[])]){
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
 let pending=false;
 const clean=()=>{
   let current;try{current=lstatSync(scratch);}catch{throw Error("native_owner_scratch_cleanup_identity");}
   ensure(samePrivateDirectory(scratch,current)&&current.dev===initial.dev&&current.ino===initial.ino,"native_owner_scratch_cleanup_identity");
   try{rmSync(scratch,{recursive:true,force:false});}catch{throw Error("native_owner_scratch_cleanup");}
 };
 try{
   ensure(outsideCheckout(root,scratch)&&samePrivateDirectory(scratch,initial),"native_owner_scratch_identity");
   const result=operation(scratch);
   if(result&&typeof result.then==="function"){pending=true;return Promise.resolve(result).finally(clean);}
   return result;
 }finally{if(!pending)clean();}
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

// Separate explicit control-plane exception: official Workers version API
// can inherit exact bindings from the clean active version even when latest
// is stale. Historical Wrangler upload authorization is never accepted here.
const API_PROFILE="enrolled-api",API_REQUEST="native-owner-inactive-api-20261225-01";
const API_ACTIVE="d852860f-fa9b-4c16-8173-206a8f3f7ce0",API_ACTIVE_SECOND="2026-12-24T20:31:21Z",API_ACTIVE_TAG=BASE;
const API_LATEST_PREFIX="2a3c2004",API_LATEST_SECOND="2026-12-24T19:48:37Z",API_LATEST_MESSAGE="Add variable: ZNECT_RELAY_ONE_SHOT_SCOPE";
const API_MODULE_RECEIPT=Object.freeze({buildId:"4389c54a-d819-4241-92d0-d7e61a9f9224",sourceSha:"85827b2acf4868ee9ad3311924de640a252d81cc",sourceTree:"d76b5cba6cddb262cb6ef9456d8a581ff058806a",
 reviewedBase:ENROLLED_BASE,reviewedBaseTree:ENROLLED_BASE_TREE,buildProfile:"enrolled",moduleName:"native-owner-worker.js",moduleBytes:2668459,moduleSha256:"f01671a37bf366639ff4a33ea8488782f31f686bdd0146659d8a47fd4d2007c6",fullCheckPassed:true,guardCheckPassed:true,cloudWrites:0,activated:false});
const apiMode="--upload-only-enrolled-api",apiPreflightMode="--preflight-enrolled-api-controller",API_PREFLIGHT_REQUEST="native-owner-api-preflight-20261225-01";
const apiReconcileMode="--reconcile-enrolled-api-controller",API_RECONCILE_REQUEST="native-owner-api-reconcile-20261225-01",RECONCILE_PROFILE="enrolled-api-reconcile";
const apiReconcileR2Mode="--reconcile-enrolled-api-controller-r2",API_RECONCILE_R2_REQUEST="native-owner-api-reconcile-20261225-02",RECONCILE_R2_PROFILE="enrolled-api-reconcile-r2";
const RECON_WORKER="f5f61280063a47ba9e1f1e441c28ccd2",RECON_DEPLOYMENT="d557e6f0-f4d9-42e9-bc55-895075ba0999",RECON_DEPLOYED="2026-12-24T20:31:21.951Z";
const RECON_PRIOR_LATEST="2a3c2004-cf7f-47a0-9c55-00ddbad97720",RECON_VERSION="246f5027-b8a2-4b50-b4b4-394801d31246",RECON_VERSION_SECOND="2026-12-24T23:55:56Z",RECON_UPLOAD_BUILD="34584a9a-5d1a-4eca-974a-ef7dbf29b357";
const RECON_MESSAGE=API_REQUEST+" controller="+API_RECONCILE_PROFILE.base+" build="+RECON_UPLOAD_BUILD;
const apiEmit=(kind,data)=>console.log("NATIVE_OWNER_API_INACTIVE_"+kind+" "+JSON.stringify(data));
const apiNeed=(ok,code)=>ensure(ok,"native_owner_api_"+code);
const apiSecond=t=>Math.floor(providerDeploymentTime(t)/1000)*1000;
const apiImmutableId=v=>accountPattern.test(v||"")||uuid.test(v||"");
const apiRecord=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const apiNoRows=x=>x===undefined||x===null||(Array.isArray(x)&&x.length===0)||(apiRecord(x)&&Object.keys(x).length===0);
export function apiInactiveWitness(v){
 apiNeed(v&&accountPattern.test(v.accountId||"")&&sha40.test(v.candidateHead||"")&&sha40.test(v.candidateTree||""),"review_identity");
 const reviewed=exactUtc(v.reviewedAt),expires=exactUtc(v.expiresAt);
 apiNeed(Number.isFinite(reviewed)&&Number.isFinite(expires)&&reviewed>=exactUtcSecond(API_ACTIVE_SECOND)&&reviewed>=exactUtcSecond(API_LATEST_SECOND)&&expires>reviewed&&expires-reviewed<=900000,"review_window");
 return {schema:1,requestId:API_REQUEST,operation:"inactive_version_upload_specific_active_predecessor",transport:"official_workers_api_json",accountId:v.accountId,worker:WORKER,
  activeVersion:API_ACTIVE,activeSource:API_ACTIVE_TAG,activeDeploymentSecond:API_ACTIVE_SECOND,allocation:[{version_id:API_ACTIVE,percentage:100}],
  latestPrefix:API_LATEST_PREFIX,latestCreatedSecond:API_LATEST_SECOND,latestMessage:API_LATEST_MESSAGE,inheritOnly:API_ACTIVE,bindings:sorted(EXPECTED_BINDINGS),
  compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],normalWorkerUrl:"enabled",previewUrls:"disabled",cron:"* * * * *",noOtherBuildsOrOperator:true,
  acceptedReceipt:API_MODULE_RECEIPT,deploy:false,onePost:true,noRetry:true,candidateHead:v.candidateHead,candidateTree:v.candidateTree,reviewedAt:v.reviewedAt,expiresAt:v.expiresAt};
}
const apiReviewDigest=v=>hash(Buffer.from(JSON.stringify(canon(apiInactiveWitness(v))),"utf8"));
export function apiPreflightWitness(v){
 return {...apiInactiveWitness(v),requestId:API_PREFLIGHT_REQUEST,operation:"read_only_exact_provider_preflight",onePost:false,noCloudWrites:true};
}
const apiPreflightDigest=v=>hash(Buffer.from(JSON.stringify(canon(apiPreflightWitness(v))),"utf8"));
function makeApiCompact(v,preflight){
 const digest=preflight?apiPreflightDigest(v):apiReviewDigest(v),review=exactUtc(v.reviewedAt),expiry=exactUtc(v.expiresAt);
 apiNeed(/^[1-9]\d{12}$/.test(String(review))&&/^[1-9]\d{12}$/.test(String(expiry)),"compact_time");
 return [preflight?"P1":"A1",v.candidateHead,v.candidateTree,v.accountId,review,expiry,digest].join(".");
}
export function makeApiUploadCompact(v){return makeApiCompact(v,false);}
export function makeApiPreflightCompact(v){return makeApiCompact(v,true);}
export function apiReconcileWitness(v){
 const witness=apiInactiveWitness(v);
 apiNeed(exactUtc(v.reviewedAt)>=exactUtcSecond(RECON_VERSION_SECOND),"reconcile_review_window");
 return {...witness,requestId:API_RECONCILE_REQUEST,operation:"read_only_reconcile_existing_inactive_version",workerId:RECON_WORKER,activeDeployment:RECON_DEPLOYMENT,activeDeploymentCreatedOn:RECON_DEPLOYED,priorLatestVersion:RECON_PRIOR_LATEST,existingVersion:RECON_VERSION,existingVersionCreatedSecond:RECON_VERSION_SECOND,uploadController:API_RECONCILE_PROFILE.base,uploadBuild:RECON_UPLOAD_BUILD,uploadMessage:RECON_MESSAGE,onePost:false,noCloudWrites:true};
}
const apiReconcileDigest=v=>hash(Buffer.from(JSON.stringify(canon(apiReconcileWitness(v))),"utf8"));
export function makeApiReconcileCompact(v){
 const digest=apiReconcileDigest(v),review=exactUtc(v.reviewedAt),expiry=exactUtc(v.expiresAt);
 apiNeed(/^[1-9]\d{12}$/.test(String(review))&&/^[1-9]\d{12}$/.test(String(expiry)),"compact_time");
 return ["R1",v.candidateHead,v.candidateTree,v.accountId,review,expiry,digest].join(".");
}
export function apiReconcileR2Witness(v){
 return {...apiReconcileWitness(v),requestId:API_RECONCILE_R2_REQUEST,operation:"read_only_reconcile_existing_never_deployed_version",reconciliationParent:API_RECONCILE_R2_PROFILE.base,requireDeferredMigrationTag:true,requireNoPendingMigrations:true,requireNoLifecycleReconciliation:true};
}
const apiReconcileR2Digest=v=>hash(Buffer.from(JSON.stringify(canon(apiReconcileR2Witness(v))),"utf8"));
export function makeApiReconcileR2Compact(v){
 const digest=apiReconcileR2Digest(v),review=exactUtc(v.reviewedAt),expiry=exactUtc(v.expiresAt);
 apiNeed(/^[1-9]\d{12}$/.test(String(review))&&/^[1-9]\d{12}$/.test(String(expiry)),"compact_time");
 return ["R2",v.candidateHead,v.candidateTree,v.accountId,review,expiry,digest].join(".");
}
export function apiUploadGuardEnvironment(env,mode){
 apiNeed((mode===apiMode||mode===apiPreflightMode||mode===apiReconcileMode||mode===apiReconcileR2Mode)&&env.ZNECT_NATIVE_UPLOAD_COMPACT===undefined&&!compactFields.some(k=>env[k]!==undefined),"compact_mode_or_mix");
 const preflight=mode===apiPreflightMode,reconcile=mode===apiReconcileMode,r2=mode===apiReconcileR2Mode,p=env.ZNECT_NATIVE_API_UPLOAD_COMPACT;
 const m=typeof p==="string"&&p.length<=220&&/^(A1|P1|R1|R2)\.([a-f0-9]{40})\.([a-f0-9]{40})\.([a-f0-9]{32})\.([1-9]\d{12})\.([1-9]\d{12})\.([a-f0-9]{64})$/.exec(p);
 apiNeed(m&&m[1]===(r2?"R2":reconcile?"R1":preflight?"P1":"A1"),"compact_shape");const [,,head,tree,account,review,expiry,digest]=m;
 const v={accountId:account,candidateHead:head,candidateTree:tree,reviewedAt:new Date(Number(review)).toISOString(),expiresAt:new Date(Number(expiry)).toISOString()};
 apiNeed((r2?apiReconcileR2Digest(v):reconcile?apiReconcileDigest(v):preflight?apiPreflightDigest(v):apiReviewDigest(v))===digest,"review_digest");
 return {PATH:env.PATH,WORKERS_CI:env.WORKERS_CI,WORKERS_CI_BRANCH:env.WORKERS_CI_BRANCH,WORKERS_CI_COMMIT_SHA:env.WORKERS_CI_COMMIT_SHA,WORKERS_CI_BUILD_UUID:env.WORKERS_CI_BUILD_UUID,
  ZNECT_NATIVE_OWNER_EXPECTED_HEAD:head,ZNECT_NATIVE_OWNER_EXPECTED_TREE:tree,apiScope:v,apiDigest:digest,apiScopeMode:mode};
}
function verifyApiApproval(a,ctx,now){
 checkBuildContext(ctx,API_PROFILE);
 apiNeed(a&&a.requestId===API_REQUEST&&uuid.test(a.buildUuid||"")&&a.values?.candidateHead===ctx.head&&a.values?.candidateTree===ctx.tree&&sha64.test(a.digest||"")&&a.digest===apiReviewDigest(a.values),"approval");
 const review=exactUtc(a.values.reviewedAt),expiry=exactUtc(a.values.expiresAt);
 apiNeed(Number.isFinite(now)&&now>=review&&now-review<=600000&&now<expiry,"review_expired");return a;
}
function checkApiEnvironment(env,ctx,mode){
 apiNeed(env.apiScopeMode===mode&&env.WORKERS_CI==="1"&&env.WORKERS_CI_BRANCH===ctx.branch&&env.WORKERS_CI_COMMIT_SHA===ctx.head&&env.ZNECT_NATIVE_OWNER_EXPECTED_HEAD===ctx.head&&env.ZNECT_NATIVE_OWNER_EXPECTED_TREE===ctx.tree,"context");
}
export function readApiInactiveApproval(env,ctx,now=Date.now()){
 checkApiEnvironment(env,ctx,apiMode);
 return verifyApiApproval({requestId:API_REQUEST,buildUuid:env.WORKERS_CI_BUILD_UUID,values:env.apiScope,digest:env.apiDigest},ctx,now);
}
function verifyApiPreflightApproval(a,ctx,now){
 checkBuildContext(ctx,API_PROFILE);
 apiNeed(a&&a.requestId===API_PREFLIGHT_REQUEST&&uuid.test(a.buildUuid||"")&&a.values?.candidateHead===ctx.head&&a.values?.candidateTree===ctx.tree&&sha64.test(a.digest||"")&&a.digest===apiPreflightDigest(a.values),"preflight_approval");
 const review=exactUtc(a.values.reviewedAt),expiry=exactUtc(a.values.expiresAt);
 apiNeed(Number.isFinite(now)&&now>=review&&now-review<=600000&&now<expiry,"review_expired");return a;
}
export function readApiPreflightApproval(env,ctx,now=Date.now()){
 checkApiEnvironment(env,ctx,apiPreflightMode);
 return verifyApiPreflightApproval({requestId:API_PREFLIGHT_REQUEST,buildUuid:env.WORKERS_CI_BUILD_UUID,values:env.apiScope,digest:env.apiDigest},ctx,now);
}
function verifyApiReconcileApproval(a,ctx,now){
 const r2=a?.requestId===API_RECONCILE_R2_REQUEST;
 checkBuildContext(ctx,r2?RECONCILE_R2_PROFILE:RECONCILE_PROFILE);
 apiNeed(a&&(r2||a.requestId===API_RECONCILE_REQUEST)&&uuid.test(a.buildUuid||"")&&a.values?.candidateHead===ctx.head&&a.values?.candidateTree===ctx.tree&&sha64.test(a.digest||"")&&a.digest===(r2?apiReconcileR2Digest(a.values):apiReconcileDigest(a.values)),"reconcile_approval");
 const review=exactUtc(a.values.reviewedAt),expiry=exactUtc(a.values.expiresAt);
 apiNeed(Number.isFinite(now)&&now>=review&&now-review<=600000&&now<expiry,"review_expired");return a;
}
export function readApiReconcileApproval(env,ctx,now=Date.now()){
 checkApiEnvironment(env,ctx,apiReconcileMode);
 return verifyApiReconcileApproval({requestId:API_RECONCILE_REQUEST,buildUuid:env.WORKERS_CI_BUILD_UUID,values:env.apiScope,digest:env.apiDigest},ctx,now);
}
export function readApiReconcileR2Approval(env,ctx,now=Date.now()){
 checkApiEnvironment(env,ctx,apiReconcileR2Mode);
 return verifyApiReconcileApproval({requestId:API_RECONCILE_R2_REQUEST,buildUuid:env.WORKERS_CI_BUILD_UUID,values:env.apiScope,digest:env.apiDigest},ctx,now);
}
export function requireApiArtifact(r,ctx){
 checkBuildContext(ctx,API_PROFILE);
 apiNeed(r?.sourceSha===ctx.head&&r.sourceTree===ctx.tree&&r.reviewedBase===API_BUILD_PROFILE.base&&r.reviewedBaseTree===API_BUILD_PROFILE.baseTree&&r.buildProfile===API_PROFILE&&r.moduleName===API_MODULE_RECEIPT.moduleName&&r.moduleBytes===API_MODULE_RECEIPT.moduleBytes&&r.moduleSha256===API_MODULE_RECEIPT.moduleSha256,"module_mismatch");
 return API_MODULE_RECEIPT;
}
function apiModuleBytes(b){return Buffer.isBuffer(b)&&b.length===API_MODULE_RECEIPT.moduleBytes&&hash(b)===API_MODULE_RECEIPT.moduleSha256;}
function apiNormalizeBindings(rows,latest=false){
 apiNeed(Array.isArray(rows)&&rows.length===EXPECTED_BINDINGS.length+(latest?1:0),"binding_shape");
 const names=new Set(),mapped=[];
 for(const b of rows){
   apiNeed(apiRecord(b)&&typeof b.name==="string"&&!names.has(b.name),"binding_shape");names.add(b.name);
   if(latest&&b.name==="ZNECT_RELAY_ONE_SHOT_SCOPE"){apiNeed(b.type==="plain_text","latest_scope_type");continue;}
   if(b.type==="durable_object_namespace"){
     apiNeed((b.script_name===undefined||b.script_name===WORKER)&&(b.environment===undefined||b.environment==="production")&&b.dispatch_namespace===undefined,"binding_do_scope");
     mapped.push({name:b.name,type:b.type,className:b.class_name,namespaceId:b.namespace_id});
   }else if(b.type==="ratelimit")mapped.push({name:b.name,type:b.type,namespaceId:b.namespace_id,limit:b.simple?.limit,period:b.simple?.period});
   else{apiNeed(b.type==="secret_text"||b.type==="plain_text","binding_kind");mapped.push({name:b.name,type:b.type});}
 }
 apiNeed(same(sorted(mapped),sorted(EXPECTED_BINDINGS))&&(!latest||names.has("ZNECT_RELAY_ONE_SHOT_SCOPE")),"binding_drift");
 return sorted(mapped);
}
function apiRuntime(v,latest=false){
 apiNeed(apiRecord(v)&&uuid.test(v.id||"")&&Number.isSafeInteger(v.number)&&v.number>0&&Number.isFinite(providerDeploymentTime(v.created_on)),"version_identity");
 apiNeed(same(v.urls,[])&&(v.compatibility_date==="2026-11-11"||v.compatibility_date==="2026-11-11T00:00:00Z")&&same(v.compatibility_flags,["nodejs_compat"])&&v.main_module===API_MODULE_RECEIPT.moduleName,"version_runtime");
 apiNeed(apiNoRows(v.assets)&&apiNoRows(v.containers),"version_extra_resources");
 apiNeed(apiNoRows(v.exports_reconciliation)||apiRecord(v.exports_reconciliation)&&Object.values(v.exports_reconciliation).every(apiNoRows),"version_lifecycle_drift");
 const fields={compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"]};
 if(v.limits!==undefined&&v.limits!==null){
   apiNeed(apiRecord(v.limits)&&Object.entries(v.limits).every(([k,x])=>["cpu_ms","subrequests"].includes(k)&&Number.isSafeInteger(x)&&x>0),"version_limits");
   if(Object.keys(v.limits).length)fields.limits={...v.limits};
 }
 if(v.placement!==undefined&&v.placement!==null){
   apiNeed(apiNoRows(v.placement)||same(v.placement,{mode:"smart"}),"version_placement");
   if(!apiNoRows(v.placement))fields.placement={mode:"smart"};
 }
 if(v.cache_options!==undefined&&v.cache_options!==null){
   apiNeed(apiRecord(v.cache_options)&&Object.entries(v.cache_options).every(([k,x])=>["enabled","cross_version_cache"].includes(k)&&typeof x==="boolean"),"version_cache");
   if(Object.keys(v.cache_options).length)fields.cache_options={enabled:v.cache_options.enabled===true,cross_version_cache:v.cache_options.cross_version_cache===true};
 }
 let exports=null;
 if(!apiNoRows(v.exports)){
   apiNeed(apiRecord(v.exports)&&Object.keys(v.exports).every(k=>["BuildEventStore","ZnectNativeReadV2","default"].includes(k)),"version_exports");
   exports=Object.fromEntries(Object.entries(v.exports).map(([k,x])=>{
     apiNeed(apiRecord(x)&&Object.keys(x).every(a=>["type","storage","state","cache"].includes(a))&&(x.state===undefined||x.state==="created")&&(k==="BuildEventStore"?x.type==="durable-object"&&x.storage==="sqlite":x.type==="worker"&&x.storage===undefined),"version_exports");
     apiNeed(x.cache===undefined||same(x.cache,{enabled:false}),"version_export_cache");return [k,{type:x.type,...(x.storage?{storage:x.storage}:{}),state:x.state??"created"}];
   }));
 }
 const migration=v.migration_tag??null;apiNeed(migration===null||typeof migration==="string"&&/^[A-Za-z0-9._-]{1,60}$/.test(migration),"version_migration");
 return {id:v.id,number:v.number,time:providerDeploymentTime(v.created_on),tag:v.annotations?.["workers/tag"]??null,message:v.annotations?.["workers/message"]??null,bindings:apiNormalizeBindings(v.bindings,latest),fields,exports,migration};
}
function apiDeployment(result){
 const ds=result?.deployments,seen=exactUtcSecond(API_ACTIVE_SECOND);
 apiNeed(Array.isArray(ds)&&ds.length>0&&ds.length<=100,"deployment_shape");let prior=Infinity;const ids=new Set();
 const rows=ds.map(d=>{const t=providerDeploymentTime(d?.created_on);apiNeed(uuid.test(d?.id||"")&&Number.isFinite(t)&&t<=prior&&!ids.has(d.id),"deployment_shape");prior=t;ids.add(d.id);return {id:d.id,time:t,strategy:d.strategy,versions:d.versions};});
 const top=rows[0];apiNeed(rows.filter(d=>Math.floor(d.time/1000)*1000===seen).length===1&&Math.floor(top.time/1000)*1000===seen&&top.strategy==="percentage"&&same(top.versions,[{version_id:API_ACTIVE,percentage:100}]),"active_deployment_drift");
 return {id:top.id,time:top.time};
}
function apiVersionRows(result){
 const vs=result?.items;apiNeed(Array.isArray(vs)&&vs.length>0&&vs.length<=100,"versions_shape");let prior=Infinity;const ids=new Set(),numbers=new Set();
 return vs.map(v=>{const time=providerDeploymentTime(v?.metadata?.created_on),number=v?.number;apiNeed(uuid.test(v?.id||"")&&Number.isFinite(time)&&Number.isSafeInteger(number)&&number>0&&number<prior&&!ids.has(v.id)&&!numbers.has(number),"versions_shape");prior=number;ids.add(v.id);numbers.add(number);return {id:v.id,time,number,source:v.metadata.source,tag:v.annotations?.["workers/tag"]??null,message:v.annotations?.["workers/message"]??null};});
}
async function apiSnapshot(read,post=false){
 const w=await read("worker"),deployment=apiDeployment(await read("deployments")),s=await read("schedules");
 apiNeed(w?.name===WORKER&&apiImmutableId(w.id)&&apiSecond(w.deployed_on)===exactUtcSecond(API_ACTIVE_SECOND)&&w.subdomain?.enabled===true&&w.subdomain?.previews_enabled===false,"worker_drift");
 apiNeed(Array.isArray(s?.schedules)&&same(s.schedules.map(x=>x.cron),["* * * * *"]),"schedule_drift");
 const versions=apiVersionRows(await read("versions")),active=apiRuntime(await read("active",w.id,API_ACTIVE)),latest=apiRuntime(await read("latest",w.id),!post);
 const activeRow=versions.find(v=>v.id===API_ACTIVE),latestRow=versions[0];
 apiNeed(active.id===API_ACTIVE&&active.tag===API_ACTIVE_TAG&&activeRow?.number===active.number&&activeRow.time===active.time&&latestRow.id===latest.id&&latestRow.number===latest.number&&latestRow.time===latest.time&&active.migration===latest.migration,"version_anchor_drift");
 if(!post){
   apiNeed(latest.id!==API_ACTIVE&&latest.id.startsWith(API_LATEST_PREFIX)&&Math.floor(latest.time/1000)*1000===exactUtcSecond(API_LATEST_SECOND)&&latest.message===API_LATEST_MESSAGE&&latestRow.source==="dash"&&versions.filter(v=>v.id.startsWith(API_LATEST_PREFIX)).length===1,"latest_anchor_drift");
   apiNeed(!versions.some(v=>v.tag===API_MODULE_RECEIPT.sourceSha||typeof v.message==="string"&&v.message.startsWith(API_REQUEST)),"replay");
 }
 return {workerId:w.id,deployment,versions,active,latest};
}

// Pinned Wrangler 4.160 list.ts documents a direct JSON array, ascending by
// created_on, at most ten newest versions. No raw API envelope adaptation.
export function normalizeApiWranglerVersions(rows){
 apiNeed(Array.isArray(rows)&&rows.length>0&&rows.length<=10,"wrangler_versions_shape");
 let priorTime=-Infinity,priorNumber=0;const ids=new Set();
 const out=rows.map(v=>{
   const t=providerDeploymentTime(v?.metadata?.created_on),n=v?.number,src=v?.metadata?.source,a=v?.annotations;
   apiNeed(uuid.test(v?.id||"")&&!ids.has(v.id)&&Number.isSafeInteger(n)&&n>priorNumber&&Number.isFinite(t)&&t>=priorTime&&typeof src==="string"&&/^[a-z0-9_]{1,32}$/.test(src),"wrangler_versions_order");
   ids.add(v.id);priorNumber=n;priorTime=t;
   const tag=a?.["workers/tag"],message=a?.["workers/message"];
   apiNeed((tag==null||typeof tag==="string"&&tag.length<=100)&&(message==null||typeof message==="string"&&message.length<=1000),"wrangler_versions_annotations");
   return {id:v.id,number:n,metadata:{created_on:v.metadata.created_on,source:src},annotations:{"workers/tag":tag??null,"workers/message":message??null}};
 });
 return {items:out.reverse()};
}
const apiKind=x=>x===undefined?"missing":x===null?"null":Array.isArray(x)?"array":typeof x;
export function apiSafeShape(role,v){
 const shape={role,resultKind:apiKind(v)};
 if(role==="worker")return {...shape,nameMatch:v?.name===WORKER,workerIdValid:apiImmutableId(v?.id),deploymentSecondMatch:apiSecond(v?.deployed_on)===exactUtcSecond(API_ACTIVE_SECOND),normalEnabled:v?.subdomain?.enabled===true,previewDisabled:v?.subdomain?.previews_enabled===false};
 if(role==="deployments")return {...shape,rowsKind:apiKind(v?.deployments),rowCount:Array.isArray(v?.deployments)?Math.min(101,v.deployments.length):null,firstActiveMatch:same(v?.deployments?.[0]?.versions,[{version_id:API_ACTIVE,percentage:100}]),firstTimeMatch:apiSecond(v?.deployments?.[0]?.created_on)===exactUtcSecond(API_ACTIVE_SECOND)};
 if(role==="schedules")return {...shape,rowsKind:apiKind(v?.schedules),rowCount:Array.isArray(v?.schedules)?Math.min(101,v.schedules.length):null,cronMatch:Array.isArray(v?.schedules)&&same(v.schedules.map(x=>x?.cron),["* * * * *"])};
 if(role==="versions"){
   const rows=v?.items;
   return {...shape,rowsKind:apiKind(rows),rowCount:Array.isArray(rows)?Math.min(101,rows.length):null,allIdsValid:Array.isArray(rows)&&rows.every(x=>uuid.test(x?.id||"")),allNumbersValid:Array.isArray(rows)&&rows.every(x=>Number.isSafeInteger(x?.number)),allTimesValid:Array.isArray(rows)&&rows.every(x=>Number.isFinite(providerDeploymentTime(x?.metadata?.created_on))),latestPrefixMatch:typeof rows?.[0]?.id==="string"&&rows[0].id.startsWith(API_LATEST_PREFIX),latestTimeMatch:apiSecond(rows?.[0]?.metadata?.created_on)===exactUtcSecond(API_LATEST_SECOND),latestSourceMatch:rows?.[0]?.metadata?.source==="dash"};
 }
 if(role==="active"||role==="latest"){
   const rows=v?.bindings,latest=role==="latest";let bindingProjectionPass=false;
   try{apiNormalizeBindings(rows,latest);bindingProjectionPass=true;}catch{}
   return {...shape,idValid:uuid.test(v?.id||""),idMatch:latest?typeof v?.id==="string"&&v.id.startsWith(API_LATEST_PREFIX):v?.id===API_ACTIVE,numberValid:Number.isSafeInteger(v?.number),createdValid:Number.isFinite(providerDeploymentTime(v?.created_on)),
    latestTimeMatch:latest?apiSecond(v?.created_on)===exactUtcSecond(API_LATEST_SECOND):null,messageMatch:latest?v?.annotations?.["workers/message"]===API_LATEST_MESSAGE:null,activeTagMatch:latest?null:v?.annotations?.["workers/tag"]===API_ACTIVE_TAG,
    urlsKind:apiKind(v?.urls),urlsCount:Array.isArray(v?.urls)?Math.min(101,v.urls.length):null,compatibilityMatch:v?.compatibility_date==="2026-11-11"||v?.compatibility_date==="2026-11-11T00:00:00Z",flagsMatch:same(v?.compatibility_flags,["nodejs_compat"]),mainModuleMatch:v?.main_module===API_MODULE_RECEIPT.moduleName,
    bindingKind:apiKind(rows),bindingCount:Array.isArray(rows)?Math.min(101,rows.length):null,bindingProjectionPass,expectedNamesCount:Array.isArray(rows)?EXPECTED_BINDINGS.filter(b=>rows.some(x=>x?.name===b.name)).length:null,temporaryScopePresent:Array.isArray(rows)&&rows.some(x=>x?.name==="ZNECT_RELAY_ONE_SHOT_SCOPE"),
    assetsEmpty:apiNoRows(v?.assets),containersEmpty:apiNoRows(v?.containers),exportsKind:apiKind(v?.exports),reconciliationKind:apiKind(v?.exports_reconciliation),limitsKind:apiKind(v?.limits),placementKind:apiKind(v?.placement),cacheKind:apiKind(v?.cache_options),migrationKind:apiKind(v?.migration_tag)};
 }
 return shape;
}
export async function runApiReadOnlyPreflight({ctx,approval,read,emit=apiEmit,now=Date.now}){
 verifyApiPreflightApproval(approval,ctx,now());apiNeed(typeof read==="function","preflight_adapter");
 const readWithShape=async(role,...args)=>{const r=await read(role,...args);emit("PREFLIGHT_SHAPE",apiSafeShape(role,r));return r;};
 const before=await apiSnapshot(readWithShape);
 verifyApiPreflightApproval(approval,ctx,now());
 const result={requestId:API_PREFLIGHT_REQUEST,buildUuid:approval.buildUuid,controllerSha:ctx.head,controllerTree:ctx.tree,sourceSha:API_MODULE_RECEIPT.sourceSha,sourceTree:API_MODULE_RECEIPT.sourceTree,workerId:before.workerId,activeVersion:before.active.id,latestVersion:before.latest.id,activeDeployment:before.deployment.id,activeDeploymentCreatedOn:new Date(before.deployment.time).toISOString(),bindingCount:before.active.bindings.length,preflightPassed:true,cloudWrites:0,activationAuthorized:false};
 emit("PREFLIGHT_RECEIPT",result);return result;
}
// Official Workers version GET: migration_tag is set when deployed and omitted
// for a never-deployed version. Pending migrations are a separate response
// field, applied at deployment. Don't equate an omitted tag with an altered
// namespace or waive lifecycle checks.
// https://developers.cloudflare.com/api/workers/versions/methods/get/
const API_MIGRATION_LIST_FIELDS=["deleted_classes","new_classes","new_sqlite_classes","renamed_classes","transferred_classes","steps"];
const API_RECONCILIATION_LIST_FIELDS=["created","deleted","info","removable_entries","renamed","transfer_pending","transferred","updated","warnings"];
function apiOnlyEmptyOperationLists(v,known){
 return v===undefined||v===null||apiRecord(v)&&Object.entries(v).every(([k,x])=>known.includes(k)&&Array.isArray(x)&&x.length===0);
}
// Offline preparation for a possible future, separately approved artifact
// version review. These functions are deliberately NOT wired to any CLI mode,
// Worker API adapter, credential source or write operation. The build receipt
// is factual engineering evidence, never authority or an approval descriptor.
const ARTIFACT_ACCEPTED_RECEIPT=Object.freeze({
 buildId:"fce01025-e247-4f66-9e07-da2f85ef3538",
 sourceSha:"b769573c52fddd8d1da5f9270aa592dab85acf57",sourceTree:"0172d3cb9e930cff18034090e55953624f420a26",
 reviewedBase:ARTIFACT_BUILD_PROFILE.base,reviewedBaseTree:ARTIFACT_BUILD_PROFILE.baseTree,buildProfile:ARTIFACT_PROFILE,
 moduleName:"native-owner-worker.js",moduleBytes:2720982,moduleSha256:"f347ca179bdf81ffab41146b88db9165d74c2a802fb0b923f30f9ff340740d3f",
 fullCheckPassed:true,guardCheckPassed:true,cloudWrites:0,activated:false
});
export function reviewedArtifactModuleReceipt(){return ARTIFACT_ACCEPTED_RECEIPT;}
export function matchesReviewedArtifactModule(bytes){
 return Buffer.isBuffer(bytes)&&bytes.length===ARTIFACT_ACCEPTED_RECEIPT.moduleBytes&&hash(bytes)===ARTIFACT_ACCEPTED_RECEIPT.moduleSha256;
}
const artifactReviewNeed=(ok,code)=>ensure(ok,"native_owner_artifact_review_"+code);
const artifactRowMatches=(row,v)=>row?.id===v.id&&row.number===v.number&&row.time===v.time;
const artifactNoLifecycle=v=>apiOnlyEmptyOperationLists(v.migrations,API_MIGRATION_LIST_FIELDS)&&apiOnlyEmptyOperationLists(v.exports_reconciliation,API_RECONCILIATION_LIST_FIELDS);
const artifactSameRuntime=(a,b)=>same(a.fields,b.fields)&&same(a.exports,b.exports)&&same(a.bindings,b.bindings);
// Only the sanitized structural projectors above are used; return no raw
// response or secret-bearing binding metadata, no generated write body.
function artifactReviewSnapshot(x,expected){
 artifactReviewNeed(apiRecord(x),"snapshot");
 const w=x.worker,after=expected!==undefined;
 artifactReviewNeed(w?.name===WORKER&&w.id===RECON_WORKER&&apiSecond(w.deployed_on)===exactUtcSecond(API_ACTIVE_SECOND)&&w.subdomain?.enabled===true&&w.subdomain?.previews_enabled===false,"worker_anchor");
 const deployment=apiDeployment(x.deployments);
 artifactReviewNeed(deployment.id===RECON_DEPLOYMENT&&deployment.time===providerDeploymentTime(RECON_DEPLOYED),"deployment_anchor");
 // Keep the entire bounded observed history projection to detect any change,
 // not just the current top row. A never-deployed candidate appears nowhere.
 const history=x.deployments.deployments.map(d=>{
   artifactReviewNeed(Array.isArray(d.versions)&&d.versions.length>0&&d.versions.every(y=>uuid.test(y?.version_id||"")&&typeof y.percentage==="number"&&Number.isFinite(y.percentage)&&y.percentage>=0&&y.percentage<=100&&y.version_id!==RECON_VERSION&&(!after||y.version_id!==expected.candidateId)),"deployment_history");
   return {id:d.id,time:providerDeploymentTime(d.created_on),versions:d.versions.map(y=>({version_id:y.version_id,percentage:y.percentage}))};
 });
 artifactReviewNeed(Array.isArray(x.schedules?.schedules)&&same(x.schedules.schedules.map(v=>v.cron),["* * * * *"]),"schedule_anchor");
 const rows=apiVersionRows(x.versions);
 artifactReviewNeed(rows.length<=10,"version_list_bound");
 const active=apiRuntime(x.active),stale=apiRuntime(x.stale,true),previous=apiRuntime(x.previous),latest=apiRuntime(x.latest);
 artifactReviewNeed(active.id===API_ACTIVE&&active.tag===API_ACTIVE_TAG&&artifactRowMatches(rows.find(v=>v.id===API_ACTIVE),active),"active_anchor");
 const staleRow=rows[after?2:1],previousRow=rows[after?1:0];
 artifactReviewNeed(stale.id===RECON_PRIOR_LATEST&&stale.message===API_LATEST_MESSAGE&&Math.floor(stale.time/1000)*1000===exactUtcSecond(API_LATEST_SECOND)&&artifactRowMatches(staleRow,stale)&&staleRow.source==="dash"&&staleRow.message===API_LATEST_MESSAGE,"prior_stale_anchor");
 artifactReviewNeed(previous.id===RECON_VERSION&&previous.tag===API_MODULE_RECEIPT.sourceSha&&previous.message===RECON_MESSAGE&&Math.floor(previous.time/1000)*1000===exactUtcSecond(RECON_VERSION_SECOND)&&artifactRowMatches(previousRow,previous)&&previousRow.source==="api"&&previousRow.tag===API_MODULE_RECEIPT.sourceSha&&previousRow.message===RECON_MESSAGE,"known_latest_anchor");
 // The prior inactive version was already independently server-hash verified
 // by R2. Its immutable ID and current projections must match, without
 // inheriting from it or the stale one-shot-config version.
 artifactReviewNeed(active.migration!==null&&stale.migration===active.migration&&x.previous.migration_tag===undefined&&deployment.time<previous.time&&artifactSameRuntime(previous,active)&&artifactNoLifecycle(x.previous),"previous_runtime");
 const artRows=rows.filter(v=>v.tag===ARTIFACT_ACCEPTED_RECEIPT.sourceSha);
 if(!after){
   artifactReviewNeed(same(latest,previous)&&x.latest.migration_tag===undefined&&artifactNoLifecycle(x.latest)&&artRows.length===0,"preflight_latest_or_replay");
 }else{
   const created=apiRuntime(x.created),first=rows[0];
   artifactReviewNeed(latest.id===expected.candidateId&&created.id===expected.candidateId&&latest.number>previous.number&&latest.time>previous.time&&deployment.time<latest.time&&artifactRowMatches(first,latest)&&first.source==="api"&&first.tag===ARTIFACT_ACCEPTED_RECEIPT.sourceSha&&first.message===expected.expectedMessage&&latest.tag===ARTIFACT_ACCEPTED_RECEIPT.sourceSha&&latest.message===expected.expectedMessage&&artRows.length===1&&artRows[0].id===latest.id&&rows.filter(v=>v.message===expected.expectedMessage).length===1,"new_version_identity");
   artifactReviewNeed(same(created,latest)&&artifactSameRuntime(latest,active)&&x.latest.migration_tag===undefined&&x.created.migration_tag===undefined&&artifactNoLifecycle(x.latest)&&artifactNoLifecycle(x.created),"new_version_runtime");
 }
 return {workerId:w.id,deployment,history,rows,active,stale,previous,latest};
}
export function reviewArtifactUploadBaseline(snapshot){
 const p=artifactReviewSnapshot(snapshot);
 return {workerId:p.workerId,activeVersion:p.active.id,latestVersion:p.previous.id,activeDeployment:p.deployment.id,bindingCount:p.active.bindings.length,metadataOnly:true,executionAuthorized:false,activationAuthorized:false,cloudWrites:0};
}
// Validation only: independent, exact returned/resolved ID and message
// must be supplied by a future authorized controller. A missing row/ID or any
// ambiguity is refusal and GET-only reconciliation, never an upload retry.
export function reviewArtifactUploadResult(before,after,expected){
 artifactReviewNeed(apiRecord(expected)&&uuid.test(expected.candidateId||"")&&![API_ACTIVE,RECON_PRIOR_LATEST,RECON_VERSION].includes(expected.candidateId)&&typeof expected.expectedMessage==="string"&&expected.expectedMessage.length>0&&expected.expectedMessage.length<=1000&&expected.expectedMessage!==RECON_MESSAGE,"candidate_identity");
 const a=artifactReviewSnapshot(before),b=artifactReviewSnapshot(after,expected);
 artifactReviewNeed(!a.rows.some(v=>v.id===expected.candidateId||v.message===expected.expectedMessage),"preflight_replay");
 artifactReviewNeed(a.workerId===b.workerId&&same(a.deployment,b.deployment)&&same(a.history,b.history)&&same(a.active,b.active)&&same(a.stale,b.stale)&&same(a.previous,b.previous)&&b.rows.length===Math.min(a.rows.length+1,10)&&same(b.rows.slice(1),a.rows.slice(0,b.rows.length-1)),"postflight_drift");
 return {workerId:a.workerId,versionId:b.latest.id,activeVersion:a.active.id,priorLatestVersion:a.previous.id,activeDeployment:a.deployment.id,bindingCount:a.active.bindings.length,deferredMigrationTag:true,noPendingMigrations:true,noLifecycleReconciliation:true,unchangedDeployment:true,newVersionMetadataMatch:true,serverModuleDigestVerified:false,executionAuthorized:false,activationAuthorized:false,noRetry:true,cloudWrites:0};
}
// Distinct owner-approved A2 only. The previous A1/R1/R2 control-plane
// authorizations stay frozen and cannot accept this direct-child profile.
const ARTIFACT_API_REQUEST="native-owner-artifact-inactive-api-20261225-01",ARTIFACT_API_PREFLIGHT_REQUEST="native-owner-artifact-api-preflight-20261225-01";
const artifactApiNeed=(ok,code)=>ensure(ok,"native_owner_artifact_api_"+code);
const artifactApiEmit=(kind,data)=>console.log("NATIVE_OWNER_ARTIFACT_API_"+kind+" "+JSON.stringify(data));
const digest64url=x=>Buffer.from(x,"hex").toString("base64url");
function digestHex(x){
 artifactApiNeed(typeof x==="string"&&/^[A-Za-z0-9_-]{43}$/.test(x),"compact_digest_shape");
 const b=Buffer.from(x,"base64url");artifactApiNeed(b.length===32&&b.toString("base64url")===x,"compact_digest_shape");return b.toString("hex");
}
const uuidCompact=x=>x.replace(/-/g,"");
function compactUuid(x){const u=x.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");artifactApiNeed(uuid.test(u),"compact_preflight_build");return u;}
function artifactApiWitness(v,mode){
 const write=mode===ARTIFACT_API_A2;
 artifactApiNeed(write||mode===ARTIFACT_API_P2,"mode");
 artifactApiNeed(v&&accountPattern.test(v.accountId||"")&&sha40.test(v.candidateHead||"")&&sha40.test(v.candidateTree||""),"review_identity");
 const review=exactUtc(v.reviewedAt),expiry=exactUtc(v.expiresAt);
 artifactApiNeed(Number.isFinite(review)&&Number.isFinite(expiry)&&review>=exactUtcSecond(RECON_VERSION_SECOND)&&expiry>review&&expiry-review<=900000,"review_window");
 const preflightCompleted=exactUtc(v.preflightCompletedAt);
 artifactApiNeed(write?uuid.test(v.preflightBuild||"")&&sha64.test(v.preflightSha256||"")&&Number.isFinite(preflightCompleted)&&review>=preflightCompleted&&review-preflightCompleted<=600000:v.preflightBuild===undefined&&v.preflightSha256===undefined&&v.preflightCompletedAt===undefined,"preflight_scope");
 return {schema:2,requestId:write?ARTIFACT_API_REQUEST:ARTIFACT_API_PREFLIGHT_REQUEST,operation:write?"inactive_version_upload_specific_active_predecessor_after_exact_preflight":"read_only_exact_artifact_provider_preflight",accountId:v.accountId,worker:WORKER,workerId:RECON_WORKER,
  activeVersion:API_ACTIVE,activeSource:API_ACTIVE_TAG,activeDeployment:RECON_DEPLOYMENT,activeDeploymentCreatedOn:RECON_DEPLOYED,allocation:[{version_id:API_ACTIVE,percentage:100}],latestVersion:RECON_VERSION,latestSource:API_MODULE_RECEIPT.sourceSha,priorStaleVersion:RECON_PRIOR_LATEST,inheritOnly:API_ACTIVE,bindings:sorted(EXPECTED_BINDINGS),
  compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],normalWorkerUrl:"enabled",previewUrls:"disabled",cron:"* * * * *",noOtherBuildsOrOperator:true,acceptedReceipt:ARTIFACT_ACCEPTED_RECEIPT,controllerParent:ARTIFACT_API_BUILD_PROFILE.base,controllerParentTree:ARTIFACT_API_BUILD_PROFILE.baseTree,
  ...(write?{preflightBuild:v.preflightBuild,preflightSha256:v.preflightSha256,preflightCompletedAt:v.preflightCompletedAt}:{}),deploy:false,onePost:write,noRetry:true,activationAuthorized:false,candidateHead:v.candidateHead,candidateTree:v.candidateTree,reviewedAt:v.reviewedAt,expiresAt:v.expiresAt};
}
const artifactApiDigest=(v,mode)=>hash(Buffer.from(JSON.stringify(canon(artifactApiWitness(v,mode))),"utf8"));
export function makeArtifactApiCompact(v,mode){
 const digest=artifactApiDigest(v,mode),review=exactUtc(v.reviewedAt),expiry=exactUtc(v.expiresAt),write=mode===ARTIFACT_API_A2;
 artifactApiNeed(/^[1-9]\d{12}$/.test(String(review))&&/^[1-9]\d{12}$/.test(String(expiry)),"compact_time");
 return [write?"A2":"P2",v.candidateHead,v.candidateTree,v.accountId,review,expiry,...(write?[uuidCompact(v.preflightBuild),exactUtc(v.preflightCompletedAt),digest64url(v.preflightSha256)]:[]),digest64url(digest)].join(".");
}
export function artifactApiGuardEnvironment(env,mode){
 artifactApiNeed((mode===ARTIFACT_API_P2||mode===ARTIFACT_API_A2)&&env&&env.ZNECT_NATIVE_OWNER_EXPECTED_HEAD===undefined&&env.ZNECT_NATIVE_OWNER_EXPECTED_TREE===undefined&&!Object.keys(env).some(k=>k.startsWith("ZNECT_NATIVE_UPLOAD_")||k.startsWith("ZNECT_NATIVE_API_UPLOAD_")),"compact_mode_or_mix");
 const p=env.ZNECT_NATIVE_ARTIFACT_COMPACT,write=mode===ARTIFACT_API_A2;
 const m=typeof p==="string"&&p.length<=280&&(write?/^A2\.([a-f0-9]{40})\.([a-f0-9]{40})\.([a-f0-9]{32})\.([1-9]\d{12})\.([1-9]\d{12})\.([a-f0-9]{32})\.([1-9]\d{12})\.([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/:/^P2\.([a-f0-9]{40})\.([a-f0-9]{40})\.([a-f0-9]{32})\.([1-9]\d{12})\.([1-9]\d{12})\.([A-Za-z0-9_-]{43})$/).exec(p);
 artifactApiNeed(m,"compact_shape");
 const v={accountId:m[3],candidateHead:m[1],candidateTree:m[2],reviewedAt:new Date(Number(m[4])).toISOString(),expiresAt:new Date(Number(m[5])).toISOString(),...(write?{preflightBuild:compactUuid(m[6]),preflightCompletedAt:new Date(Number(m[7])).toISOString(),preflightSha256:digestHex(m[8])}:{})},digest=digestHex(m[write?9:6]);
 artifactApiNeed(artifactApiDigest(v,mode)===digest,"review_digest");
 return {PATH:env.PATH,WORKERS_CI:env.WORKERS_CI,WORKERS_CI_BRANCH:env.WORKERS_CI_BRANCH,WORKERS_CI_COMMIT_SHA:env.WORKERS_CI_COMMIT_SHA,WORKERS_CI_BUILD_UUID:env.WORKERS_CI_BUILD_UUID,ZNECT_NATIVE_OWNER_EXPECTED_HEAD:v.candidateHead,ZNECT_NATIVE_OWNER_EXPECTED_TREE:v.candidateTree,artifactApiScope:v,artifactApiDigest:digest,artifactApiMode:mode};
}
function verifyArtifactApiApproval(a,ctx,mode,now){
 checkBuildContext(ctx,ARTIFACT_API_PROFILE);
 const write=mode===ARTIFACT_API_A2;
 artifactApiNeed((write||mode===ARTIFACT_API_P2)&&a&&a.mode===mode&&a.requestId===(write?ARTIFACT_API_REQUEST:ARTIFACT_API_PREFLIGHT_REQUEST)&&uuid.test(a.buildUuid||"")&&a.values?.candidateHead===ctx.head&&a.values?.candidateTree===ctx.tree&&sha64.test(a.digest||"")&&a.digest===artifactApiDigest(a.values,mode)&&(!write||a.values.preflightBuild!==a.buildUuid),"approval");
 const review=exactUtc(a.values.reviewedAt),expiry=exactUtc(a.values.expiresAt);artifactApiNeed(Number.isFinite(now)&&now>=review&&now-review<=600000&&now<expiry&&(!write||now-exactUtc(a.values.preflightCompletedAt)<=900000),"review_expired");return a;
}
export function readArtifactApiApproval(env,ctx,mode,now=Date.now()){
 artifactApiNeed((mode===ARTIFACT_API_A2||mode===ARTIFACT_API_P2)&&env.artifactApiMode===mode&&env.WORKERS_CI==="1"&&env.WORKERS_CI_BRANCH===ctx.branch&&env.WORKERS_CI_COMMIT_SHA===ctx.head&&env.ZNECT_NATIVE_OWNER_EXPECTED_HEAD===ctx.head&&env.ZNECT_NATIVE_OWNER_EXPECTED_TREE===ctx.tree,"context");
 return verifyArtifactApiApproval({mode,requestId:mode===ARTIFACT_API_A2?ARTIFACT_API_REQUEST:ARTIFACT_API_PREFLIGHT_REQUEST,buildUuid:env.WORKERS_CI_BUILD_UUID,values:env.artifactApiScope,digest:env.artifactApiDigest},ctx,mode,now);
}
export function requireArtifactApiArtifact(r,ctx){
 checkBuildContext(ctx,ARTIFACT_API_PROFILE);
 artifactApiNeed(r?.sourceSha===ctx.head&&r.sourceTree===ctx.tree&&r.reviewedBase===ARTIFACT_API_BUILD_PROFILE.base&&r.reviewedBaseTree===ARTIFACT_API_BUILD_PROFILE.baseTree&&r.buildProfile===ARTIFACT_API_PROFILE&&r.moduleName===ARTIFACT_ACCEPTED_RECEIPT.moduleName&&r.moduleBytes===ARTIFACT_ACCEPTED_RECEIPT.moduleBytes&&r.moduleSha256===ARTIFACT_ACCEPTED_RECEIPT.moduleSha256,"module_mismatch");return ARTIFACT_ACCEPTED_RECEIPT;
}
export const artifactApiUploadMessage=a=>ARTIFACT_API_REQUEST+" controller="+a.values.candidateHead+" build="+a.buildUuid;
export function artifactApiStateDigest(snapshot){
 const p=artifactReviewSnapshot(snapshot);
 artifactApiNeed(!p.rows.some(v=>typeof v.message==="string"&&v.message.startsWith(ARTIFACT_API_REQUEST)),"replay");
 return hash(Buffer.from(JSON.stringify(canon(p)),"utf8"));
}
async function readArtifactApiSnapshot(read,createdId){
 const worker=await read("worker"),id=worker?.id;
 artifactApiNeed(id===RECON_WORKER,"worker_identity");
 const deployments=await read("deployments"),schedules=await read("schedules"),versions=await read("versions");
 const active=await read("active",id,API_ACTIVE),stale=await read("stale",id,RECON_PRIOR_LATEST),previous=await read("previous",id,RECON_VERSION),latest=await read("latest",id);
 const created=createdId?await read("created",id,createdId):undefined;
 return {worker,deployments,schedules,versions,active,stale,previous,latest,...(createdId?{created}:{})};
}
export async function runArtifactApiPreflight({ctx,approval,read,emit=artifactApiEmit,now=Date.now}){
 verifyArtifactApiApproval(approval,ctx,ARTIFACT_API_P2,now());artifactApiNeed(typeof read==="function","adapters");
 const before=await readArtifactApiSnapshot(read),stateSha256=artifactApiStateDigest(before),p=reviewArtifactUploadBaseline(before);
 const after=await readArtifactApiSnapshot(read);artifactApiNeed(artifactApiStateDigest(after)===stateSha256,"preflight_snapshot_drift");
 verifyArtifactApiApproval(approval,ctx,ARTIFACT_API_P2,now());
 const result={requestId:approval.requestId,buildUuid:approval.buildUuid,sourceSha:ARTIFACT_ACCEPTED_RECEIPT.sourceSha,sourceTree:ARTIFACT_ACCEPTED_RECEIPT.sourceTree,controllerSha:ctx.head,controllerTree:ctx.tree,acceptedBuild:ARTIFACT_ACCEPTED_RECEIPT.buildId,moduleSha256:ARTIFACT_ACCEPTED_RECEIPT.moduleSha256,moduleBytes:ARTIFACT_ACCEPTED_RECEIPT.moduleBytes,workerId:p.workerId,activeVersion:p.activeVersion,latestVersion:p.latestVersion,activeDeployment:p.activeDeployment,activeDeploymentCreatedOn:RECON_DEPLOYED,bindingCount:p.bindingCount,stateSha256,preflightCompletedAt:new Date(now()).toISOString(),preflightPassed:true,cloudWrites:0,activationAuthorized:false,noRetry:true};
 emit("PREFLIGHT_RECEIPT",result);return result;
}
export async function runArtifactApiInactiveUpload({ctx,approval,receipt,verifyArtifact,read,post,emit=artifactApiEmit,now=Date.now}){
 verifyArtifactApiApproval(approval,ctx,ARTIFACT_API_A2,now());requireArtifactApiArtifact(receipt,ctx);
 artifactApiNeed(typeof verifyArtifact==="function"&&typeof read==="function"&&typeof post==="function"&&verifyArtifact()===true,"module_mismatch");
 const before=await readArtifactApiSnapshot(read),state=artifactApiStateDigest(before),p=artifactReviewSnapshot(before);
 artifactApiNeed(state===approval.values.preflightSha256,"preflight_receipt_drift");
 const message=artifactApiUploadMessage(approval),plan={...p.active.fields,main_module:ARTIFACT_ACCEPTED_RECEIPT.moduleName,bindings:p.active.bindings.map(b=>({name:b.name,type:"inherit",version_id:API_ACTIVE})),annotations:{"workers/tag":ARTIFACT_ACCEPTED_RECEIPT.sourceSha,"workers/message":message}};
 const recheck=await readArtifactApiSnapshot(read);
 artifactApiNeed(artifactApiStateDigest(recheck)===state&&verifyArtifact()===true,"prewrite_drift");
 verifyArtifactApiApproval(approval,ctx,ARTIFACT_API_A2,now());
 emit("ATTEMPT",{requestId:approval.requestId,buildUuid:approval.buildUuid,preflightBuild:approval.values.preflightBuild,preflightCompletedAt:approval.values.preflightCompletedAt,sourceSha:ARTIFACT_ACCEPTED_RECEIPT.sourceSha,controllerSha:ctx.head,moduleSha256:ARTIFACT_ACCEPTED_RECEIPT.moduleSha256,previousVersion:API_ACTIVE,priorLatestVersion:RECON_VERSION,activationAuthorized:false,noRetry:true});
 let reported=null,observed=null,postFailureCode=null,proof;
 try{const r=await post(p.workerId,plan);if(uuid.test(r?.id||""))reported=r.id;}catch(e){postFailureCode=/^native_owner_artifact_api_[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"native_owner_artifact_api_post_unknown";}
 // No second write on transport/parse/visibility failure. Read the bounded
 // result only; an ambiguous response cannot be upgraded to a success receipt.
 try{
  const after=await readArtifactApiSnapshot(read,reported);
  const rows=apiVersionRows(after.versions),latest=apiRuntime(after.latest);
  const matches=rows.filter(v=>v.tag===ARTIFACT_ACCEPTED_RECEIPT.sourceSha&&v.message===message);
  if(matches.length===1&&matches[0].id===latest.id&&latest.tag===ARTIFACT_ACCEPTED_RECEIPT.sourceSha&&latest.message===message)observed=latest.id;
  artifactApiNeed(reported!==null&&observed===reported&&postFailureCode===null,"postflight_identity");
  proof=reviewArtifactUploadResult(before,after,{candidateId:reported,expectedMessage:message});
  artifactApiNeed(after.created?.verifiedOwnModule===true&&verifyArtifact()===true,"server_module_mismatch");
  verifyArtifactApiApproval(approval,ctx,ARTIFACT_API_A2,now());
 }catch{
  emit("RECONCILE_REQUIRED",{requestId:approval.requestId,buildUuid:approval.buildUuid,preflightBuild:approval.values.preflightBuild,reportedVersion:reported,observedVersion:observed,postFailureCode,activationAuthorized:false,noRetry:true});
  throw Error("native_owner_artifact_api_reconcile_required");
 }
 const result={requestId:approval.requestId,buildUuid:approval.buildUuid,preflightBuild:approval.values.preflightBuild,preflightSha256:state,preflightCompletedAt:approval.values.preflightCompletedAt,acceptedBuild:ARTIFACT_ACCEPTED_RECEIPT.buildId,sourceSha:ARTIFACT_ACCEPTED_RECEIPT.sourceSha,sourceTree:ARTIFACT_ACCEPTED_RECEIPT.sourceTree,controllerSha:ctx.head,controllerTree:ctx.tree,versionId:reported,previousVersion:API_ACTIVE,priorLatestVersion:RECON_VERSION,activeDeployment:RECON_DEPLOYMENT,activeDeploymentCreatedOn:RECON_DEPLOYED,
  moduleSha256:ARTIFACT_ACCEPTED_RECEIPT.moduleSha256,moduleBytes:ARTIFACT_ACCEPTED_RECEIPT.moduleBytes,bindingCount:proof.bindingCount,bindingMetadataMatch:true,serverModuleDigestVerified:true,deferredMigrationTag:proof.deferredMigrationTag,noPendingMigrations:proof.noPendingMigrations,noLifecycleReconciliation:proof.noLifecycleReconciliation,unchangedDeployment:proof.unchangedDeployment,uploadInvocations:1,newDeployableVersionsObserved:1,trafficChanged:false,activationAuthorized:false,noRetry:true,browserPostflightRequired:true,sourceVersionInheritance:API_ACTIVE};
 emit("RECEIPT",result);return result;
}
function apiReconcileShape(role,v,r2=false){
 if(r2&&role==="versions"){
   const {latestPrefixMatch:discard1,latestTimeMatch:discard2,latestSourceMatch:discard3,...shape}=apiSafeShape(role,v),first=v?.items?.[0],second=v?.items?.[1];
   return {...shape,createdFirstMatch:first?.id===RECON_VERSION,priorLatestSecondMatch:second?.id===RECON_PRIOR_LATEST,createdTagMessageMatch:first?.annotations?.["workers/tag"]===API_MODULE_RECEIPT.sourceSha&&first?.annotations?.["workers/message"]===RECON_MESSAGE,createdSourceMatch:first?.metadata?.source==="api"};
 }
 if(role==="stale")return {...apiSafeShape("latest",v),role,fullIdMatch:v?.id===RECON_PRIOR_LATEST};
 if(role==="created"||role==="latest")return {...apiSafeShape("active",v),role,idMatch:v?.id===RECON_VERSION,activeTagMatch:null,sourceTagMatch:v?.annotations?.["workers/tag"]===API_MODULE_RECEIPT.sourceSha,messageMatch:v?.annotations?.["workers/message"]===RECON_MESSAGE,versionTimeMatch:apiSecond(v?.created_on)===exactUtcSecond(RECON_VERSION_SECOND),...(r2?{migrationsKind:apiKind(v?.migrations),noPendingMigrations:apiOnlyEmptyOperationLists(v?.migrations,API_MIGRATION_LIST_FIELDS),noLifecycleReconciliation:apiOnlyEmptyOperationLists(v?.exports_reconciliation,API_RECONCILIATION_LIST_FIELDS)}:{}),...(role==="created"?{moduleDigestMatch:v?.verifiedOwnModule===true}:{})};
 return apiSafeShape(role,v);
}
export async function runApiReadOnlyReconciliation({ctx,approval,read,emit=apiEmit,now=Date.now}){
 verifyApiReconcileApproval(approval,ctx,now());apiNeed(typeof read==="function","reconcile_adapter");
 const r2=approval.requestId===API_RECONCILE_R2_REQUEST;
 const safeRead=async(role,...args)=>{const v=await read(role,...args);emit("RECONCILE_SHAPE",apiReconcileShape(role,v,r2));return v;};
 const w=await safeRead("worker");
 apiNeed(w?.name===WORKER&&w.id===RECON_WORKER&&apiSecond(w.deployed_on)===exactUtcSecond(API_ACTIVE_SECOND)&&w.subdomain?.enabled===true&&w.subdomain?.previews_enabled===false,"reconcile_worker");
 const exactDeployment=v=>{const d=apiDeployment(v);apiNeed(d.id===RECON_DEPLOYMENT&&d.time===providerDeploymentTime(RECON_DEPLOYED),"reconcile_deployment");
   if(r2)apiNeed(d.time<exactUtcSecond(RECON_VERSION_SECOND)&&v.deployments.every(x=>Array.isArray(x.versions)&&x.versions.every(y=>uuid.test(y?.version_id||"")&&y.version_id!==RECON_VERSION)),"reconcile_deployment_history");
   return d;};
 const deployment=exactDeployment(await safeRead("deployments")),s=await safeRead("schedules");
 apiNeed(Array.isArray(s?.schedules)&&same(s.schedules.map(x=>x.cron),["* * * * *"]),"reconcile_schedule");
 const versions=apiVersionRows(await safeRead("versions"));
 const active=apiRuntime(await safeRead("active",w.id,API_ACTIVE));
 const stale=apiRuntime(await safeRead("stale",w.id,RECON_PRIOR_LATEST),true);
 const latestRaw=await safeRead("latest",w.id),latest=apiRuntime(latestRaw);
 const created=await safeRead("created",w.id,RECON_VERSION),projection=apiRuntime(created);
 const rowMatches=(row,v)=>row?.id===v.id&&row.number===v.number&&row.time===v.time;
 const rowsForUpload=versions.filter(v=>v.tag===API_MODULE_RECEIPT.sourceSha||typeof v.message==="string"&&v.message.startsWith(API_REQUEST));
 apiNeed(active.id===API_ACTIVE&&active.tag===API_ACTIVE_TAG&&rowMatches(versions.find(v=>v.id===API_ACTIVE),active),"reconcile_active");
 apiNeed(stale.id===RECON_PRIOR_LATEST&&stale.message===API_LATEST_MESSAGE&&Math.floor(stale.time/1000)*1000===exactUtcSecond(API_LATEST_SECOND)&&rowMatches(versions[1],stale)&&versions[1].source==="dash","reconcile_prior_latest");
 apiNeed(latest.id===RECON_VERSION&&latest.tag===API_MODULE_RECEIPT.sourceSha&&latest.message===RECON_MESSAGE&&Math.floor(latest.time/1000)*1000===exactUtcSecond(RECON_VERSION_SECOND)&&rowMatches(versions[0],latest)&&versions[0].source==="api"&&versions[0].tag===API_MODULE_RECEIPT.sourceSha&&versions[0].message===RECON_MESSAGE&&rowsForUpload.length===1&&rowsForUpload[0].id===RECON_VERSION,"reconcile_created_identity");
 let runtimeProof={};
 if(r2){
   const fieldsMatch=same(latest.fields,active.fields),exportsMatch=same(latest.exports,active.exports),bindingsMatch=same(latest.bindings,active.bindings),activeStaleTagMatch=active.migration!==null&&stale.migration===active.migration;
   const neverDeployed=deployment.time<latest.time;
   const migrationTagDeferredUntilDeployment=neverDeployed&&latestRaw.migration_tag===undefined&&created.migration_tag===undefined;
   const noPendingMigrations=apiOnlyEmptyOperationLists(latestRaw.migrations,API_MIGRATION_LIST_FIELDS)&&apiOnlyEmptyOperationLists(created.migrations,API_MIGRATION_LIST_FIELDS);
   const noLifecycleReconciliation=apiOnlyEmptyOperationLists(latestRaw.exports_reconciliation,API_RECONCILIATION_LIST_FIELDS)&&apiOnlyEmptyOperationLists(created.exports_reconciliation,API_RECONCILIATION_LIST_FIELDS);
   runtimeProof={fieldsMatch,exportsMatch,bindingsMatch,activeStaleTagMatch,neverDeployed,migrationTagDeferredUntilDeployment,noPendingMigrations,noLifecycleReconciliation,exactVersionProjectionMatch:same(projection,latest)};
   emit("RECONCILE_RUNTIME_CHECK",runtimeProof);
   apiNeed(fieldsMatch&&exportsMatch&&bindingsMatch&&activeStaleTagMatch,"reconcile_binding_runtime");
   apiNeed(migrationTagDeferredUntilDeployment,"reconcile_deferred_migration_tag");
   apiNeed(noPendingMigrations&&noLifecycleReconciliation,"reconcile_pending_lifecycle");
 }else apiNeed(same(latest.fields,active.fields)&&same(latest.exports,active.exports)&&same(latest.bindings,active.bindings)&&latest.migration===active.migration&&stale.migration===active.migration,"reconcile_binding_runtime");
 apiNeed(created.verifiedOwnModule===true&&same(projection,latest),"reconcile_module_mismatch");
 const afterDeployment=exactDeployment(await safeRead("deployments")),afterVersions=apiVersionRows(await safeRead("versions"));
 apiNeed(same(afterDeployment,deployment)&&same(afterVersions,versions),"reconcile_snapshot_drift");
 verifyApiReconcileApproval(approval,ctx,now());
 const result={requestId:approval.requestId,buildUuid:approval.buildUuid,uploadBuild:RECON_UPLOAD_BUILD,controllerSha:ctx.head,controllerTree:ctx.tree,sourceSha:API_MODULE_RECEIPT.sourceSha,sourceTree:API_MODULE_RECEIPT.sourceTree,workerId:w.id,versionId:RECON_VERSION,activeVersion:API_ACTIVE,priorLatestVersion:RECON_PRIOR_LATEST,activeDeployment:deployment.id,activeDeploymentCreatedOn:new Date(deployment.time).toISOString(),moduleSha256:API_MODULE_RECEIPT.moduleSha256,moduleBytes:API_MODULE_RECEIPT.moduleBytes,bindingCount:active.bindings.length,bindingMetadataMatch:true,serverModuleDigestVerified:true,reconciled:true,cloudWrites:0,activationAuthorized:false,noRetry:true,browserPostflightRequired:true,...(r2?runtimeProof:{})};
 emit("RECONCILE_RECEIPT",result);return result;
}
const apiUploadMessage=a=>API_REQUEST+" controller="+a.values.candidateHead+" build="+a.buildUuid;
export async function runApiInactiveUpload({ctx,approval,receipt,verifyArtifact,read,post,emit=apiEmit,now=Date.now}){
 verifyApiApproval(approval,ctx,now());requireApiArtifact(receipt,ctx);
 apiNeed(typeof verifyArtifact==="function"&&typeof read==="function"&&typeof post==="function","adapters");
 apiNeed(verifyArtifact()===true,"module_mismatch");
 const before=await apiSnapshot(read);
 const plan={...before.active.fields,main_module:API_MODULE_RECEIPT.moduleName,bindings:before.active.bindings.map(b=>({name:b.name,type:"inherit",version_id:API_ACTIVE})),
   annotations:{"workers/tag":API_MODULE_RECEIPT.sourceSha,"workers/message":apiUploadMessage(approval)}};
 // Last bounded read-only check directly before the one explicitly authorized
 // create; the clean predecessor is immutable and never inferred from latest.
 const recheckDeployment=apiDeployment(await read("deployments")),recheckVersions=apiVersionRows(await read("versions"));
 apiNeed(same(recheckDeployment,before.deployment)&&same(recheckVersions,before.versions)&&verifyArtifact()===true,"prewrite_drift");
 verifyApiApproval(approval,ctx,now());
 emit("ATTEMPT",{requestId:API_REQUEST,buildUuid:approval.buildUuid,sourceSha:API_MODULE_RECEIPT.sourceSha,controllerSha:ctx.head,moduleSha256:API_MODULE_RECEIPT.moduleSha256,previousVersion:API_ACTIVE,priorLatestVersion:before.latest.id,activationAuthorized:false});
 let reported=null,observed=null,postFailureCode=null;
 try{const r=await post(before.workerId,plan);if(uuid.test(r?.id||""))reported=r.id;}catch(e){postFailureCode=/^native_owner_api_[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"native_owner_api_post_unknown";/* unknown write result; never retry */}
 try{
   const after=await apiSnapshot(read,true),added=after.versions.filter(v=>!before.versions.some(x=>x.id===v.id));
   if(added.length===1&&after.latest.id===added[0].id&&after.latest.tag===API_MODULE_RECEIPT.sourceSha&&after.latest.message===apiUploadMessage(approval))observed=added[0].id;
   apiNeed(reported!==null&&reported===observed&&after.workerId===before.workerId&&same(after.deployment,before.deployment)&&same(after.active,before.active)&&same(after.versions.slice(1),before.versions.slice(0,after.versions.length-1)),"postflight_drift");
   apiNeed(same(after.latest.fields,before.active.fields)&&same(after.latest.exports,before.active.exports)&&same(after.latest.bindings,before.active.bindings)&&after.latest.migration===before.active.migration,"postflight_runtime_drift");
   const created=await read("created",before.workerId,reported),projection=apiRuntime(created);
   apiNeed(created.verifiedOwnModule===true&&same(projection,after.latest)&&verifyArtifact()===true,"postflight_module_mismatch");
 }catch{
   emit("RECONCILE_REQUIRED",{requestId:API_REQUEST,buildUuid:approval.buildUuid,reportedVersion:reported,observedVersion:observed,postFailureCode,activationAuthorized:false,noRetry:true});
   throw Error("native_owner_api_reconcile_required");
 }
 const result={requestId:API_REQUEST,buildUuid:approval.buildUuid,acceptedBuild:API_MODULE_RECEIPT.buildId,sourceSha:API_MODULE_RECEIPT.sourceSha,sourceTree:API_MODULE_RECEIPT.sourceTree,controllerSha:ctx.head,controllerTree:ctx.tree,versionId:reported,
  previousVersion:API_ACTIVE,priorLatestVersion:before.latest.id,priorDeployment:before.deployment.id,priorDeploymentCreatedOn:new Date(before.deployment.time).toISOString(),
  moduleSha256:API_MODULE_RECEIPT.moduleSha256,moduleBytes:API_MODULE_RECEIPT.moduleBytes,uploadInvocations:1,newDeployableVersionsObserved:1,bindingMetadataMatch:true,serverModuleDigestVerified:true,trafficChanged:false,activationAuthorized:false,browserPostflightRequired:true,sourceVersionInheritance:API_ACTIVE};
 emit("RECEIPT",result);return result;
}
// All network targets generated by this exact controller. No arbitrary URL,
// token source, method, redirect, automatic retry or deployment endpoint.
export function createApiInactiveTransport({approval,authEnv,moduleBytes,fetchImpl=globalThis.fetch,versionListReader,readOnly=false,shapeEmit}){
 const token=authEnv?.CLOUDFLARE_API_TOKEN,account=approval?.values?.accountId;
 const reconcile=readOnly&&(approval?.requestId===API_RECONCILE_REQUEST||approval?.requestId===API_RECONCILE_R2_REQUEST);
 apiNeed(readOnly?(approval?.requestId===API_PREFLIGHT_REQUEST||reconcile):approval?.requestId===API_REQUEST,"transport_scope");
 apiNeed(typeof token==="string"&&token.length>0&&!/[\r\n]/.test(token)&&accountPattern.test(account||"")&&authEnv.CLOUDFLARE_ACCOUNT_ID===account&&typeof fetchImpl==="function","build_auth_unavailable");
 const base="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/",legacy="scripts/"+WORKER+"/";let writeUsed=false,verifiedWorkerId=null,verifiedActive=null,reportedVersion=null;
 const request=async(stage,path,body,includeModules=false)=>{
   const method=body===undefined?"GET":"POST";apiNeed(!readOnly||method==="GET","read_only");let response;
   try{response=await fetchImpl(base+path,{method,headers:{Authorization:"Bearer "+token,Accept:"application/json",...(method==="POST"?{"Content-Type":"application/json"}:{})},...(method==="POST"?{body:JSON.stringify(body)}:{}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(method==="POST"?120000:30000)});}catch{throw Error("native_owner_api_"+stage+"_transport");}
   apiNeed(Number.isInteger(response?.status)&&response.status>=200&&response.status<300&&response.ok===true,stage+"_http_"+(Number.isInteger(response?.status)&&response.status>=100&&response.status<=599?response.status:"unknown"));
   const limit=includeModules?6*1024*1024:1024*1024;let chunks=[],size=0;
   try{
    const reader=response.body?.getReader();apiNeed(reader,stage+"_body");
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error("bound");}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   }catch{throw Error("native_owner_api_"+stage+"_response_bound");}
   let j;try{j=JSON.parse(Buffer.concat(chunks).toString("utf8"),(k,v)=>["env","text","value","json","author_email","author_id","secret","token","password","key_base64","key_jwk","main_script_base64"].includes(k)||!includeModules&&["modules","content_base64","source_maps"].includes(k)?undefined:v);}catch{throw Error("native_owner_api_"+stage+"_response_json");}
   if(typeof shapeEmit==="function")shapeEmit("PREFLIGHT_ENVELOPE",{stage,status:response.status,successMatch:j?.success===true,errorsKind:apiKind(j?.errors),errorCount:Array.isArray(j?.errors)?Math.min(j.errors.length,101):null,resultKind:apiKind(j?.result)});
   apiNeed(j?.success===true&&Array.isArray(j.errors)&&j.errors.length===0&&apiRecord(j.result),stage+"_response");return j.result;
 };
 const workerPath=id=>{apiNeed(apiImmutableId(id)&&id===verifiedWorkerId,"worker_id");return "workers/"+id+"/versions";};
 const read=async(role,id,versionId)=>{
   if(role==="worker"){
     const w=await request("worker","workers/"+WORKER);apiNeed(w?.name===WORKER&&apiImmutableId(w.id)&&(verifiedWorkerId===null||verifiedWorkerId===w.id)&&(!reconcile||w.id===RECON_WORKER),"worker_identity");verifiedWorkerId=w.id;
     return {id:w.id,name:w.name,deployed_on:w.deployed_on,subdomain:{enabled:w.subdomain?.enabled,previews_enabled:w.subdomain?.previews_enabled}};
   }
   if(role==="deployments")return request("deployments",legacy+"deployments?page=1&per_page=100");
   if(role==="schedules")return request("schedules",legacy+"schedules");
   if(role==="versions"){
     apiNeed(typeof versionListReader==="function","wrangler_versions_reader");const rows=await versionListReader();
     if(typeof shapeEmit==="function")shapeEmit("PREFLIGHT_WRANGLER_SHAPE",{rowsKind:apiKind(rows),rowCount:Array.isArray(rows)?Math.min(11,rows.length):null,allIdsValid:Array.isArray(rows)&&rows.every(x=>uuid.test(x?.id||"")),allNumbersValid:Array.isArray(rows)&&rows.every(x=>Number.isSafeInteger(x?.number)),allTimesValid:Array.isArray(rows)&&rows.every(x=>Number.isFinite(providerDeploymentTime(x?.metadata?.created_on)))});
     return normalizeApiWranglerVersions(rows);
   }
   if(role==="active"){apiNeed(versionId===API_ACTIVE,"active_route");const v=await request("active",workerPath(id)+"/"+API_ACTIVE);const a=apiRuntime(v);apiNeed(a.id===API_ACTIVE&&a.tag===API_ACTIVE_TAG&&(!verifiedActive||same(verifiedActive,a)),"active_identity");verifiedActive=a;return v;}
   if(role==="latest")return request("latest",workerPath(id)+"/latest");
   if(role==="stale"){
     apiNeed(reconcile&&versionId===RECON_PRIOR_LATEST,"stale_route");
     return request("stale",workerPath(id)+"/"+RECON_PRIOR_LATEST);
   }
   if(role==="created"){
     apiNeed(uuid.test(versionId||"")&&versionId===(reconcile?RECON_VERSION:reportedVersion)&&versionId!==API_ACTIVE,"created_route");
     const r=await request("created",workerPath(id)+"/"+versionId+"?include=modules",undefined,true),modules=r.modules;
     apiNeed(r.id===versionId&&Array.isArray(modules)&&modules.length===1&&modules[0]?.name===API_MODULE_RECEIPT.moduleName&&modules[0].content_type==="application/javascript+module"&&typeof modules[0].content_base64==="string","created_module_shape");
     const b=Buffer.from(modules[0].content_base64,"base64");apiNeed(b.toString("base64")===modules[0].content_base64&&apiModuleBytes(b),"created_module_mismatch");
     const {modules:discard,...safe}=r;return {...safe,verifiedOwnModule:true};
   }
   throw Error("native_owner_api_read_route");
 };
 const post=async(id,plan)=>{
   apiNeed(!readOnly,"read_only");apiNeed(!writeUsed&&apiModuleBytes(moduleBytes),"module_mismatch");
   const expectedBindings=sorted(EXPECTED_BINDINGS).map(b=>({name:b.name,type:"inherit",version_id:API_ACTIVE}));
   apiNeed(apiRecord(plan)&&Object.keys(plan).every(k=>["main_module","compatibility_date","compatibility_flags","limits","placement","cache_options","bindings","annotations"].includes(k))&&plan.main_module===API_MODULE_RECEIPT.moduleName&&same(plan.bindings,expectedBindings)&&plan.annotations?.["workers/tag"]===API_MODULE_RECEIPT.sourceSha&&plan.annotations?.["workers/message"]===apiUploadMessage(approval)&&plan.compatibility_date==="2026-11-11"&&same(plan.compatibility_flags,["nodejs_compat"]),"post_plan");
   const {main_module,annotations,bindings,...submittedFields}=plan;
   apiNeed(id===verifiedWorkerId&&verifiedActive&&same(submittedFields,verifiedActive.fields),"post_active_fields");
   const body={...plan,modules:[{name:API_MODULE_RECEIPT.moduleName,content_type:"application/javascript+module",content_base64:moduleBytes.toString("base64")}]};
   writeUsed=true;const r=await request("post",workerPath(id)+"?deploy=false",body);
   apiNeed(uuid.test(r.id||"")&&same(r.urls,[]),"post_result");reportedVersion=r.id;return {id:r.id};
 };
 return Object.freeze(readOnly?{read}:{read,post});
}

// Separate A2/P2 fixed network adapter. No legacy authorization can use it.
// Only the existing managed Build token is supplied by the reviewed main
// path. No new credential, arbitrary URL/method, redirect, retry, or deploy.
export function createArtifactApiTransport({approval,authEnv,moduleBytes,fetchImpl=globalThis.fetch,versionListReader,readOnly=false}){
 const token=authEnv?.CLOUDFLARE_API_TOKEN,account=approval?.values?.accountId;
 artifactApiNeed(approval&&uuid.test(approval.buildUuid||"")&&sha64.test(approval.digest||"")&&approval.digest===artifactApiDigest(approval.values,approval.mode),"transport_approval");
 artifactApiNeed(readOnly?(approval?.mode===ARTIFACT_API_P2&&approval.requestId===ARTIFACT_API_PREFLIGHT_REQUEST):(approval?.mode===ARTIFACT_API_A2&&approval.requestId===ARTIFACT_API_REQUEST&&matchesReviewedArtifactModule(moduleBytes)),"transport_scope");
 artifactApiNeed(typeof token==="string"&&token.length>0&&!/[\r\n]/.test(token)&&accountPattern.test(account||"")&&authEnv.CLOUDFLARE_ACCOUNT_ID===account&&typeof fetchImpl==="function"&&typeof versionListReader==="function","build_auth_unavailable");
 const base="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/",legacy="scripts/"+WORKER+"/",versionPath="workers/"+RECON_WORKER+"/versions";
 let writeUsed=false,workerVerified=false,verifiedActive=null,reportedVersion=null;
 const request=async(stage,path,body,includeModules=false)=>{
  const method=body===undefined?"GET":"POST";artifactApiNeed(!readOnly||method==="GET","read_only");
  let response;try{response=await fetchImpl(base+path,{method,headers:{Authorization:"Bearer "+token,Accept:"application/json",...(method==="POST"?{"Content-Type":"application/json"}:{})},...(method==="POST"?{body:JSON.stringify(body)}:{}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(method==="POST"?120000:30000)});}catch{throw Error("native_owner_artifact_api_"+stage+"_transport");}
  artifactApiNeed(Number.isInteger(response?.status)&&response.status>=200&&response.status<300&&response.ok===true,stage+"_http_"+(Number.isInteger(response?.status)&&response.status>=100&&response.status<=599?response.status:"unknown"));
  const limit=includeModules?6*1024*1024:1024*1024;let chunks=[],size=0;try{
   const reader=response.body?.getReader();artifactApiNeed(reader,stage+"_body");try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw Error("bound");}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
  }catch{throw Error("native_owner_artifact_api_"+stage+"_response_bound");}
  let j;try{j=JSON.parse(Buffer.concat(chunks).toString("utf8"),(k,v)=>["env","text","value","json","author_email","author_id","secret","token","password","key_base64","key_jwk","main_script_base64"].includes(k)||!includeModules&&["modules","content_base64","source_maps"].includes(k)?undefined:v);}catch{throw Error("native_owner_artifact_api_"+stage+"_response_json");}
  artifactApiNeed(j?.success===true&&Array.isArray(j.errors)&&j.errors.length===0&&apiRecord(j.result),stage+"_response");return j.result;
 };
 const read=async(role,id,versionId)=>{
  if(role==="worker"){
   const w=await request("worker","workers/"+WORKER);artifactApiNeed(w?.name===WORKER&&w.id===RECON_WORKER,"worker_identity");workerVerified=true;
   return {id:w.id,name:w.name,deployed_on:w.deployed_on,subdomain:{enabled:w.subdomain?.enabled,previews_enabled:w.subdomain?.previews_enabled}};
  }
  artifactApiNeed(workerVerified,"worker_unverified");
  if(role==="deployments")return request("deployments",legacy+"deployments?page=1&per_page=100");
  if(role==="schedules")return request("schedules",legacy+"schedules");
  if(role==="versions")return normalizeApiWranglerVersions(await versionListReader());
  artifactApiNeed(id===RECON_WORKER,"worker_id");
  if(role==="active"){
   artifactApiNeed(versionId===API_ACTIVE,"active_route");
   const v=await request("active",versionPath+"/"+API_ACTIVE),p=apiRuntime(v);artifactApiNeed(p.id===API_ACTIVE&&p.tag===API_ACTIVE_TAG&&(!verifiedActive||same(p,verifiedActive)),"active_identity");verifiedActive=p;return v;
  }
  if(role==="stale"){artifactApiNeed(versionId===RECON_PRIOR_LATEST,"stale_route");return request("stale",versionPath+"/"+RECON_PRIOR_LATEST);}
  if(role==="previous"){artifactApiNeed(versionId===RECON_VERSION,"previous_route");return request("previous",versionPath+"/"+RECON_VERSION);}
  if(role==="latest")return request("latest",versionPath+"/latest");
  if(role==="created"){
   artifactApiNeed(!readOnly&&uuid.test(versionId||"")&&versionId===reportedVersion&&![API_ACTIVE,RECON_PRIOR_LATEST,RECON_VERSION].includes(versionId),"created_route");
   const r=await request("created",versionPath+"/"+versionId+"?include=modules",undefined,true),modules=r.modules;
   artifactApiNeed(r.id===versionId&&Array.isArray(modules)&&modules.length===1&&modules[0]?.name===ARTIFACT_ACCEPTED_RECEIPT.moduleName&&modules[0].content_type==="application/javascript+module"&&typeof modules[0].content_base64==="string","created_module_shape");
   const bytes=Buffer.from(modules[0].content_base64,"base64");artifactApiNeed(bytes.toString("base64")===modules[0].content_base64&&matchesReviewedArtifactModule(bytes),"created_module_mismatch");
   const {modules:discard,...safe}=r;return {...safe,verifiedOwnModule:true};
  }
  throw Error("native_owner_artifact_api_read_route");
 };
 const post=async(id,plan)=>{
  artifactApiNeed(!readOnly&&!writeUsed&&workerVerified&&id===RECON_WORKER&&verifiedActive&&matchesReviewedArtifactModule(moduleBytes),"post_scope");
  const expectedBindings=sorted(EXPECTED_BINDINGS).map(b=>({name:b.name,type:"inherit",version_id:API_ACTIVE}));
  artifactApiNeed(apiRecord(plan)&&Object.keys(plan).every(k=>["main_module","compatibility_date","compatibility_flags","limits","placement","cache_options","bindings","annotations"].includes(k))&&plan.main_module===ARTIFACT_ACCEPTED_RECEIPT.moduleName&&same(plan.bindings,expectedBindings)&&same(plan.annotations,{"workers/tag":ARTIFACT_ACCEPTED_RECEIPT.sourceSha,"workers/message":artifactApiUploadMessage(approval)})&&plan.compatibility_date==="2026-11-11"&&same(plan.compatibility_flags,["nodejs_compat"]),"post_plan");
  const {main_module,annotations,bindings,...submittedFields}=plan;artifactApiNeed(same(submittedFields,verifiedActive.fields),"post_active_fields");
  const body={...plan,modules:[{name:ARTIFACT_ACCEPTED_RECEIPT.moduleName,content_type:"application/javascript+module",content_base64:moduleBytes.toString("base64")}]};
  writeUsed=true;const r=await request("post",versionPath+"?deploy=false",body);
  artifactApiNeed(uuid.test(r.id||"")&&![API_ACTIVE,RECON_PRIOR_LATEST,RECON_VERSION].includes(r.id)&&same(r.urls,[]),"post_result");reportedVersion=r.id;return {id:r.id};
 };
 return Object.freeze(readOnly?{read}:{read,post});
}

async function main(args){
 ensure(args.length===1&&["--preflight","--build-only","--upload-only","--preflight-enrolled","--build-only-enrolled",apiMode,apiPreflightMode,apiReconcileMode,apiReconcileR2Mode,"--build-only-enrolled-api-controller","--build-only-enrolled-api-reconcile-controller","--build-only-enrolled-api-reconcile-controller-r2",ARTIFACT_BUILD_MODE,ARTIFACT_API_P2,ARTIFACT_API_A2,ARTIFACT_API_RESTORE].includes(args[0]),"native_owner_mode_denied");
 const artifactApiMode=[ARTIFACT_API_P2,ARTIFACT_API_A2].includes(args[0]);
 ensure(artifactApiMode||process.env.ZNECT_NATIVE_ARTIFACT_COMPACT===undefined,"native_owner_artifact_api_mode_denied");
 const profile=artifactApiMode||args[0]===ARTIFACT_API_RESTORE?ARTIFACT_API_PROFILE:args[0]===ARTIFACT_BUILD_MODE?ARTIFACT_PROFILE:[apiReconcileR2Mode,"--build-only-enrolled-api-reconcile-controller-r2"].includes(args[0])?RECONCILE_R2_PROFILE:[apiReconcileMode,"--build-only-enrolled-api-reconcile-controller"].includes(args[0])?RECONCILE_PROFILE:[apiMode,apiPreflightMode,"--build-only-enrolled-api-controller"].includes(args[0])?API_PROFILE:["--preflight-enrolled","--build-only-enrolled"].includes(args[0])?"enrolled":"legacy";
 const reviewed=nativeBuildProfile(profile);
 if(reviewed.buildOnly)ensure(args[0]===ARTIFACT_BUILD_MODE,"native_owner_artifact_upload_denied");
 if(args[0]!==apiMode&&args[0]!==apiPreflightMode&&args[0]!==apiReconcileMode&&args[0]!==apiReconcileR2Mode)ensure(process.env.ZNECT_NATIVE_API_UPLOAD_COMPACT===undefined,"native_owner_api_mode_denied");
 if(profile!=="legacy"&&args[0]!==apiMode)ensure(process.env.ZNECT_NATIVE_UPLOAD_COMPACT===undefined&&compactFields.slice(2).every(k=>process.env[k]===undefined),"native_owner_enrolled_upload_denied");
 const [major,minor]=process.versions.node.split(".").map(Number);
 ensure(major>22||(major===22&&minor>=18),"native_owner_node_pin");
 const root=fileURLToPath(new URL("../../",import.meta.url));
 const guardEnv=artifactApiMode?artifactApiGuardEnvironment(process.env,args[0]):reviewed.buildOnly||args[0]===ARTIFACT_API_RESTORE?artifactBuildOnlyEnvironment(process.env):[apiMode,apiPreflightMode,apiReconcileMode,apiReconcileR2Mode].includes(args[0])?apiUploadGuardEnvironment(process.env,args[0]):nativeUploadGuardEnvironment(process.env,args[0]);
 const ctx=readGitContext(root,guardEnv,profile);checkBuildContext(ctx,profile);const engineeringPlan=verifyPins(root,profile);
 if(ctx.shallowRecovered)console.log("NATIVE_OWNER_SHALLOW_BASE_RECOVERED");
 if(args[0]==="--preflight"||args[0]==="--preflight-enrolled"){console.log("NATIVE_OWNER_PREFLIGHT_PASS "+JSON.stringify({sourceSha:ctx.head,sourceTree:ctx.tree,reviewedBase:reviewed.base,...(reviewed.baseTree===null?{}:{reviewedBaseTree:reviewed.baseTree,buildProfile:profile}),noCloudWrites:true}));return;}
 const approval=args[0]==="--upload-only"?readNativeInactiveApproval(guardEnv,ctx):undefined;
 const apiApproval=args[0]===apiMode?readApiInactiveApproval(guardEnv,ctx):undefined;
 const preflightApproval=args[0]===apiPreflightMode?readApiPreflightApproval(guardEnv,ctx):undefined;
 const reconcileApproval=args[0]===apiReconcileMode?readApiReconcileApproval(guardEnv,ctx):args[0]===apiReconcileR2Mode?readApiReconcileR2Approval(guardEnv,ctx):undefined;
 const artifactApproval=artifactApiMode?readArtifactApiApproval(guardEnv,ctx,args[0]):undefined;
 if(reviewed.buildOnly||args[0]===ARTIFACT_API_RESTORE)ensure(!approval&&!apiApproval&&!preflightApproval&&!reconcileApproval&&!artifactApproval,"native_owner_artifact_upload_denied");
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
 await withNativeCheckScratch(resolve(root,"../.."),tmpdir(),async scratch=>{
 const offlineEnv={PATH:process.env.PATH||"/usr/bin:/bin",HOME:scratch,XDG_CONFIG_HOME:scratch,LANG:"C.UTF-8",TMPDIR:scratch,CI:"1",WRANGLER_SEND_METRICS:"false",CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:"false",CLOUDFLARE_INCLUDE_PROCESS_ENV:"false",npm_config_offline:"true"};
 const known=readDiagnosticPaths(root,process.env);
 const runCheck=(bin,args,timeout,env=offlineEnv)=>spawnSync(bin,args,{cwd:root,encoding:"utf8",env,stdio:["ignore","pipe","pipe"],timeout,maxBuffer:8*1024*1024});
 // Reproduce npm run local binary discovery without its failing launcher.
 const engineeringEnv={...offlineEnv,PATH:join(root,"node_modules",".bin")+":"+offlineEnv.PATH};
 if(!approval&&!apiApproval&&!preflightApproval&&!reconcileApproval&&!artifactApproval){runEngineeringChecks((phase,timeout)=>runCheck(process.execPath,engineeringPlan[phase],timeout,engineeringEnv),known,diagnosticEmit,Date.now,profile);console.log("NATIVE_OWNER_ENGINEERING_CHECK_PASS");}
 else console.log("NATIVE_OWNER_PRIOR_ENGINEERING_RECEIPT "+JSON.stringify(artifactApproval?ARTIFACT_ACCEPTED_RECEIPT:apiApproval||preflightApproval||reconcileApproval?API_MODULE_RECEIPT:NATIVE_ACCEPTED_RECEIPT));
 const guard=runCheck(process.execPath,["--test","test/native-owner-upload-plan.node.mjs"],240000);
 if(!checkPassed(guard)){diagnosticEmit("FAILED",{phase:"guard",...safeCheckOutput(guard,"guard",known)});throw Error("native_owner_guard_check_failed");}
 console.log("NATIVE_OWNER_GUARD_CHECK_PASS");
 const apiListReader=authEnv=>()=>readInactiveJson((args,write)=>{apiNeed(write===false,"wrangler_versions_read_only");return runCheck(executable,args,30000,authEnv);},inactiveReadArgs(config,["versions","list"]),"native_owner_api_wrangler_versions_read");
 if(artifactApproval?.mode===ARTIFACT_API_P2){
   const rechecked=readGitContext(root,guardEnv,profile);ensure(rechecked.head===ctx.head&&rechecked.tree===ctx.tree,"native_owner_git_checkout_drift");verifyPins(root,profile);verifyArtifactApiApproval(artifactApproval,ctx,ARTIFACT_API_P2,Date.now());
   const authEnv=nativeUploadChildEnv(offlineEnv,process.env,artifactApproval),transport=createArtifactApiTransport({approval:artifactApproval,authEnv,readOnly:true,versionListReader:apiListReader(authEnv)});
   artifactApiNeed(!Object.hasOwn(transport,"post"),"read_only");await runArtifactApiPreflight({ctx,approval:artifactApproval,read:transport.read});return;
 }
 if(reconcileApproval){
   const rechecked=readGitContext(root,guardEnv,profile);ensure(rechecked.head===ctx.head&&rechecked.tree===ctx.tree,"native_owner_git_checkout_drift");verifyPins(root,profile);verifyApiReconcileApproval(reconcileApproval,ctx,Date.now());
   const authEnv=nativeUploadChildEnv(offlineEnv,process.env,reconcileApproval),transport=createApiInactiveTransport({approval:reconcileApproval,authEnv,readOnly:true,versionListReader:apiListReader(authEnv),shapeEmit:apiEmit});
   ensure(!Object.hasOwn(transport,"post"),"native_owner_api_read_only");
   await runApiReadOnlyReconciliation({ctx,approval:reconcileApproval,read:transport.read});return;
 }
 if(preflightApproval){
   const rechecked=readGitContext(root,guardEnv,profile);ensure(rechecked.head===ctx.head&&rechecked.tree===ctx.tree,"native_owner_git_checkout_drift");verifyPins(root,profile);verifyApiPreflightApproval(preflightApproval,ctx,Date.now());
   const authEnv=nativeUploadChildEnv(offlineEnv,process.env,preflightApproval),transport=createApiInactiveTransport({approval:preflightApproval,authEnv,readOnly:true,versionListReader:apiListReader(authEnv),shapeEmit:apiEmit});
   ensure(!Object.hasOwn(transport,"post"),"native_owner_api_read_only");
   await runApiReadOnlyPreflight({ctx,approval:preflightApproval,read:transport.read});return;
 }
 // Confirm checks did not change any tracked source before the credential-free build.
 const rechecked=readGitContext(root,guardEnv,profile);ensure(rechecked.head===ctx.head&&rechecked.tree===ctx.tree,"native_owner_git_checkout_drift");verifyPins(root,profile);
 const run=spawnSync(executable,["versions","upload","--dry-run","--config",config,"--outdir",out,"--experimental-auto-create=false"],{cwd:root,encoding:"utf8",env:offlineEnv,stdio:["ignore","pipe","pipe"],timeout:120000,maxBuffer:2*1024*1024});
 if(!checkPassed(run)){diagnosticEmit("FAILED",{phase:"native_bundle",...safeCheckOutput(run,"native_bundle",known)});throw Error("native_owner_offline_bundle_failed");} // do not print raw stderr/stdout
 const entries=readdirSync(out).filter(n=>n!=="README.md");
 const files=entries.map(name=>{const f=join(out,name),st=lstatSync(f);ensure(st.isFile()&&!st.isSymbolicLink(),"native_owner_bundle_file");return {name,bytes:readFileSync(f)};});
 const receipt=bundleReceipt(files,ctx,profile);
 if(!approval&&!apiApproval&&!artifactApproval){
   const evidence={...receipt,fullCheckPassed:true,guardCheckPassed:true};
   writeFileSync(join(stage,"receipt.json"),JSON.stringify({...evidence,cloudWrites:0,activationAuthorized:false},null,2)+"\n",{flag:"wx",mode:0o600});
   console.log("NATIVE_OWNER_BUILD_ONLY_RECEIPT "+JSON.stringify({...evidence,cloudWrites:0,activated:false}));return;
 }
 if(artifactApproval){
   artifactApiNeed(artifactApproval.mode===ARTIFACT_API_A2,"mode");requireArtifactApiArtifact(receipt,ctx);
   const again=readGitContext(root,guardEnv,profile);ensure(again.head===ctx.head&&again.tree===ctx.tree,"native_owner_git_checkout_drift");verifyPins(root,profile);verifyArtifactApiApproval(artifactApproval,ctx,ARTIFACT_API_A2,Date.now());
   const b=Buffer.from(files[0].bytes),verifyArtifact=()=>matchesReviewedArtifactModule(b);artifactApiNeed(verifyArtifact(),"module_mismatch");
   const authEnv=nativeUploadChildEnv(offlineEnv,process.env,artifactApproval),transport=createArtifactApiTransport({approval:artifactApproval,authEnv,moduleBytes:b,versionListReader:apiListReader(authEnv)});
   const evidence=await runArtifactApiInactiveUpload({ctx,approval:artifactApproval,receipt,verifyArtifact,read:transport.read,post:transport.post});
   writeFileSync(join(stage,"artifact-api-inactive-receipt.json"),JSON.stringify(evidence,null,2)+"\n",{flag:"wx",mode:0o600});return;
 }
 if(apiApproval){
   requireApiArtifact(receipt,ctx);
   const again=readGitContext(root,guardEnv,profile);ensure(again.head===ctx.head&&again.tree===ctx.tree,"native_owner_git_checkout_drift");verifyPins(root,profile);verifyApiApproval(apiApproval,ctx,Date.now());
   const b=Buffer.from(files[0].bytes),verifyArtifact=()=>apiModuleBytes(b);
   ensure(verifyArtifact(),"native_owner_api_module_mismatch");
   const authEnv=nativeUploadChildEnv(offlineEnv,process.env,apiApproval),transport=createApiInactiveTransport({approval:apiApproval,authEnv,moduleBytes:b,versionListReader:apiListReader(authEnv)});
   const evidence=await runApiInactiveUpload({ctx,approval:apiApproval,receipt,verifyArtifact,read:transport.read,post:transport.post});
   writeFileSync(join(stage,"api-inactive-receipt.json"),JSON.stringify(evidence,null,2)+"\n",{flag:"wx",mode:0o600});return;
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
 try{await main(process.argv.slice(2));}catch(e){console.error("NATIVE_OWNER_BUILD_BLOCKED "+(/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed_inspect"));process.exitCode=1;}
}

