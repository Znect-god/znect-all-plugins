// Offline inspection of the exact installed dependency tree from npm ci.
// Produces review evidence, not a legal compliance or redistribution verdict.
import {readFileSync,readdirSync,existsSync,lstatSync,realpathSync,mkdirSync,writeFileSync} from "node:fs";
import {resolve,join,relative,sep} from "node:path";
import {createHash} from "node:crypto";
const [directory,output]=process.argv.slice(2);
if(!directory||!output)throw Error("Usage: node collect-license-evidence.mjs installed-root new-evidence-directory");
const root=realpathSync(directory),dest=resolve(output);
if(existsSync(dest)||dest===root||dest.startsWith(root+sep))throw Error("Evidence must be a new directory outside the package.");
const lock=JSON.parse(readFileSync(join(root,"package-lock.json"),"utf8"));
if(lock.lockfileVersion!==3||!lock.packages)throw Error("Expected locked dependency inventory.");
mkdirSync(dest,{recursive:true});
const records=[],missing=[],review=[];
const noticeName=/^(?:licen[cs]e|copying|notice|copyright|third[-_ ]party(?:[-_ ]notices)?|authors|patents)(?:[._ -].*|s)?$/i;
const safe=(path,base)=>{const actual=realpathSync(path);if(actual!==base&&!actual.startsWith(base+sep))throw Error("Unexpected installed path.");return actual;};
for(const [path,meta] of Object.entries(lock.packages)){
 if(!path)continue;
 if(!path.startsWith("node_modules/")||path.split("/").some(p=>!p||p===".."||p==="."||p.includes("\\")))throw Error("Invalid locked dependency path.");
 const dir=join(root,path);
 if(!existsSync(dir)){missing.push({path,version:meta.version,optional:meta.optional===true});if(!meta.optional)review.push({path,reason:"nonoptional_entry_absent"});continue;}
 safe(dir,root);
 const manifest=JSON.parse(readFileSync(safe(join(dir,"package.json"),root),"utf8"));
 if(manifest.version!==meta.version)throw Error("Installed dependency version differs from lock.");
 const rec={path,name:manifest.name,version:manifest.version,lock_license:meta.license??null,installed_license:manifest.license??null,dev:meta.dev===true,optional:meta.optional===true,files:[]};
 if(JSON.stringify(rec.lock_license)!==JSON.stringify(rec.installed_license))review.push({path,reason:"license_metadata_differs"});
 if(!rec.lock_license)review.push({path,reason:"license_metadata_missing"});
 const candidates=readdirSync(dir,{withFileTypes:true}).filter(x=>noticeName.test(x.name));
 const collect=(name)=>{
  const source=join(dir,name),stat=lstatSync(source);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>1_000_000){review.push({path,reason:"notice_file_unavailable"});return;}
  const bytes=readFileSync(safe(source,root));
  const filename=path+"/"+name;
  if(filename.split("/").some(p=>p===".."||p==="."||!p||p.includes("\\")))throw Error("Unsafe evidence filename.");
  const target=join(dest,"original-notices",filename);
  mkdirSync(resolve(target,".."),{recursive:true});writeFileSync(target,bytes);
  rec.files.push({path:name,sha256:createHash("sha256").update(bytes).digest("hex"),bytes:bytes.length});
 };
 for(const x of candidates){
  if(x.isDirectory()&&!x.isSymbolicLink()){
   for(const y of readdirSync(join(dir,x.name),{withFileTypes:true}).slice(0,100))if(y.isFile())collect(x.name+"/"+y.name);
  }else if(x.isFile())collect(x.name);
 }
 if(!rec.files.length)review.push({path,reason:"no_top_level_notice_file_found"});
 if(/LGPL|GPL|MPL|CC-BY|SEE LICENSE/i.test(String(meta.license??"")))review.push({path,reason:"specific_obligation_review"});
 records.push(rec);
}
const result={schema_version:1,source_package:lock.name,locked_entries:Object.keys(lock.packages).length-1,installed_entries:records.length,absent_entries:missing.length,original_notice_files:records.reduce((n,r)=>n+r.files.length,0),review_items:review.length,legal_compliance_verified:false,bundled_inventory_verified:false};
writeFileSync(join(dest,"inventory.json"),JSON.stringify({...result,records,missing,review},null,2)+"\n");
console.log(JSON.stringify(result));
