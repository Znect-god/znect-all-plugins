// Owner-enrolled scheduler foundation. Only a trusted host may supply the
// existing relay publisher/provider adapter and the PRIVATE mailbox port.
// This file does not create a repository, implement mailbox writes, expose an
// HTTP endpoint, provision credentials or activate a cron. No public client
// or ordinary read-only GitHub connector can invoke this internal component.
import {Buffer} from "node:buffer";
import {parseOwnerRecipeEnrollment,sealedPolicyDigest} from "./sealed-relay.mjs";
import {parseRelayPolicy,ownerEnrollmentLogicalKey,runConfiguredRelay} from "./configured-relay.mjs";
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=(v,code="owner_enrollment_pass_rejected")=>{if(!v)throw Error(code);};
const hex=(x,n)=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/.test(x);
const challengeId=x=>typeof x==="string"&&/^enroll-[a-f0-9]{64}$/.test(x);
const iso=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x;
const receiptStatus=(x,status,digest)=>exact(x,["status","enrollment_sha256"])&&x.status===status&&x.enrollment_sha256===digest;
const publicChallengeFields=["schema_version","kind","challenge_id","enrollment_sha256","recipient_sha256","issued_at","expires_at"];
const checkChallenge=(c,opened,now)=>{
 const h=c?.header,e=opened.enrollment;
 need(exact(c,["header","wrapped"])&&exact(h,publicChallengeFields)&&h.schema_version===1&&h.kind==="owner_recipe_recipient_challenge"&&challengeId(h.challenge_id)&&h.enrollment_sha256===opened.enrollment_sha256&&h.recipient_sha256===e.recipient_sha256&&iso(h.issued_at)&&iso(h.expires_at)&&Date.parse(h.issued_at)<=now&&now<Date.parse(h.expires_at)&&Date.parse(h.expires_at)<=Date.parse(e.expires_at)&&Date.parse(h.expires_at)-Date.parse(h.issued_at)<=5*60*1000&&typeof c.wrapped==="string"&&c.wrapped.length===512);
 const b=Buffer.from(c.wrapped,"base64");need(b.length===384&&b.toString("base64")===c.wrapped);
 return h;
};
function checkedStatus(s,opened,now){
 need(exact(s,["status","enrollment_sha256","custody"])&&s.status==="active"&&s.enrollment_sha256===opened.enrollment_sha256);
 if(s.custody===null)return null;
 need(exact(s.custody,["lease_id","expires_at"])&&hex(s.custody.lease_id,64)&&iso(s.custody.expires_at)&&now<Date.parse(s.custody.expires_at)&&Date.parse(s.custody.expires_at)<=Date.parse(opened.enrollment.expires_at));
 return s.custody;
}
/** One bounded host pass.
 * mailbox is a deliberately unwired interface: private/nondefault authorized
 * destination, immutable idempotent publication of encrypted challenge only
 * with exact digest; independently scoped proof/selection reads; never raw
 * secrets, arbitrary destinations, provider records or caller policy. Actual
 * adapter must verify repository/privacy before commit, CAS, and bound total
 * requests, including mailbox operations. No actual mailbox implementation.
 *
 * control is the trusted internal actor client, not exposed to HTTP callers.
 * readProviderReceipt must get independently authenticated scoped records;
 * same provider budget spans pre-read and report collector. relay supplies
 * existing trusted provider/publisher options, no alternate grant or inbox.
 */
