// Maintainer-only exact zero-traffic binary trial on the already existing
// isolated Worker. Copy the accepted live module bytes, add ONE flag, never
// allocate candidate traffic, always reconcile our own temporary allocation.
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {dirname,resolve,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {fingerprint} from "./staging-update.mjs";
import {stagingConfig,stagingOrigin} from "./oauth-staging-create.mjs";
import {stagingWorker} from "./oauth-staging-preflight.mjs";
import {verifyChecks,githubReader} from "./build.mjs";
import {runBinaryPreview} from "../../../../.github/scripts/cibridge-web-staging.mjs";
export const SOURCE="fe0227b463dbe2673d34e06ebffdab6713d38869";
export const BASE=Object.freeze({version:"589c2229-1ce3-4e44-a151-b7b7c77a7a64",deployment:"7c8f137d-ecff-4c19-8691-42b8f3dd9dc0"});
const BASE_MESSAGE="e9-staging-corroboration-upload-20261206-01";
export const GRANT=Object.freeze({operation:"staging_binary_preview",request_id:"e9-corroboration-apk-zero-traffic-20261206-01",source_sha:SOURCE,baseline_version:BASE.version,baseline_deployment:BASE.deployment});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(v,code)=>{if(!v)throw Error(code);};
const code=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed";
const sha=v=>createHash("sha256").update(v).digest("hex");
const flag="PUBLIC_ARTIFACT_DOWNLOADS";
export function parseGrant(q){need(q&&Object.keys(q).sort().join(",")===Object.keys(GRANT).sort().join(",")&&Object.entries(GRANT).every(([k,v])=>q[k]===v),"grant_denied");return q;}
function bindings(v){const b=v.resources?.bindings;return Array.isArray(b)?b:Object.entries(b||{}).map(([name,value])=>({...value,name}));}
export function binaryFingerprint(v,enabled){
 const bs=bindings(v),found=bs.filter(b=>b.name===flag);
 need(enabled?found.length===1&&found[0].type==="plain_text"&&found[0].text==="true":found.length===0,"binary_flag_mismatch");
 const stripped={...v,resources:{...v.resources,bindings:bs.filter(b=>b.name!==flag)}};
 return fingerprint(stripped,SOURCE);
}
export function trialMetadata(v){
 binaryFingerprint(v,false);const cfg=stagingConfig("/fixture/src/public-worker.ts");
 return {main_module:"index.js",compatibility_date:cfg.compatibility_date,compatibility_flags:cfg.compatibility_flags,observability:{enabled:false},logpush:false,
 bindings:[...bindings(v).map(b=>({name:b.name,type:"inherit",old_name:b.name,version_id:"latest"})),{name:flag,type:"plain_text",text:"true"}],
 bindings_inherit:"strict",annotations:{"workers/tag":SOURCE,"workers/message":GRANT.request_id}};
}
export function moduleBytes(v,id){
 need(v?.id===id&&v.annotations?.["workers/tag"]===SOURCE&&v.modules?.length===1&&v.modules[0].name==="index.js","module_identity_mismatch");
 const b=v.modules[0].content_base64;need(typeof b==="string"&&b.length>0&&b.length<=14*1024*1024&&/^[A-Za-z0-9+/]+={0,2}$/.test(b),"module_encoding_invalid");
 const buf=Buffer.from(b,"base64");need(buf.length>0&&buf.length<=10*1024*1024&&buf.toString("base64").replace(/=+$/,"")===b.replace(/=+$/,""),"module_encoding_invalid");return buf;
}
const oldOnly=()=>({strategy:"percentage",versions:[{version_id:BASE.version,percentage:100}]});
const stageBody=id=>({strategy:"percentage",versions:[{version_id:BASE.version,percentage:100},{version_id:id,percentage:0}]});
export function allocation(v,id,next){
 const d=v.deployments?.[0],rows=d?.versions;
 need(d?.id===id&&Array.isArray(rows)&&rows.length===(next?2:1)&&rows.filter(x=>x.version_id===BASE.version&&x.percentage===100).length===1&&(!next||rows.filter(x=>x.version_id===next&&x.percentage===0).length===1),"allocation_changed");
}
export function cloud(credentials,fetcher=fetch){
 need(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.length>0,"credentials_missing");
 const prefix="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers",base=prefix+"/scripts/"+stagingWorker;
 let uploaded=null;
 return async(path,body)=>{
  const mod=/^\/module\/([a-f0-9-]{36})$/i.exec(path);
  const target=mod?prefix+"/workers/"+stagingWorker+"/versions/"+mod[1]+"?include=modules":base+path;
  need(mod?(mod[1]===BASE.version||mod[1]===uploaded)&&!body:/^\/(?:deployments(?:\?per_page=1)?|versions(?:\?per_page=1|\/[a-f0-9-]{36})?|subdomain|schedules)$/.test(path)&&(!body||["/versions","/deployments"].includes(path)),"path_denied");
  if(body&&path==="/versions")need(!uploaded&&body instanceof FormData,"upload_denied");
  if(body&&path==="/deployments")need(JSON.stringify(body)===JSON.stringify(oldOnly())||uploaded&&JSON.stringify(body)===JSON.stringify(stageBody(uploaded)),"allocation_denied");
  let r;try{r=await fetcher(target,{method:body?"POST":"GET",headers:{authorization:"Bearer "+credentials.token,accept:"application/json",...(body&&path==="/deployments"?{"Content-Type":"application/json"}:{})},...(body?{body:path==="/deployments"?JSON.stringify(body):body}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});}catch{throw Error("cloud_outcome_unknown");}
  if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("cloud_http_"+r.status);}
  const parts=[];let n=0;for await(const p of r.body){n+=p.length;need(n<=(mod?20*1024*1024:2*1024*1024),"cloud_response_limit");parts.push(p);}
  let d;try{d=JSON.parse(Buffer.concat(parts).toString("utf8"));}catch{throw Error("cloud_response_invalid");}
  need(d?.success===true&&d.result&&typeof d.result==="object","cloud_response_invalid");
  if(body&&path==="/versions"){need(uuid.test(d.result.id||"")&&d.result.id!==BASE.version,"upload_identity_invalid");uploaded=d.result.id;}
  return d.result;
 };
}
export async function previewBinary({get,current,verify,probe,accept,pause=async()=>{}}){
 const out={source_sha:SOURCE,baseline_version:BASE.version,baseline_deployment:BASE.deployment,uploaded_version:null,module_sha256:null,stage_deployment:null,restored_deployment:null,restored_verified:false,preview_passed:false,activated:false,production_changed:false,ordinary_traffic_percent:100,preview_traffic_percent:0,evidence:null,failure:null,restore_failure:null};
 const alloc=(id,next)=>get("/deployments?per_page=1").then(v=>allocation(v,id,next));
 const readResources=async(next)=>{
  const [v,l,h,c]=await Promise.all([get("/versions/"+BASE.version),get("/versions?per_page=1"),get("/subdomain"),get("/schedules")]);
  need(v.id===BASE.version&&v.annotations?.["workers/message"]===BASE_MESSAGE&&l.items?.[0]?.id===(next||BASE.version)&&h.enabled===true&&h.previews_enabled===false&&Array.isArray(c.schedules)&&c.schedules.length===0,"baseline_changed");
  const fp=binaryFingerprint(v,false);
  if(next){const n=await get("/versions/"+next);need(n.id===next&&n.annotations?.["workers/message"]===GRANT.request_id&&binaryFingerprint(n,true)===fp,"trial_resources_changed");}
  return {v,fp};
 };
 let stage=null;
 try{
  current();await verify();await alloc(BASE.deployment);const before=await readResources();await probe(null,404);
  const buf=moduleBytes(await get("/module/"+BASE.version),BASE.version),digest=sha(buf);out.module_sha256=digest;
  current();await alloc(BASE.deployment);need((await readResources()).fp===before.fp,"baseline_resources_changed");
  const form=new FormData();form.append("metadata",new Blob([JSON.stringify(trialMetadata(before.v))],{type:"application/json"}),"metadata.json");form.append("index.js",new Blob([buf],{type:"application/javascript+module"}),"index.js");
  current();const n=await get("/versions",form);need(uuid.test(n.id||"")&&n.id!==BASE.version,"upload_identity_invalid");out.uploaded_version=n.id;
  // A successful POST is never replayed; retry only exact read-after-write 404s.
  let reconciled=false;
  for(let attempt=0;attempt<5;attempt++){
   current();
   try{need((await readResources(n.id)).fp===before.fp&&sha(moduleBytes(await get("/module/"+n.id),n.id))===digest,"trial_module_changed");reconciled=true;break;}
   catch(e){if(e?.message!=="cloud_http_404"||attempt===4)throw e;await pause();}
  }
  need(reconciled,"trial_module_changed");
  await alloc(BASE.deployment);await probe(null,404);
  current();const d=await get("/deployments",stageBody(n.id));need(uuid.test(d.id||"")&&d.id!==BASE.deployment,"stage_identity_invalid");stage=d.id;out.stage_deployment=stage;
  await alloc(stage,n.id);await pause();await probe(null,404);await probe(n.id,405);
  out.evidence=await accept(n.id);
  need(out.evidence?.complete===true&&out.evidence.cleanup==="confirmed"&&out.evidence.evidence?.apk_trial?.provider_oracle_match===true,"binary_acceptance_failed");
  await alloc(stage,n.id);need((await readResources(n.id)).fp===before.fp,"trial_resources_changed");out.preview_passed=true;
 }catch(e){out.failure=code(e);}
 finally{
  if(stage){
   try{
    await alloc(stage,out.uploaded_version); // Never overwrite another operator.
    const d=await get("/deployments",oldOnly());need(uuid.test(d.id||""),"restore_identity_invalid");out.restored_deployment=d.id;
    await alloc(d.id);await pause();await probe(null,404);out.restored_verified=true;
   }catch(e){out.restore_failure=code(e);}
  }
 }
 out.manual_inspection_required=!!out.failure&&!stage||!!stage&&!out.restored_verified;
 return out;
}
const root=resolve(dirname(fileURLToPath(import.meta.url)),"../.."),top=resolve(root,"../..");
function git(args){return execFileSync("git",args,{cwd:top,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();}
function current(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0","stale_request");
 parseGrant(JSON.parse(readFileSync(join(top,".github/znect-cloudflare-request.json"),"utf8")));
 need(git(["status","--porcelain","--untracked-files=no"])==="","tracked_source_changed");
 need(git(["diff","--name-only",head+"^",head])===".github/znect-cloudflare-request.json","request_only_required");
 git(["merge-base","--is-ancestor",SOURCE,head]);
 const allow=new Set([".github/znect-cloudflare-request.json",".github/workflows/znect-cloudflare-control.yml",".github/scripts/cibridge-web-read.mjs",".github/scripts/cibridge-web-staging.mjs",...["deploy/public/staging-update.mjs","deploy/public/staging-activate.mjs","deploy/public/staging-binary-preview.mjs","test/staging-update.node.mjs","test/staging-activate.node.mjs","test/staging-binary-preview.node.mjs","test/cloudflare-control.node.mjs","documentation/EXPANSION_2_0.md","documentation/ASSISTANT_SESSION_HANDOFF.md","documentation/RELEASE_ACCEPTANCE_MATRIX.md","documentation/LARGE_LOG_INSPECTION.md","documentation/MCP_REMOTE_ACCEPTANCE.md","documentation/IMPLEMENTATION_ROADMAP.md","documentation/E9_RESEARCH_AND_ACCELERATION.md"].map(x=>"plugins/znect-ci-bridge/"+x)]);
 need(git(["diff","--name-only",SOURCE,head]).split("\n").every(p=>allow.has(p)),"source_changed");
}
async function probe(version,expected){
 const headers={Accept:"application/json",...(version?{"Cloudflare-Workers-Version-Overrides":stagingWorker+'="'+version+'"'}:{})};
 for(let attempt=0;attempt<5;attempt++){
  const h=await fetch(stagingOrigin+"/health",{headers,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});
  const x=await h.json();need(h.ok&&x.status==="ok"&&x.product_version==="2.0.0"&&x.configured_source_sha===SOURCE&&x.legacy_backend==="not_configured","health_mismatch");
  const r=await fetch(stagingOrigin+"/artifact-transfer/ticket",{headers,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});
  const status=r.status;await r.body?.cancel();
  if(status===expected)return;
  if(attempt<4&&status===404&&expected===405){await new Promise(r=>setTimeout(r,2000));continue;}
  throw Error("binary_route_mismatch");
 }
 throw Error("preview_not_propagated");
}
async function main(){
 current();const pat=process.env.CIRCLECI_ACCEPTANCE_TOKEN;need(/^[!-~]{8,512}$/.test(pat||""),"acceptance_token_missing");
 const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN}),reader=githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||"");
 const r=await previewBinary({get,current,verify:()=>verifyChecks(SOURCE,reader),probe,accept:v=>runBinaryPreview(v,pat),pause:()=>new Promise(r=>setTimeout(r,4000))});
 console.log(JSON.stringify({E8_BINARY_PREVIEW_RECEIPT:r}));if(!r.preview_passed||!r.restored_verified)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("E8_BINARY_PREVIEW_FAILED "+code(e));process.exitCode=1;});
