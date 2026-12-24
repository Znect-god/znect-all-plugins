// Private authenticated Contents control mailbox for an explicitly reviewed
// owner enrollment. Only the existing narrow publisher credential is used.
// No public endpoint, raw logs, keys, provider credentials or arbitrary paths.
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {parseOwnerRecipeEnrollment,sealedPolicyDigest} from "./sealed-relay.mjs";
import {parseRelayPolicy,ownerEnrollmentLogicalKey} from "./configured-relay.mjs";
const MAX_FILE=8192,MAX_META=65536;
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=(v,code="owner_relay_mailbox_rejected")=>{if(!v)throw Error(code);};
const hex=(x,n)=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/.test(x);
const iso=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x;
const id=x=>typeof x==="string"&&/^enroll-[a-f0-9]{64}$/.test(x);
const sha=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const enc=x=>Buffer.from(x,"utf8");
async function discard(response){try{await response.body?.cancel();}catch{}}
async function bounded(response,max){
 need(response.body);const declared=response.headers.get("content-length");need(declared===null||(/^\d+$/.test(declared)&&Number(declared)<=max));
 const reader=response.body.getReader(),chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;need(total<=max,"owner_relay_mailbox_limit");chunks.push(value);}
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks,total)));
 }finally{try{await reader.cancel();}catch{}}
}
async function readFile(response,path){
 const f=await bounded(response,MAX_FILE*2+8192);
 need(f?.type==="file"&&f.path===path&&f.encoding==="base64"&&hex(f.sha,40)&&Number.isSafeInteger(f.size)&&f.size>0&&f.size<=MAX_FILE&&typeof f.content==="string","owner_relay_mailbox_file");
 const canonical=f.content.replace(/[\r\n]/g,""),b=Buffer.from(canonical,"base64");
 need(canonical.length===4*Math.ceil(f.size/3)&&b.length===f.size&&b.toString("base64")===canonical&&sha(b)===f.sha,"owner_relay_mailbox_file");
 return {value:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b)),bytes:b};
}
const challengeHeader=["schema_version","kind","challenge_id","enrollment_sha256","recipient_sha256","issued_at","expires_at"];
/** Existing host publisher only. The optional automatic selector is a trusted,
 * separately enabled read-only provider operation, not a mailbox-supplied
 * callback. Actual private metadata is verified before using each pass.
 */
