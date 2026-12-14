// Host-only VE-09 candidate. The caller must be an already authorized operator.
// Reuse the registered CircleCI scope and existing v3 ownership/number adapter.
// No public route, credential discovery, deployment, dispatch, or claim.
import {createScopedRelayReadContext,type ReadApiEnv} from "../src/read-api";
import {CircleCiRateLimitError,NetworkBudget} from "../src/network-budget";
import {fetchWithSafeErrors,discardResponseBody,readBoundedJson,retryAfterSeconds} from "../src/security";
import {isCircleCiUuid} from "../src/circleci-v3";
import {reconcileVectorCheckout} from "./vector-checkout-reconciliation.mjs";

type Pin = Readonly<{recipe_sha:string;request_id:string;not_before:string;expires_at:string;
 pipeline_id:string;workflow_id:string;job_id:string}>;
const KEYS=["recipe_sha","request_id","not_before","expires_at","pipeline_id","workflow_id","job_id"];
const need=(ok:unknown,code:string)=>{if(!ok)throw Error("Vector provider observation: "+code);};
const utc=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().replace(".000Z","Z")===v;
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);

export async function observeVectorProvider(env:ReadApiEnv,input:Pin){
 need(record(input)&&Object.keys(input).length===KEYS.length&&KEYS.every(k=>Object.hasOwn(input,k))&&
   typeof input.recipe_sha==="string"&&/^[a-f0-9]{40}$/.test(input.recipe_sha)&&
   typeof input.request_id==="string"&&/^vector-cpu-clock-[0-9]{8}-[0-9]{6}$/.test(input.request_id)&&
   [input.pipeline_id,input.workflow_id,input.job_id].every(v=>typeof v==="string"&&isCircleCiUuid(v))&&
   utc(input.not_before)&&utc(input.expires_at),"pin");
 const pin=Object.freeze({...input});
 const start=Date.parse(pin.not_before),end=Date.parse(pin.expires_at);
 need(end>start&&end-start<=30*60000,"window");
 const check=()=>need(start<=Date.now()&&Date.now()<end,"window");
 check();
 const token=env.CIRCLECI_TOKEN;
 need(typeof token==="string"&&token.length>=16&&token.length<=512&&!/[\s\x00-\x1f\x7f]/.test(token),"credential unavailable");
 const budget=new NetworkBudget();
 const ctx=createScopedRelayReadContext(env,"znect-build","circleci-main",budget);
 const slug=ctx.connection.projectSlug;
 need(typeof slug==="string"&&ctx.project.repositories.some(r=>r.fullName.toLowerCase()==="znect-god/znect-build")&&
   (/^(?:gh|github)\/znect-god\/znect-build$/i.test(slug)||/^circleci\/[a-zA-Z0-9_-]{1,100}\/[a-zA-Z0-9_-]{1,100}$/.test(slug)),"registry scope");
 // All provider reads share one request/byte/time budget. The existing
 // bounded v3 ownership scan is deliberately not bypassed.
 const i=await ctx.adapter.getVerifiedJobIdentity(ctx.scope,pin.pipeline_id,pin.workflow_id,pin.job_id);
 check();
 need(i.pipeline_id===pin.pipeline_id&&i.workflow_id===pin.workflow_id&&i.job_id===pin.job_id&&
   i.provider==="circleci"&&i.schema_version===1&&i.number_source==="v2_uuid_and_project_job"&&
   Number.isSafeInteger(i.build_number)&&i.build_number>0&&i.workflow_name==="vector-cpu-clock-once"&&i.job_name==="vector-cpu-clock"&&
   i.run_phase==="started"&&i.job_phase==="started"&&["started","running"].includes(i.job_status),"identity");
 const observed=Date.parse(i.observed_at);
 const fresh=()=>need(utc(i.observed_at)&&start<=observed&&observed<=Date.now()&&Date.now()-observed<120000,"observation stale");
 fresh();
 const read=async(values:boolean)=>{
   check();fresh();
   const url="https://circleci.com/api/v2/pipeline/"+pin.pipeline_id+(values?"/values":"");
   const r=await fetchWithSafeErrors(url,{method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},
     redirect:"manual",signal:AbortSignal.timeout(10000)},"CircleCI API",budget);
   try{
     check();fresh();
     need(!r.redirected&&(!r.url||r.url===url),"redirect");
     if(r.status===429){const e=new CircleCiRateLimitError(retryAfterSeconds(r.headers.get("retry-after")));budget.markRateLimit(e);throw e;}
     need(r.status===200,"pipeline metadata unavailable");
     const body=await readBoundedJson<unknown>(r,65536,budget);
     if(!record(body))throw Error("Vector provider observation: pipeline metadata shape");
     check();fresh();return body;
   }finally{if(!r.bodyUsed)await discardResponseBody(r);}
 };
 const pipeline=await read(false);
 // Refuse the foreign pipeline before any values request.
 need(pipeline.id===pin.pipeline_id&&typeof pipeline.project_slug==="string"&&
   (/^(?:gh|github)\//i.test(slug!)?pipeline.project_slug.toLowerCase().replace(/^github\//,"gh/")===slug!.toLowerCase().replace(/^github\//,"gh/"):pipeline.project_slug===slug),"pipeline scope");
 const values=await read(true);
 const reconciliation=reconcileVectorCheckout({scope:ctx.scope,projectSlug:slug,
   pin:{pipelineId:pin.pipeline_id,branch:"main",revision:pin.recipe_sha,subject:"Znect Build approved request "+pin.request_id},
   run:{id:i.pipeline_id,projectId:ctx.scope.projectId,branch:i.branch,commitSha:i.revision,commitMessage:i.subject},pipeline,values});
 const b=budget.snapshot();check();fresh();
 need(!b.limit_reached&&!b.upstream_rate_limited,"network budget");
 const receipt={schema_version:1,project_id:ctx.scope.projectId,connection_id:ctx.scope.connectionId,
   workflow_id:pin.workflow_id,job_id:pin.job_id,build_number:i.build_number,observed_at:i.observed_at,
   ...reconciliation,network_budget:b,claim_eligible:false as const};
 need(!JSON.stringify(receipt).includes(token),"unsafe projection");
 return Object.freeze(receipt);
}
