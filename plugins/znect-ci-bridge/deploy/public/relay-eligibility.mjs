// Read-only eligibility for the already accepted central run. Never export its UUID or create an inbox.
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {handoffGrant,sealPreparedRequest} from "./relay-sealed-handoff.mjs";
import {fileURLToPath,pathToFileURL} from "node:url";
import {client} from "./legacy-update.mjs";
import {deriveAcceptancePolicy} from "./original-policy-upload.mjs";
import {parseRelayPolicy,prepareRelayRequest} from "../../scripts/configured-relay.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",origin="https://znect-ci-bridge.znect699.workers.dev";
export const eligibilityGrant=Object.freeze({operation:"relay_eligibility",request_id:"cibridge-relay-eligibility-20261203"});
const runHash="bb2dba5bb2b8b6ef121cdc1b44d54cec292c8f5dee40676dc44113f65940cf0f";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const sha=x=>createHash("sha256").update(x).digest("hex");
const need=(v,code)=>{if(!v)throw Error(code);};
export function parseEligibilityGrant(q){
 need(q&&typeof q==="object"&&!Array.isArray(q)&&Object.keys(q).length===2&&[eligibilityGrant,handoffGrant].some(g=>q.operation===g.operation&&q.request_id===g.request_id),"eligibility_grant_denied");return q;
}
export async function inspectEligibility({policyRaw,now,scope,rows,slug,readPipeline,readValues,expectedRunHash=runHash,seal}){
 const policy=parseRelayPolicy(policyRaw),route=policy.routes.find(r=>r.id==="central-main");
 need(route?.recipe_bindings?.length===1&&route.project_id===scope.project_id&&route.connection_id===scope.connection_id,"eligibility_scope_mismatch");
 const pin=route.recipe_bindings[0],p=pin.product;
 need(Array.isArray(rows?.runs)&&rows.runs.length<=30&&rows.project?.id===route.project_id&&rows.project.provider==="circleci"&&rows.response_truncated!==true,"eligibility_catalog_invalid");
 need(rows.runs.every(r=>uuid.test(r?.id||""))&&new Set(rows.runs.map(r=>r.id)).size===rows.runs.length,"eligibility_catalog_invalid");
 const match=rows.runs.filter(r=>sha(r.id)===expectedRunHash);
 if(match.length!==1)return {eligible:false,reason:"not_in_bounded_catalog",catalog_count:rows.runs.length};
 const run=match[0],created=Date.parse(run.createdAt),expires=created+86400000;
 need(Number.isFinite(now)&&Number.isFinite(created)&&created<=now,"eligibility_time_invalid");
 if(expires<=now+120000)return {eligible:false,reason:"insufficient_remaining_window",catalog_count:rows.runs.length};
 need(run.status==="success"&&run.providerPhase==="ended"&&run.projectId===route.project_id&&run.branch==="main","eligibility_terminal_mismatch");
 need(typeof slug==="string"&&/^(?:gh|github|circleci)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug),"eligibility_slug_invalid");
 const pipeline=await readPipeline(run.id);
 const named=/^(?:gh|github)\//i.test(slug),values=!named||!pipeline?.vcs?.branch||!pipeline?.vcs?.revision?await readValues(run.id):undefined;
 const intent={request_id:"cibridge-relay-live-20261203",route_id:route.id,target:pin.target,recipe_sha:pin.recipe_sha,recipe_branch:"main",source_sha:pin.source_sha,product_id:p.id,source_repository:p.repository,source_ref:p.source_ref,...(p.source_path?{source_path:p.source_path}:{}),run_id:run.id,expires_at:new Date(expires).toISOString()};
 const receipt={project:rows.project,connection:{id:scope.connection_id},project_slug:slug,run,pipeline,...(values?{values}:{})};
 const request=await prepareRelayRequest(policyRaw,JSON.stringify(intent),JSON.stringify(receipt),now);
 // Only the read-only one-shot grant may seal the independently pinned request.
 const sealed=seal?seal(request):undefined;
 return {eligible:true,catalog_count:rows.runs.length,run_fingerprint:sha(run.id),not_before:request.not_before,expires_at:request.expires_at,request_sha256:sha(JSON.stringify(request)),prepared_only:true,mutated:false,...(sealed?{sealed}:{})};
}
async function provider(token,id,values=false){
 need(uuid.test(id||""),"eligibility_run_invalid");
 const r=await fetch("https://circleci.com/api/v2/pipeline/"+id+(values?"/values":""),{method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
 need(r.ok,"eligibility_provider_http_"+r.status);
 const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.length;need(n<=65536,"eligibility_provider_limit");chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function main(){
 const q=parseEligibilityGrant(JSON.parse(readFileSync(fileURLToPath(new URL("../../../../.github/znect-cloudflare-request.json",import.meta.url)),"utf8")));
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push","eligibility_context_denied");
 if(q.operation===handoffGrant.operation){
  const git=args=>execFileSync("git",args,{env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();
  const head=git(["rev-parse","HEAD"]);
  need(process.env.GITHUB_SHA===head&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"eligibility_stale");
 }
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,token=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp&&typeof token==="string"&&token.length>0&&token!==web&&token!==mcp,"eligibility_credentials_missing");
 const policyRaw=deriveAcceptancePolicy(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE);
 const c=client(origin,web,mcp),scope=c.select(await c.call("/api/v1/projects",web));
 const rows=await c.call("/api/v1/runs?"+new URLSearchParams({...scope,limit:"30"}),web);
 const slug=(await c.call("/api/v1/event-correlations?"+new URLSearchParams({...scope,event_limit:"1",run_limit:"1"}),web))?.connection?.project_slug;
 const now=Date.now();
 const result=await inspectEligibility({policyRaw,now,scope,rows,slug,readPipeline:id=>provider(token,id),readValues:id=>provider(token,id,true),...(q.operation===handoffGrant.operation?{seal:request=>sealPreparedRequest({policyRaw,request,now})}:{})});
 console.log(JSON.stringify({relay_eligibility:result}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("RELAY ELIGIBILITY FAILED: "+(/^eligibility_[a-z0-9_]+$/.test(e?.message||"")?e.message:"preparation_rejected"));process.exitCode=1;});
