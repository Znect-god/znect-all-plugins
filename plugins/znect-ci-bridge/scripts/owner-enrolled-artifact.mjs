// Optional bounded encrypted binary delivery for one explicitly approved
// owner-enrolled artifact. Internal host/receiver foundation only: no Worker
// route, provider credential, public URL, implicit artifact grant or network
// capability is installed here. The production host must supply protected
// enrollment/custody/report rows, atomic artifact reservation, scoped provider
// and private repository adapters. Untrusted client input cannot be authority.
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {parseOwnerRecipeEnrollment,deriveOwnerRecipeEnrollmentSession,sealedPolicyDigest} from "./sealed-relay.mjs";
import {parseRelayPolicy,ownerEnrollmentLogicalKey} from "./configured-relay.mjs";

export const OWNER_ARTIFACT_PART_BYTES=1024*1024;
export const OWNER_ARTIFACT_MAX_BYTES=16*OWNER_ARTIFACT_PART_BYTES;
const MAX_INPUT_CHUNK=4*OWNER_ARTIFACT_PART_BYTES,MAX_CHUNKS=4096,MAX_OPERATION_MS=120000;
const MAX_GRANT_MS=15*60*1000,MAX_MANIFEST_BYTES=65536,MAX_EXTERNAL_REQUESTS=48;
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=(v,code="owner_enrolled_artifact_rejected")=>{if(!v)throw Error(code);};
const hex=(s,n)=>typeof s==="string"&&s.length===n&&/^[a-f0-9]+$/.test(s);
const uid=s=>typeof s==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(s);
const id=s=>typeof s==="string"&&/^[a-z0-9][a-z0-9-]{1,79}$/.test(s);
const iso=s=>typeof s==="string"&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString()===s;
const validTime=t=>Number.isSafeInteger(t)&&t>=0&&t<=8640000000000000;
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":object(x)?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
const enc=s=>Buffer.from(s,"utf8"),sha=b=>createHash("sha256").update(b).digest("hex"),gitSha=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const same=(a,b)=>canonical(a)===canonical(b);
const freeze=x=>{if(object(x)||Array.isArray(x)){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;};
const b64=(x,max)=>{need(typeof x==="string"&&x.length<=4*Math.ceil(max/3)&&/^[A-Za-z0-9+/]+={0,2}$/.test(x));const b=Buffer.from(x,"base64");need(b.length>0&&b.length<=max&&b.toString("base64")===x);return b;};
const filename=i=>"part-"+String(i).padStart(4,"0")+".bin";
const safeArtifactId=s=>typeof s==="string"&&s.length>0&&s.length<=1024&&!/[\\\u0000-\u001f\u007f]/.test(s)&&!s.includes("://");
// Match the existing binary path boundary; this path is an identity, not a URL.
const safePath=s=>typeof s==="string"&&s.length>0&&s.length<=512&&!s.split("/").some(p=>!p||p==="."||p==="..")&&!/[\\\u0000-\u001f\u007f]/.test(s)&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(s);
const artifactFields=["artifact_id","artifact_path","execution","expected_bytes","expected_sha256"];
const validArtifact=a=>exact(a,artifactFields)&&safeArtifactId(a.artifact_id)&&safePath(a.artifact_path)&&(a.execution===null||Number.isSafeInteger(a.execution)&&a.execution>=0&&a.execution<=10000)&&Number.isSafeInteger(a.expected_bytes)&&a.expected_bytes>0&&a.expected_bytes<=OWNER_ARTIFACT_MAX_BYTES&&hex(a.expected_sha256,64);
const coord=a=>sealedPolicyDigest([a.artifact_id,a.artifact_path,a.execution]);
const reportClaimFields=["schema_version","kind","logical_key","enrollment_sha256","lease_id","policy_sha256","request_id","request_sha256","grant_sha256","expires_at"];
const grantFields=["schema_version","kind","enrollment_sha256","policy_sha256","recipient_sha256","bridge_origin","destination_repository","destination_branch","destination_repository_id","route_id","recipe_sha","run_id","workflow_id","job_id",...artifactFields,"report_request_id","report_commit_sha","report_manifest_blob_sha","not_before","expires_at"];
const headerFields=["schema_version","kind","algorithm","artifact_logical_key","artifact_grant_sha256","enrollment_sha256","policy_sha256","report_logical_key","report_request_id","report_commit_sha","report_manifest_blob_sha","route_id","recipe_sha","source_sha","project_id","connection_id","run_id","workflow_id","job_id","artifact_coordinate_sha256","recipient_sha256","destination_repository","destination_branch","destination_repository_id","bridge_origin","expires_at"];
const rootFor=h=>"ci-reports/v2/"+h.route_id+"/"+h.report_request_id+".sealed-artifact-v1-"+h.artifact_logical_key;
const publicationFields=["status","path","commit_sha","manifest_blob_sha","artifact_bytes","artifact_sha256"];
const AUTH=new WeakSet();

// hostArtifactRaw is a separate operator-approved finite descriptor, not the
// existing log grant or a private mailbox selection. expected_sha256 MUST come
// from independently authorized bytes/attestation; absence fails closed.
function artifactScope({hostEnrollmentRaw,policyRaw,hostArtifactRaw,now}){
 need(validTime(now)&&typeof hostArtifactRaw==="string"&&Buffer.byteLength(hostArtifactRaw)<=8192,"owner_artifact_scope");
 const e=JSON.parse(hostArtifactRaw),policy=parseRelayPolicy(policyRaw),opened=parseOwnerRecipeEnrollment(hostEnrollmentRaw,policy,now),enrollment=opened.enrollment;
 need(exact(e,grantFields)&&e.schema_version===1&&e.kind==="owner_enrolled_artifact"&&e.enrollment_sha256===opened.enrollment_sha256&&e.policy_sha256===enrollment.policy_sha256&&e.recipient_sha256===enrollment.recipient_sha256&&e.bridge_origin===enrollment.bridge_origin&&e.destination_repository===enrollment.destination_repository&&e.destination_branch===enrollment.destination_branch&&!["main","master"].includes(e.destination_branch)&&Number.isSafeInteger(e.destination_repository_id)&&e.destination_repository_id>0,"owner_artifact_scope");
 need(id(e.route_id)&&hex(e.recipe_sha,40)&&uid(e.run_id)&&uid(e.workflow_id)&&uid(e.job_id)&&id(e.report_request_id)&&hex(e.report_commit_sha,40)&&hex(e.report_manifest_blob_sha,40)&&iso(e.not_before)&&iso(e.expires_at),"owner_artifact_scope");
 const start=Date.parse(e.not_before),end=Date.parse(e.expires_at);
 need(start>=Date.parse(enrollment.not_before)&&now>=start&&now<end&&end-start<=MAX_GRANT_MS&&end<=Date.parse(enrollment.expires_at),"owner_artifact_expired");
 const artifact=Object.fromEntries(artifactFields.map(k=>[k,e[k]]));need(validArtifact(artifact),"owner_artifact_identity");
 const selection={route_id:e.route_id,recipe_sha:e.recipe_sha,run_id:e.run_id},reportLogical=ownerEnrollmentLogicalKey(enrollment,selection);
 const route=policy.routes.find(r=>r.id===e.route_id),pins=route?.recipe_bindings?.filter(p=>p.recipe_sha===e.recipe_sha),destination=route?.destination_id===undefined?policy.destination:policy.report_destinations?.find(d=>d.id===route.destination_id);
 need(route?.mode==="strict"&&route.branch_prefixes.length===0&&route.branches?.length===1&&pins?.length===1&&destination?.repository===e.destination_repository&&destination.branch===e.destination_branch,"owner_artifact_scope");
 const pin=pins[0],reportPath="ci-reports/v2/"+e.route_id+"/"+e.report_request_id+".sealed-v2/manifest.json";
 return {e,policy,opened,enrollment,artifact,selection,reportLogical,route,pin,reportPath,end};
}
export function ownerArtifactReportLogicalKey(options){return artifactScope(options).reportLogical;}
function buildArtifactAuthorization(s,leaseId){
 const {e,opened,enrollment,artifact,selection,reportLogical,route,pin,reportPath}=s;
 need(hex(leaseId,64),"owner_artifact_scope");
 // Same stable report/recipient/artifact coordinates cannot be republished by
 // changing a claimed digest, size, grant expiry or custody lease.
 const logical=sealedPolicyDigest(["owner-enrolled-artifact-v1",reportLogical,e.artifact_id,e.artifact_path,e.execution]),grantDigest=sealedPolicyDigest(e);
 const claim={schema_version:1,kind:"owner_enrolled_artifact_reservation",logical_key:logical,report_logical_key:reportLogical,enrollment_sha256:opened.enrollment_sha256,lease_id:leaseId,policy_sha256:enrollment.policy_sha256,artifact_grant_sha256:grantDigest,report_request_id:e.report_request_id,report_commit_sha:e.report_commit_sha,report_manifest_blob_sha:e.report_manifest_blob_sha,expires_at:e.expires_at};
 const header={schema_version:1,kind:"cibridge_sealed_artifact_v1",algorithm:"RSA-OAEP-3072+AES-256-GCM",artifact_logical_key:logical,artifact_grant_sha256:grantDigest,enrollment_sha256:opened.enrollment_sha256,policy_sha256:enrollment.policy_sha256,report_logical_key:reportLogical,report_request_id:e.report_request_id,report_commit_sha:e.report_commit_sha,report_manifest_blob_sha:e.report_manifest_blob_sha,route_id:e.route_id,recipe_sha:e.recipe_sha,source_sha:pin.source_sha,project_id:route.project_id,connection_id:route.connection_id,run_id:e.run_id,workflow_id:e.workflow_id,job_id:e.job_id,artifact_coordinate_sha256:coord(artifact),recipient_sha256:enrollment.recipient_sha256,destination_repository:e.destination_repository,destination_branch:e.destination_branch,destination_repository_id:e.destination_repository_id,bridge_origin:e.bridge_origin,expires_at:e.expires_at};
 const result=freeze({claim,claim_sha256:sealedPolicyDigest(claim),artifact,selection:{...selection,source_sha:pin.source_sha,project_id:route.project_id,connection_id:route.connection_id,workflow_id:e.workflow_id,job_id:e.job_id,artifact_id:e.artifact_id,artifact_path:e.artifact_path,execution:e.execution,expected_bytes:e.expected_bytes,expected_sha256:e.expected_sha256},recipient_spki:enrollment.recipient_spki,not_before:e.not_before,report_path:reportPath,receiver:{root:rootFor(header),header,artifact}});
 AUTH.add(result);return result;

}
export function prepareOwnerEnrolledArtifact({hostEnrollmentRaw,policyRaw,hostCustodyLease,hostArtifactRaw,reportRecord,now}){
 const s=artifactScope({hostEnrollmentRaw,policyRaw,hostArtifactRaw,now}),{e,policy,opened,enrollment,reportLogical,reportPath,end}=s;
 const scope=deriveOwnerRecipeEnrollmentSession({hostEnrollmentRaw,policy,hostCustodyLease,now});
 need(end<=Date.parse(scope.grant.expires_at),"owner_artifact_expired");
 const r=reportRecord,c=r?.claim,o=r?.outcome;
 need(r?.state==="published"&&exact(c,reportClaimFields)&&c.schema_version===1&&c.kind==="owner_enrolled_report_reservation"&&c.logical_key===reportLogical&&c.enrollment_sha256===opened.enrollment_sha256&&c.policy_sha256===enrollment.policy_sha256&&c.request_id===e.report_request_id&&hex(c.lease_id,64)&&hex(c.request_sha256,64)&&hex(c.grant_sha256,64)&&iso(c.expires_at)&&r.claim_sha256===sealedPolicyDigest(c)&&hex(r.reservation_id,64)&&r.manifest_path===reportPath&&iso(r.reserved_at)&&iso(r.ended_at)&&Date.parse(r.reserved_at)<=Date.parse(r.ended_at)&&Date.parse(r.ended_at)<=now,"owner_artifact_report_witness");
 need(exact(o,["status","path","commit_sha","manifest_blob_sha"])&&o.status==="published"&&o.path===reportPath&&o.commit_sha===e.report_commit_sha&&o.manifest_blob_sha===e.report_manifest_blob_sha,"owner_artifact_report_witness");

 return buildArtifactAuthorization(s,scope.lease_id);
}
// The scheduler does not receive raw leases, policy values or private proof
// material from the actor. Rebuild every serializable scope field from the
// trusted local host settings, compare the actor's precise authorization
// snapshot and actual status custody pointer, then require a fresh exact
// atomic reservation recheck before any external operation.
export function rehydrateOwnerEnrolledArtifact({authorization,hostEnrollmentRaw,policyRaw,hostArtifactRaw,hostCustody,now}){
 const s=artifactScope({hostEnrollmentRaw,policyRaw,hostArtifactRaw,now});
 need(exact(hostCustody,["lease_id","expires_at"])&&hex(hostCustody.lease_id,64)&&iso(hostCustody.expires_at)&&now<Date.parse(hostCustody.expires_at)&&s.end<=Date.parse(hostCustody.expires_at),"owner_artifact_custody");
 const expected=buildArtifactAuthorization(s,hostCustody.lease_id);
 need(same(authorization,expected),"owner_artifact_authorization_snapshot");return expected;
}

// Both the receipt and every recheck come from a trusted separate atomic
// artifact reservation, not the report's consumed reservation or a caller's
// "approved" boolean. Must remain host-only when eventually wired.
function gateFor({authorization:a,reservation:r,clock,assertReservation,maxEnd}){
 need(AUTH.has(a)&&typeof clock==="function"&&typeof assertReservation==="function"&&exact(r,["status","logical_key","claim_sha256","reservation_id"])&&r.status==="reserved"&&r.logical_key===a.claim.logical_key&&r.claim_sha256===a.claim_sha256&&hex(r.reservation_id,64),"owner_artifact_reservation");
 const key=freeze({logical_key:r.logical_key,claim_sha256:r.claim_sha256,reservation_id:r.reservation_id}),first=clock();
 need(validTime(first)&&first>=Date.parse(a.not_before)&&first<Date.parse(a.claim.expires_at),"owner_artifact_expired");
 const end=Math.min(Date.parse(a.claim.expires_at),first+MAX_OPERATION_MS,maxEnd===undefined?Infinity:maxEnd);
 need(Number.isFinite(end)&&end>first,"owner_artifact_expired");
 const signal=AbortSignal.timeout(Math.max(1,end-first));let last=first;
 const time=()=>{const t=clock();need(validTime(t)&&t>=last&&t<end&&!signal.aborted,"owner_artifact_expired");last=t;return t;};
 const check=async()=>{time();const v=await abortable(assertReservation(key),signal);time();need(exact(v,["status","logical_key","claim_sha256","reservation_id"])&&v.status==="authorized"&&v.logical_key===key.logical_key&&v.claim_sha256===key.claim_sha256&&v.reservation_id===key.reservation_id,"owner_artifact_reservation_inactive");};
 return {time,check,signal,end};
}
function abortable(p,signal){
 if(signal.aborted)return Promise.reject(Error("owner_artifact_expired"));
 return new Promise((resolve,reject)=>{const end=()=>reject(Error("owner_artifact_expired"));signal.addEventListener("abort",end,{once:true});Promise.resolve(p).then(resolve,reject).finally(()=>signal.removeEventListener("abort",end));});
}
const ivFor=(prefix,i)=>{const b=Buffer.alloc(12);prefix.copy(b,0);b.writeUInt32BE(i,8);return b;};
const aad=(h,i,n)=>enc(canonical([h,i,n]));
const rsaOK=(key,kind)=>key?.type===kind&&key.algorithm?.name==="RSA-OAEP"&&key.algorithm?.hash?.name==="SHA-256"&&key.algorithm.modulusLength===3072&&Buffer.from(key.algorithm.publicExponent).equals(Buffer.from([1,0,1]));
const envelopeFields=["header","wrapped_key","nonce_prefix","manifest","manifest_sha256"];
const entryFields=["index","name","plain_bytes","cipher_bytes","cipher_sha256","blob_sha"];

// The trusted provider adapter must independently verify a terminal run and
// workflow/job membership, strict recipe revision, complete fresh artifact
// inventory, unique exact ID/path/execution and current Content-Length. It
// returns only bounded identity/stream, never a provider URL or credential.
export async function sealOwnerEnrolledArtifact(options){
 const a=options.authorization,g=gateFor(options),{openArtifact,putPart}=options;
 need(typeof openArtifact==="function"&&typeof putPart==="function","owner_artifact_adapter");
 const h=a.receiver.header,artifact=a.artifact,prefix=Buffer.from(crypto.getRandomValues(new Uint8Array(8)));
 const rsa=await crypto.subtle.importKey("spki",b64(a.recipient_spki,1024),{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);
 need(rsaOK(rsa,"public"),"owner_artifact_recipient");
 const raw=crypto.getRandomValues(new Uint8Array(32));let key,wrapped;
 try{key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]);wrapped=Buffer.from(await crypto.subtle.encrypt({name:"RSA-OAEP",label:enc(canonical(h))},rsa,raw));}finally{raw.fill(0);}
 await g.check();const input=await abortable(openArtifact(a.selection,g.signal),g.signal);g.time();
 const inputFields=["artifact_id","artifact_path","execution","size","project_id","connection_id","run_id","workflow_id","job_id","body"];
 const matches=exact(input,inputFields)&&input.artifact_id===artifact.artifact_id&&input.artifact_path===artifact.artifact_path&&input.execution===artifact.execution&&input.size===artifact.expected_bytes&&input.project_id===h.project_id&&input.connection_id===h.connection_id&&input.run_id===h.run_id&&input.workflow_id===h.workflow_id&&input.job_id===h.job_id&&typeof input.body?.getReader==="function";
 if(!matches){try{void input?.body?.cancel?.().catch(()=>{});}catch{}throw Error("owner_artifact_provider_identity");}
 const reader=input.body.getReader(),entries=[],hasher=createHash("sha256");let buffer=Buffer.alloc(OWNER_ARTIFACT_PART_BYTES),offset=0,total=0,chunks=0,finished=false;
 const piece=async plain=>{
  await g.check();const i=entries.length;need(i<Math.ceil(artifact.expected_bytes/OWNER_ARTIFACT_PART_BYTES)&&plain.length>0,"owner_artifact_size");
  const cipher=Buffer.from(await crypto.subtle.encrypt({name:"AES-GCM",iv:ivFor(prefix,i),additionalData:aad(h,i,plain.length),tagLength:128},key,plain));
  const entry={index:i,name:filename(i),plain_bytes:plain.length,cipher_bytes:cipher.length,cipher_sha256:sha(cipher),blob_sha:gitSha(cipher)};
  await g.check();await abortable(putPart(freeze(entry),cipher,g.signal),g.signal);await g.check();entries.push(entry);
 };
 try{
  for(;;){g.time();const {done,value}=await abortable(reader.read(),g.signal);g.time();if(done){finished=true;break;}
   need(value instanceof Uint8Array&&value.byteLength>0&&value.byteLength<=MAX_INPUT_CHUNK&&++chunks<=MAX_CHUNKS&&value.byteLength<=artifact.expected_bytes-total,"owner_artifact_size");
   total+=value.byteLength;hasher.update(value);let from=0;
   while(from<value.byteLength){const n=Math.min(value.byteLength-from,buffer.length-offset);buffer.set(value.subarray(from,from+n),offset);from+=n;offset+=n;
    if(offset===buffer.length){await piece(buffer);buffer.fill(0);offset=0;}
   }
  }
  need(total===artifact.expected_bytes&&hasher.digest("hex")===artifact.expected_sha256,"owner_artifact_digest");
  if(offset)await piece(buffer.subarray(0,offset));
  need(entries.length===Math.ceil(total/OWNER_ARTIFACT_PART_BYTES),"owner_artifact_size");await g.check();
  const plain=enc(JSON.stringify({schema_version:1,kind:"cibridge_artifact_manifest_v1",artifact,parts:entries}));
  need(plain.length<MAX_MANIFEST_BYTES-16,"owner_artifact_manifest");
  let manifest;try{manifest=Buffer.from(await crypto.subtle.encrypt({name:"AES-GCM",iv:ivFor(prefix,0xffffffff),additionalData:aad(h,0xffffffff,plain.length),tagLength:128},key,plain));}finally{plain.fill(0);}
  await g.check();return freeze({header:h,wrapped_key:wrapped.toString("base64"),nonce_prefix:prefix.toString("base64"),manifest:manifest.toString("base64"),manifest_sha256:sha(manifest)});
 }finally{buffer.fill(0);if(!finished){try{void reader.cancel().catch(()=>{});}catch{}}try{reader.releaseLock();}catch{}}
}

