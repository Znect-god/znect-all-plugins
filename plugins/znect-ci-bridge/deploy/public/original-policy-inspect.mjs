// Read-only state reconciliation after a rejected restoration. No POST path.
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {cloud,fingerprint} from "./legacy-update.mjs";
import {policyPreview,grant as policyUpload} from "./original-policy-upload.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0";
export const request=Object.freeze({operation:"original_policy_inspect",request_id:"original-2-0-policy-restore-inspect-20261203"});
export const stage="6f1d35f2-a6fb-4b3d-94f0-ac988d1033d4";
const old=policyPreview.baseline_version,next=policyPreview.uploaded_version;
const need=(ok,code)=>{if(!ok)throw Error(code);};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function inspectGrant(q){
 need(q&&typeof q==="object"&&!Array.isArray(q)&&Object.keys(q).length===2&&q.operation===request.operation&&q.request_id===request.request_id,"inspect_grant_denied");return q;
}
export function classifyAllocation(d){
 const rows=d?.versions;
 need(uuid.test(d?.id||"")&&Array.isArray(rows)&&rows.length>0&&rows.length<=100,"allocation_invalid");
 need(rows.every(x=>uuid.test(x?.version_id||"")&&typeof x.percentage==="number"&&Number.isFinite(x.percentage)&&x.percentage>=0&&x.percentage<=100)&&new Set(rows.map(x=>x.version_id)).size===rows.length&&Math.abs(rows.reduce((n,x)=>n+x.percentage,0)-100)<1e-8,"allocation_invalid");
 const oldPct=rows.find(x=>x.version_id===old)?.percentage??0,nextPct=rows.find(x=>x.version_id===next)?.percentage??0;
 const known=rows.every(x=>x.version_id===old||x.version_id===next);
 const state=known&&rows.length===1&&oldPct===100?"old_only":known&&rows.length===2&&oldPct===100&&nextPct===0&&d.id===stage?"owned_zero_stage":"foreign_or_unexpected";
 return {state,deployment_id:d.id,version_count:rows.length,old_percentage:oldPct,candidate_percentage:nextPct,unknown_version_count:rows.filter(x=>x.version_id!==old&&x.version_id!==next).length};
}
export async function inspectOriginalPolicyState(raw,get){
 inspectGrant(raw);
 const a=classifyAllocation((await get("/deployments?per_page=1")).deployments?.[0]);
 const [v,s,h,o,n,b]=await Promise.all([get("/versions?per_page=1"),get("/schedules"),get("/subdomain"),get("/versions/"+old),get("/versions/"+next),get("/versions/"+policyUpload.uploaded_version)]);
 const z=classifyAllocation((await get("/deployments?per_page=1")).deployments?.[0]);
 need(JSON.stringify(a)===JSON.stringify(z),"allocation_changed_during_inspection");
 const fp=fingerprint(o);
 const code=b.resources?.script?.etag;
 const metadata=o.id===old&&n.id===next&&b.id===policyUpload.uploaded_version&&o.annotations?.["workers/tag"]==="f4c5af29b3acff735896c6674560b8fecb4126d1"&&n.annotations?.["workers/tag"]===policyPreview.source_sha&&b.annotations?.["workers/tag"]===policyPreview.source_sha&&n.annotations?.["workers/message"]===policyUpload.request_id&&fingerprint(n)===fp&&fingerprint(b)===fp&&typeof code==="string"&&/^[a-f0-9]{64}$/i.test(code)&&n.resources?.script?.etag===code;
 const routing=s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true;
 return {...a,latest_is_reviewed_clone:v.items?.[0]?.id===next,bindings_and_code_match:metadata===true,routing_preserved:routing===true,mutated:false};
}
async function main(){
 const top=join(dirname(fileURLToPath(import.meta.url)),"../../../..");
 const git=args=>execFileSync("git",args,{cwd:top,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"request_stale");
 const raw=inspectGrant(JSON.parse(readFileSync(join(top,".github/znect-cloudflare-request.json"),"utf8")));
 const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
 const result=await inspectOriginalPolicyState(raw,path=>get(path));
 console.log(JSON.stringify({original_policy_inspect:result}));
 if(result.state==="foreign_or_unexpected"||!result.latest_is_reviewed_clone||!result.bindings_and_code_match||!result.routing_preserved)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("POLICY INSPECT FAILED: "+(e instanceof Error&&/^[a-z0-9_]{1,120}$/.test(e.message)?e.message:"inspection_failed"));process.exitCode=1;});
