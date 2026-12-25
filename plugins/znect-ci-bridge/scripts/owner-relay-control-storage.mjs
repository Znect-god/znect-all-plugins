// Internal SQLite control-plane adapter for the owner-only enrollment foundation.
// No provider reads, GitHub writes, credentials, public routes or scheduler here.
// Only an already-trusted host may enter this isolated Durable Object. A future
// worker integration must independently verify provider receipts and publication.
import {createHash} from "node:crypto";
import {parseOwnerRecipeEnrollment,createOwnerRecipeEnrollmentChallenge,completeOwnerRecipeEnrollmentChallenge,sealedPolicyDigest} from "./sealed-relay.mjs";
import {parseRelayPolicy,prepareReservedOwnerEnrollmentRequest,ownerEnrollmentLogicalKey} from "./configured-relay.mjs";
import {ownerArtifactReportLogicalKey,prepareOwnerEnrolledArtifact} from "./owner-enrolled-artifact.mjs";
export const OWNER_RELAY_CONTROL_ORIGIN="https://owner-relay-control";
const MAX_BODY=80*1024,MAX_ROW=96*1024,MAX_CHALLENGES=8,MAX_LEASES=8,MAX_RESERVATIONS=10000,MAX_ARTIFACT_RESERVATIONS=256,MAX_GENERATIONS=128,MAX_CUSTODY_MS=60*60*1000;
const table="owner_relay_control_v1";
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=(ok,code="owner_relay_control_rejected")=>{if(!ok)throw Error(code);};
const hex=(x,n)=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/.test(x);
const safeId=x=>typeof x==="string"&&/^[a-z0-9][a-z0-9-]{7,79}$/.test(x);
const iso=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x;
const sha=x=>createHash("sha256").update(x).digest("hex");
const textBytes=x=>new TextEncoder().encode(x).length;
const parseBound=(x,max)=>{need(typeof x==="string"&&textBytes(x)<=max);return JSON.parse(x);};
const challengeId=x=>typeof x==="string"&&/^enroll-[a-f0-9]{64}$/.test(x);
const stableEnrollmentFields=["schema_version","kind","enrollment_id","not_before","expires_at","revoked","policy_sha256","bindings","recipient_spki","recipient_sha256","bridge_origin","destination_repository","destination_branch"];

// Identity-only anchor, not admission. Allows exact revocation even when the
// stored policy has changed or the operator marks the config revoked. Active
// operations separately use the full strict enrollment and policy parser.
export function ownerRelayControlName(hostEnrollmentRaw){
 const e=parseBound(hostEnrollmentRaw,8192);
 need(exact(e,stableEnrollmentFields)&&e.schema_version===1&&e.kind==="owner_recipe_enrollment"&&safeId(e.enrollment_id)&&typeof e.revoked==="boolean"&&iso(e.not_before)&&iso(e.expires_at)&&Date.parse(e.expires_at)>Date.parse(e.not_before)&&hex(e.recipient_sha256,64)&&hex(e.policy_sha256,64));
 need(typeof e.bridge_origin==="string"&&e.bridge_origin.length<=512);
 const u=new URL(e.bridge_origin);need(u.protocol==="https:"&&u.origin===e.bridge_origin&&!u.username&&!u.password);
 need(typeof e.destination_repository==="string"&&e.destination_repository.length<=200&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(e.destination_repository)&&e.destination_repository.split("/").every(x=>![".",".."].includes(x)));
 need(typeof e.destination_branch==="string"&&e.destination_branch.length<=255&&e.destination_branch.split("/").every(x=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x)&&!x.includes("..")&&!x.endsWith(".lock"))&&!["main","master"].includes(e.destination_branch));
 // ':' is outside all registry project IDs. Name is stable across custody,
 // recipient, exact policy and enrollment revision (new actor only if identity
 // or destination changes, which requires separately reviewed enrollment).
 return "owner-relay-control:v1:"+sealedPolicyDigest([e.bridge_origin,e.destination_repository.toLowerCase(),e.destination_branch,e.enrollment_id]);
}

