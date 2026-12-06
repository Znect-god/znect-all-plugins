// Stage and verify the explicitly catalogued technology license and guides. No source download or new grant.
import {readFileSync,writeFileSync,mkdirSync,lstatSync} from "node:fs";
import {join,dirname} from "node:path";
import {createHash} from "node:crypto";
const id=/^ZNECT-CIB-TECH-[0-9]{3}$/;
const pathOk=p=>typeof p==="string"&&/^(?:src|scripts|deploy|research)\/[A-Za-z0-9._/-]+$/.test(p)&&p.split("/").every(x=>x&&x!=="."&&x!=="..");
const sha=/^[a-f0-9]{40}$/;
const support="https://github.com/Znect-god/znect-all-plugins/blob/main/SUPPORT.md";
const need=(v,m)=>{if(!v)throw Error(m);};
const blob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
export function technologyFiles(catalog,entries){
 need(catalog?.schema_version===1&&catalog.license_id==="LicenseRef-ZTAL-1.0"&&catalog.product_license==="LicenseRef-ZNCL-1.1"&&sha.test(catalog.source_snapshot||"")&&catalog.support_page===support,"Invalid technology catalog header.");
 need(Array.isArray(entries)&&Array.isArray(catalog.entries)&&catalog.entries.length===entries.length&&entries.length>=14,"Technology catalog inventory mismatch.");
 const paths=["TECHNOLOGY_LICENSE.md","TECHNOLOGY_CATALOG.json","documentation/technologies/README.md"];
 const seen=new Set(),blobs=new Map(),publicNames=new Set();
 for(let i=0;i<entries.length;i++){
  const e=catalog.entries[i],r=entries[i];
  need(id.test(e?.id||"")&&!seen.has(e.id)&&e.id===r.id&&e.name===r.name&&e.status===r.status&&e.guide==="documentation/technologies/"+e.id+".md"&&sha.test(e.guide_git_blob_sha1||""),"Technology catalog entry mismatch.");
  if(e.status==="REJECTED"){need(e.public_name===undefined&&r.public_name===undefined,"Rejected technology cannot have a public name.");}else{need(typeof e.public_name==="string"&&/^Znect [A-Za-z][A-Za-z0-9]+$/.test(e.public_name)&&e.public_name===r.public_name&&!publicNames.has(e.public_name),"Technology public name mismatch.");publicNames.add(e.public_name);}
  seen.add(e.id);
  need(Array.isArray(e.source_files)&&typeof e.commercial_grant==="boolean"&&e.commercial_grant===(e.source_files.length>0)&&e.commercial_grant===(e.status!=="REJECTED"),"Technology grant scope mismatch.");
  const own=new Set();
  for(const f of e.source_files){need(pathOk(f?.path)&&sha.test(f.git_blob_sha1||"")&&!own.has(f.path)&&(!blobs.has(f.path)||blobs.get(f.path)===f.git_blob_sha1),"Invalid technology source identity.");own.add(f.path);blobs.set(f.path,f.git_blob_sha1);}
  need(Array.isArray(e.reference_files)&&e.reference_files.every(pathOk)&&Array.isArray(e.verification_sources)&&e.verification_sources.every(x=>typeof x==="string"&&/^test\/[A-Za-z0-9._/-]+$/.test(x)&&x.split("/").every(y=>y&&y!=="."&&y!=="..")),"Invalid technology reference.");
  const ext=e.implemented_extensions??[];need(Array.isArray(ext),"Invalid implemented extension inventory.");
  const extIds=new Set();for(const x of ext){
   need(typeof x?.id==="string"&&x.id.startsWith(e.id+"-")&&!extIds.has(x.id)&&x.status==="IMPLEMENTED"&&x.commercial_grant===false&&sha.test(x.source_revision||"")&&Array.isArray(x.source_files)&&x.source_files.length>0&&typeof x.license_scope==="string","Invalid implemented extension.");extIds.add(x.id);
   const extPaths=new Set();for(const f of x.source_files){need(pathOk(f?.path)&&f.path.startsWith("src/")&&sha.test(f.git_blob_sha1||"")&&/^[a-f0-9]{64}$/.test(f.sha256||"")&&!extPaths.has(f.path),"Invalid implemented extension source.");extPaths.add(f.path);}
   const v=x.verification;need(Number.isSafeInteger(v?.regression_run)&&v.regression_run>0&&Number.isSafeInteger(v.integrated_run)&&v.integrated_run>0&&pathOk(v.receipt_path)&&sha.test(v.receipt_blob||"")&&pathOk(v.client_receipt_path)&&sha.test(v.client_receipt_blob||""),"Invalid implemented extension evidence.");
  }
  paths.push(e.guide);
 }
 need(Array.isArray(catalog.pending_research),"Missing pending technology inventory.");
 for(const e of catalog.pending_research){
  need(id.test(e?.id||"")&&!seen.has(e.id)&&e.status==="RESEARCH"&&e.commercial_grant===false&&typeof e.public_name==="string"&&/^Znect [A-Za-z][A-Za-z0-9]+$/.test(e.public_name)&&!publicNames.has(e.public_name)&&e.guide==="documentation/technologies/"+e.id+".md"&&sha.test(e.guide_git_blob_sha1||"")&&sha.test(e.origin_revision||"")&&pathOk(e.origin_path)&&sha.test(e.origin_blob||"")&&pathOk(e.verification_path)&&sha.test(e.verification_blob||""),"Invalid pending technology record.");
  need(pathOk(e.receipt_path)&&sha.test(e.receipt_blob||"")&&/^[a-f0-9]{64}$/.test(e.candidate_source_sha256||""),"Invalid pending technology evidence.");
  const variants=e.variants??[],variantNames=new Set(),variantDigests=new Set();
  need(Array.isArray(variants),"Invalid pending technology variant.");
  for(const v of variants){
   need(typeof v?.name==="string"&&v.name.trim()===v.name&&v.name.length>0&&v.name.length<=100&&!variantNames.has(v.name)&&["RESEARCH","REJECTED"].includes(v.status)&&v.commercial_grant===false&&sha.test(v.source_revision||"")&&pathOk(v.harness)&&sha.test(v.git_blob||"")&&pathOk(v.receipt)&&sha.test(v.receipt_blob||"")&&/^[a-f0-9]{64}$/.test(v.candidate_source_sha256||"")&&!variantDigests.has(v.candidate_source_sha256),"Invalid pending technology variant.");
   variantNames.add(v.name);variantDigests.add(v.candidate_source_sha256);
   const more=v.additional_harnesses??[],seenPaths=new Set([v.harness]);
   need(Array.isArray(more),"Invalid pending technology variant harness.");
   for(const h of more){need(pathOk(h?.path)&&sha.test(h.git_blob||"")&&!seenPaths.has(h.path),"Invalid pending technology variant harness.");seenPaths.add(h.path);}
  }
  seen.add(e.id);publicNames.add(e.public_name);paths.push(e.guide);
 }
 return paths;
}
const regular=(root,path)=>{const file=join(root,path),s=lstatSync(file);need(s.isFile()&&!s.isSymbolicLink()&&s.size<=200000,"Invalid technology document: "+path);return readFileSync(file);};
export function verifyTechnologyDocs(root){
 const catalogBytes=regular(root,"TECHNOLOGY_CATALOG.json"),catalog=JSON.parse(catalogBytes),ip=JSON.parse(regular(root,"IP_RECORD.json")),reg=ip.technology_license;
 const paths=technologyFiles(catalog,ip.technology_register?.entries);
 const licBytes=regular(root,"LICENSE.md"),grantBytes=regular(root,"TECHNOLOGY_LICENSE.md"),lic=licBytes.toString("utf8"),grant=grantBytes.toString("utf8");
 need(reg?.id==="LicenseRef-ZTAL-1.0"&&reg.source_snapshot===catalog.source_snapshot&&reg.support_page===support&&reg.license_git_blob_sha1===blob(grantBytes)&&reg.catalog_git_blob_sha1===blob(catalogBytes)&&ip.technology_register.license_git_blob_sha1===blob(grantBytes)&&reg.product_license_git_blob_sha1===blob(licBytes),"Technology license evidence mismatch.");
 need(JSON.stringify(reg.commercial_entries)===JSON.stringify(catalog.entries.filter(e=>e.commercial_grant).map(e=>e.id)),"Technology commercial inventory mismatch.");
 need(!lic.includes("# Appendix A — Znect CI Bridge technology and attribution register")&&!lic.includes("# Appendix B — Separate technology commercial-use permission")&&lic.includes("TECHNOLOGY_LICENSE.md")&&grant.includes("# Appendix A — Znect CI Bridge technology and attribution register")&&grant.includes("LicenseRef-ZTAL-1.0")&&grant.includes("LicenseRef-ZTAL-1.1")&&grant.includes(support)&&grant.includes("https://github.com/Znect-god/znect-all-plugins/issues/41"),"Missing separate technology grant.");
 for(const e of catalog.entries){
  const bytes=regular(root,e.guide),doc=bytes.toString("utf8");
  need(blob(bytes)===e.guide_git_blob_sha1&&doc.startsWith("# "+e.id+" — ")&&doc.includes(catalog.source_snapshot)&&doc.includes(support)&&doc.includes("**Status:** "+e.status)&&doc.includes("../../TECHNOLOGY_LICENSE.md"),"Technology guide identity mismatch.");
  if(e.public_name)need(doc.startsWith("# "+e.id+" — "+e.public_name+" — ")&&doc.includes("**Public name / Публичное название:** "+e.public_name+".")&&grant.includes("| "+e.id+" | "+e.public_name+" | "+e.status+" |"),"Technology public designation evidence mismatch.");
  for(const f of e.source_files)need(doc.includes(f.path)&&doc.includes(f.git_blob_sha1),"Technology guide source mismatch.");
 }
 const implemented=Object.fromEntries(catalog.entries.filter(e=>e.implemented_extensions?.length).map(e=>[e.id,e.implemented_extensions]));
 need(JSON.stringify(implemented)===JSON.stringify(ip.implemented_extensions??{}),"Implemented extension evidence mismatch.");
 for(const e of catalog.entries)for(const x of e.implemented_extensions??[]){
  const doc=regular(root,e.guide).toString("utf8");
  for(const s of [x.id,x.source_revision,x.verification.receipt_blob,x.verification.client_receipt_blob,...x.source_files.flatMap(f=>[f.path,f.git_blob_sha1,f.sha256])])need(doc.includes(s)&&grant.includes(s),"Implemented extension document mismatch.");
 }
 const indexBytes=regular(root,"documentation/technologies/README.md"),index=indexBytes.toString("utf8");
 need(reg.guide_index_git_blob_sha1===blob(indexBytes),"Technology guide index mismatch.");
 for(const e of catalog.entries)need(index.includes("]("+e.id+".md)"),"Technology guide missing from index.");
 for(const e of catalog.entries)if(e.public_name)need(index.includes("]("+e.id+".md) | **"+e.public_name+"**"),"Technology public name missing from index.");
 need(JSON.stringify(catalog.pending_research)===JSON.stringify(ip.pending_research),"Pending technology evidence mismatch.");
 for(const e of catalog.pending_research){
  const bytes=regular(root,e.guide),doc=bytes.toString("utf8");
  need(blob(bytes)===e.guide_git_blob_sha1&&doc.startsWith("# "+e.id+" — "+e.public_name+" — ")&&doc.includes("**Status:** RESEARCH")&&doc.includes(e.origin_revision)&&doc.includes(e.origin_blob)&&doc.includes(e.verification_blob)&&doc.includes(e.candidate_source_sha256)&&doc.includes(support)&&doc.includes("../../TECHNOLOGY_LICENSE.md")&&index.includes("]("+e.id+".md) | **"+e.public_name+"**")&&grant.includes("| "+e.id+" | "+e.public_name+" | RESEARCH | Pending — no new grant |"),"Pending technology guide identity mismatch.");
  for(const v of e.variants??[]){
   need(doc.includes(v.harness)&&doc.includes(v.git_blob)&&doc.includes(v.receipt)&&doc.includes(v.candidate_source_sha256)&&grant.includes(v.git_blob)&&grant.includes(v.candidate_source_sha256),"Pending technology variant guide mismatch.");
   for(const h of v.additional_harnesses??[])need(doc.includes(h.path)&&doc.includes(h.git_blob)&&grant.includes(h.git_blob),"Pending technology variant harness mismatch.");
  }
 }

 return paths;
}
export function stageTechnologyDocs(source,dest){
 for(const path of ["IP_RECORD.json",...verifyTechnologyDocs(source)]){
  const out=join(dest,path);mkdirSync(dirname(out),{recursive:true});writeFileSync(out,regular(source,path));
 }
}
