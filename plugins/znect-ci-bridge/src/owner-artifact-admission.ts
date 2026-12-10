// Direct owner Web only. A host-enabled, active exact report session is
// necessary; public RPC, standalone modes and MCP do not gain binary access.
import {ownerArtifactSessionAvailable,readActiveOwnerArtifactReport,verifyConfiguredRevision,type OwnerArtifactReportAuthorization} from "../scripts/configured-relay.mjs";
import {createArtifactAdmission,artifactTransferRoute,fullLogTransferRoute} from "./artifact-admission";
import {createScopedRelayReadContext,type ReadApiEnv} from "./read-api";
import {readConfigText} from "./registry";
import {NetworkBudget} from "./network-budget";
import {ArtifactTransferError,readBoundedJson,discardResponseBody,safeEqual,releaseArtifactLease,type ArtifactTransferAdmission} from "./security";
type OwnerEnv=ReadApiEnv & {
 ZNECT_OWNER_ARTIFACT_DOWNLOADS?:string;
 ZNECT_OWNER_FULL_LOG_EXPORTS?:string;
 ZNECT_PRIVATE_RELAY_ENABLED?:string;
 ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?:string;
 ZNECT_RELAY_POLICY?:string;
 ZNECT_RELAY_SEALED_GRANT?:string;
 EVENT_STORE?:DurableObjectNamespace;
};
const terminal=new Set(["success","succeeded","failed","failure","canceled","cancelled","not_run"]);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const deny=():never=>{throw new ArtifactTransferError(401);};
const encoder=new TextEncoder();
async function deriveQuotaKey(secret:string){
 const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode("znect-owner-artifact-quota-key-v1"))),b=>b.toString(16).padStart(2,"0")).join("");
}
async function verifyJob(env:OwnerEnv,a:OwnerArtifactReportAuthorization,jobId:string,signal:AbortSignal){
 const q=a.request,r=a.route,budget=new NetworkBudget();
 const c=createScopedRelayReadContext(env,r.project_id,r.connection_id,budget);
 const projectSlug=c.connection.projectSlug;
 if(!c.project.repositories.some(x=>x.fullName.toLowerCase()===r.recipe_repository.toLowerCase())||!projectSlug)throw new ArtifactTransferError(401);
 const run=await c.adapter.getRun(c.scope,q.run_id);
 if(signal.aborted||run.id!==q.run_id||run.projectId!==r.project_id||run.branch!==q.recipe_branch||run.createdAt!==q.not_before||run.providerPhase!=="ended"||!terminal.has(run.status))deny();
 const legacy=async(values=false)=>{
  const response=await fetch("https://circleci.com/api/v2/pipeline/"+q.run_id+(values?"/values":""),{method:"GET",headers:{"Circle-Token":env.CIRCLECI_TOKEN,Accept:"application/json"},redirect:"manual",signal:budget.begin(AbortSignal.any([signal,AbortSignal.timeout(10000)]))});
  if(!response.ok){await discardResponseBody(response);deny();}
  return readBoundedJson<unknown>(response,65536,budget);
 };
 const pipeline=await legacy(),vcs=(pipeline as {vcs?:{branch?:string;revision?:string}}|null)?.vcs;
 const values=!/^(?:gh|github)\//i.test(projectSlug)||!vcs?.branch||!vcs?.revision?await legacy(true):undefined;
 if(verifyConfiguredRevision({run:{...run,branch:q.recipe_branch,createdAt:q.not_before},pipeline,values,route:r,projectSlug,request:q})!==q.recipe_sha)deny();
 if(signal.aborted)deny();
 const job=await c.adapter.getJob(c.scope,jobId);
 if(job.id!==jobId||job.projectId!==r.project_id||!job.workflowId||!uuid.test(job.workflowId))deny();
 const jobs=await c.adapter.listJobs(c.scope,q.run_id,job.workflowId!);
 if(signal.aborted||budget.snapshot().limit_reached||jobs.filter(j=>j.id===jobId&&j.projectId===r.project_id&&j.runId===q.run_id&&j.workflowId===job.workflowId).length!==1)deny();
}
export async function ownerArtifactEnvironment<T extends OwnerEnv>(request:Request,env:T,ctx:ExecutionContext):Promise<T & {ownerArtifactAdmission?:true}>{
 // Never authorize via cookie translation, MCP or forwarded internal origin.
 if(!artifactTransferRoute(request)||env.ZNECT_OWNER_ARTIFACT_DOWNLOADS!=="true"||env.ZNECT_PRIVATE_RELAY_ENABLED!=="true"||!env.EVENT_STORE||!env.WEB_ACCESS_TOKEN||!env.CIRCLECI_TOKEN)return env;
 const url=new URL(request.url),token=env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN;
 if(!token||!/^[a-f0-9]{64}$/.test(env.WEB_ACCESS_TOKEN)||!env.MCP_ACCESS_TOKEN||env.WEB_ACCESS_TOKEN===env.MCP_ACCESS_TOKEN||[env.WEB_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN].includes(env.CIRCLECI_TOKEN)||[env.WEB_ACCESS_TOKEN,env.CIRCLECI_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_WEBHOOK_SECRET].includes(token)||!await safeEqual(/^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1]??"",env.WEB_ACCESS_TOKEN))return env;
 let policyRaw:string|undefined;
 try{policyRaw=readConfigText(env,"ZNECT_RELAY_POLICY");}catch{return env;}
 const grantRaw=env.ZNECT_RELAY_SEALED_GRANT;
 const active=()=>ownerArtifactSessionAvailable(policyRaw,grantRaw,url.origin,Date.now());
 if(!active())return env;
 const scope=/^\/api\/v1\/jobs\/([^/]+)\/artifact-download$/.exec(url.pathname);
 const admission:ArtifactTransferAdmission=async signal=>{
  if(!scope||!uuid.test(scope[1])||!active())return deny();
  const project=url.searchParams.get("project_id"),connection=url.searchParams.get("connection_id");
  const secret=await deriveQuotaKey(token);
  let confirmed:OwnerArtifactReportAuthorization|undefined,last=0;
  let proofSignal=AbortSignal.any([signal,request.signal,AbortSignal.timeout(120000)]);
  const read=()=>readActiveOwnerArtifactReport({policyRaw,grantRaw,origin:url.origin,now:Date.now(),githubToken:token,signal:proofSignal});
  const verify=async()=>{
   if(proofSignal.aborted||!active())return false;
   if(!confirmed)return true; // Acquire existing quota before expensive reads.
   if(Date.now()>=confirmed.end)return false;
   if(Date.now()-last<5000)return true;
   try{const a=await read();if(JSON.stringify(a)!==JSON.stringify(confirmed)||Date.now()>=a.end)return false;last=Date.now();return true;}catch{return false;}
  };
  const lease=await createArtifactAdmission(env.EVENT_STORE!,secret,env.CIRCLECI_TOKEN,verify,Date.now()+120000,task=>ctx.waitUntil(task),"owner-artifact-quota-v1")(proofSignal);
  proofSignal=lease.signal;
  try{
   const a=await read();
   if(project!==a.route.project_id||connection!==a.route.connection_id||Date.now()>=a.end)deny();
   await verifyJob(env,a,scope[1],proofSignal);
   if(Date.now()>=a.end||proofSignal.aborted||!active())deny();
   // Re-read the inbox after the provider identity proof, not a stale cache.
   confirmed=a;last=0;
   proofSignal=AbortSignal.any([lease.signal,AbortSignal.timeout(Math.max(1,a.end-Date.now()))]);
   if(!await lease.check())deny();
   // Reserve is immediately before binary delivery; force a fresh proof even
   // when provider headers were returned within the five-second cache window.
   return {...lease,signal:proofSignal,reserve:async size=>{last=0;await lease.reserve(size);}};
  }catch{await releaseArtifactLease(lease);return deny();}
 };
 return {...env,artifactAdmission:admission,ownerArtifactAdmission:true};
}