function validExpected(expected){
 const h=expected?.header,a=expected?.artifact;
 need(exact(expected,["root","header","artifact"])&&exact(h,headerFields)&&h.schema_version===1&&h.kind==="cibridge_sealed_artifact_v1"&&h.algorithm==="RSA-OAEP-3072+AES-256-GCM"&&["artifact_logical_key","artifact_grant_sha256","enrollment_sha256","policy_sha256","report_logical_key","artifact_coordinate_sha256","recipient_sha256"].every(k=>hex(h[k],64))&&["report_commit_sha","report_manifest_blob_sha","recipe_sha","source_sha"].every(k=>hex(h[k],40))&&id(h.route_id)&&id(h.report_request_id)&&id(h.project_id)&&id(h.connection_id)&&uid(h.run_id)&&uid(h.workflow_id)&&uid(h.job_id)&&validArtifact(a)&&h.artifact_coordinate_sha256===coord(a)&&iso(h.expires_at)&&typeof h.destination_repository==="string"&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(h.destination_repository)&&h.destination_repository.split("/").every(x=>![".",".."].includes(x))&&typeof h.destination_branch==="string"&&h.destination_branch.length<=255&&h.destination_branch.split("/").every(x=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x)&&!x.includes("..")&&!x.endsWith(".lock"))&&!["main","master"].includes(h.destination_branch)&&Number.isSafeInteger(h.destination_repository_id)&&h.destination_repository_id>0&&typeof h.bridge_origin==="string"&&new URL(h.bridge_origin).protocol==="https:"&&new URL(h.bridge_origin).origin===h.bridge_origin&&expected.root===rootFor(h),"owner_artifact_expected_identity");
 return {h,a};
}
function asBuffer(x,max){need(x instanceof Uint8Array&&x.byteLength>0&&x.byteLength<=max,"owner_artifact_response_bound");return Buffer.from(x.buffer,x.byteOffset,x.byteLength);}

