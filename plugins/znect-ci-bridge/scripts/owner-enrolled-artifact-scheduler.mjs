// Optional exact one-artifact host pass. No public client operation and no
// new provider/token/route; existing protected control actor and fixed
// provider/private Git adapters only. A no-op before reservation can leave
// the ordinary enrolled report tick available. Any reserved/ambiguous pass
// consumes the invocation and never falls back into another collection.
import {ownerArtifactReportLogicalKey,rehydrateOwnerEnrolledArtifact,createOwnerArtifactGitClient,publishOwnerEnrolledArtifact,OWNER_ARTIFACT_PROVIDER_REQUESTS,OWNER_ARTIFACT_MAX_BYTES} from "./owner-enrolled-artifact.mjs";
import {verifyConfiguredRevision} from "./configured-relay.mjs";
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const hex=(s,n)=>typeof s==="string"&&s.length===n&&/^[a-f0-9]+$/.test(s);
const iso=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x;
const need=(v,code="owner_artifact_scheduler_rejected")=>{if(!v)throw Error(code);};

export async function runOwnerEnrolledArtifactPass({hostEnrollmentRaw,policyRaw,hostArtifactRaw,clock,control,githubToken,providerRequests,restrictProviderRequests,openArtifact,fetchImpl}){
 if(hostArtifactRaw===undefined)return {status:"artifact_disabled",consumed:false};
 need(typeof clock==="function"&&control&&typeof control.status==="function"&&typeof control.prepareArtifact==="function"&&typeof control.assertArtifactReservation==="function"&&typeof control.recordArtifactOutcome==="function"&&typeof providerRequests==="function"&&typeof restrictProviderRequests==="function"&&typeof openArtifact==="function"&&providerRequests()===0);
 const start=clock();need(Number.isSafeInteger(start)&&start>=0);
 const time=()=>{const t=clock();need(Number.isSafeInteger(t)&&t>=start&&t-start<120000,"owner_artifact_expired");return t;};
 // Parsing trusted host config before reservation is local only. An absent,
 // invalid or expired descriptor cannot turn a report request into a binary.
 try{ownerArtifactReportLogicalKey({hostEnrollmentRaw,policyRaw,hostArtifactRaw,now:time()});}catch{return {status:"artifact_not_ready",consumed:false};}
 const status=await control.status();time();
 if(!exact(status,["status","enrollment_sha256","custody"])||status.status!=="active"||!hex(status.enrollment_sha256,64)||!exact(status.custody,["lease_id","expires_at"])||!hex(status.custody.lease_id,64)||!iso(status.custody.expires_at)||time()>=Date.parse(status.custody.expires_at))return {status:"artifact_not_ready",consumed:false};
 let reserved;
 try{reserved=await control.prepareArtifact(status.custody.lease_id);time();}catch{return {status:"artifact_reconcile_required",consumed:true};}
 if(exact(reserved,["status"])&&reserved.status==="awaiting_report")return {status:"artifact_not_ready",consumed:false};
 if(exact(reserved,["status","logical_key"])&&hex(reserved.logical_key,64)&&["already_published","reconcile_required"].includes(reserved.status))return {status:reserved.status==="already_published"?"artifact_already_published":"artifact_reconcile_required",consumed:false};
 // If a prepare response is malformed, a reservation may still have been
 // committed: never request another operation in this invocation.
 if(!exact(reserved,["status","logical_key","claim_sha256","reservation_id","authorization"])||reserved.status!=="reserved"||!hex(reserved.logical_key,64)||!hex(reserved.claim_sha256,64)||!hex(reserved.reservation_id,64))return {status:"artifact_reconcile_required",consumed:true};
 const key={logical_key:reserved.logical_key,claim_sha256:reserved.claim_sha256,reservation_id:reserved.reservation_id};
 const ambiguous=async()=>{try{await control.recordArtifactOutcome(key.logical_key,key.reservation_id,key.claim_sha256,{status:"ambiguous"});}catch{/* stored reservation still prevents a duplicate */}return {status:"artifact_reconcile_required",consumed:true};};
 try{
  const a=rehydrateOwnerEnrolledArtifact({authorization:reserved.authorization,hostEnrollmentRaw,policyRaw,hostArtifactRaw,hostCustody:status.custody,now:time()});
  need(a.claim.logical_key===key.logical_key&&a.claim_sha256===key.claim_sha256&&a.claim.enrollment_sha256===status.enrollment_sha256&&providerRequests()===0,"owner_artifact_scope");
  const cap=await restrictProviderRequests(OWNER_ARTIFACT_PROVIDER_REQUESTS);need(exact(cap,["max_provider_requests"])&&cap.max_provider_requests===OWNER_ARTIFACT_PROVIDER_REQUESTS&&providerRequests()===0,"owner_artifact_provider_budget");
  const git=createOwnerArtifactGitClient({authorization:a,githubToken,providerRequests,fetchImpl});
  const verify=async observed=>{
    need(observed.logical_key===key.logical_key&&observed.reservation_id===key.reservation_id&&observed.claim_sha256===key.claim_sha256,"owner_artifact_scope");
    const v=await control.assertArtifactReservation(key.logical_key,key.reservation_id,key.claim_sha256);
    need(exact(v,["status","logical_key","reservation_id","claim_sha256"])&&v.status==="authorized"&&v.logical_key===key.logical_key&&v.reservation_id===key.reservation_id&&v.claim_sha256===key.claim_sha256,"owner_artifact_reservation_inactive");
    git.remainingRequests();time();return v;
  };
  const result=await publishOwnerEnrolledArtifact({authorization:a,reservation:{status:"reserved",...key},clock:time,assertReservation:verify,openArtifact:(selection,signal)=>openArtifact(selection,signal,async()=>{await verify(key);}),call:git.call,remainingRequests:git.remainingRequests});
  need(result.status==="published"&&result.path===a.receiver.root+"/manifest.json"&&hex(result.commit_sha,40)&&hex(result.manifest_blob_sha,40)&&result.artifact_bytes===a.artifact.expected_bytes&&result.artifact_sha256===a.artifact.expected_sha256,"owner_artifact_publication");
  const recorded=await control.recordArtifactOutcome(key.logical_key,key.reservation_id,key.claim_sha256,result);
  need(exact(recorded,["status"])&&["published","already_published"].includes(recorded.status),"owner_artifact_publication");
  return {status:"artifact_published",consumed:true};
 }catch{return ambiguous();}
}

