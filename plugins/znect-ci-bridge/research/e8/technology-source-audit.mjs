// Maintainer-only offline E8 provenance audit; does not establish legal title or novelty.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {fileURLToPath,pathToFileURL} from "node:url";
import {technologyFiles} from "../../scripts/stage-technology-docs.mjs";
export function auditTechnologySources(license,ip,commit,tree){
  const valid=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
  const require=(v,code)=>{if(!v)throw Error(code);};
  const snapshot=ip?.technology_register?.source_snapshot;
  require(valid(snapshot)&&commit?.sha===snapshot&&valid(commit?.tree?.sha)&&tree?.sha===commit.tree.sha&&tree.truncated===false&&Array.isArray(tree.tree),"snapshot_identity");
  const prefix="plugins/znect-ci-bridge/";
  const marker="# Appendix A — Znect CI Bridge technology and attribution register";
  require(typeof license==="string"&&license.split(marker).length===2,"appendix_shape");
  const appendix=license.split(marker)[1];
  require(appendix.includes("Exact source snapshot for all source locators below: ["+snapshot+"]("),"snapshot_locator");
  const objects=new Map();
  for(const entry of tree.tree){
    if(!entry.path?.startsWith(prefix))continue;
    require(!objects.has(entry.path),"duplicate_tree_path");
    objects.set(entry.path,entry);
  }
  const register=ip.technology_register.entries;
  require(Array.isArray(register)&&register.length>0,"register_shape");
  const sections=[...appendix.matchAll(/^### (ZNECT-CIB-TECH-\d{3}) — (.+)\nStatus: (IMPLEMENTED|RESEARCH|REJECTED)\b/gm)];
  require(sections.length===register.length&&new Set(sections.map(x=>x[1])).size===sections.length,"section_inventory");
  let sourceLines=0,pinned=0,occurrences=0;const paths=new Set();
  for(let i=0;i<sections.length;i++){
    const section=sections[i],row=register[i];
    require(section[1]===row.id&&section[2]===row.name&&section[3]===row.status,"section_identity");
    const body=appendix.slice(section.index,sections[i+1]?.index??appendix.length);
    const lines=body.split("\n").filter(l=>l.startsWith("Source:"));
    require(lines.length===(row.status==="REJECTED"?0:1),"source_line_inventory");
    for(const line of lines){
      sourceLines++;
      const part=line.slice(7).split(" Evidence:")[0].trim().replace(/\.$/,"");
      const tokens=part.split(";").map(s=>s.trim());
      let rowPaths=0;
      for(const token of tokens){
        if(/^\[[^\]\n]+\]\(https:\/\/github\.com\/Znect-god\/znect-all-plugins\/blob\/[a-f0-9]{40}\/[^)\n]+\)$/.test(token))continue;
        const match=/^((?:src|research|scripts|deploy)\/[A-Za-z0-9_./-]+\.(?:ts|mjs))(?: \(([a-fA-F0-9]+)\))?$/.exec(token);
        require(match&&!match[1].split("/").some(x=>!x||x==="."||x===".."),"source_locator_shape");
        const entry=objects.get(prefix+match[1]);
        require(entry?.type==="blob"&&["100644","100755"].includes(entry.mode)&&valid(entry.sha),"source_missing_or_not_regular");
        if(match[2]!==undefined){require(valid(match[2])&&match[2]===entry.sha,"source_blob_mismatch");pinned++;}
        paths.add(match[1]);rowPaths++;occurrences++;
      }
      require(rowPaths>0,"source_line_empty");
    }
  }
  return {snapshot,tree_sha:tree.sha,records:register.length,source_lines:sourceLines,source_occurrences:occurrences,unique_source_paths:paths.size,pinned_blob_occurrences:pinned,unpin_occurrences:occurrences-pinned};
}