// Expected header/descriptor and publication witness must be independently
// supplied by the approved owner/immutable publisher, not copied from the
// downloaded manifest. The reader is bound to the exact private repository,
// immutable commit and blob. Authenticated plaintext is returned only after
// every part and the whole exact expected digest pass (one bounded buffer).
export async function openOwnerEnrolledArtifact({expected,publication,manifestBytes,privateKey,readPart}){
 const {h,a}=validExpected(expected);
 need(exact(publication,publicationFields)&&publication.status==="published"&&publication.path===expected.root+"/manifest.json"&&hex(publication.commit_sha,40)&&hex(publication.manifest_blob_sha,40)&&publication.artifact_bytes===a.expected_bytes&&publication.artifact_sha256===a.expected_sha256&&rsaOK(privateKey,"private")&&typeof readPart==="function","owner_artifact_publication");
 const bytes=asBuffer(manifestBytes,MAX_MANIFEST_BYTES*2);need(gitSha(bytes)===publication.manifest_blob_sha,"owner_artifact_manifest_blob");
 let envelope;try{envelope=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{throw Error("owner_artifact_manifest");}
 need(exact(envelope,envelopeFields)&&same(envelope.header,h)&&hex(envelope.manifest_sha256,64)&&b64(envelope.wrapped_key,384).length===384&&b64(envelope.nonce_prefix,8).length===8,"owner_artifact_manifest");
 const encrypted=b64(envelope.manifest,MAX_MANIFEST_BYTES),prefix=b64(envelope.nonce_prefix,8);
 need(encrypted.length>16&&sha(encrypted)===envelope.manifest_sha256,"owner_artifact_manifest");
 let raw,key,mtext,manifest;
 try{
  raw=new Uint8Array(await crypto.subtle.decrypt({name:"RSA-OAEP",label:enc(canonical(h))},privateKey,b64(envelope.wrapped_key,384)));need(raw.length===32,"owner_artifact_recipient");
  key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["decrypt"]);
  mtext=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:ivFor(prefix,0xffffffff),additionalData:aad(h,0xffffffff,encrypted.length-16),tagLength:128},key,encrypted));
  manifest=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(mtext));
 }catch{throw Error("owner_artifact_authentication");}finally{raw?.fill(0);mtext?.fill(0);}
 const count=Math.ceil(a.expected_bytes/OWNER_ARTIFACT_PART_BYTES);
 need(exact(manifest,["schema_version","kind","artifact","parts"])&&manifest.schema_version===1&&manifest.kind==="cibridge_artifact_manifest_v1"&&same(manifest.artifact,a)&&Array.isArray(manifest.parts)&&manifest.parts.length===count,"owner_artifact_manifest_identity");
 const result=Buffer.alloc(a.expected_bytes),hasher=createHash("sha256");let offset=0;
 try{
  for(let i=0;i<count;i++){
   const p=manifest.parts[i],n=Math.min(OWNER_ARTIFACT_PART_BYTES,a.expected_bytes-offset);
   need(exact(p,entryFields)&&p.index===i&&p.name===filename(i)&&p.plain_bytes===n&&p.cipher_bytes===n+16&&hex(p.cipher_sha256,64)&&hex(p.blob_sha,40),"owner_artifact_part_identity");
   const cipher=asBuffer(await readPart(freeze({repository:h.destination_repository,branch:h.destination_branch,commit_sha:publication.commit_sha,path:expected.root+"/"+p.name,blob_sha:p.blob_sha})),OWNER_ARTIFACT_PART_BYTES+16);
   need(cipher.length===p.cipher_bytes&&sha(cipher)===p.cipher_sha256&&gitSha(cipher)===p.blob_sha,"owner_artifact_cipher_digest");
   let plain;
   try{plain=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:ivFor(prefix,i),additionalData:aad(h,i,n),tagLength:128},key,cipher));need(plain.length===n,"owner_artifact_part_size");result.set(plain,offset);hasher.update(plain);offset+=n;}finally{plain?.fill(0);}
  }
  need(offset===a.expected_bytes&&hasher.digest("hex")===a.expected_sha256,"owner_artifact_digest");return result;
 }catch(error){result.fill(0);throw error;}
}