// Separate read-only Web capability for all registered owner connections.
// A sealed grant is required for private publication or binary owner download,
// not for normalized logs already readable by the authorized owner Web key.
// Use the existing owner quota object and existing server-only HMAC seed.
export async function ownerLogExportEnvironment<T extends OwnerEnv>(request:Request,env:T,ctx:ExecutionContext):Promise<T>{
 if(env.ZNECT_OWNER_FULL_LOG_EXPORTS!=="true"||!fullLogTransferRoute(request)||!env.EVENT_STORE||!env.WEB_ACCESS_TOKEN||!env.MCP_ACCESS_TOKEN||!env.CIRCLECI_TOKEN)return env;
 const seed=env.ZNECT_PRIVATE_RELAY_GITHUB_TOKEN,supplied=/^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1]??"";
 if(!seed||!/^[a-f0-9]{64}$/.test(env.WEB_ACCESS_TOKEN)||new Set([seed,env.WEB_ACCESS_TOKEN,env.MCP_ACCESS_TOKEN,env.CIRCLECI_TOKEN]).size!==4||seed===env.CIRCLECI_WEBHOOK_SECRET||!await safeEqual(supplied,env.WEB_ACCESS_TOKEN))return env;
 const secret=await deriveQuotaKey(seed);
 const admit=createArtifactAdmission(env.EVENT_STORE,secret,env.CIRCLECI_TOKEN,()=>safeEqual(supplied,env.WEB_ACCESS_TOKEN!),undefined,typeof ctx.waitUntil==="function"?task=>ctx.waitUntil(task):undefined,"owner-artifact-quota-v1");
 return {...env,redactionOnlySecrets:[...(env.redactionOnlySecrets??[]),seed],logExportAdmission:(signal:AbortSignal)=>admit(AbortSignal.any([signal,request.signal]))};
}
