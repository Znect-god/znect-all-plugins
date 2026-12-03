// One approved, bounded live trial of the original Worker only. No public promotion.
// Independent recovery runner never activates, uploads, edits secrets or dispatches CI.
import {readFileSync} from "node:fs";
import {fileURLToPath,pathToFileURL} from "node:url";
import {execFileSync} from "node:child_process";
import {cloud,client} from "./legacy-update.mjs";
import {refreshPreview,refreshDigest} from "./original-policy-upload.mjs";
import {expectedSecretRejection} from "./original-policy-restore.mjs";
import {inspectTrialMetadata,queryCron,preflightLease as oldLease} from "./cron-trial-preflight.mjs";
import {readLiveEligibility} from "./relay-eligibility.mjs";
import {trialPin} from "./relay-trial-evidence.mjs";
import {verifyChecks,githubReader} from "./build.mjs";
const need=(v,c)=>{if(!v)throw Error(c);};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,hash=/^[a-f0-9]{64}$/;
export const candidate=refreshPreview.uploaded_version;
export const liveMarker="cibridge-cron-live-retry3-20261203";
export const restoreMarker=liveMarker+"-restore";
const origin="https://znect-ci-bridge.znect699.workers.dev";
export function parseLiveTrial(q){
 const keys=["expires_at","inbox_commit_fingerprint","inbox_hash","operation","request_id"];
 need(q&&typeof q==="object"&&!Array.isArray(q)&&Object.keys(q).sort().join(",")===keys.join(",")&&q.operation==="cron_live_trial"&&q.request_id==="original-cron-live-retry3-20261203"&&hash.test(q.inbox_hash||"")&&hash.test(q.inbox_commit_fingerprint||"")&&typeof q.expires_at==="string"&&Number.isFinite(Date.parse(q.expires_at))&&new Date(Date.parse(q.expires_at)).toISOString()===q.expires_at&&Date.parse(q.expires_at)<Date.parse(trialPin.expires),"live_grant_denied");
 return q;
}
function sole(d,id,version,message){
 return uuid.test(d?.id||"")&&(!id||d.id===id)&&d.versions?.length===1&&d.versions[0]?.version_id===version&&d.versions[0]?.percentage===100&&(!message||d.annotations?.["workers/message"]===message);
}
export function classifyTrial(history){
 const [a,b,c]=history?.deployments||[];
 if(sole(a,oldLease.deployment,oldLease.version))return {state:"baseline",id:a.id,version:oldLease.version};
 if(sole(a,null,candidate,liveMarker)&&sole(b,oldLease.deployment,oldLease.version))return {state:"owned_live",id:a.id,version:candidate};
 if(sole(a,null,oldLease.version,restoreMarker)&&sole(b,null,candidate,liveMarker)&&sole(c,oldLease.deployment,oldLease.version))return {state:"restored",id:a.id,version:oldLease.version,stage:b.id};
 return {state:"foreign",id:null};
}
export function createTrialClient(credentials,fetcher=fetch){
 need(/^[a-f0-9]{32}$/i.test(credentials.account||"")&&typeof credentials.token==="string"&&credentials.token.length>0,"live_credentials_missing");
 const endpoint="https://api.cloudflare.com/client/v4/accounts/"+credentials.account+"/workers/scripts/znect-ci-bridge/deployments";
 const call=async(method,suffix,body)=>{
  let r;
  try{r=await fetcher(endpoint+suffix,{method,headers:{Authorization:"Bearer "+credentials.token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});}
  catch{throw Error("live_outcome_unknown");}
  let n=0,d;const chunks=[];for await(const chunk of r.body){n+=chunk.length;need(n<=262144,"live_response_limit");chunks.push(chunk);}try{d=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("live_response_invalid");}
  if(r.ok&&d.success===true)return {result:d.result};
  if(method==="POST"&&body?.annotations?.["workers/message"]===restoreMarker&&suffix===""&&expectedSecretRejection(r.status,d))return {policy_rejection:true};
  throw Error("live_http_"+r.status);
 };
 const post=async(version,message,force=false)=>{
  need((version===candidate&&message===liveMarker&&!force)||(version===oldLease.version&&message===restoreMarker),"live_write_scope");
  const x=await call("POST",force?"?force=true":"",{strategy:"percentage",versions:[{version_id:version,percentage:100}],annotations:{"workers/message":message}});
  if(x.policy_rejection)return {policy_rejection:true};
  need(uuid.test(x.result?.id||""),"live_post_unconfirmed");return {id:x.result.id};
 };
 return {history:async()=> (await call("GET","?per_page=3")).result,activate:()=>post(candidate,liveMarker),restore:force=>post(oldLease.version,restoreMarker,force)};
}
export async function waitForHandler(read,expected,pause){
 need([401,404].includes(expected),"live_handler_expected");
 for(let i=0;i<8;i++){const observed=await read();need([401,404].includes(observed?.http),"live_handler_unexpected");if(observed.http===expected)return i+1;if(i<7)await pause(5000);}
 throw Error(expected===401?"live_candidate_not_propagated":"live_old_not_propagated");
}
// Live-only comparison: the deployed candidate must answer on the normal route.
// Do not use the preview override, which is not an active-deployment proof.
// Keep the shared preview client restriction intact. Only this fixed origin,
// path, digest and Web credential are permitted; never return a raw response.
export async function readActivePolicy(web,fetcher=fetch){
 need(typeof web==="string"&&/^[a-f0-9]{64}$/.test(web),"live_policy_credentials");
 let r;
 try{r=await fetcher(origin+"/internal/relay-policy-status",{method:"GET",headers:{Accept:"application/json",Authorization:"Bearer "+web,"x-znect-expected-policy-sha256":refreshDigest},redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(8000)});}
 catch{throw Error("live_policy_transport");}
 if(r.status===404){await r.body?.cancel();return {http:404};}
 if(r.status!==200){await r.body?.cancel();throw Error("live_policy_http_"+r.status);}
 let n=0;const chunks=[];for await(const chunk of r.body??[]){n+=chunk.length;need(n<=1024,"live_policy_response_limit");chunks.push(chunk);}
 let d;try{d=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("live_policy_response_invalid");}
 need(d&&typeof d==="object"&&!Array.isArray(d)&&Object.keys(d).length===1&&typeof d.policy_matches==="boolean","live_policy_response_invalid");
 return {policy_matches:d.policy_matches};
}
export async function verifyCandidateLive({handler,scope,reference,web,pause,readPolicy=readActivePolicy}){
 await waitForHandler(handler,401,pause);
 // A normal request can still reach the previous version during propagation.
 // Retry only 404, never an auth failure, mismatch, or unexpected response.
 for(let i=0;i<3;i++){
  const b=await readPolicy(web);
  if(b?.http===404){if(i<2){await pause(5000);continue;}throw Error("live_policy_not_propagated");}
  need(b?.policy_matches===true,"live_policy_or_scope_mismatch");
  const a=await scope();need(JSON.stringify(a)===JSON.stringify(reference),"live_policy_or_scope_mismatch");
  return;
 }
}
export async function recoverTrial({history,verifyMetadata,restore,oldProbe,pause=async()=>{}}){
 let state=classifyTrial(await history());
 need(state.state!=="foreign","live_foreign_allocation");
 await verifyMetadata({deployment:state.id,version:state.version});
 if(state.state!=="owned_live"){
  const restoredScope=await oldProbe();const last=classifyTrial(await history());need(last.state===state.state&&last.id===state.id,"live_recovery_lease_changed");
  return {restored_verified:true,restored_deployment:state.id,stage_deployment:state.stage??null,already_old:true,force_used:false,restoredScope};
 }
 const owned=state.id;
 const confirm=async()=>{const s=classifyTrial(await history());need(s.state==="owned_live"&&s.id===owned,"live_recovery_lease_changed");await verifyMetadata({deployment:s.id,version:s.version});const z=classifyTrial(await history());need(z.state==="owned_live"&&z.id===owned,"live_recovery_lease_changed");};
 await confirm();let receipt,forced=false;
 try{
  receipt=await restore(false);
  if(receipt.policy_rejection===true){await confirm();receipt=await restore(true);forced=true;}
 }catch(e){
  // If a POST outcome is ambiguous, reconcile only exact tagged old restoration.
  const observed=classifyTrial(await history());if(observed.state!=="restored"||observed.stage!==owned)throw e;
  receipt={id:observed.id};
 }
 state=classifyTrial(await history());need(state.state==="restored"&&state.stage===owned&&state.id===receipt.id,"live_restore_unconfirmed");
 await verifyMetadata({deployment:state.id,version:state.version});await pause();const restoredScope=await oldProbe();
 const last=classifyTrial(await history());need(last.state==="restored"&&last.id===state.id&&last.stage===owned,"live_restore_unconfirmed");
 return {restored_verified:true,restored_deployment:state.id,stage_deployment:owned,already_old:false,force_used:forced,restoredScope};
}
export async function executeTrial(q,deps){
 parseLiveTrial(q);const {history,verifyMetadata,activate,eligible,current,oldProbe,candidateProbe,observe,clock,pause}=deps;
 const initial=classifyTrial(await history());need(initial.state==="baseline","live_baseline_not_current");
 await verifyMetadata(oldLease);const reference=await oldProbe();
 const e=await eligible(q.expires_at);need(e.eligible===true&&e.request_sha256===q.inbox_hash&&e.expires_at===q.expires_at&&e.run_fingerprint===trialPin.runHash,"live_inbox_mismatch");
 const now=clock(),end=Date.parse(q.expires_at);need(end-now>=240000&&end-now<=900000,"live_expiry_window");
 await current();await verifyMetadata(oldLease);
 need(classifyTrial(await history()).state==="baseline","live_baseline_not_current");
 need(end-clock()>=240000,"live_expiry_window");
 let stage=null,started=clock(),finished=null,failure=null,recovery=null,evidence=null,attempted=false;
 try{
  attempted=true;const x=await activate();stage=x.id;const s=classifyTrial(await history());need(s.state==="owned_live"&&s.id===stage,"live_activation_unconfirmed");
  await verifyMetadata({deployment:stage,version:candidate});
  await candidateProbe(reference);
  const confirmed=classifyTrial(await history());need(confirmed.state==="owned_live"&&confirmed.id===stage,"live_activation_lease_changed");
  await verifyMetadata({deployment:stage,version:candidate});
  const deadline=started+145000;
  do{
   const t=clock();if(t>=deadline)break;
   const observed=await observe(started,t);if(observed.scheduled_publication_observed){evidence=observed;break;}
   const remaining=deadline-clock();if(remaining>0)await pause(Math.min(remaining,15000));
  }while(clock()<deadline);
 }catch(e){failure=/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"live_trial_failed";}
 finally{
  finished=clock();
  if(attempted){recovery=await recoverTrial(deps);need(JSON.stringify(recovery.restoredScope)===JSON.stringify(reference),"live_restored_scope_changed");}
 }
 // Restoration is complete before allowing ingestion delay. No further writes.
 if(!failure&&!evidence&&stage&&recovery?.restored_verified){
  for(let i=0;i<3;i++){evidence=await observe(started,finished);if(evidence.scheduled_publication_observed)break;if(i<2)await pause(10000);}
 }
 const {restoredScope:omitted,...sanitizedRecovery}=recovery??{};
 return {activation_attempted:attempted,stage_deployment:stage??recovery?.stage_deployment??null,started_at:new Date(started).toISOString(),ended_at:new Date(finished).toISOString(),...sanitizedRecovery,cron_evidence:evidence,failure,scheduled_marker_verified:evidence?.scheduled_publication_observed===true,private_report_verified:false,release_promoted:false};
}
async function main(){
 const q=parseLiveTrial(JSON.parse(readFileSync(fileURLToPath(new URL("../../../../.github/znect-cloudflare-request.json",import.meta.url)),"utf8"))),mode=process.argv[2];
 need(["execute","recover"].includes(mode)&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1","live_context_denied");
 const git=args=>execFileSync("git",args,{env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"},encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:30000}).trim();
 const head=git(["rev-parse","HEAD"]),parent=git(["rev-parse","HEAD^"]);
 need(process.env.GITHUB_SHA===head&&git(["diff","--name-only",parent,head])===".github/znect-cloudflare-request.json"&&git(["status","--porcelain","--untracked-files=no"])==="","live_request_only");
 const current=async()=>{need(git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0","live_request_stale");await verifyChecks(parent,githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||""));};
 const creds={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},api=createTrialClient(creds),get=cloud(creds),web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp,"live_probe_credentials");
 const c=client(origin,web,mcp),path="/internal/relay-policy-status";
 const scope=async()=>{const [w,m,h]=await Promise.all([c.call("/api/v1/projects",web),c.rpc("list_projects",{}),c.call("/health",null)]);const a=c.select(w),b=c.select(m);need(JSON.stringify(a)===JSON.stringify(b)&&h.service==="znect-ci-bridge"&&h.status==="ok","live_scope_mismatch");return a;};
 const pause=ms=>new Promise(r=>setTimeout(r,ms??7000));
 const handler=()=>c.call(path,null,undefined,[401,404]);
 const oldProbe=async()=>{await waitForHandler(handler,404,pause);return scope();};
 const candidateProbe=reference=>verifyCandidateLive({handler,scope,reference,web,pause});
 const deps={...api,verifyMetadata:lease=>inspectTrialMetadata(p=>get(p),lease),oldProbe,candidateProbe,pause,clock:Date.now,current,eligible:expires=>readLiveEligibility(expires,"cibridge-relay-live-retry3-20261203"),observe:(from,to)=>queryCron(creds,{from,to,version:candidate,published:true})};
 const result=mode==="recover"?await recoverTrial(deps):await executeTrial(q,deps);
 const {restoredScope:omitted,...sanitized}=result;
 console.log(JSON.stringify(mode==="recover"?{cron_independent_recovery:sanitized}:{cron_live_trial:sanitized}));
 if(!result.restored_verified||(mode==="execute"&&(!result.scheduled_marker_verified||result.failure)))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("CRON LIVE CONTROL FAILED: "+(/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"inspect_before_retry"));process.exitCode=1;});