export async function runOwnerEnrollmentPass({hostEnrollmentRaw,policyRaw,expectedPrevious,clock,control,mailbox,readProviderReceipt,relay,deferAfterProof=false}){
 need(typeof clock==="function"&&control&&mailbox&&typeof readProviderReceipt==="function"&&relay&&typeof relay.providerRequests==="function"&&typeof relay.restrictProviderRequests==="function"&&typeof mailbox.githubRequestsUsed==="function"&&typeof mailbox.putChallenge==="function"&&typeof mailbox.readProof==="function"&&typeof mailbox.readSelection==="function"&&typeof relay.prepareLargeReport==="function"&&typeof relay.readFullReport==="function"&&typeof relay.readWholeLog==="function"&&typeof relay.githubToken==="string"&&relay.githubToken.length>0);
 const readClock=(prior=0)=>{const t=clock();need(Number.isSafeInteger(t)&&t>=prior&&t>=0);return t;};
 const start=readClock(),policy=parseRelayPolicy(policyRaw),opened=parseOwnerRecipeEnrollment(hostEnrollmentRaw,policy,start),digest=opened.enrollment_sha256,e=opened.enrollment;
 let lastProvider=0,lastGithub=0;
 const providerCount=()=>{const n=relay.providerRequests();need(Number.isSafeInteger(n)&&n>=lastProvider&&n<=40,"owner_enrollment_provider_budget");lastProvider=n;return n;};
 const githubCount=()=>{const n=mailbox.githubRequestsUsed();need(Number.isSafeInteger(n)&&n>=lastGithub&&n<=48,"owner_enrollment_github_budget");lastGithub=n;need(n+providerCount()<=48,"owner_enrollment_combined_budget");return n;};
 const checkTime=()=>{const now=readClock(start);parseOwnerRecipeEnrollment(hostEnrollmentRaw,policy,now);return now;};
 const beforeMailbox=()=>{checkTime();need(githubCount()+providerCount()<48,"owner_enrollment_combined_budget");};
 let state=await control.status();
 if(exact(state,["status"])&&state.status==="uninitialized"){
  if(expectedPrevious!==null)return {status:"owner_enrollment_setup_required"};
  const installed=await control.install(null);need(receiptStatus(installed,"installed",digest)||receiptStatus(installed,"already_installed",digest));
  state=await control.status();
 }else if(exact(state,["status","enrollment_sha256"])&&state.status==="generation_mismatch"){
  if(!hex(expectedPrevious,64)||state.enrollment_sha256!==expectedPrevious||expectedPrevious===digest)return {status:"owner_enrollment_setup_required"};
  const installed=await control.install(expectedPrevious);need(receiptStatus(installed,"installed",digest));
  state=await control.status();
 }else if(exact(state,["status","enrollment_sha256"])&&state.status==="inactive"){
  return {status:"owner_enrollment_inactive"};
 }
 let custody=checkedStatus(state,opened,checkTime());
 if(!custody){
  const c=await control.issueChallenge(),h=checkChallenge(c,opened,checkTime()),cHash=sealedPolicyDigest(c);
  beforeMailbox();
  const published=await mailbox.putChallenge({enrollment_sha256:digest,challenge:c,challenge_sha256:cHash});
  githubCount();need(exact(published,["status","challenge_id","challenge_sha256"])&&["stored","already_exists"].includes(published.status)&&published.challenge_id===h.challenge_id&&published.challenge_sha256===cHash,"owner_enrollment_challenge_unconfirmed");
  beforeMailbox();
  const proof=await mailbox.readProof({enrollment_sha256:digest,challenge_id:h.challenge_id,recipient_sha256:e.recipient_sha256});
  githubCount();checkChallenge(c,opened,checkTime());
  if(proof===null)return {status:"awaiting_recipient_proof"};
  need(exact(proof,["version","kind","enrollment_sha256","challenge_id","recipient_sha256","response_sha256"])&&proof.version===1&&proof.kind==="owner_recipe_recipient_proof"&&proof.enrollment_sha256===digest&&proof.challenge_id===h.challenge_id&&proof.recipient_sha256===e.recipient_sha256&&hex(proof.response_sha256,64),"owner_enrollment_proof_scope");
  const proved=await control.prove(h.challenge_id,proof.response_sha256);
  need(exact(proved,["status","lease_id","expires_at"])&&proved.status==="proved"&&hex(proved.lease_id,64)&&iso(proved.expires_at));
  custody=checkedStatus(await control.status(),opened,checkTime());
  need(custody?.lease_id===proved.lease_id&&custody.expires_at===proved.expires_at,"owner_enrollment_custody_unconfirmed");
  // Initial/renewal proof pass need not spend report-read quota under the
  // same tick. The durable custody pointer resumes on the next enrolled tick.
  if(deferAfterProof===true)return {status:"recipient_proved"};
 }
 const refreshCustody=async()=>{const current=checkedStatus(await control.status(),opened,checkTime());need(current?.lease_id===custody?.lease_id&&current?.expires_at===custody?.expires_at,"owner_enrollment_custody_unconfirmed");};
 await refreshCustody();
 beforeMailbox();
 const offered=await mailbox.readSelection({enrollment_sha256:digest,bindings:e.bindings.map(b=>({...b}))});
 githubCount();checkTime();
 if(offered===null)return {status:"awaiting_selection"};
 need(exact(offered,["version","kind","enrollment_sha256","route_id","recipe_sha","run_id"])&&offered.version===1&&offered.kind==="owner_recipe_report_selection"&&offered.enrollment_sha256===digest,"owner_enrollment_selection_scope");
 const selection={route_id:offered.route_id,recipe_sha:offered.recipe_sha,run_id:offered.run_id},logical_key=ownerEnrollmentLogicalKey(e,selection);
 const lookup=await control.lookup(selection);need(exact(lookup,["status","logical_key"])&&lookup.logical_key===logical_key&&["new","already_published","reconcile_required"].includes(lookup.status));
 if(lookup.status!=="new")return {status:lookup.status};
 await refreshCustody();
 const maxForReceipt=Math.min(40,48-githubCount());
 need(providerCount()<maxForReceipt,"owner_enrollment_provider_budget");
 const cap=await relay.restrictProviderRequests(maxForReceipt);need(exact(cap,["max_provider_requests"])&&cap.max_provider_requests===maxForReceipt&&providerCount()<maxForReceipt,"owner_enrollment_provider_budget");
 // Provider receipt never comes from the control mailbox. The typed exact
 // session preparation in the actor independently validates scope/revision,
 // terminal status and generation/custody before atomic reservation.
 const providerRoute=policy.routes.find(r=>r.id===selection.route_id);
 const receipt=await readProviderReceipt(selection,providerRoute);providerCount();githubCount();checkTime();
 const reservation=await control.prepare(custody.lease_id,selection,receipt);
 if(exact(reservation,["status","logical_key"])&&reservation.logical_key===logical_key&&["already_published","reconcile_required"].includes(reservation.status))return {status:reservation.status};
 need(exact(reservation,["status","logical_key","grant","request","claim","reservation_id","claim_sha256"])&&reservation.status==="reserved"&&reservation.logical_key===logical_key&&hex(reservation.reservation_id,64)&&hex(reservation.claim_sha256,64)&&reservation.claim?.enrollment_sha256===digest&&reservation.claim?.lease_id===custody.lease_id&&reservation.request?.run_id===selection.run_id&&reservation.request?.route_id===selection.route_id&&reservation.request?.recipe_sha===selection.recipe_sha,"owner_enrollment_reservation_scope");
 const key=reservation.logical_key,id=reservation.reservation_id,claim=reservation.claim_sha256;
 // Do not leak scope, key, proof or provider outputs in the returned status.
 // A failed/ambiguous producer never automatically retries: retain the
 // reservation and mark ambiguity even when an in-flight write may have run.
 const ambiguity=async()=>{try{const a=await control.recordOutcome(key,id,claim,{status:"ambiguous"});need(a?.status==="reconcile_required");}catch{/* existing reserved state already denies retry */}return {status:"reconcile_required"};};
 try{
  const priorGithub=githubCount();
  const result=await runConfiguredRelay({
   enabled:true,policyRaw,now:checkTime(),githubToken:relay.githubToken,fetchImpl:relay.fetchImpl,onStage:relay.onStage,validateRoute:relay.validateRoute,readRuns:relay.readRuns,resolveRevision:relay.resolveRevision,readDiagnostic:relay.readDiagnostic,
   knownSecrets:relay.knownSecrets,readFullReport:relay.readFullReport,readWholeLog:relay.readWholeLog,prepareLargeReport:()=>{providerCount();relay.prepareLargeReport();providerCount();},providerRequests:providerCount,
   hostReservation:reservation,hostPriorGithubRequests:priorGithub,hostRestrictProviderRequests:maximum=>relay.restrictProviderRequests(maximum),assertHostReservation:(k,i,d)=>{need(k===key&&i===id&&d===claim);providerCount();return control.assertReservation(k,i,d);}
  });
  const expectedPath="ci-reports/v2/"+selection.route_id+"/"+reservation.request.request_id+".sealed-v2/manifest.json";
  if(result?.status!=="published"||result.path!==expectedPath||!hex(result.commit_sha,40)||!hex(result.manifest_blob_sha,40))return ambiguity();
  // Actual publishMultipart verified tree entries, created commit and ref
  // confirmation; no manifest-derived guess or caller-supplied receipt.
  const recorded=await control.recordOutcome(key,id,claim,{status:"published",path:result.path,commit_sha:result.commit_sha,manifest_blob_sha:result.manifest_blob_sha});
  need(recorded?.status==="published"||recorded?.status==="already_published");
  return {status:"published"};
 }catch{return ambiguity();}
}
