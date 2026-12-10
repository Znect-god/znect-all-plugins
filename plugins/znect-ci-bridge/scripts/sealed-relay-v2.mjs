// Large private reports: bounded encrypted chunks, one create-only Git transaction.
// No raw logs written to GitHub. All transport paths derive from the trusted context.
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {admitSealedGrant,headerFor} from "./sealed-relay.mjs";
import {canonicalEvidence,deriveSealedEvidence} from "./sealed-report-evidence.mjs";
export const MAX_MULTIPART_BYTES=64*1024*1024, PART_BYTES=4*1024*1024, MAX_PARTS=16;
const hex=(s,n)=>typeof s==="string"&&s.length===n&&/^[a-f0-9]+$/.test(s);
const need=(v,code="sealed_multipart_rejected")=>{if(!v)throw Error(code);};
const enc=s=>Buffer.from(s,"utf8");
const sha=b=>createHash("sha256").update(b).digest("hex");
const gitSha=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const b64=(x,max)=>{need(typeof x==="string"&&x.length<=4*Math.ceil(max/3)&&/^[A-Za-z0-9+/]+={0,2}$/.test(x));const b=Buffer.from(x,"base64");need(b.length>0&&b.length<=max&&b.toString("base64")===x);return b;};
const filename=i=>"part-"+String(i).padStart(4,"0")+".bin";
export const multipartHeader=(g,ctx)=>({...headerFor(g,ctx),schema_version:2,kind:"cibridge_sealed_report_multipart"});
// Exact JSON.stringify representation for trusted constructed JSON values, without
// a second giant escaped string. Slice on Unicode boundaries.
export function* jsonFragments(v,depth=0){
 need(depth<=64,"sealed_multipart_depth");
 if(typeof v==="string"){
  need(v.isWellFormed(),"sealed_multipart_utf8");yield '"';
  for(let i=0;i<v.length;){let end=Math.min(i+32768,v.length);if(end<v.length&&v.charCodeAt(end)>=0xdc00&&v.charCodeAt(end)<=0xdfff)end--;yield JSON.stringify(v.slice(i,end)).slice(1,-1);i=end;}
  yield '"';return;
 }
 if(v===null||typeof v==="boolean"||typeof v==="number"){need(typeof v!=="number"||Number.isFinite(v));yield JSON.stringify(v);return;}
 if(Array.isArray(v)){yield "[";for(let i=0;i<v.length;i++){if(i)yield ",";yield* jsonFragments(v[i]===undefined?null:v[i],depth+1);}yield "]";return;}
 need(object(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v)));yield "{";
 let first=true;for(const k of Object.keys(v)){if(v[k]===undefined)continue;need(!["__proto__","constructor","prototype"].includes(k));if(!first)yield ",";first=false;yield JSON.stringify(k);yield ":";yield* jsonFragments(v[k],depth+1);}yield "}";
}
export function measureMultipart(payload){
 const h=createHash("sha256");let bytes=0;
 for(const s of jsonFragments(payload)){bytes+=Buffer.byteLength(s);need(bytes<=MAX_MULTIPART_BYTES,"sealed_multipart_size_limit");h.update(s);}
 need(bytes>0);return {bytes,sha256:h.digest("hex"),parts:Math.ceil(bytes/PART_BYTES)};
}
function* plainParts(payload){
 let b=Buffer.alloc(PART_BYTES),offset=0;
 for(const s of jsonFragments(payload)){const p=enc(s);let from=0;while(from<p.length){const n=Math.min(p.length-from,PART_BYTES-offset);p.copy(b,offset,from,from+n);offset+=n;from+=n;if(offset===PART_BYTES){yield b;b=Buffer.alloc(PART_BYTES);offset=0;}}}
 if(offset)yield b.subarray(0,offset);
}
const ivFor=(prefix,i)=>{const b=Buffer.alloc(12);prefix.copy(b,0);b.writeUInt32BE(i,8);return b;};
const aad=(h,i,n)=>enc(canonicalEvidence([h,i,n]));
export function validateMultipartEnvelope(g,ctx,e){
 need(exact(e,["header","wrapped_key","nonce_prefix","manifest","manifest_sha256"])&&canonicalEvidence(e.header)===canonicalEvidence(multipartHeader(g,ctx))&&b64(e.wrapped_key,384).length===384&&b64(e.nonce_prefix,8).length===8&&hex(e.manifest_sha256,64)&&sha(b64(e.manifest,65536))===e.manifest_sha256);
 return true;
}
export async function sealMultipart(g,ctx,payload,measured,putPart,active){
 need(g.schema_version===2&&admitSealedGrant(g,ctx)===g&&typeof putPart==="function"&&active());
 const evidence=deriveSealedEvidence(payload.report),h=multipartHeader(g,ctx);
 const rsa=await crypto.subtle.importKey("spki",b64(g.recipient_spki,1024),{name:"RSA-OAEP",hash:"SHA-256"},false,["encrypt"]);
 need(rsa.algorithm.modulusLength===3072&&Buffer.from(rsa.algorithm.publicExponent).equals(Buffer.from([1,0,1])),"sealed_recipient_rejected");
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},true,["encrypt"]),prefix=Buffer.from(crypto.getRandomValues(new Uint8Array(8)));
 const wrapped=Buffer.from(await crypto.subtle.encrypt({name:"RSA-OAEP"},rsa,await crypto.subtle.exportKey("raw",key)));
 const entries=[],hash=createHash("sha256");let bytes=0;
 for(const plain of plainParts(payload)){
  need(active()&&entries.length<MAX_PARTS,"sealed_multipart_budget");const i=entries.length;
  bytes+=plain.length;hash.update(plain);
  const cipher=Buffer.from(await crypto.subtle.encrypt({name:"AES-GCM",iv:ivFor(prefix,i),additionalData:aad(h,i,plain.length),tagLength:128},key,plain));
  const entry={index:i,name:filename(i),plain_bytes:plain.length,cipher_bytes:cipher.length,cipher_sha256:sha(cipher),blob_sha:gitSha(cipher)};
  await putPart(entry,cipher);entries.push(entry);
 }
 need(active()&&bytes===measured.bytes&&entries.length===measured.parts&&hash.digest("hex")===measured.sha256,"sealed_multipart_changed");
 const manifest=enc(JSON.stringify({schema_version:2,plain_bytes:bytes,payload_sha256:measured.sha256,evidence_sha256:evidence.sha256,parts:entries}));
 need(manifest.length<65520);
 const sealed=Buffer.from(await crypto.subtle.encrypt({name:"AES-GCM",iv:ivFor(prefix,0xffffffff),additionalData:aad(h,0xffffffff,manifest.length),tagLength:128},key,manifest));
 const result={header:h,wrapped_key:wrapped.toString("base64"),nonce_prefix:prefix.toString("base64"),manifest:sealed.toString("base64"),manifest_sha256:sha(sealed)};
 validateMultipartEnvelope(g,ctx,result);return result;
}
// All network operations are bound to an already verified private destination.
// Git blobs/trees are unreachable until a non-forced fast-forward publishes
// the whole report. If any part fails, no manifest or partial report is visible.
export async function publishMultipart({g,ctx,payload,call,active,remainingRequests}){
 const measured=measureMultipart(payload),ref=ctx.destination.branch;
 const root="ci-reports/v2/"+ctx.route.id+"/"+ctx.request.request_id+".sealed-v2";
 const refPath="/git/ref/heads/"+encodeURIComponent(ref),writeRef="/git/refs/heads/"+encodeURIComponent(ref);
 const json=async(path,method="GET",body,status=200,cap=1048576)=>{
  need(active()&&remainingRequests()>0,"sealed_multipart_budget");const r=await call(path,method,body);
  if(r.status!==status){await r.body?.cancel();throw Error("sealed_multipart_github_"+r.status);}
  let n=0;const chunks=[];for await(const c of r.body??[]){n+=c.length;need(n<=cap,"sealed_multipart_metadata_limit");chunks.push(c);}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 };
 const branch=await json(refPath);need(branch.ref==="refs/heads/"+ref&&branch.object?.type==="commit"&&hex(branch.object.sha,40),"sealed_multipart_ref");
 const base=branch.object.sha,commit=await json("/git/commits/"+base);need(commit.sha===base&&hex(commit.tree?.sha,40),"sealed_multipart_ref");
 const tree=await json("/git/trees/"+commit.tree.sha+"?recursive=1");
 const entriesOf=t=>{need(t.truncated===false&&Array.isArray(t.tree)&&t.tree.length<=5000&&hex(t.sha,40),"sealed_multipart_tree");const m=new Map();for(const a of t.tree){need(typeof a.path==="string"&&!m.has(a.path)&&hex(a.sha,40)&&["tree","blob","commit"].includes(a.type),"sealed_multipart_tree");m.set(a.path,{type:a.type,mode:a.mode,sha:a.sha});}return m;};
 const before=entriesOf(tree);need(tree.sha===commit.tree.sha);
 const ancestors=root.split("/").slice(0,-1).map((_,i)=>root.split("/").slice(0,i+1).join("/"));
 // Existing report namespace must consist of directories, not links/submodules.
 for(const a of ancestors)need(before.get(a)?.type==="tree"&&before.get(a)?.mode==="040000","sealed_multipart_parent");
 for(const p of before.keys())need(p!==root&&!p.startsWith(root+"/"),"sealed_multipart_exists");
 // parts + manifest blob + tree creation + tree verification + commit +
 // final lease check + ref update + ref verification. Never raise budget.
 need(remainingRequests()>=measured.parts+7,"sealed_multipart_budget");
 const added=[];
 const blob=async(path,b,expected=gitSha(b))=>{
  const result=await json("/git/blobs","POST",{encoding:"base64",content:b.toString("base64")},201,65536);
  need(result.sha===expected,"sealed_multipart_blob");added.push({path,mode:"100644",type:"blob",sha:expected});
 };
 const manifest=await sealMultipart(g,ctx,payload,measured,(entry,b)=>blob(root+"/"+entry.name,b,entry.blob_sha),active);
 await blob(root+"/manifest.json",enc(JSON.stringify(manifest)+"\n"));
 const newTree=await json("/git/trees","POST",{base_tree:commit.tree.sha,tree:added},201);
 need(hex(newTree.sha,40)&&newTree.sha!==commit.tree.sha,"sealed_multipart_tree");
 const actual=await json("/git/trees/"+newTree.sha+"?recursive=1"),after=entriesOf(actual);
 need(actual.sha===newTree.sha&&after.get(root)?.type==="tree"&&after.get(root)?.mode==="040000","sealed_multipart_tree");
 const expectedPaths=new Set(added.map(e=>e.path));
 for(const [p,a] of before){const b=after.get(p);need(b&&b.type===a.type&&b.mode===a.mode&&(ancestors.includes(p)?true:b.sha===a.sha),"sealed_multipart_tree_drift");}
 for(const a of added){const v=after.get(a.path);need(v?.type==="blob"&&v.mode==="100644"&&v.sha===a.sha,"sealed_multipart_tree_drift");}
 for(const p of after.keys())need(before.has(p)||p===root||expectedPaths.has(p),"sealed_multipart_tree_drift");
 const created=await json("/git/commits","POST",{message:"ci: store encrypted private multipart report [skip ci]",tree:newTree.sha,parents:[base]},201,65536);
 need(hex(created.sha,40)&&created.tree?.sha===newTree.sha&&created.parents?.length===1&&created.parents[0].sha===base,"sealed_multipart_commit");
 const lease=await json(refPath);need(lease.ref===branch.ref&&lease.object?.sha===base,"sealed_multipart_lease");
 const updated=await json(writeRef,"PATCH",{sha:created.sha,force:false},200,65536);
 need(updated.ref===branch.ref&&updated.object?.sha===created.sha,"sealed_multipart_publication_unconfirmed");
 const confirmed=await json(refPath);need(confirmed.ref===branch.ref&&confirmed.object?.sha===created.sha,"sealed_multipart_publication_unconfirmed");
 return {status:"published",path:root+"/manifest.json",commit_sha:created.sha};
}