// Explicit opt-in only, one of every three already enrolled (even-minute)
// ticks. Default and all legacy ticks remain unchanged. A pass that makes no
// new reservation lets the existing report path continue in this invocation.
export function shouldRunOwnerEnrolledArtifactTick({enrolledTick,enabled,hostArtifactRaw,now}){
 return enrolledTick===true&&enabled==="true"&&typeof hostArtifactRaw==="string"&&hostArtifactRaw.length>0&&hostArtifactRaw.length<=8192&&Number.isSafeInteger(now)&&now>=0&&Math.floor(now/60000)%6===4;
}
const terminal=new Set(["success","succeeded","failed","failure","canceled","cancelled","not_run"]);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(x);
const safePath=x=>typeof x==="string"&&x.length>0&&x.length<=512&&!x.split("/").some(p=>!p||p==="."||p==="..")&&!/[\\\u0000-\u001f\u007f]/.test(x)&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(x);
const safeArtifactId=x=>typeof x==="string"&&x.length>0&&x.length<=1024&&!/[\\\u0000-\u001f\u007f]/.test(x)&&!x.includes("://");

// Trusted scheduled host only. Independently validate the exact current
// approved strict recipe and existing terminal run, workflow/job membership,
// complete fresh provider inventory, uniquely selected opaque artifact and
// exact stream size. All provider access uses the supplied single scoped
// existing read-only adapter and its monotonic shared budget. Never read or
// return provider URLs, tokens or bytes via ordinary HTTP/MCP.
export async function openOwnerEnrolledArtifactProvider({selection:q,route,context:c,clock,signal,guard,pathAllowed,readProviderReceipt}){
 need(exact(q,["route_id","recipe_sha","run_id","source_sha","project_id","connection_id","workflow_id","job_id","artifact_id","artifact_path","execution","expected_bytes","expected_sha256"])&&uuid(q.run_id)&&uuid(q.workflow_id)&&uuid(q.job_id)&&hex(q.recipe_sha,40)&&hex(q.source_sha,40)&&safeArtifactId(q.artifact_id)&&safePath(q.artifact_path)&&(q.execution===null||Number.isSafeInteger(q.execution)&&q.execution>=0&&q.execution<=10000)&&Number.isSafeInteger(q.expected_bytes)&&q.expected_bytes>0&&q.expected_bytes<=OWNER_ARTIFACT_MAX_BYTES&&hex(q.expected_sha256,64),"owner_artifact_provider_identity");
 const pins=route?.recipe_bindings?.filter(p=>p.recipe_sha===q.recipe_sha);
 need(route?.id===q.route_id&&route.project_id===q.project_id&&route.connection_id===q.connection_id&&route.mode==="strict"&&route.branch_prefixes.length===0&&route.branches?.length===1&&pins?.length===1&&pins[0].source_sha===q.source_sha&&c?.scope?.projectId===q.project_id&&c.scope.connectionId===q.connection_id&&c.project?.id===q.project_id&&c.connection?.id===q.connection_id&&typeof c.connection.projectSlug==="string"&&c.adapter?.provider==="circleci"&&typeof c.budget?.snapshot==="function"&&typeof clock==="function"&&signal instanceof AbortSignal&&typeof guard==="function"&&typeof pathAllowed==="function"&&typeof readProviderReceipt==="function"&&pathAllowed(q.artifact_path)===true&&pathAllowed(q.artifact_id)===true,"owner_artifact_provider_scope");
 const start=clock();need(Number.isSafeInteger(start)&&start>=0);
 const fresh=()=>{const t=clock();need(Number.isSafeInteger(t)&&t>=start&&t-start<120000&&!signal.aborted&&c.budget.snapshot().limit_reached===false,"owner_artifact_provider_budget");return t;};
 const gate=async()=>{fresh();await guard();fresh();};
 const checked=async fn=>{await gate();const v=await fn();await gate();return v;};
 const receipt=await checked(()=>readProviderReceipt({route_id:q.route_id,recipe_sha:q.recipe_sha,run_id:q.run_id},route,gate));
 const run=receipt?.run,created=Date.parse(run?.createdAt??"");
 need(receipt?.project?.id===q.project_id&&receipt.project.provider==="circleci"&&receipt.connection?.id===q.connection_id&&receipt.connection.provider==="circleci"&&receipt.project_slug===c.connection.projectSlug&&run?.id===q.run_id&&run.projectId===q.project_id&&run.branch===route.branches[0]&&run.providerPhase==="ended"&&terminal.has(run.status)&&Number.isFinite(created)&&created<=fresh()&&fresh()-created<86400000,"owner_artifact_provider_run");
 const revision=verifyConfiguredRevision({run,pipeline:receipt.pipeline,values:receipt.values,route,projectSlug:c.connection.projectSlug});
 need(revision===q.recipe_sha,"owner_artifact_provider_revision");
 const jobs=await checked(()=>c.adapter.listJobs(c.scope,q.run_id,q.workflow_id));
 need(Array.isArray(jobs)&&jobs.length<=1000&&jobs.filter(j=>j.id===q.job_id).length===1&&jobs.filter(j=>j.id===q.job_id&&j.projectId===q.project_id&&j.workflowId===q.workflow_id&&j.runId===q.run_id&&terminal.has(j.status)).length===1,"owner_artifact_provider_job");
 const job=await checked(()=>c.adapter.getJob(c.scope,q.job_id));
 need(job?.id===q.job_id&&job.projectId===q.project_id&&job.workflowId===q.workflow_id&&(job.runId===undefined||job.runId===q.run_id)&&terminal.has(job.status),"owner_artifact_provider_job");
 const inventory=await checked(()=>c.adapter.listArtifactInventory(c.scope,q.job_id));
 need(inventory?.paginationVerified===true&&Array.isArray(inventory.items)&&inventory.items.length<=1000,"owner_artifact_provider_inventory");
 const coordinate=inventory.items.filter(a=>a.path===q.artifact_path&&(a.execution??null)===q.execution),byId=inventory.items.filter(a=>a.id===q.artifact_id);
 need(coordinate.length===1&&byId.length===1&&coordinate[0]===byId[0]&&coordinate[0].jobId===q.job_id&&(coordinate[0].size===undefined||coordinate[0].size===q.expected_bytes),"owner_artifact_provider_identity");
 await gate();
 const transfer=await c.adapter.openArtifactStream(c.scope,q.job_id,q.artifact_path,q.execution??undefined,signal);
 let handed=false;
 try{
  await gate();need(transfer?.path===q.artifact_path&&(transfer.execution??null)===q.execution&&transfer.size===q.expected_bytes&&transfer.range===undefined&&typeof transfer.body?.getReader==="function","owner_artifact_provider_identity");
  handed=true;return {artifact_id:q.artifact_id,artifact_path:q.artifact_path,execution:q.execution,size:transfer.size,project_id:q.project_id,connection_id:q.connection_id,run_id:q.run_id,workflow_id:q.workflow_id,job_id:q.job_id,body:transfer.body};
 }finally{if(!handed){try{void transfer?.body?.cancel?.().catch(()=>{});}catch{}}}
}
