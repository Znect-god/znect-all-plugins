// One exact inactive upload to the existing isolated E6 Worker. Never deploy or migrate here.
import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,rmSync,readdirSync,readFileSync} from "node:fs";
import {join,resolve,dirname} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {stagingConfig,stagingSource,stagingOrigin,validateStagingVersion,stagingCliDiagnostic} from "./oauth-staging-create.mjs";
import {stagingWorker} from "./oauth-staging-preflight.mjs";
import {verifyChecks,githubReader} from "./build.mjs";
export const source="119c2385223c85b5b866958783eeb95d63e6caba";
export const baseline={deployment:"e0dadf90-4fe1-435b-833e-d2a304f01c60",version:"06cd892b-2c37-4c56-b775-a64e859190dd"};
export const grant={operation:"staging_update_upload",request_id:"e6-staging-scope-fix-upload-20261205",source_sha:source};
// Historical exports above are retained only for the already completed E6 activation controller.
// One current inactive-upload review; the old upload grant is no longer accepted by the CLI.
export const refresh=Object.freeze({
 baselineSource:"119c2385223c85b5b866958783eeb95d63e6caba",
 baseline:Object.freeze({deployment:"f7f6b805-e511-49fb-a000-c36b0458a2b5",version:"4fe6549d-8a4b-4dba-9df4-2ea4eb41d371"}),
 source:"b14efbe0be81ef5883b0a50a089ad774ca724e5f",
 grant:Object.freeze({operation:"staging_update_upload",request_id:"e8-staging-inactive-upload-20261205-092000",source_sha:"b14efbe0be81ef5883b0a50a089ad774ca724e5f"})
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
async function inspect(get,latestId=refresh.baseline.version){
 const baseline=refresh.baseline;
 const [d,l,v,h,c]=await Promise.all([get("/deployments?per_page=1"),get("/versions?per_page=1"),get("/versions/"+baseline.version),get("/subdomain"),get("/schedules")]);
 const active=d.deployments?.[0];
 need(active?.id===baseline.deployment&&active.versions?.length===1&&active.versions[0].version_id===baseline.version&&active.versions[0].percentage===100,"baseline_changed");
 need(l.items?.[0]?.id===latestId&&v.id===baseline.version,"latest_changed");
 need(h.enabled===true&&h.previews_enabled===false&&Array.isArray(c.schedules)&&c.schedules.length===0,"routing_changed");
 return {v,fp:fingerprint(v,refresh.baselineSource)};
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
 const allow=new Set([".github/znect-cloudflare-request.json",".github/scripts/cibridge-web-read.mjs",".github/scripts/cibridge-web-staging.mjs","plugins/znect-ci-bridge/deploy/public/staging-update.mjs","plugins/znect-ci-bridge/test/staging-update.node.mjs","plugins/znect-ci-bridge/documentation/EXPANSION_2_0.md","plugins/znect-ci-bridge/documentation/ASSISTANT_SESSION_HANDOFF.md","plugins/znect-ci-bridge/documentation/RELEASE_ACCEPTANCE_MATRIX.md"]);
 need(git(["diff","--name-only",refresh.source,head]).split("\n").every(p=>allow.has(p)),"source_changed");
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
