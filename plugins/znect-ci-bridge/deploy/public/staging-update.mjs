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
 baselineSource:"54a47a28b2bcf3a149ddd8275612f6d0788835ab",
 baseline:Object.freeze({deployment:"0310fbd9-2257-4d11-9e45-61bdd5a39ab5",version:"1bf9d370-3c62-4ea9-a00c-876d0a3e3017"}),
 latest:Object.freeze({version:"1bf9d370-3c62-4ea9-a00c-876d0a3e3017",message:"e9-staging-catalog-theme-upload-20261206-01"}),
 source:"fe0227b463dbe2673d34e06ebffdab6713d38869",
 grant:Object.freeze({operation:"staging_update_upload",request_id:"e9-staging-corroboration-upload-20261206-01",source_sha:"fe0227b463dbe2673d34e06ebffdab6713d38869"})
});

// P2 uses the exact engineering-accepted source, not the historical runtime.
// The previous inactive binary trial is a known strict-inheritance child of
// the active baseline; only its single temporary flag may differ. The legacy
// upload endpoint inherits named bindings from latest, never from an assumed
// deployed version. See Cloudflare's documented inherit-binding errors 10057.
export const P2_REFRESH=Object.freeze({
 baselineSource:"fe0227b463dbe2673d34e06ebffdab6713d38869",
 baselineMessage:"e9-staging-corroboration-upload-20261206-01",
 baseline:Object.freeze({deployment:"504a19ca-ffdb-4bad-a030-584073b0fe04",version:"589c2229-1ce3-4e44-a151-b7b7c77a7a64"}),
 latest:Object.freeze({version:"564214cb-6052-4e38-8fe5-c3d3ae70c160",message:"e9-corroboration-apk-zero-traffic-20261206-01",binaryFlag:true}),
 source:"673f29ede295bf2968da62858fdf4a50fd4b523d",
 grant:Object.freeze({operation:"staging_update_upload",request_id:"p2-shared-repair-staging-upload-20261206-01",source_sha:"673f29ede295bf2968da62858fdf4a50fd4b523d"})
});
// Current reviewed deadline correction. The previous binary trial is inactive.
export const DEADLINE_REFRESH=Object.freeze({
 baselineSource:"673f29ede295bf2968da62858fdf4a50fd4b523d",
 baselineMessage:"p2-shared-repair-staging-upload-20261206-01",
 baseline:Object.freeze({deployment:"216c7aaf-8723-45f5-9bce-96316df43559",version:"da7c1f8c-28af-423d-b57f-17f361eab011"}),
 latest:Object.freeze({version:"88219a29-cfd8-4569-84b3-609c82cd64ce",message:"p2-shared-repair-binary-upload-20261206-01",binaryFlag:true}),
 source:"ca177a7364f77eb0977f0ebf5e22650b4ee77c87",
 grant:Object.freeze({operation:"staging_update_upload",request_id:"p2-buffered-deadline-staging-upload-20261207-01",source_sha:"ca177a7364f77eb0977f0ebf5e22650b4ee77c87"})
});
const reviewedTrialProfile=profile=>profile===P2_REFRESH||profile===DEADLINE_REFRESH;
export function verifyDeadlineDelta(paths){
 const allowed=new Set([".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-update.mjs","plugins/znect-ci-bridge/test/staging-update.node.mjs"]);
 need(Array.isArray(paths)&&paths.length===allowed.size&&new Set(paths).size===paths.length&&paths.every(p=>allowed.has(p)),"source_changed");
}
export const P2_REVIEWED_DELTA=Object.freeze({
 ".github/scripts/cibridge-web-read.mjs":"3d06b68758f0770640f42358563a773e448ddd19",
 "plugins/znect-ci-bridge/deploy/public/staging-observability-inspect.mjs":"d3f9e17ab57a246f0da3586d433cf14348593779",
 "plugins/znect-ci-bridge/documentation/ASSISTANT_SESSION_HANDOFF.md":"bc0984c4a7aa988168a2cb24e53617bcaebbe9ed",
 "plugins/znect-ci-bridge/documentation/IMPLEMENTATION_ROADMAP.md":"fc9800495a2cdf10042268554354a62ef930f9bd",
 "plugins/znect-ci-bridge/documentation/RELEASE_ACCEPTANCE_MATRIX.md":"7dffc67a5114339f8e30eb96728772e731a0d4c4"
});
export function verifyP2Delta(paths,blob){
 const allowed=new Set([...Object.keys(P2_REVIEWED_DELTA),".github/znect-cloudflare-request.json","plugins/znect-ci-bridge/deploy/public/staging-update.mjs","plugins/znect-ci-bridge/test/staging-update.node.mjs"]);
 need(Array.isArray(paths)&&paths.length===allowed.size&&new Set(paths).size===paths.length&&paths.every(p=>allowed.has(p)),"source_changed");
 for(const [p,expected] of Object.entries(P2_REVIEWED_DELTA))need(blob(p)===expected,"reviewed_delta_changed");
}

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(v,code)=>{if(!v)throw Error(code);};
export function parseGrant(q,profile=refresh){need(q&&Object.keys(q).sort().join(",")==="operation,request_id,source_sha"&&Object.keys(profile.grant).every(k=>q[k]===profile.grant[k]),"grant_denied");return q;}
function bindings(v){const b=v.resources?.bindings;return Array.isArray(b)?b:Object.entries(b||{}).map(([name,value])=>({...value,name}));}
function canonical(x){return Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;}
export function fingerprint(v,sha){
 validateStagingVersion(v,sha);
 need(v.annotations?.["workers/tag"]===sha,"source_tag_mismatch");
 const data={bindings:bindings(v).filter(b=>b.name!=="ZNECT_PUBLIC_SOURCE_SHA").map(b=>b.type==="secret_text"?{name:b.name,type:b.type}:b).sort((a,b)=>a.name.localeCompare(b.name)),runtime:v.resources.script_runtime};
 return createHash("sha256").update(JSON.stringify(canonical(data))).digest("hex");
}
export function metadata(v,profile=refresh){
 fingerprint(v,profile.baselineSource);
 if(reviewedTrialProfile(profile))need(v.id===profile.baseline.version&&v.annotations?.["workers/message"]===profile.baselineMessage,"baseline_provenance_changed");
 const cfg=stagingConfig("/fixture/src/public-worker.ts");
 return {main_module:"index.js",compatibility_date:cfg.compatibility_date,compatibility_flags:cfg.compatibility_flags,observability:{enabled:false},logpush:false,
 bindings:bindings(v).map(b=>b.name==="ZNECT_PUBLIC_SOURCE_SHA"?{name:b.name,type:"plain_text",text:profile.source}:{name:b.name,type:"inherit",old_name:b.name,version_id:"latest"}),
 bindings_inherit:"strict",annotations:{"workers/tag":profile.source,"workers/message":profile.grant.request_id}};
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
// The ordinary profile still requires latest==active. Only P2 has a fixed
// previously verified inactive trial; do not generalize to another version.
export function verifyReviewedLatest(v,activeFingerprint,profile=refresh){
 need(v?.id===profile.latest.version&&v.annotations?.["workers/message"]===profile.latest.message,"latest_provenance_changed");
 const bs=bindings(v),flags=bs.filter(b=>b.name==="PUBLIC_ARTIFACT_DOWNLOADS");
 if(reviewedTrialProfile(profile)){
  need(flags.length===1&&flags[0].type==="plain_text"&&flags[0].text==="true","latest_flag_changed");
  const stripped={...v,resources:{...v.resources,bindings:bs.filter(b=>b.name!=="PUBLIC_ARTIFACT_DOWNLOADS")}};
  need(fingerprint(stripped,profile.baselineSource)===activeFingerprint,"latest_resources_changed");
 }else{
  need(profile.latest.version===profile.baseline.version&&!flags.length,"latest_flag_changed");
  need(fingerprint(v,profile.baselineSource)===activeFingerprint,"latest_resources_changed");
 }
}
async function inspect(get,profile,latestId=profile.latest.version){
 const baseline=profile.baseline;
 const [d,l,v,h,c]=await Promise.all([get("/deployments?per_page=1"),get("/versions?per_page=1"),get("/versions/"+baseline.version),get("/subdomain"),get("/schedules")]);
 const active=d.deployments?.[0];
 need(active?.id===baseline.deployment&&active.versions?.length===1&&active.versions[0].version_id===baseline.version&&active.versions[0].percentage===100,"baseline_changed");
 need(l.items?.[0]?.id===latestId&&v.id===baseline.version,"latest_changed");
 need(h.enabled===true&&h.previews_enabled===false&&Array.isArray(c.schedules)&&c.schedules.length===0,"routing_changed");
 const fp=fingerprint(v,profile.baselineSource);
 if(reviewedTrialProfile(profile))need(v.annotations?.["workers/message"]===profile.baselineMessage,"baseline_provenance_changed");
 if(latestId===profile.latest.version)verifyReviewedLatest(await get("/versions/"+latestId),fp,profile);
 return {v,fp};
}
export async function upload({get,verify,guard,bundle,probe,profile=refresh,pause=()=>new Promise(r=>setTimeout(r,2000))}){
 guard();await verify();const before=await inspect(get,profile);await probe();
 const code=await bundle();need(Buffer.isBuffer(code)&&code.length>0&&code.length<=10*1024*1024,"bundle_invalid");
 guard();await verify();const again=await inspect(get,profile);need(again.fp===before.fp,"baseline_resources_changed");guard();
 const body=new FormData();body.append("metadata",new Blob([JSON.stringify(metadata(again.v,profile))],{type:"application/json"}),"metadata.json");body.append("index.js",new Blob([code],{type:"application/javascript+module"}),"index.js");
 const uploaded=await get("/versions",body);const id=uploaded.id;
 need(uuid.test(id||"")&&id!==profile.baseline.version&&id!==profile.latest.version,"upload_identity_invalid");
 // After a successful POST, retry only this exact read on transient 404. Never replay a write.
 let next;
 for(let attempt=0;attempt<5;attempt++){
  guard();
  try{next=await get("/versions/"+id);break;}
  catch(e){if(e?.message!=="cloud_http_404"||attempt===4)throw e;await pause();}
 }
 need(next.id===id&&next.annotations?.["workers/message"]===profile.grant.request_id&&fingerprint(next,profile.source)===before.fp,"uploaded_resources_changed");
 need((await inspect(get,profile,id)).fp===before.fp,"baseline_resources_changed");await probe();
 return {source_sha:profile.source,version_id:id,baseline_version:profile.baseline.version,baseline_deployment:profile.baseline.deployment,resources_verified:true,activated:false,production_changed:false,rollback_available:true};
}
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../.."),top=resolve(root,"../..");
function git(args){return execFileSync("git",args,{cwd:top,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();}
function guard(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0","stale_request");
 parseGrant(JSON.parse(readFileSync(join(top,".github/znect-cloudflare-request.json"),"utf8")),DEADLINE_REFRESH);
 git(["merge-base","--is-ancestor",DEADLINE_REFRESH.source,head]);
 need(git(["diff","--name-only",head+"^",head])===".github/znect-cloudflare-request.json","request_only_required");
 verifyDeadlineDelta(git(["diff","--name-only",DEADLINE_REFRESH.source,head]).split("\n"));
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");

}
function bundle(){
 const dir=mkdtempSync(join(tmpdir(),"cibridge-e6-update-")),cfg=join(dir,"wrangler.json"),out=join(dir,"bundle");
 try{
 const c=stagingConfig(resolve(root,"src/public-worker.ts"));c.vars.ZNECT_PUBLIC_SOURCE_SHA=DEADLINE_REFRESH.source;
 writeFileSync(cfg,JSON.stringify(c),{mode:0o600,flag:"wx"});
 try{execFileSync(join(root,"node_modules/.bin/wrangler"),["deploy","--config",cfg,"--dry-run","--outdir",out],{cwd:root,env:{PATH:process.env.PATH,HOME:process.env.HOME,CI:"true",WRANGLER_SEND_METRICS:"false"},stdio:"pipe",timeout:600000,maxBuffer:8*1024*1024});}catch(e){console.log(JSON.stringify({bundle_failure:stagingCliDiagnostic(e)}));throw Error("bundle_failed");}
 const files=readdirSync(out,{withFileTypes:true}),js=files.filter(f=>f.isFile()&&f.name.endsWith(".js"));
 need(js.length===1&&files.every(f=>f.isFile()&&(/\.(?:js|map)$/.test(f.name)||f.name==="README.md")),"bundle_modules_invalid");return readFileSync(join(out,js[0].name));
 }finally{rmSync(dir,{recursive:true,force:true});}
}
async function probe(){
 const r=await fetch(stagingOrigin+"/health",{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
 need(r.ok,"baseline_health_failed");const h=await r.json();need(h.status==="ok"&&h.configured_source_sha===DEADLINE_REFRESH.baselineSource&&h.legacy_backend==="not_configured","baseline_health_mismatch");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{guard();const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});const reader=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
 const receipt=await upload({get,verify:()=>verifyChecks(DEADLINE_REFRESH.source,reader),guard,bundle,probe,profile:DEADLINE_REFRESH});console.log(JSON.stringify({e6_staging_inactive_upload:receipt}));
 }catch(e){console.error("E6_STAGING_UPDATE_FAILED "+(/^[a-z0-9_]{1,80}$/.test(e?.message)?e.message:"inspect_before_retry"));process.exitCode=1;}
}
