// Compare installed dependency evidence with exact esbuild/Wrangler output metadata.
// A zero byte contribution is not blanket legal clearance. No network or deployment.
import {readFileSync,writeFileSync,lstatSync,realpathSync,existsSync} from "node:fs";
import {join,resolve,sep} from "node:path";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
const fail=message=>{throw Error(message);};
const safePath=p=>typeof p==="string"&&p.length>0&&p.length<=4096&&!p.includes("\\")&&!p.includes("\0")&&p.split("/").every(x=>x&&x!=="."&&x!=="..");
const packagePath=p=>safePath(p)&&p.startsWith("node_modules/");
const sha256=b=>createHash("sha256").update(b).digest("hex");
export function classifyBundle(inventory,meta){
 if(inventory?.schema_version!==1||!Array.isArray(inventory.records)||!Array.isArray(inventory.review)||!meta?.inputs||!meta?.outputs)fail("Invalid evidence format");
 const records=new Map();
 for(const r of inventory.records){
  if(!packagePath(r.path)||records.has(r.path)||typeof r.name!=="string"||typeof r.version!=="string"||!Array.isArray(r.files))fail("Invalid installed package record");
  records.set(r.path,r);
 }
 const js=Object.entries(meta.outputs).filter(([p])=>/\.(?:m?js|cjs)$/.test(p));
 if(js.length===0)fail("No executable bundle in metadata");
 const roots=[...records.keys()].sort((a,b)=>b.length-a.length),used=new Map(),unmapped=new Set(),other=new Set(),external=new Set();
 for(const [,o] of js){
  if(!o||!o.inputs||typeof o.inputs!=="object"||!Array.isArray(o.imports))fail("Invalid bundle output");
  for(const i of o.imports){if(i?.external===true){if(typeof i.path!=="string")fail("Invalid external import");external.add(i.path);}}
  for(const [input,info] of Object.entries(o.inputs)){
   if(!Object.prototype.hasOwnProperty.call(meta.inputs,input)||!Number.isSafeInteger(info?.bytesInOutput)||info.bytesInOutput<0)fail("Invalid contribution");
   if(!info.bytesInOutput)continue;
   if(!safePath(input)){unmapped.add(input);continue;}
   if(input.startsWith("node_modules/")){
    const root=roots.find(p=>input.startsWith(p+"/"));
    // A nested dependency must match its own installed record, not its ancestor.
    if(!root||input.slice(root.length+1).includes("node_modules/")){unmapped.add(input);continue;}
    used.set(root,(used.get(root)||0)+info.bytesInOutput);
   }else if(!input.startsWith("src/")&&!input.startsWith("scripts/"))other.add(input);
  }
 }
 if(unmapped.size)fail("Unmapped bundle input; cannot classify dependencies");
 const bundled=[...used].sort(([a],[b])=>a.localeCompare(b)).map(([path,bytes])=>{
  const r=records.get(path);
  return {path,name:r.name,version:r.version,license:r.installed_license,bytes_in_output:bytes,notice_files:r.files.length};
 });
 const review=inventory.review.map(r=>{
  if(!packagePath(r.path)||typeof r.reason!=="string")fail("Invalid review record");
  return {path:r.path,reason:r.reason,scope:used.has(r.path)?"contributes_bundle_bytes":records.has(r.path)?"installed_no_observed_bundle_bytes":"not_installed"};
 });
 const bundledMissing=bundled.filter(r=>!r.notice_files||!r.license).map(r=>r.path);
 return {schema_version:1,source_package:inventory.source_package,executable_outputs:js.length,bundled_packages:bundled,review_items:review,review_in_bundle:review.filter(r=>r.scope==="contributes_bundle_bytes").length,bundled_missing_notice_or_license:bundledMissing,external_imports:[...external].sort(),other_positive_inputs:[...other].sort(),legal_compliance_verified:false,distribution_clearance:false,scope:"executable output contributions only; excludes independently installed packages, source maps and other shipped files"};
}
export function verifyNotices(directory,inventory){
 const base=realpathSync(directory);let count=0;
 for(const r of inventory.records){
  if(!packagePath(r.path)||!Array.isArray(r.files))fail("Invalid notice record");
  for(const f of r.files){
   if(!safePath(f.path)||!/^[a-f0-9]{64}$/.test(f.sha256)||!Number.isSafeInteger(f.bytes)||f.bytes<0)fail("Invalid notice entry");
   const path=join(base,"original-notices",r.path,f.path),stat=lstatSync(path),actual=realpathSync(path);
   if(!stat.isFile()||stat.isSymbolicLink()||!actual.startsWith(base+sep)||stat.size!==f.bytes||sha256(readFileSync(path))!==f.sha256)fail("Notice integrity mismatch");
   count++;
  }
 }
 if(count!==inventory.original_notice_files)fail("Notice count mismatch");
 return count;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [dir,metafile,output]=process.argv.slice(2);
  if(!dir||!metafile||!output||existsSync(output))fail("Usage: node classify-bundle-licenses.mjs EVIDENCE_DIR BUNDLE_META NEW_REPORT_JSON");
  const inventory=JSON.parse(readFileSync(join(dir,"inventory.json"),"utf8"));
  const count=verifyNotices(dir,inventory);
  const report={...classifyBundle(inventory,JSON.parse(readFileSync(metafile,"utf8"))),notice_hashes_verified:count};
  writeFileSync(resolve(output),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  console.log(JSON.stringify({bundled_packages:report.bundled_packages.length,review_in_bundle:report.review_in_bundle,review_total:report.review_items.length,notice_hashes_verified:count,legal_compliance_verified:false}));
  if(report.bundled_missing_notice_or_license.length)fail("Bundled dependency missing notice or license metadata");
 }catch(e){console.error("FAIL: "+(e instanceof Error?e.message:"evidence_error"));process.exitCode=1;}
}
