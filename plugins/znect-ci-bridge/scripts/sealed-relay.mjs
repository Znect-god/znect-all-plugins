// Optional owner-authorized private relay transport. No credentials in envelopes.
// A recipient key is NOT a CI/Cloudflare/GitHub access credential.
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {deriveSealedEvidence} from "./sealed-report-evidence.mjs";
import {collectObservedRun} from "./observed-run-report.mjs";
const MAX=384*1024,MAX_ENVELOPE=540*1024;
const sha=x=>createHash("sha256").update(x).digest("hex");
const enc=x=>Buffer.from(x,"utf8");
const rec=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>rec(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const need=(v,code="sealed_report_rejected")=>{if(!v)throw Error(code);};
const hex=(x,n)=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/.test(x);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":rec(x)?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
function b64(x,max){
 need(typeof x==="string"&&x.length<=4*Math.ceil(max/3)&&/^[A-Za-z0-9+/]+={0,2}$/.test(x));
 const b=Buffer.from(x,"base64");need(b.length>0&&b.length<=max&&b.toString("base64")===x);return b;
}
const fields=["schema_version","request_id","route_id","run_id","product_id","recipe_sha","source_sha","destination_repository","destination_branch","bridge_origin","expires_at","recipient_spki","recipient_sha256"];
// Session grants are separate host settings, not inbox permissions. The policy
// digest prevents a policy change from silently expanding a recipient's scope.
// Only exact already-authorized immutable recipe pins are selectable.
const sessionFields=["schema_version","kind","session_id","not_before","expires_at","policy_sha256","bindings","recipient_spki","recipient_sha256","bridge_origin","destination_repository","destination_branch"];
const sessionBindingFields=["route_id","recipe_sha"];
const canonicalTime=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x;
const validId=x=>typeof x==="string"&&/^[a-z0-9][a-z0-9-]{1,79}$/.test(x);
export const sealedPolicyDigest=policy=>sha(canonical(policy));
function parseSealedSession(g){
 need(exact(g,sessionFields)&&g.schema_version===3&&g.kind==="owner_recipe_session"&&validId(g.session_id)&&g.session_id.length>=8&&canonicalTime(g.not_before)&&canonicalTime(g.expires_at)&&hex(g.policy_sha256,64)&&hex(g.recipient_sha256,64),"sealed_session_rejected");
 const start=Date.parse(g.not_before),end=Date.parse(g.expires_at);
 need(end>start&&end-start<=60*60*1000&&Array.isArray(g.bindings)&&g.bindings.length>0&&g.bindings.length<=16,"sealed_session_rejected");
 const seen=new Set();
 for(const b of g.bindings){
  need(exact(b,sessionBindingFields)&&validId(b.route_id)&&hex(b.recipe_sha,40)&&!seen.has(b.route_id+":"+b.recipe_sha),"sealed_session_rejected");seen.add(b.route_id+":"+b.recipe_sha);
 }
 need(typeof g.destination_repository==="string"&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(g.destination_repository)&&g.destination_repository.split("/").every(x=>![".",".."].includes(x))&&typeof g.destination_branch==="string"&&g.destination_branch.length<=255&&g.destination_branch.split("/").every(x=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x)&&!x.includes("..")&&!x.endsWith(".lock")),"sealed_session_rejected");
 const u=new URL(g.bridge_origin);need(u.protocol==="https:"&&u.origin===g.bridge_origin&&!u.username&&!u.password,"sealed_session_rejected");
 need(sha(b64(g.recipient_spki,1024))===g.recipient_sha256,"sealed_recipient_rejected");return g;
}
export function sessionReportRequestId(sessionId,routeId,recipeSha,runId){
 need(validId(sessionId)&&sessionId.length>=8&&validId(routeId)&&hex(recipeSha,40)&&uuid(runId),"sealed_session_scope_rejected");
 return "sealed-"+sha(canonical([sessionId,routeId,recipeSha,runId])).slice(0,48);
}
export function validateSealedSessionPolicy(g,policy){
 if(g?.schema_version!==3)return;
 need(sealedPolicyDigest(policy)===g.policy_sha256,"sealed_session_scope_rejected");
 for(const b of g.bindings){
  const route=policy.routes.find(r=>r.id===b.route_id),pin=route?.recipe_bindings?.filter(p=>p.recipe_sha===b.recipe_sha);
  const dest=route?.destination_id===undefined?policy.destination:policy.report_destinations?.find(d=>d.id===route.destination_id);
  need(route?.mode==="strict"&&route.branch_prefixes.length===0&&route.branches?.length===1&&pin?.length===1&&dest?.repository===g.destination_repository&&dest.branch===g.destination_branch,"sealed_session_scope_rejected");
 }
}
export function selectSealedGrant(g,ctx,policy,now){
 const q=ctx.request;
 // No matching explicit session opt-in: leave legacy compact and one-shot
 // paths unchanged. Explicit opt-in MUST NOT silently become a compact read.
 if(q.sealed_session_id===undefined)return g?.schema_version===3?null:admitSealedGrant(g,ctx);
 need(g?.schema_version===3&&g.session_id===q.sealed_session_id&&Number.isFinite(now)&&now>=Date.parse(g.not_before)&&now<Date.parse(g.expires_at)&&Date.parse(q.expires_at)<=Date.parse(g.expires_at)&&sealedPolicyDigest(policy)===g.policy_sha256,"sealed_session_scope_rejected");
 validateSealedSessionPolicy(g,policy);
 need(g.bindings.some(b=>b.route_id===q.route_id&&b.recipe_sha===q.recipe_sha)&&ctx.destination.repository===g.destination_repository&&ctx.destination.branch===g.destination_branch&&q.request_id===sessionReportRequestId(g.session_id,q.route_id,q.recipe_sha,q.run_id)&&q.expires_at===new Date(Math.min(Date.parse(g.expires_at),Date.parse(q.not_before)+86400000)).toISOString(),"sealed_session_scope_rejected");
 // All other immutable product/source/target/route/destination checks are
 // exactly the existing per-request v2 admission, not a new authorization path.
 const exactGrant={schema_version:2,request_id:q.request_id,route_id:q.route_id,run_id:q.run_id,product_id:q.product_id,recipe_sha:q.recipe_sha,source_sha:q.source_sha,destination_repository:ctx.destination.repository,destination_branch:ctx.destination.branch,bridge_origin:g.bridge_origin,expires_at:q.expires_at,recipient_spki:g.recipient_spki,recipient_sha256:g.recipient_sha256};
 return admitSealedGrant(parseSealedGrant(JSON.stringify(exactGrant)),ctx);
}
// Only trusted host settings can authorize this mode. Inbox cannot choose a recipient.
export function parseSealedGrant(raw){
 if(raw===undefined)return null;
 need(typeof raw==="string"&&enc(raw).length<=8192);
 const g=JSON.parse(raw);
 if(g?.schema_version===3)return parseSealedSession(g);
 need(exact(g,fields)&&[1,2].includes(g.schema_version)&&uuid(g.run_id)&&hex(g.recipe_sha,40)&&hex(g.source_sha,40)&&hex(g.recipient_sha256,64));
 for(const k of ["request_id","route_id","product_id"])need(typeof g[k]==="string"&&/^[a-z0-9][a-z0-9-]{1,79}$/.test(g[k]));
 need(typeof g.destination_repository==="string"&&/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(g.destination_repository)&&g.destination_repository.split("/").every(x=>![".",".."].includes(x)));
 need(typeof g.destination_branch==="string"&&g.destination_branch.length<=255&&g.destination_branch.split("/").every(x=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(x)&&!x.includes("..")&&!x.endsWith(".lock")));
 const u=new URL(g.bridge_origin);need(u.protocol==="https:"&&u.origin===g.bridge_origin&&!u.username&&!u.password);
 const end=Date.parse(g.expires_at);need(Number.isFinite(end)&&new Date(end).toISOString()===g.expires_at);
 need(sha(b64(g.recipient_spki,1024))===g.recipient_sha256,"sealed_recipient_rejected");
 return g;
}
export function admitSealedGrant(g,ctx){
 if(!g||g.request_id!==ctx.request.request_id)return null;
 const q=ctx.request,r=ctx.route,d=ctx.destination;
 need(r.mode==="strict"&&Array.isArray(r.recipe_bindings)&&r.branch_prefixes.length===0&&r.branches?.length===1&&r.branches[0]===q.recipe_branch&&q.build_request_id===undefined&&q.run_id===g.run_id&&q.route_id===g.route_id&&q.product_id===g.product_id&&q.recipe_sha===g.recipe_sha&&q.source_sha===g.source_sha&&q.expires_at===g.expires_at&&d.repository===g.destination_repository&&d.branch===g.destination_branch,"sealed_grant_scope_rejected");
 const pins=r.recipe_bindings.filter(b=>b.recipe_sha===q.recipe_sha);
 need(pins.length===1&&pins[0].source_sha===q.source_sha&&pins[0].target===q.target&&pins[0].product?.id===q.product_id&&pins[0].product.repository===q.source_repository&&pins[0].product.source_ref===q.source_ref&&pins[0].product.source_path===q.source_path,"sealed_grant_scope_rejected");
 return g;
}
export const headerFor=(g,ctx)=>({schema_version:1,kind:"cibridge_sealed_report",algorithm:"RSA-OAEP-3072+AES-256-GCM",request_id:g.request_id,route_id:g.route_id,run_id:g.run_id,product_id:g.product_id,recipe_sha:g.recipe_sha,source_sha:g.source_sha,project_id:ctx.route.project_id,connection_id:ctx.route.connection_id,destination_repository:g.destination_repository,destination_branch:g.destination_branch,recipient_sha256:g.recipient_sha256,expires_at:g.expires_at});
export async function sealReport(g,ctx,payload){
 need(g.schema_version===1&&admitSealedGrant(g,ctx)===g);
 const h=headerFor(g,ctx),plain=enc(JSON.stringify(payload));
 need(plain.length>0&&plain.length<=MAX,"sealed_report_size_limit");
 const key=await crypto.subtle.importKey("spki",b64(g.recipient_spki,1024),{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);
 need(key.algorithm.modulusLength===3072&&Buffer.from(key.algorithm.publicExponent).equals(Buffer.from([1,0,1])),"sealed_recipient_rejected");
 const aes=await crypto.subtle.generateKey({name:"AES-GCM",length:256},true,["encrypt"]);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const wrapped=Buffer.from(await crypto.subtle.encrypt({name:"RSA-OAEP"},key,await crypto.subtle.exportKey("raw",aes)));
 const cipher=Buffer.from(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc(canonical(h)),tagLength:128},aes,plain));
 const envelope={header:h,iv:Buffer.from(iv).toString("base64"),wrapped_key:wrapped.toString("base64"),ciphertext:cipher.toString("base64"),ciphertext_sha256:sha(cipher)};
 need(enc(JSON.stringify(envelope)).length<=MAX_ENVELOPE,"sealed_report_size_limit");return envelope;
}
export function checkSealedEnvelope(g,ctx,e){
 need(exact(e,["header","iv","wrapped_key","ciphertext","ciphertext_sha256"])&&canonical(e.header)===canonical(headerFor(g,ctx))&&b64(e.iv,12).length===12&&b64(e.wrapped_key,384).length===384&&hex(e.ciphertext_sha256,64)&&sha(b64(e.ciphertext,MAX+16))===e.ciphertext_sha256,"sealed_envelope_rejected");return true;
}
// All reads use the existing internal scoped read API; no caller-provided URLs.
// Failure/overflow prevents ANY encrypted report publication; no prefix masquerades as complete.
export async function collectSealedReport(g,ctx,selected,read,active,knownSecrets=[],{readWholeLog,evidenceOnly=false}={}){
 const q=ctx.request,r=ctx.route;
 need(admitSealedGrant(g,ctx)===g&&selected.id===q.run_id&&selected.commitSha===q.recipe_sha&&selected.branch===q.recipe_branch&&selected.providerPhase==="ended","sealed_run_identity");
 const scope={schema_version:1,bridge_origin:g.bridge_origin,provider:"circleci",project_id:r.project_id,connection_id:r.connection_id,request_id:q.request_id,route_id:q.route_id,target:q.target,product_id:q.product_id,source_repository:q.source_repository,source_ref:q.source_ref,source_path:q.source_path??null,source_sha:q.source_sha,recipe_repository:r.recipe_repository,recipe_branch:q.recipe_branch,recipe_sha:q.recipe_sha,run_id:q.run_id};
 const report=await collectObservedRun({scope,selected,read,active,knownSecrets,readWholeLog,evidenceOnly,large:g.schema_version===2,expectedRevision:q.recipe_sha,expectedBranch:q.recipe_branch});
 if(evidenceOnly)return {evidence:deriveSealedEvidence(report),provider_revision_verified:q.recipe_sha};
 return {report,provider_revision_verified:q.recipe_sha};
}