const readClock=(clock,prior=0)=>{need(typeof clock==="function","owner_relay_control_clock");const now=clock();need(Number.isSafeInteger(now)&&now>=prior&&now>=0&&now<=8640000000000000,"owner_relay_control_clock");return now;};
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
class OwnerRelayControlStore {
 constructor({storage,name,hostEnrollmentRaw,policyRaw,hostArtifactRaw,clock}){
  need(storage?.sql&&typeof storage.sql.exec==="function"&&typeof storage.transactionSync==="function","owner_relay_control_storage");
  this.storage=storage;this.sql=storage.sql;this.name=name;this.hostEnrollmentRaw=hostEnrollmentRaw;this.policyRaw=policyRaw;this.hostArtifactRaw=hostArtifactRaw;this.clock=clock;
  const identity=parseBound(hostEnrollmentRaw,8192);
  const anchor={name,enrollment_id:identity.enrollment_id,bridge_origin:identity.bridge_origin,destination_repository:identity.destination_repository,destination_branch:identity.destination_branch};
  this.tx(()=>{
    this.sql.exec("CREATE TABLE IF NOT EXISTS "+table+" (k TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, expires_ms INTEGER)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS owner_relay_control_kind_expiry_v1 ON "+table+" (kind,expires_ms)");
    const old=this.get("anchor");
    if(old)need(sealedPolicyDigest(old)===sealedPolicyDigest(anchor),"owner_relay_control_actor");
    else this.insert("anchor","anchor",anchor);
  });
 }
 tx(cb){return this.storage.transactionSync(cb);}
 get(k){const rows=this.sql.exec("SELECT body FROM "+table+" WHERE k = ?",k).toArray();need(rows.length<=1);return rows.length?parseBound(rows[0].body,MAX_ROW):null;}
 insert(k,kind,v,expires=null){const body=JSON.stringify(v);need(textBytes(body)<=MAX_ROW);this.sql.exec("INSERT INTO "+table+" (k,kind,body,expires_ms) VALUES (?,?,?,?)",k,kind,body,expires);}
 replace(k,v){const body=JSON.stringify(v);need(textBytes(body)<=MAX_ROW&&this.get(k)!==null);this.sql.exec("UPDATE "+table+" SET body = ? WHERE k = ?",body,k);}
 count(kind){const rows=this.sql.exec("SELECT COUNT(*) AS n FROM "+table+" WHERE kind = ?",kind).toArray();need(rows.length===1&&Number.isSafeInteger(rows[0].n));return rows[0].n;}
 prune(now){this.sql.exec("DELETE FROM "+table+" WHERE kind IN ('challenge','lease') AND expires_ms <= ?",now);}
 policy(){return parseRelayPolicy(this.policyRaw);}
 opened(now){return parseOwnerRecipeEnrollment(this.hostEnrollmentRaw,this.policy(),now);}
 active(now){
  const o=this.opened(now),current=this.get("current");
  const g=this.get("generation:"+o.enrollment_sha256);
  need(current?.digest===o.enrollment_sha256&&g?.state==="active"&&g.digest===o.enrollment_sha256,"owner_relay_control_inactive");
  return o;
 }
 // Current installed generation and custody observation. No raw host config,
 // proof verifier, private state or grant is returned to the adapter.
 currentLease(now,digest){
  const pointer=this.get("lease-current");
  if(pointer?.enrollment_sha256!==digest||!hex(pointer.lease_id,64))return null;
  const l=this.get("lease:"+pointer.lease_id);
  if(l?.lease_id!==pointer.lease_id||l.enrollment_sha256!==digest||!iso(l.expires_at)||now>=Date.parse(l.expires_at))return null;
  return {lease_id:l.lease_id,expires_at:l.expires_at};
 }
 status(){
  return this.tx(()=>{
   const now=readClock(this.clock),current=this.get("current");
   if(current===null)return {status:"uninitialized"};
   const digest=current.digest,g=this.get("generation:"+digest);
   need(hex(digest,64)&&g?.digest===digest);
   // Observe stored pointer first; current host config never silently adopts
   // another generation, including after expiry or revocation.
   let expected;try{expected=this.opened(now).enrollment_sha256;}catch{return {status:"inactive",enrollment_sha256:digest};}
   if(expected!==digest)return {status:"generation_mismatch",enrollment_sha256:digest};
   if(g.state!=="active")return {status:"inactive",enrollment_sha256:digest};
   return {status:"active",enrollment_sha256:digest,custody:this.currentLease(now,digest)};
  });
 }
 // Only current explicitly installed host config is eligible. Previous digest
 // is CAS evidence supplied by trusted host operator, never chosen by inbox.
 install(expectedPrevious){
  need(expectedPrevious===null||hex(expectedPrevious,64));
  return this.tx(()=>{
   const now=readClock(this.clock),o=this.opened(now),current=this.get("current"),digest=o.enrollment_sha256;
   const prior=current===null?null:current.digest;
   need(prior===expectedPrevious,"owner_relay_control_generation_cas");
   const existing=this.get("generation:"+digest);
   if(prior===digest&&existing?.state==="active")return {status:"already_installed",enrollment_sha256:digest};
   need(existing===null&&this.count("generation")<MAX_GENERATIONS,"owner_relay_control_generation_replay");
   if(prior!==null){
    const old=this.get("generation:"+prior);need(old&&["active","revoked"].includes(old.state));
    if(old.state==="active")this.replace("generation:"+prior,{...old,state:"retired",ended_at:new Date(now).toISOString()});
   }
   this.insert("generation:"+digest,"generation",{digest,state:"active",installed_at:new Date(now).toISOString()});
   if(current===null)this.insert("current","current",{digest});else this.replace("current",{digest});
   this.prune(now);
   return {status:"installed",enrollment_sha256:digest};
  });
 }
 revoke(expectedCurrent){
  need(hex(expectedCurrent,64));
  return this.tx(()=>{
   const now=readClock(this.clock),current=this.get("current");
   need(current?.digest===expectedCurrent,"owner_relay_control_generation_cas");
   const g=this.get("generation:"+expectedCurrent);need(g&&["active","revoked"].includes(g.state));
   if(g.state==="active")this.replace("generation:"+expectedCurrent,{...g,state:"revoked",ended_at:new Date(now).toISOString()});
   // Keep durable tombstone and reservation history. No reactivation of this
   // exact generation, no automatic deletion of dedup records.
   return {status:"revoked",enrollment_sha256:expectedCurrent};
  });
 }
 readyChallenge(now,digest){
  const p=this.get("challenge-current");
  if(p?.enrollment_sha256!==digest||!challengeId(p.challenge_id))return null;
  const row=this.get("challenge:"+p.challenge_id);
  if(row?.state!=="ready")return null;
  const c=row.publicChallenge,h=row.hostState?.header;
  need(exact(c,["header","wrapped"])&&c.header?.challenge_id===p.challenge_id&&sealedPolicyDigest(c.header)===sealedPolicyDigest(h)&&h.enrollment_sha256===digest&&row.public_sha256===sealedPolicyDigest(c)&&row.state_sha256===sealedPolicyDigest(row.hostState),"owner_relay_control_challenge");
  if(now>=Date.parse(h.expires_at))return null;
  return c;
 }
 async issueChallenge(){
  const start=readClock(this.clock),o=this.active(start);
  const old=this.tx(()=>{const now=readClock(this.clock,start),active=this.active(now);need(active.enrollment_sha256===o.enrollment_sha256);return this.readyChallenge(now,o.enrollment_sha256);});
  if(old)return old;
  const x=await createOwnerRecipeEnrollmentChallenge({hostEnrollmentRaw:this.hostEnrollmentRaw,policy:this.policy(),clock:this.clock});
  return this.tx(()=>{
   const now=readClock(this.clock,start),active=this.active(now);need(active.enrollment_sha256===o.enrollment_sha256);
   // If two asynchronous RSA generations raced, only one durable public
   // ciphertext becomes the current challenge. Repeat returns that same one.
   const prior=this.readyChallenge(now,o.enrollment_sha256);
   if(prior)return prior;
   this.prune(now);need(this.count("challenge")<MAX_CHALLENGES,"owner_relay_control_challenge_limit");
   const h=x.hostState.header;need(h.enrollment_sha256===o.enrollment_sha256&&now<Date.parse(h.expires_at));
   this.insert("challenge:"+h.challenge_id,"challenge",{state:"ready",state_sha256:sealedPolicyDigest(x.hostState),hostState:x.hostState,publicChallenge:x.challenge,public_sha256:sealedPolicyDigest(x.challenge)},Date.parse(h.expires_at));
   const pointer={enrollment_sha256:o.enrollment_sha256,challenge_id:h.challenge_id};
   if(this.get("challenge-current"))this.replace("challenge-current",pointer);else this.insert("challenge-current","pointer",pointer);
   // Deliberately omit hostState and expected proof digest.
   return x.challenge;
  });
 }
 async prove(challenge_id,responseSha256){
  need(challengeId(challenge_id)&&hex(responseSha256,64));
  const now=readClock(this.clock),o=this.active(now),row=this.get("challenge:"+challenge_id),pointer=this.get("challenge-current");
  need(pointer?.challenge_id===challenge_id&&pointer.enrollment_sha256===o.enrollment_sha256&&row?.state==="ready"&&row.state_sha256===sealedPolicyDigest(row.hostState)&&row.hostState.header.enrollment_sha256===o.enrollment_sha256,"owner_relay_control_challenge");
  const consumed=await completeOwnerRecipeEnrollmentChallenge({hostEnrollmentRaw:this.hostEnrollmentRaw,policy:this.policy(),hostChallengeState:row.hostState,responseSha256,clock:this.clock,consumeChallenge:claim=>this.tx(()=>{
    const at=readClock(this.clock,now),active=this.active(at),prior=this.get("challenge:"+challenge_id),current=this.get("challenge-current");
    need(current?.challenge_id===challenge_id&&current.enrollment_sha256===active.enrollment_sha256&&active.enrollment_sha256===o.enrollment_sha256&&claim.challenge_id===challenge_id&&claim.enrollment_sha256===active.enrollment_sha256&&prior?.state==="ready"&&prior.state_sha256===claim.state_sha256&&prior.state_sha256===sealedPolicyDigest(prior.hostState)&&prior.hostState.header.expires_at===claim.expires_at&&at<Date.parse(claim.expires_at),"owner_relay_control_challenge_replay");
    this.prune(at);need(this.count("lease")<MAX_LEASES,"owner_relay_control_lease_limit");
    const verified_at=new Date(at).toISOString();
    const lease={schema_version:1,kind:"owner_recipe_recipient_custody",enrollment_sha256:active.enrollment_sha256,recipient_sha256:active.enrollment.recipient_sha256,challenge_id,challenge_state_sha256:claim.state_sha256,verified_at,expires_at:new Date(Math.min(Date.parse(active.enrollment.expires_at),at+MAX_CUSTODY_MS)).toISOString()};
    const lease_id=sealedPolicyDigest(lease);
    // Atomic consume + lease insertion in ONE storage transaction. Erase
    // stored proof verifier after use; retain consumed marker until expiry.
    this.replace("challenge:"+challenge_id,{state:"consumed",state_sha256:claim.state_sha256});
    this.insert("lease:"+lease_id,"lease",{...lease,lease_id},Date.parse(lease.expires_at));
    const custody={enrollment_sha256:active.enrollment_sha256,lease_id};
    if(this.get("lease-current"))this.replace("lease-current",custody);else this.insert("lease-current","pointer",custody);
    return {status:"consumed",claim_sha256:sealedPolicyDigest(claim),consumed_at:verified_at};
  })});
  const persisted=this.get("lease:"+consumed.lease_id);
  need(sealedPolicyDigest(persisted)===sealedPolicyDigest(consumed),"owner_relay_control_lease_unconfirmed");
  // Only an internal host lease identifier/expiry; never a bearer token.
  return {status:"proved",lease_id:consumed.lease_id,expires_at:consumed.expires_at};
 }
 leaseActive(id,now,digest){
  need(hex(id,64));const l=this.get("lease:"+id);
  need(l?.lease_id===id&&l.enrollment_sha256===digest&&iso(l.expires_at)&&now<Date.parse(l.expires_at),"owner_relay_control_lease");
  return l;
 }
 lookup(selection){
  return this.tx(()=>{
   const now=readClock(this.clock),o=this.active(now),logical_key=ownerEnrollmentLogicalKey(o.enrollment,selection);
   const prior=this.get("reservation:"+logical_key);
   return {status:prior?(prior.state==="published"?"already_published":"reconcile_required"):"new",logical_key};
  });
 }
 async prepare(lease_id,selectionRaw,receiptRaw){
  const start=readClock(this.clock),o=this.active(start),l=this.leaseActive(lease_id,start,o.enrollment_sha256);
  // selection is exact untrusted intent, receipt must have been independently
  // obtained by the trusted host; existing pure helper validates all fields.
  const selection=parseBound(selectionRaw,4096);parseBound(receiptRaw,65536);
  return prepareReservedOwnerEnrollmentRequest({hostEnrollmentRaw:this.hostEnrollmentRaw,policyRaw:this.policyRaw,hostCustodyLease:l,selectionRaw,receiptRaw,clock:this.clock,reserve:claim=>this.tx(()=>{
    const now=readClock(this.clock,start),a=this.active(now);this.leaseActive(lease_id,now,a.enrollment_sha256);
    need(claim.enrollment_sha256===a.enrollment_sha256&&claim.lease_id===lease_id&&claim.policy_sha256===a.enrollment.policy_sha256&&hex(claim.logical_key,64)&&safeId(claim.request_id)&&iso(claim.expires_at)&&now<Date.parse(claim.expires_at),"owner_relay_control_reservation_scope");
    const key="reservation:"+claim.logical_key,prior=this.get(key);
    if(prior)return {status:prior.state==="published"?"already_published":"reconcile_required",logical_key:claim.logical_key};
    need(this.count("reservation")<MAX_RESERVATIONS,"owner_relay_control_reservation_limit");
    const reservation_id=randomId(),claim_sha256=sealedPolicyDigest(claim),reserved_at=new Date(now).toISOString();
    const manifest_path="ci-reports/v2/"+selection.route_id+"/"+claim.request_id+".sealed-v2/manifest.json";
    this.insert(key,"reservation",{state:"reserved",claim,reservation_id,claim_sha256,reserved_at,manifest_path});
    return {status:"reserved",logical_key:claim.logical_key,claim_sha256,reservation_id,reserved_at};
  })});
 }
 reservation(logical_key,reservation_id,claim_sha256){
  need(hex(logical_key,64)&&hex(reservation_id,64)&&hex(claim_sha256,64));
  const row=this.get("reservation:"+logical_key);
  need(row?.claim?.logical_key===logical_key&&row.reservation_id===reservation_id&&row.claim_sha256===claim_sha256&&sealedPolicyDigest(row.claim)===claim_sha256,"owner_relay_control_reservation");
  return row;
 }
 // Future scheduler MUST invoke this before each guarded provider stage and
 // immediately before dispatching publication; a remote in-flight write
 // cannot be atomically cancelled by local revocation. No scheduler is wired.
 assertReservation(logical_key,reservation_id,claim_sha256){
  return this.tx(()=>{
   const now=readClock(this.clock),a=this.active(now),r=this.reservation(logical_key,reservation_id,claim_sha256);
   need(r.state==="reserved"&&r.claim.enrollment_sha256===a.enrollment_sha256&&r.claim.policy_sha256===a.enrollment.policy_sha256&&now<Date.parse(r.claim.expires_at),"owner_relay_control_reservation_inactive");
   this.leaseActive(r.claim.lease_id,now,a.enrollment_sha256);
   return {status:"authorized"};
  });
 }
 // Completion/reconciliation is host-only and cannot authorize a new read.
 // A trusted publisher/verifier must obtain the exact immutable publication
 // commit and manifest blob independently; this store validates binding only.
 // An ambiguous reservation never turns into a retryable one automatically.
 recordOutcome(logical_key,reservation_id,claim_sha256,outcome){
  return this.tx(()=>{
   const now=readClock(this.clock),r=this.reservation(logical_key,reservation_id,claim_sha256);
   if(exact(outcome,["status"])&&outcome.status==="ambiguous"){
    need(r.state==="reserved"||r.state==="ambiguous");
    if(r.state==="reserved")this.replace("reservation:"+logical_key,{...r,state:"ambiguous",ended_at:new Date(now).toISOString()});
    return {status:"reconcile_required"};
   }
   need(exact(outcome,["status","path","commit_sha","manifest_blob_sha"])&&outcome.status==="published"&&outcome.path===r.manifest_path&&hex(outcome.commit_sha,40)&&hex(outcome.manifest_blob_sha,40),"owner_relay_control_publication");
   if(r.state==="published"){need(sealedPolicyDigest(r.outcome)===sealedPolicyDigest(outcome));return {status:"already_published"};}
   need(r.state==="reserved"||r.state==="ambiguous");
   this.replace("reservation:"+logical_key,{...r,state:"published",outcome,ended_at:new Date(now).toISOString()});
   return {status:"published"};
  });
 }
 // Separate host-controlled exact artifact operation. The already-published
 // report is a prerequisite, never itself a grant for binary files.
 artifactAuthorization(lease_id,now){
   const active=this.active(now),lease=this.leaseActive(lease_id,now,active.enrollment_sha256);
   const options={hostEnrollmentRaw:this.hostEnrollmentRaw,policyRaw:this.policyRaw,hostArtifactRaw:this.hostArtifactRaw,now};
   const reportKey=ownerArtifactReportLogicalKey(options),reportRecord=this.get("reservation:"+reportKey);
   if(!reportRecord||reportRecord.state!=="published")return null;
   return prepareOwnerEnrolledArtifact({...options,hostCustodyLease:lease,reportRecord});
 }
 prepareArtifact(lease_id){
  return this.tx(()=>{
   const now=readClock(this.clock),a=this.artifactAuthorization(lease_id,now);
   if(a===null)return {status:"awaiting_report"};
   const key="artifact:"+a.claim.logical_key,prior=this.get(key);
   if(prior)return {status:prior.state==="published"?"already_published":"reconcile_required",logical_key:a.claim.logical_key};
   need(this.count("artifact")<MAX_ARTIFACT_RESERVATIONS,"owner_artifact_reservation_limit");
   const reservation_id=randomId(),claim_sha256=a.claim_sha256,reserved_at=new Date(now).toISOString();
   this.insert(key,"artifact",{state:"reserved",claim:a.claim,reservation_id,claim_sha256,reserved_at,manifest_path:a.receiver.root+"/manifest.json",artifact_bytes:a.artifact.expected_bytes,artifact_sha256:a.artifact.expected_sha256});
   return {status:"reserved",logical_key:a.claim.logical_key,claim_sha256,reservation_id,authorization:a};
  });
 }
 artifactReservation(logical_key,reservation_id,claim_sha256){
   need(hex(logical_key,64)&&hex(reservation_id,64)&&hex(claim_sha256,64));
   const row=this.get("artifact:"+logical_key);
   need(row?.claim?.logical_key===logical_key&&row.claim.kind==="owner_enrolled_artifact_reservation"&&row.reservation_id===reservation_id&&row.claim_sha256===claim_sha256&&sealedPolicyDigest(row.claim)===claim_sha256,"owner_artifact_reservation");
   return row;
 }
 assertArtifactReservation(logical_key,reservation_id,claim_sha256){
  return this.tx(()=>{
   const now=readClock(this.clock),r=this.artifactReservation(logical_key,reservation_id,claim_sha256);
   need(r.state==="reserved","owner_artifact_reservation_inactive");
   const a=this.artifactAuthorization(r.claim.lease_id,now);
   need(a&&a.claim.logical_key===logical_key&&a.claim_sha256===claim_sha256&&a.receiver.root+"/manifest.json"===r.manifest_path&&a.artifact.expected_bytes===r.artifact_bytes&&a.artifact.expected_sha256===r.artifact_sha256,"owner_artifact_reservation_inactive");
   return {status:"authorized",logical_key,reservation_id,claim_sha256};
  });
 }
 recordArtifactOutcome(logical_key,reservation_id,claim_sha256,outcome){
  return this.tx(()=>{
   const now=readClock(this.clock),r=this.artifactReservation(logical_key,reservation_id,claim_sha256),key="artifact:"+logical_key;
   if(exact(outcome,["status"])&&outcome.status==="ambiguous"){
    need(r.state==="reserved"||r.state==="ambiguous");
    if(r.state==="reserved")this.replace(key,{...r,state:"ambiguous",ended_at:new Date(now).toISOString()});
    return {status:"reconcile_required"};
   }
   need(exact(outcome,["status","path","commit_sha","manifest_blob_sha","artifact_bytes","artifact_sha256"])&&outcome.status==="published"&&outcome.path===r.manifest_path&&hex(outcome.commit_sha,40)&&hex(outcome.manifest_blob_sha,40)&&outcome.artifact_bytes===r.artifact_bytes&&outcome.artifact_sha256===r.artifact_sha256,"owner_artifact_publication");
   if(r.state==="published"){need(sealedPolicyDigest(r.outcome)===sealedPolicyDigest(outcome));return {status:"already_published"};}
   need(r.state==="reserved"||r.state==="ambiguous");
   this.replace(key,{...r,state:"published",outcome,ended_at:new Date(now).toISOString()});
   return {status:"published"};
  });
 }
}
export function openOwnerRelayControlStore({state,namespace,hostEnrollmentRaw,policyRaw,hostArtifactRaw,clock}){
 const name=ownerRelayControlName(hostEnrollmentRaw);
 // Verify against the actual namespace's opaque calculated ID, not a supplied
 // name or a request parameter. A normal project actor never qualifies.
 need(namespace&&typeof namespace.idFromName==="function"&&state?.id&&state.id.toString()===namespace.idFromName(name).toString(),"owner_relay_control_actor");
 return new OwnerRelayControlStore({storage:state.storage,name,hostEnrollmentRaw,policyRaw,hostArtifactRaw,clock});
}