// Atomic private Git object publication. The host-provided call adapter must be
// fixed to the preapproved private repository and existing managed publisher,
// refuse redirects, keep a monotonic combined provider/Git count, and never
// accept URLs or credentials from the descriptor. This module emits only
// fixed canonical API paths and authenticated ciphertext. If anything fails,
// no successful receipt/ref retry; an in-flight ambiguous write must be
// reconciled by the durable host, not retried.
export async function publishOwnerEnrolledArtifact(options){
 const a=options.authorization,g=gateFor(options),{call,remainingRequests}=options;
 need(typeof call==="function"&&typeof remainingRequests==="function","owner_artifact_repository_adapter");
 const h=a.receiver.header,root=a.receiver.root,ref=h.destination_branch,refPath="/git/ref/heads/"+encodeURIComponent(ref),writeRef="/git/refs/heads/"+encodeURIComponent(ref);
 let prior=MAX_EXTERNAL_REQUESTS;
 const remaining=()=>{const n=remainingRequests();need(Number.isSafeInteger(n)&&n>=0&&n<=prior&&n<=MAX_EXTERNAL_REQUESTS,"owner_artifact_budget");prior=n;return n;};
 async function json(path,method="GET",body,status=200,cap=1048576){
  g.time();if(method!=="GET")await g.check();const before=remaining();need(before>0,"owner_artifact_budget");
  const r=await abortable(call(path,method,body,g.signal),g.signal);g.time();need(remaining()<before,"owner_artifact_budget");
  if(r?.status!==status){try{void r?.body?.cancel?.().catch(()=>{});}catch{}throw Error("owner_artifact_repository_response");}
  need(r.body&&typeof r.body.getReader==="function","owner_artifact_repository_response");
  const reader=r.body.getReader(),parts=[];let total=0,done=false;
  try{for(;;){g.time();const q=await abortable(reader.read(),g.signal);if(q.done){done=true;break;}need(q.value instanceof Uint8Array&&q.value.byteLength<=cap-total,"owner_artifact_repository_bound");total+=q.value.byteLength;parts.push(q.value);}return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(parts)));}finally{if(!done){try{void reader.cancel().catch(()=>{});}catch{}}try{reader.releaseLock();}catch{}}
 }
 const verifyPrivate=async()=>{await g.check();const r=await json("");need(r.id===h.destination_repository_id&&r.full_name===h.destination_repository&&r.private===true&&r.archived===false&&typeof r.default_branch==="string"&&r.default_branch!==ref,"owner_artifact_private_destination");await g.check();};
 const entriesOf=t=>{need(t.truncated===false&&Array.isArray(t.tree)&&t.tree.length<=5000&&hex(t.sha,40),"owner_artifact_tree");const m=new Map();for(const x of t.tree){need(typeof x.path==="string"&&x.path.length<=1024&&!/[\u0000-\u001f\u007f]/.test(x.path)&&!m.has(x.path)&&hex(x.sha,40)&&["tree","blob","commit"].includes(x.type),"owner_artifact_tree");m.set(x.path,{type:x.type,mode:x.mode,sha:x.sha});}return m;};
 await verifyPrivate();
 const branch=await json(refPath);need(branch.ref==="refs/heads/"+ref&&branch.object?.type==="commit"&&hex(branch.object.sha,40),"owner_artifact_ref");
 const base=branch.object.sha,commit=await json("/git/commits/"+base);need(commit.sha===base&&hex(commit.tree?.sha,40),"owner_artifact_ref");
 const original=await json("/git/commits/"+h.report_commit_sha);need(original.sha===h.report_commit_sha&&hex(original.tree?.sha,40),"owner_artifact_report_witness");
 const originalTree=await json("/git/trees/"+original.tree.sha+"?recursive=1"),originalRows=entriesOf(originalTree);
 need(originalTree.sha===original.tree.sha&&originalRows.get(a.report_path)?.type==="blob"&&originalRows.get(a.report_path)?.sha===h.report_manifest_blob_sha,"owner_artifact_report_witness");
 const tree=await json("/git/trees/"+commit.tree.sha+"?recursive=1"),before=entriesOf(tree);
 need(tree.sha===commit.tree.sha&&before.get(a.report_path)?.type==="blob"&&before.get(a.report_path)?.sha===h.report_manifest_blob_sha,"owner_artifact_report_witness");
 const ancestors=root.split("/").slice(0,-1).map((_,i)=>root.split("/").slice(0,i+1).join("/"));
 for(const p of ancestors)need(before.get(p)?.type==="tree"&&before.get(p)?.mode==="040000","owner_artifact_parent");
 for(const p of before.keys())need(p!==root&&!p.startsWith(root+"/"),"owner_artifact_exists");
 const count=Math.ceil(a.artifact.expected_bytes/OWNER_ARTIFACT_PART_BYTES);
 need(remaining()>=count+9,"owner_artifact_budget");await verifyPrivate();
 const added=[];
 const blob=async(path,b,expected=gitSha(b))=>{const r=await json("/git/blobs","POST",{encoding:"base64",content:b.toString("base64")},201,65536);need(r.sha===expected,"owner_artifact_blob");added.push({path,mode:"100644",type:"blob",sha:expected});};
 const envelope=await sealOwnerEnrolledArtifact({...options,maxEnd:g.end,putPart:(entry,b)=>blob(root+"/"+entry.name,b,entry.blob_sha)});
 await g.check();need(added.length===count&&remaining()>=7,"owner_artifact_budget");
 await blob(root+"/manifest.json",enc(JSON.stringify(envelope)+"\n"));
 const newTree=await json("/git/trees","POST",{base_tree:commit.tree.sha,tree:added},201);
 need(hex(newTree.sha,40)&&newTree.sha!==commit.tree.sha,"owner_artifact_tree");
 const actual=await json("/git/trees/"+newTree.sha+"?recursive=1"),after=entriesOf(actual);
 need(actual.sha===newTree.sha&&after.get(root)?.type==="tree"&&after.get(root)?.mode==="040000","owner_artifact_tree");
 const paths=new Set(added.map(e=>e.path));
 for(const [p,x] of before){const y=after.get(p);need(y&&y.type===x.type&&y.mode===x.mode&&(ancestors.includes(p)||y.sha===x.sha),"owner_artifact_tree_drift");}
 for(const x of added){const y=after.get(x.path);need(y?.type==="blob"&&y.mode==="100644"&&y.sha===x.sha,"owner_artifact_tree_drift");}
 for(const p of after.keys())need(before.has(p)||p===root||paths.has(p),"owner_artifact_tree_drift");
 const created=await json("/git/commits","POST",{message:"ci: store encrypted private artifact [skip ci]",tree:newTree.sha,parents:[base]},201,65536);
 need(hex(created.sha,40)&&created.tree?.sha===newTree.sha&&created.parents?.length===1&&created.parents[0].sha===base,"owner_artifact_commit");
 const lease=await json(refPath);need(lease.ref===branch.ref&&lease.object?.sha===base,"owner_artifact_ref_lease");
 await verifyPrivate();
 const updated=await json(writeRef,"PATCH",{sha:created.sha,force:false},200,65536);
 need(updated.ref===branch.ref&&updated.object?.sha===created.sha,"owner_artifact_publication_unconfirmed");
 const confirmed=await json(refPath);need(confirmed.ref===branch.ref&&confirmed.object?.sha===created.sha,"owner_artifact_publication_unconfirmed");
 const manifestBlob=added.find(e=>e.path===root+"/manifest.json")?.sha;
 need(hex(manifestBlob,40),"owner_artifact_publication_unconfirmed");
 return freeze({status:"published",path:root+"/manifest.json",commit_sha:created.sha,manifest_blob_sha:manifestBlob,artifact_bytes:a.artifact.expected_bytes,artifact_sha256:a.artifact.expected_sha256});
}