export function createOwnerRelayMailbox({hostEnrollmentRaw,policyRaw,clock,githubToken,providerRequests,fetchImpl=fetch,selectTerminal}){
 need(typeof githubToken==="string"&&githubToken.length>0&&!/[\r\n]/.test(githubToken)&&typeof clock==="function"&&typeof providerRequests==="function"&&(selectTerminal===undefined||typeof selectTerminal==="function"));
 const start=clock(),policy=parseRelayPolicy(policyRaw),opened=parseOwnerRecipeEnrollment(hostEnrollmentRaw,policy,start),e=opened.enrollment,digest=opened.enrollment_sha256;
 const repository=e.destination_repository,ref=e.destination_branch,root="ci-reports/control/"+e.enrollment_id+"/"+digest;
 const base="https://api.github.com/repos/"+repository,refSuffix="?ref="+encodeURIComponent(ref);
 let count=0,lastTime=start,lastProvider=0,checked=false;
 const active=()=>{const t=clock();need(Number.isSafeInteger(t)&&t>=lastTime&&t<Date.parse(e.expires_at),"owner_relay_mailbox_expired");lastTime=t;return t;};
 const combined=()=>{const p=providerRequests();need(Number.isSafeInteger(p)&&p>=lastProvider&&p<=40&&count+p<48,"owner_relay_mailbox_budget");lastProvider=p;};
 const call=async(path,method="GET",body)=>{
  active();combined();count++;
  const r=await fetchImpl(base+path,{method,headers:{Authorization:"Bearer "+githubToken,Accept:"application/vnd.github+json","User-Agent":"CI-Bridge","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"manual",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(15000)});
  if(r.status>=300&&r.status<400){await discard(r);throw Error("owner_relay_mailbox_redirect");}
  return r;
 };
 const verifyPrivate=async(force=false)=>{
  if(checked&&!force)return;
  const r=await call("");if(!r.ok){await discard(r);throw Error("owner_relay_mailbox_destination");}
  const d=await bounded(r,MAX_META);
  need(typeof d.full_name==="string"&&d.full_name.toLowerCase()===repository.toLowerCase()&&d.private===true&&d.visibility==="private"&&d.archived===false&&typeof d.default_branch==="string"&&d.default_branch!==ref,"owner_relay_mailbox_destination");
  const b=await call("/branches/"+encodeURIComponent(ref));if(!b.ok){await discard(b);throw Error("owner_relay_mailbox_destination");}
  need((await bounded(b,MAX_META)).name===ref,"owner_relay_mailbox_destination");checked=true;
 };
 const get=async path=>{
  await verifyPrivate();
  const r=await call("/contents/"+path+refSuffix);
  if(r.status===404){await discard(r);return null;}
  if(!r.ok){await discard(r);throw Error("owner_relay_mailbox_file");}
  return readFile(r,path);
 };
 const checkChallenge=c=>{
  const h=c?.header,now=active();
  need(exact(c,["header","wrapped"])&&exact(h,challengeHeader)&&h.schema_version===1&&h.kind==="owner_recipe_recipient_challenge"&&id(h.challenge_id)&&h.enrollment_sha256===digest&&h.recipient_sha256===e.recipient_sha256&&iso(h.issued_at)&&iso(h.expires_at)&&Date.parse(h.issued_at)<=now&&now<Date.parse(h.expires_at)&&Date.parse(h.expires_at)<=Date.parse(e.expires_at)&&Date.parse(h.expires_at)-Date.parse(h.issued_at)<=5*60*1000&&typeof c.wrapped==="string"&&c.wrapped.length===512);
  const wrapped=Buffer.from(c.wrapped,"base64");need(wrapped.length===384&&wrapped.toString("base64")===c.wrapped);return h;
 };
 const putChallenge=async v=>{
  need(exact(v,["enrollment_sha256","challenge","challenge_sha256"])&&v.enrollment_sha256===digest&&hex(v.challenge_sha256,64)&&sealedPolicyDigest(v.challenge)===v.challenge_sha256);
  const h=checkChallenge(v.challenge),path=root+"/challenges/"+h.challenge_id+".json";
  const record={version:1,kind:"owner_recipe_public_challenge",enrollment_sha256:digest,challenge_sha256:v.challenge_sha256,challenge:v.challenge};
  const data=enc(JSON.stringify(record)+"\n");need(data.length<=MAX_FILE);
  const existing=await get(path);
  if(existing){
   need(existing.bytes.equals(data),"owner_relay_mailbox_collision");
   return {status:"already_exists",challenge_id:h.challenge_id,challenge_sha256:v.challenge_sha256};
  }
  // Existing immutable paths are never overwritten. Recheck privacy and
  // branch immediately before the single create-only PUT; no blind retry.
  await verifyPrivate(true);checkChallenge(v.challenge);
  const r=await call("/contents/"+path,"PUT",{branch:ref,message:"ci: store encrypted recipient challenge [skip ci]",content:data.toString("base64")});
  if(r.status!==201){await discard(r);throw Error("owner_relay_mailbox_publication_unconfirmed");}
  const receipt=await bounded(r,MAX_META);
  need(receipt.content?.path===path&&receipt.content?.sha===sha(data)&&hex(receipt.commit?.sha,40),"owner_relay_mailbox_publication_ambiguous");
  return {status:"stored",challenge_id:h.challenge_id,challenge_sha256:v.challenge_sha256};
 };
 const readProof=async meta=>{
  need(exact(meta,["enrollment_sha256","challenge_id","recipient_sha256"])&&meta.enrollment_sha256===digest&&meta.recipient_sha256===e.recipient_sha256&&id(meta.challenge_id));
  const result=await get(root+"/proofs/"+meta.challenge_id+".json");if(!result)return null;
  const p=result.value;
  need(exact(p,["version","kind","enrollment_sha256","challenge_id","recipient_sha256","response_sha256"])&&p.version===1&&p.kind==="owner_recipe_recipient_proof"&&p.enrollment_sha256===digest&&p.challenge_id===meta.challenge_id&&p.recipient_sha256===e.recipient_sha256&&hex(p.response_sha256,64),"owner_relay_mailbox_proof");
  return p;
 };
 const readSelection=async meta=>{
  need(exact(meta,["enrollment_sha256","bindings"])&&meta.enrollment_sha256===digest&&sealedPolicyDigest(meta.bindings)===sealedPolicyDigest(e.bindings));
  let p;
  if(selectTerminal){
   // Trusted host automatic selection uses only the approved bindings and
   // independently obtained provider metadata. No mailbox selection overrides
   // this explicitly selected mode. Verify the destination before any read.
   await verifyPrivate();
   const selection=await selectTerminal({enrollment:e,policy,enrollment_sha256:digest});if(selection===null)return null;
   ownerEnrollmentLogicalKey(e,selection);
   p={version:1,kind:"owner_recipe_report_selection",enrollment_sha256:digest,...selection};
  }else{
   const result=await get(root+"/selection.json");if(!result)return null;p=result.value;
  }
  need(exact(p,["version","kind","enrollment_sha256","route_id","recipe_sha","run_id"])&&p.version===1&&p.kind==="owner_recipe_report_selection"&&p.enrollment_sha256===digest,"owner_relay_mailbox_selection");
  ownerEnrollmentLogicalKey(e,{route_id:p.route_id,recipe_sha:p.recipe_sha,run_id:p.run_id});
  return p;
 };
 return Object.freeze({githubRequestsUsed:()=>count,putChallenge,readProof,readSelection});
}