// Narrow internal host-only RPC; explicitly NOT exposed by the Worker fetch
// route. Raw enrollment/policy/lease/claim/clock never originate in request.
const ops=new Set(["/status","/install","/revoke","/challenge","/prove","/lookup","/prepare","/check","/outcome","/artifact-prepare","/artifact-check","/artifact-outcome"]);
export async function dispatchOwnerRelayControl(request,options){
 const u=new URL(request.url);
 if(u.origin!==OWNER_RELAY_CONTROL_ORIGIN||request.method!=="POST"||u.search||u.hash||!ops.has(u.pathname))return Response.json({error:"not_found"},{status:404});
 try{
  need(/^application\/json(?:;|$)/i.test(request.headers.get("content-type")??"")&&request.body);
  const len=request.headers.get("content-length");need(len===null||(/^\d+$/.test(len)&&Number(len)<=MAX_BODY));
  const reader=request.body.getReader(),chunks=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BODY){await reader.cancel();throw Error("owner_relay_control_limit");}chunks.push(value);}}finally{reader.releaseLock();}
  const raw=new Uint8Array(total);let at=0;for(const chunk of chunks){raw.set(chunk,at);at+=chunk.byteLength;}
  const b=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)),s=openOwnerRelayControlStore(options);
  let result;
  switch(u.pathname){
   case "/status":need(exact(b,[]));result=s.status();break;
   case "/install":need(exact(b,["expected_previous"]));result=s.install(b.expected_previous);break;
   case "/revoke":need(exact(b,["expected_current"]));result=s.revoke(b.expected_current);break;
   case "/challenge":need(exact(b,[]));result=await s.issueChallenge();break;
   case "/prove":need(exact(b,["challenge_id","response_sha256"]));result=await s.prove(b.challenge_id,b.response_sha256);break;
   case "/lookup":need(exact(b,["selection"]));result=s.lookup(b.selection);break;
   case "/prepare":need(exact(b,["lease_id","selection","receipt"]));result=await s.prepare(b.lease_id,JSON.stringify(b.selection),JSON.stringify(b.receipt));break;
   case "/check":need(exact(b,["logical_key","reservation_id","claim_sha256"]));result=s.assertReservation(b.logical_key,b.reservation_id,b.claim_sha256);break;
   case "/outcome":need(exact(b,["logical_key","reservation_id","claim_sha256","outcome"]));result=s.recordOutcome(b.logical_key,b.reservation_id,b.claim_sha256,b.outcome);break;
    case "/artifact-prepare":need(exact(b,["lease_id"]));result=s.prepareArtifact(b.lease_id);break;
    case "/artifact-check":need(exact(b,["logical_key","reservation_id","claim_sha256"]));result=s.assertArtifactReservation(b.logical_key,b.reservation_id,b.claim_sha256);break;
    case "/artifact-outcome":need(exact(b,["logical_key","reservation_id","claim_sha256","outcome"]));result=s.recordArtifactOutcome(b.logical_key,b.reservation_id,b.claim_sha256,b.outcome);break;
   default:return Response.json({error:"not_found"},{status:404});
  }
  return Response.json(result,{headers:{"cache-control":"no-store"}});
 }catch{return Response.json({error:"owner_relay_control_rejected"},{status:409,headers:{"cache-control":"no-store"}});}
}