// Regression controls for the current 14-entry register snapshot.
export function runControls(audit,license,ip,commit,tree){
 const p="plugins/znect-ci-bridge/";
 const tests=[
 ["actual_snapshot",()=>audit(license,ip,commit,tree),null],
 ["truncated_tree",()=>audit(license,ip,commit,{...tree,truncated:true}),"snapshot_identity"],
 ["wrong_tree_identity",()=>audit(license,ip,commit,{...tree,sha:"0".repeat(40)}),"snapshot_identity"],
 ["valid_length_wrong_hash",()=>audit(license.replace(/(src\/events\.ts \()[a-f0-9]{40}/,"$1"+"0".repeat(40)),ip,commit,tree),"source_blob_mismatch"],
 ["missing_unpinned_path",()=>audit(license,ip,commit,{...tree,tree:tree.tree.filter(e=>e.path!==p+"src/providers/contract.ts")}),"source_missing_or_not_regular"],
 ["symlink",()=>audit(license,ip,commit,{...tree,tree:tree.tree.map(e=>e.path===p+"src/events.ts"?{...e,mode:"120000"}:e)}),"source_missing_or_not_regular"],
 ["duplicate_path",()=>audit(license,ip,commit,{...tree,tree:[...tree.tree,tree.tree.find(e=>e.path===p+"src/events.ts")]}),"duplicate_tree_path"],
 ["path_traversal",()=>audit(license.replace("src/providers/contract.ts","src/../contract.ts"),ip,commit,tree),"source_locator_shape"],
 ["missing_source_line",()=>audit(license.replace(/^Source: src\/events\.ts.*\n/m,""),ip,commit,tree),"source_line_inventory"],
 ["wrong_snapshot",()=>audit(license,ip,{...commit,sha:"0".repeat(40)},tree),"snapshot_identity"]
 ];
 const checked=[];for(const [name,fn,expected] of tests){let err=null;try{fn()}catch(e){err=e.message}if(err!==expected)throw Error("control_failed:"+name);checked.push(name);}
 return checked;
}

// Requires a complete local Git checkout containing the immutable register snapshot.
// Does not fetch, write refs, call providers, or change the working tree.
export function auditCheckout(){
  const root=fileURLToPath(new URL("../../",import.meta.url));
  const license=readFileSync(new URL("../../TECHNOLOGY_LICENSE.md",import.meta.url),"utf8");
  const ip=JSON.parse(readFileSync(new URL("../../IP_RECORD.json",import.meta.url),"utf8"));
  const snapshot=ip?.technology_register?.source_snapshot;
  if(typeof snapshot!=="string"||!/^[a-f0-9]{40}$/.test(snapshot))throw Error("snapshot_identity");
  const git=(...args)=>execFileSync("git",["-C",root,...args],{encoding:"utf8",maxBuffer:8*1024*1024,stdio:["ignore","pipe","pipe"]});
  const sha=git("rev-parse","--verify",snapshot+"^{commit}").trim();
  const treeSha=git("rev-parse","--verify",snapshot+"^{tree}").trim();
  const tree=git("ls-tree","--full-tree","-r","-z",treeSha).split("\0").filter(Boolean).map(row=>{
    const m=/^(\d+) (\w+) ([a-f0-9]{40})\t([^\0]+)$/.exec(row);
    if(!m)throw Error("tree_entry_shape");
    return {mode:m[1],type:m[2],sha:m[3],path:m[4]};
  });
  const commit={sha,tree:{sha:treeSha}},snapshotTree={sha:treeSha,truncated:false,tree};
  const receipt=auditTechnologySources(license,ip,commit,snapshotTree);
  const catalog=JSON.parse(readFileSync(new URL("../../TECHNOLOGY_CATALOG.json",import.meta.url),"utf8"));
  technologyFiles(catalog,ip.technology_register.entries);
  const commercialSnapshot=git("rev-parse","--verify",catalog.source_snapshot+"^{commit}").trim();
  if(commercialSnapshot!==catalog.source_snapshot)throw Error("commercial_snapshot_identity");
  const actual=new Map(git("ls-tree","--full-tree","-r","-z",commercialSnapshot).split("\0").filter(Boolean).map(row=>{const m=/^(\d+) blob ([a-f0-9]{40})\t([^\0]+)$/.exec(row);return m?[m[3],{mode:m[1],sha:m[2]}]:["",null];}));
  let commercialPaths=0;for(const e of catalog.entries)for(const f of e.source_files){const row=actual.get("plugins/znect-ci-bridge/"+f.path);if(!row||!["100644","100755"].includes(row.mode)||row.sha!==f.git_blob_sha1)throw Error("commercial_source_blob_mismatch");commercialPaths++;}
  let implementedPaths=0;
  for(const e of catalog.entries)for(const x of e.implemented_extensions??[]){
   if(git("rev-parse","--verify",x.source_revision+"^{commit}").trim()!==x.source_revision)throw Error("extension_snapshot_identity");
   for(const f of x.source_files){const path="plugins/znect-ci-bridge/"+f.path;const row=git("ls-tree","--full-tree",x.source_revision,"--",path).trim();if(row!=="100644 blob "+f.git_blob_sha1+"\t"+path)throw Error("extension_source_blob_mismatch");
    const bytes=execFileSync("git",["-C",root,"cat-file","blob",f.git_blob_sha1],{maxBuffer:8*1024*1024});if(createHash("sha256").update(bytes).digest("hex")!==f.sha256)throw Error("extension_source_sha256_mismatch");implementedPaths++;}
   for(const [path,hash] of [[x.verification.receipt_path,x.verification.receipt_blob],[x.verification.client_receipt_path,x.verification.client_receipt_blob]]){if(git("rev-parse",x.source_revision+":plugins/znect-ci-bridge/"+path).trim()!==hash)throw Error("extension_receipt_blob_mismatch");}
  }
  return {...receipt,commercial_snapshot:commercialSnapshot,commercial_source_occurrences:commercialPaths,implemented_extension_sources:implementedPaths,controls:runControls(auditTechnologySources,license,ip,commit,snapshotTree)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(JSON.stringify(auditCheckout(),null,2));}catch(e){console.error("Technology source audit FAILED (missing history or invalid evidence)");process.exitCode=1;}
}
