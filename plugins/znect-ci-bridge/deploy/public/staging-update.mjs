// One exact inactive upload to the existing isolated E6 Worker. Never deploy or migrate here.
import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync,readdirSync,readFileSync} from "node:fs";
import {join,resolve,dirname} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {stagingConfig,stagingOrigin,validateStagingVersion,stagingCliDiagnostic} from "./oauth-staging-create.mjs";
import {stagingWorker} from "./oauth-staging-preflight.mjs";
import {verifyChecks,githubReader} from "./build.mjs";
// One current inactive-upload review. Historical grants are retired.
export const refresh=Object.freeze({
 baselineSource:"b14efbe0be81ef5883b0a50a089ad774ca724e5f",
 baseline:Object.freeze({deployment:"5b4c7e98-c2fc-4f6b-bc31-caf178394ad7",version:"de7d4767-3dd0-4351-957e-356fc1ee45ea"}),
 latest:Object.freeze({version:"888f58f1-de3c-4464-a51e-f8dabf3e78d0",message:"e8-apk-zero-traffic-preview-20261205"}),
 source:"4a03d15e2a78c51e027383c64bd021263941fbf9",
 grant:Object.freeze({operation:"staging_update_upload",request_id:"e9-staging-inactive-upload-20261206-02",source_sha:"4a03d15e2a78c51e027383c64bd021263941fbf9"})
});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(v,code)=>{if(!v)throw Error(code);};
export function parseGrant(q){need(q&&Object.keys(q).sort().join(",")==="operation,request_id,source_sha"&&Object.keys(refresh.grant).every(k=>q[k]===refresh.grant[k]),"grant_denied");return q;}
function bindings(v){const b=v.resources?.bindings;return Array.isArray(b)?b:Object.entries(b||{}).map(([name,value])=>({...value,name}));}
function canonical(x){return Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;}
export function fingerprint(v,sha){
 validateStagingVersion(v,sha);
 need(v.annotations?.["workers/tag"]===sha,"source_tag_mismatch");
 const data={bindings:bindings(v).filter(b=>b.name!=="ZNECT_PUBLIC_SOURCE_SHA").map(b=>b.type==="secret_text"?{name:b.name,type:b.type}:b).sort((a,b)=>a.name.localeCompare(b.name)),runtime:v.resources.script_runtime};
 return createHash("sha256").update(JSON.stringify(canonical(data))).digest("hex");
}
export function metadata(v){
 fingerprint(v,refresh.baselineSource);
 const cfg=stagingConfig("/fixture/src/public-worker.ts");
 return {main_module:"index.js",compatibility_date:cfg.compatibility_date,compatibility_flags:cfg.compatibility_flags,observability:{enabled:false},logpush:false,
 bindings:bindings(v).map(b=>b.name==="ZNECT_PUBLIC_SOURCE_SHA"?{name:b.name,type:"plain_text",text:refresh.source}:{name:b.name,type:"inherit",old_name:b.name,version_id:"latest"}),
 bindings_inherit:"strict",annotations:{"workers/tag":refresh.source,"workers/message":refresh.grant.request_id}};
}
export function cloud(credentials,fetcher=fetch){
 need(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.length>0,"credentials_missing");
 const prefix="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/scripts/"+stagingWorker;
 return async(path,body)=>{
  need(/^\/(?:deployments\?per_page=1|versions(?:\?per_page=1|\/[a-f0-9-]{36})?|subdomain|schedules)$/.test(path)&&(!body||path==="/versions"),"path_denied");
  let r;try{r=await fetcher(prefix+path,{method:body?"POST":"GET",headers:{authorization:"Bearer "+credentials.token,accept:"application/json"},...(body?{body}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});}catch{throw Error("cloud_outcome_unknown");}
  let d;try{d=await r.json();}catch{d=null;}
  if(body)console.log(JSON.stringify({e6_staging_upload_http:r.status,success:r.ok&&d?.success===true,codes:(Array.isArray(d?.errors)?d.errors:[]).map(e=>e?.code).filter(Number.isSafeInteger).slice(0,8)}));
  need(r.ok&&d?.success===true&&d.result&&typeof d.result==="object","cloud_http_"+r.status);
  return d.result;
 };
}
// Cloudflare script version upload only inherits from latest, not deployed.
// This exact historical inactive preview inherited the active bindings and added one flag.
// Never generalize the exception to an unknown latest version or extra binding.
export function verifyReviewedLatest(v,activeFingerprint){
 need(v?.id===refresh.latest.version&&v.annotations?.["workers/message"]===refresh.latest.message,"latest_provenance_changed");
 const bs=bindings(v),flag=bs.filter(b=>b.name==="PUBLIC_ARTIFACT_DOWNLOADS");
 need(flag.length===1&&flag[0].type==="plain_text"&&flag[0].text==="true","latest_flag_changed");
 const stripped={...v,resources:{...v.resources,bindings:bs.filter(b=>b.name!=="PUBLIC_ARTIFACT_DOWNLOADS")}};
 need(fingerprint(stripped,refresh.baselineSource)===activeFingerprint,"latest_resources_changed");
}
async function inspect(get,latestId=refresh.latest.version){
 const baseline=refresh.baseline;
 const [d,l,v,h,c]=await Promise.all([get("/deployments?per_page=1"),get("/versions?per_page=1"),get("/versions/"+baseline.version),get("/subdomain"),get("/schedules")]);
 const active=d.deployments?.[0];
 need(active?.id===baseline.deployment&&active.versions?.length===1&&active.versions[0].version_id===baseline.version&&active.versions[0].percentage===100,"baseline_changed");
 need(l.items?.[0]?.id===latestId&&v.id===baseline.version,"latest_changed");
 need(h.enabled===true&&h.previews_enabled===false&&Array.isArray(c.schedules)&&c.schedules.length===0,"routing_changed");
 const fp=fingerprint(v,refresh.baselineSource);
 if(latestId===refresh.latest.version)verifyReviewedLatest(await get("/versions/"+latestId),fp);
 return {v,fp};
}
export async function upload({get,verify,guard,bundle,probe}){
 guard();await verify();const before=await inspect(get);await probe();
 const code=await bundle();need(Buffer.isBuffer(code)&&code.length>0&&code.length<=10*1024*1024,"bundle_invalid");
 guard();await verify();const again=await inspect(get);need(again.fp===before.fp,"baseline_resources_changed");guard();
 const body=new FormData();body.append("metadata",new Blob([JSON.stringify(metadata(again.v))],{type:"application/json"}),"metadata.json");body.append("index.js",new Blob([code],{type:"application/javascript+module"}),"index.js");
 const uploaded=await get("/versions",body);const id=uploaded.id;
 need(uuid.test(id||"")&&id!==refresh.baseline.version,"upload_identity_invalid");
 const next=await get("/versions/"+id);
 need(next.id===id&&next.annotations?.["workers/message"]===refresh.grant.request_id&&fingerprint(next,refresh.source)===before.fp,"uploaded_resources_changed");
 need((await inspect(get,id)).fp===before.fp,"baseline_resources_changed");await probe();
 return {source_sha:refresh.source,version_id:id,baseline_version:refresh.baseline.version,baseline_deployment:refresh.baseline.deployment,resources_verified:true,activated:false,production_changed:false,rollback_available:true};
}
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../.."),top=resolve(root,"../..");
function git(args){return execFileSync("git",args,{cwd:top,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();}
function guard(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0","stale_request");
 parseGrant(JSON.parse(readFileSync(join(top,".github/znect-cloudflare-request.json"),"utf8")));
 git(["merge-base","--is-ancestor",refresh.source,head]);
 const allow=new Set([".github/znect-cloudflare-request.json",".github/scripts/cibridge-web-read.mjs",".github/scripts/cibridge-cache-diagnostics.mjs","plugins/znect-ci-bridge/deploy/public/staging-observability-inspect.mjs","plugins/znect-ci-bridge/documentation/E9_RESEARCH_AND_ACCELERATION.md","plugins/znect-ci-bridge/documentation/IMPLEMENTATION_ROADMAP.md","plugins/znect-ci-bridge/research/e9/central-21-stage-offline-ci-20261206.json","plugins/znect-ci-bridge/research/e9/central-21-stage-circleci-20261206.json",".github/scripts/cibridge-web-staging.mjs","plugins/znect-ci-bridge/deploy/public/staging-update.mjs","plugins/znect-ci-bridge/test/staging-update.node.mjs","plugins/znect-ci-bridge/documentation/EXPANSION_2_0.md","plugins/znect-ci-bridge/documentation/ASSISTANT_SESSION_HANDOFF.md","plugins/znect-ci-bridge/documentation/RELEASE_ACCEPTANCE_MATRIX.md"]);
 need(git(["diff","--name-only",refresh.source,head]).split("\n").every(p=>allow.has(p)),"source_changed");
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");
 // The verified runtime source is exact; only enumerated operator and evidence files may differ.
 need(git(["diff","--name-only",refresh.source,head,"--","plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json","plugins/znect-ci-bridge/editions","plugins/znect-ci-bridge/scripts","plugins/znect-ci-bridge/deploy/public/oauth-staging-create.mjs"])==="","runtime_source_changed");
}
function bundle(){
 const dir=mkdtempSync(join(tmpdir(),"cibridge-e6-update-")),cfg=join(dir,"wrangler.json"),out=join(dir,"bundle");
 try{
 const c=stagingConfig(resolve(root,"src/public-worker.ts"));c.vars.ZNECT_PUBLIC_SOURCE_SHA=refresh.source;
 writeFileSync(cfg,JSON.stringify(c),{mode:0o600,flag:"wx"});
 try{execFileSync(join(root,"node_modules/.bin/wrangler"),["deploy","--config",cfg,"--dry-run","--outdir",out],{cwd:root,env:{PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false"},stdio:"pipe",timeout:600000,maxBuffer:8*1024*1024});}catch(e){console.log(JSON.stringify({bundle_failure:stagingCliDiagnostic(e)}));throw Error("bundle_failed");}
 const files=readdirSync(out,{withFileTypes:true}),js=files.filter(f=>f.isFile()&&f.name.endsWith(".js"));
 need(js.length===1&&files.every(f=>f.isFile()&&(/\.(?:js|map)$/.test(f.name)||f.name==="README.md")),"bundle_modules_invalid");return readFileSync(join(out,js[0].name));
 }finally{rmSync(dir,{recursive:true,force:true});}
}
async function probe(){
 const r=await fetch(stagingOrigin+"/health",{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
 need(r.ok,"baseline_health_failed");const h=await r.json();need(h.status==="ok"&&h.configured_source_sha===refresh.baselineSource&&h.legacy_backend==="not_configured","baseline_health_mismatch");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{guard();const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});const reader=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
 const receipt=await upload({get,verify:()=>verifyChecks(refresh.source,reader),guard,bundle,probe});console.log(JSON.stringify({e6_staging_inactive_upload:receipt}));
 }catch(e){console.error("E6_STAGING_UPDATE_FAILED "+(/^[a-z0-9_]{1,80}$/.test(e?.message)?e.message:"inspect_before_retry"));process.exitCode=1;}
}