// Trusted scheduler-side adapter to this exact private actor. Never accepts a
// caller-selected namespace/name/origin/path. No public Worker route uses it.
async function boundedControlResponse(response){
 need(response.ok&&response.body&&/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??""),"owner_relay_control_response");
 const reader=response.body.getReader(),chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BODY){await reader.cancel();throw Error("owner_relay_control_limit");}chunks.push(value);}}finally{reader.releaseLock();}
 const raw=new Uint8Array(total);let at=0;for(const c of chunks){raw.set(c,at);at+=c.byteLength;}return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw));
}
export function createOwnerRelayControlClient({namespace,hostEnrollmentRaw}){
 const name=ownerRelayControlName(hostEnrollmentRaw);
 need(namespace&&typeof namespace.idFromName==="function"&&typeof namespace.get==="function","owner_relay_control_actor");
 const stub=namespace.get(namespace.idFromName(name));
 const call=async(path,body)=>boundedControlResponse(await stub.fetch(OWNER_RELAY_CONTROL_ORIGIN+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}));
 return Object.freeze({
  status:()=>call("/status",{}),install:expected_previous=>call("/install",{expected_previous}),
  revoke:expected_current=>call("/revoke",{expected_current}),issueChallenge:()=>call("/challenge",{}),
  prove:(challenge_id,response_sha256)=>call("/prove",{challenge_id,response_sha256}),
  lookup:selection=>call("/lookup",{selection}),
  prepare:(lease_id,selection,receipt)=>call("/prepare",{lease_id,selection,receipt}),
  assertReservation:(logical_key,reservation_id,claim_sha256)=>call("/check",{logical_key,reservation_id,claim_sha256}),
  recordOutcome:(logical_key,reservation_id,claim_sha256,outcome)=>call("/outcome",{logical_key,reservation_id,claim_sha256,outcome}),
   prepareArtifact:lease_id=>call("/artifact-prepare",{lease_id}),
   assertArtifactReservation:(logical_key,reservation_id,claim_sha256)=>call("/artifact-check",{logical_key,reservation_id,claim_sha256}),
   recordArtifactOutcome:(logical_key,reservation_id,claim_sha256,outcome)=>call("/artifact-outcome",{logical_key,reservation_id,claim_sha256,outcome})
 });
}