// Trusted scheduler adapter to the exact approved GitHub repository. The host
// supplies the already-existing private publisher token, never a request.
// Every generated route/body is bounded; only ciphertext blobs, checked tree,
// commit and non-force ref operations are permitted. Separate provider budget
// <=13 metadata requests, 4 separately reserved opaque stream GETs (one
// initial and at most three allowed redirects) and 31 worst-case Git calls
// fit the unchanged combined 48 outbound-request cap. The existing CircleCI
// stream path intentionally does not debit its diagnostic NetworkBudget for
// these GETs; reserve the full proven maximum without changing Web behaviour.
export const OWNER_ARTIFACT_PROVIDER_REQUESTS=13;
export const OWNER_ARTIFACT_STREAM_REQUEST_RESERVE=4;
export function createOwnerArtifactGitClient({authorization:a,githubToken,providerRequests,fetchImpl=fetch}){
 need(AUTH.has(a)&&typeof githubToken==="string"&&githubToken.length>0&&githubToken.length<=8192&&!/[\r\n]/.test(githubToken)&&typeof providerRequests==="function"&&typeof fetchImpl==="function","owner_artifact_repository_adapter");
 const h=a.receiver.header,root=a.receiver.root,branch=encodeURIComponent(h.destination_branch),base="https://api.github.com/repos/"+h.destination_repository;
 const ref="/git/ref/heads/"+branch,writeRef="/git/refs/heads/"+branch;
 let count=0,lastProvider=0;
 const provider=()=>{const n=providerRequests();need(Number.isSafeInteger(n)&&n>=lastProvider&&n<=OWNER_ARTIFACT_PROVIDER_REQUESTS,"owner_artifact_provider_budget");lastProvider=n;return n;};
 const remainingRequests=()=>{const n=MAX_EXTERNAL_REQUESTS-OWNER_ARTIFACT_STREAM_REQUEST_RESERVE-count-provider();need(n>=0,"owner_artifact_budget");return n;};
 const validTreeEntry=e=>exact(e,["path","mode","type","sha"])&&typeof e.path==="string"&&e.path.startsWith(root+"/")&&/^(part-00(?:0[0-9]|1[0-5])\.bin|manifest\.json)$/.test(e.path.slice(root.length+1))&&e.mode==="100644"&&e.type==="blob"&&hex(e.sha,40);
 const allowed=(path,method,body)=>{
  if(method==="GET")return body===undefined&&(path===""||path===ref||/^\/git\/commits\/[a-f0-9]{40}$/.test(path)||/^\/git\/trees\/[a-f0-9]{40}\?recursive=1$/.test(path));
  if(method==="POST"&&path==="/git/blobs")return exact(body,["encoding","content"])&&body.encoding==="base64"&&typeof body.content==="string"&&body.content.length<=4*Math.ceil((OWNER_ARTIFACT_PART_BYTES+16)/3)&&/^[A-Za-z0-9+/]+={0,2}$/.test(body.content);
  if(method==="POST"&&path==="/git/trees")return exact(body,["base_tree","tree"])&&hex(body.base_tree,40)&&Array.isArray(body.tree)&&body.tree.length>=2&&body.tree.length<=17&&new Set(body.tree.map(x=>x.path)).size===body.tree.length&&body.tree.every(validTreeEntry);
  if(method==="POST"&&path==="/git/commits")return exact(body,["message","tree","parents"])&&body.message==="ci: store encrypted private artifact [skip ci]"&&hex(body.tree,40)&&Array.isArray(body.parents)&&body.parents.length===1&&hex(body.parents[0],40);
  if(method==="PATCH"&&path===writeRef)return exact(body,["sha","force"])&&hex(body.sha,40)&&body.force===false;
  return false;
 };
 const call=async(path,method="GET",body,signal)=>{
  need(typeof path==="string"&&allowed(path,method,body)&&remainingRequests()>0&&!signal?.aborted,"owner_artifact_repository_route");count++;
  try{return await fetchImpl(base+path,{method,headers:{Authorization:"Bearer "+githubToken,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:"error",credentials:"omit",cache:"no-store",signal:signal??AbortSignal.timeout(15000)});}catch{throw Error("owner_artifact_repository_transport");}
 };
 return Object.freeze({call,remainingRequests,githubRequestsUsed:()=>count});
}
