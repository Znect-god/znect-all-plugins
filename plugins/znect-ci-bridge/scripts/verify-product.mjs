// Offline integrity verification. Run only from a trusted checkout or trusted verifier copy.
import { readFileSync,readdirSync,lstatSync,realpathSync } from "node:fs";
import { resolve,join,relative,sep } from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import {verifyTechnologyDocs} from "./stage-technology-docs.mjs";
const fail=message=>{throw new Error(message);};
const sha=/^[a-f0-9]{40}$/;
const hash=path=>createHash("sha256").update(readFileSync(path)).digest("hex");
// Verify the machine-readable provenance index against the actual license appendix.
// This detects missing/inconsistent records, not legal title or authenticity.
export function verifyTechnologyRegister(license,ip){
  const reg=ip?.technology_register;
  if(!Buffer.isBuffer(license)||!reg||reg.record_id!=="ZNECT-IP-0001-A"||
     reg.appendix!=="TECHNOLOGY_LICENSE.md — Appendix A"||reg.license_terms_changed!==true||ip?.technology_license?.id!=="LicenseRef-ZTAL-1.0"||
     !sha.test(reg.source_snapshot||"")||!sha.test(reg.license_revision||"")||!sha.test(reg.license_git_blob_sha1||""))fail("Missing or invalid technology register.");
  const text=license.toString("utf8"),marker="# Appendix A — Znect CI Bridge technology and attribution register";
  if(text.split(marker).length!==2)fail("Missing or duplicate license technology appendix.");
  const blob=createHash("sha1").update("blob "+license.length+"\0").update(license).digest("hex");
  if(blob!==reg.license_git_blob_sha1)fail("License provenance digest mismatch.");
  const rows=[...text.matchAll(/^### (ZNECT-CIB-TECH-\d{3}) — (.+)\nStatus: (IMPLEMENTED|RESEARCH|REJECTED)\b/gm)].map(x=>({id:x[1],name:x[2],status:x[3]}));
  if(!Array.isArray(reg.entries)||rows.length<14||rows.length!==reg.entries.length||
     new Set(rows.map(x=>x.id)).size!==rows.length||
     rows.some((row,i)=>row.id!==reg.entries[i]?.id||row.name!==reg.entries[i]?.name||row.status!==reg.entries[i]?.status))fail("Technology register inventory mismatch.");
  // Every explicit source blob locator must be a complete Git SHA-1.
  const sourceLocators=[...text.matchAll(/((?:src|research|scripts|deploy)\/[A-Za-z0-9_./-]+\.(?:ts|mjs)) \(([a-fA-F0-9]+)\)/g)];
  if(!sourceLocators.length||sourceLocators.some(x=>!sha.test(x[2])))fail("Invalid technology source blob locator.");
  return rows.length;
}
export function verifyProduct(directory,expectedSourceSha){
  if(typeof directory!=="string"||!directory)fail("Specify the extracted candidate directory.");
  if(expectedSourceSha!==undefined&&!sha.test(expectedSourceSha))fail("Invalid expected source SHA.");
  const supplied=resolve(directory);
  if(!lstatSync(supplied).isDirectory()||lstatSync(supplied).isSymbolicLink())fail("Candidate root must be a real directory.");
  const root=realpathSync(supplied);
  const files=new Set();
  function walk(dir){
    for(const item of readdirSync(dir,{withFileTypes:true})){
      const full=join(dir,item.name);
      const path=relative(root,full).split(sep).join("/");
      if(!/^[A-Za-z0-9._/-]+$/.test(path)||path.split("/").some(x=>!x||x==="."||x===".."||x.startsWith(".")||x==="node_modules"))fail("Unexpected candidate path.");
      if(item.isSymbolicLink())fail("Symbolic links are forbidden.");
      if(item.isDirectory()){walk(full);continue;}
      if(!item.isFile())fail("Unexpected candidate filesystem entry.");
      files.add(path);
      if(files.size>1000)fail("Candidate file count exceeded.");
    }
  }
  walk(root);
  const sumsPath=join(root,"SHA256SUMS");
  if(!files.has("SHA256SUMS")||lstatSync(sumsPath).size>200000)fail("Missing or oversized checksum manifest.");
  const expected=new Map();
  for(const line of readFileSync(sumsPath,"utf8").trimEnd().split("\n")){
    const match=/^([a-f0-9]{64})  ([A-Za-z0-9._/-]+)$/.exec(line);
    if(!match||match[2]==="SHA256SUMS"||match[2].startsWith("/")||match[2].split("/").some(x=>!x||x==="."||x===".."||x.startsWith("."))||expected.has(match[2]))fail("Invalid or duplicate checksum path.");
    expected.set(match[2],match[1]);
  }
  files.delete("SHA256SUMS");
  if(expected.size!==files.size)fail("Candidate file inventory mismatch.");
  for(const path of files){
    if(!expected.has(path))fail("Unlisted candidate file.");
    const full=join(root,path);
    if(lstatSync(full).size>10000000||hash(full)!==expected.get(path))fail("Candidate checksum mismatch: "+path);
  }
  const required=["README_FOR_AI.md","standard/README_FOR_AI.md","mcp/README_FOR_AI.md","documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md","standard/documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md","mcp/documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md","SUPPORT.md","standard/SUPPORT.md","mcp/SUPPORT.md","standard/AUTHORS.md","mcp/AUTHORS.md","documentation/BRANCH_POLICY.md","documentation/RELEASE_2_0_0.md","PRODUCT.json","plugin.json","README.md","LICENSE.md","THIRD_PARTY_NOTICES.md","standard/LICENSE.md","standard/THIRD_PARTY_NOTICES.md","mcp/LICENSE.md","mcp/THIRD_PARTY_NOTICES.md","scripts/verify-product.mjs","scripts/check-edition-lock.mjs","documentation/START_HERE.md","documentation/RECOVERY_AND_ROLLBACK.md","documentation/PROJECT_REGISTRY.md","documentation/RELEASE_AUDIT.md","COPYRIGHT.md","AUTHORS.md","PROVENANCE.md","IP_RECORD.json","standard/package.json","standard/package-lock.json","standard/wrangler.toml","standard/src/standard.ts","standard/src/managed-setup.ts","standard/src/setup-ui.ts","standard/test/managed-setup.test.ts","standard/scripts/two-project-live-probe.mjs","standard/test/two-project-live-probe.test.ts","standard/src/configured-relay.ts","standard/scripts/configured-relay.mjs","standard/scripts/configured-relay.d.mts","standard/test/configured-relay.node.mjs","standard/test/configured-relay-runtime.test.ts","standard/scripts/workerd-relay-smoke.mjs","standard/scripts/browser-acceptance.mjs","documentation/CONFIGURED_RELAY.md","documentation/REPOSITORY_TOPOLOGY.md","documentation/SETUP_WIZARD.md","documentation/SETUP_WIZARD.html","documentation/CLOUDFLARE_TEMPLATE.md","scripts/stage-cloudflare-template.mjs","mcp/package.json","mcp/package-lock.json","mcp/editions/mcp/src/remote.ts"];
  for(const path of required)if(!files.has(path))fail("Missing required candidate file: "+path);
  // The host-only artifact producer/receiver and regression suite are required
  // only in the independently installable Standard runtime, not the MCP-only edition.
  for(const path of ["scripts/owner-enrolled-artifact.mjs","scripts/owner-enrolled-artifact-scheduler.mjs","scripts/owner-enrolled-artifact-scheduler.d.mts","scripts/test-owner-enrolled-artifact.mjs","test/owner-enrolled-artifact.node.mjs"]){
    if(!files.has("standard/"+path)||files.has("mcp/"+path))fail("Owner artifact relay layout mismatch: "+path);
  }
  const clients=["scripts/observed-log-client.mjs","scripts/artifact-client.mjs","scripts/observed-run-report.mjs","scripts/run-report-client.mjs","documentation/FULL_RUN_REPORT.md","documentation/E9_5_OBSERVED_LOG_CLIENT.md","documentation/E9_5_ARTIFACT_CLIENT.md"];
  for(const path of clients){
    if(!files.has(path)||!files.has("standard/"+path)||files.has("mcp/"+path))fail("Direct client layout mismatch: "+path);
    if(hash(join(root,path))!==hash(join(root,"standard",path)))fail("Direct client edition mismatch: "+path);
  }
  // The independently installable Standard check includes all three direct
  // Web client regression suites, not the engineering-only Worker harness.
  for(const path of ["test/observed-log-client.node.mjs","test/artifact-client.node.mjs","test/run-report-client.node.mjs"]){
    if(!files.has("standard/"+path)||files.has("mcp/"+path))fail("Direct client test layout mismatch: "+path);
  }
  // The decoder belongs to both independent runtimes. Only the executable
  // direct Web clients remain Standard-only.
  for(const path of ["scripts/report-json.mjs","scripts/report-json.d.mts"]){
    if(!files.has("standard/"+path)||!files.has("mcp/"+path))fail("Shared decoder layout mismatch: "+path);
    if(hash(join(root,"standard",path))!==hash(join(root,"mcp",path)))fail("Shared decoder edition mismatch: "+path);
    if(path.endsWith(".mjs")){
      if(!files.has(path))fail("Shared decoder layout mismatch: "+path);
      if(hash(join(root,path))!==hash(join(root,"standard",path)))fail("Shared decoder edition mismatch: "+path);
    }
  }
  for(const path of ["scripts/repair-contribution.mjs","documentation/SHARED_REPAIR_CONTRIBUTION.md"]){
    if(!files.has(path)||!["standard","mcp"].every(mode=>files.has(mode+"/"+path)&&hash(join(root,mode,path))===hash(join(root,path))))fail("Repair contribution layout mismatch: "+path);
  }
  for(const mode of ["standard","mcp"])if(!files.has(mode+"/test/repair-contribution.node.mjs"))fail("Missing repair contribution test: "+mode);
  const guide=hash(join(root,"README_FOR_AI.md"));
  for(const file of ["documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md","standard/README_FOR_AI.md","mcp/README_FOR_AI.md","standard/documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md","mcp/documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md"])if(hash(join(root,file))!==guide)fail("AI guide mismatch: "+file);
  for(const mode of ["standard","mcp"]){
    for(const doc of ["DUAL_EDITION_SETUP.md","PROJECT_REGISTRY.md","RECOVERY_AND_ROLLBACK.md",...(mode==="mcp"?["MCP_REMOTE_ACCEPTANCE.md"]:["CONFIGURED_RELAY.md","SETUP_WIZARD.md","SAVED_CONNECTIONS.md","STANDARD_RUNTIME_ACCEPTANCE.md"])])if(!files.has(mode+"/documentation/"+doc))fail("Missing independent edition setup document: "+mode+"/"+doc);
    if(!files.has(mode+"/README.md"))fail("Missing independent edition README: "+mode);
  }
  if([...files].some(p=>p.endsWith("/MAINTAINER_AI.md")))fail("Internal AI instructions are not a public package entry.");
  const json=path=>JSON.parse(readFileSync(join(root,path),"utf8"));
  const product=json("PRODUCT.json"),plugin=json("plugin.json");
  const dc=product.direct_clients;
  if(!dc||Object.keys(dc).length!==6||dc.runtime!=="Node.js 22+"||dc.access!=="independent_authorized_web"||dc.logs!=="scripts/observed-log-client.mjs"||dc.artifacts!=="scripts/artifact-client.mjs"||dc.reports!=="scripts/run-report-client.mjs"||dc.hosted_verified!==false)fail("Invalid direct client manifest.");
  const rc=product.repair_contribution;
  if(!rc||Object.keys(rc).length!==4||rc.client!=="scripts/repair-contribution.mjs"||rc.guide!=="documentation/SHARED_REPAIR_CONTRIBUTION.md"||rc.default_enabled!==false||rc.hosted_verified!==false)fail("Invalid repair contribution manifest.");
  const technologyRecords=verifyTechnologyRegister(readFileSync(join(root,"TECHNOLOGY_LICENSE.md")),json("IP_RECORD.json"));
  const technologyDocs=verifyTechnologyDocs(root);
  for(const mode of ["standard","mcp"]){
    const staged=verifyTechnologyDocs(join(root,mode));
    if(staged.length!==technologyDocs.length)fail("Runtime technology guide inventory mismatch.");
    for(const file of ["IP_RECORD.json",...technologyDocs])if(hash(join(root,mode,file))!==hash(join(root,file)))fail("Runtime technology document mismatch: "+file);
  }
  if(plugin.license!=="LicenseRef-ZNCL-1.1")fail("Unexpected non-commercial license.");
  if(product.format_version!==1||product.product_id!=="znect-ci-bridge"||plugin.id!==product.product_id||plugin.version!==product.product_version||product.release_target!==product.product_version||plugin.product_distribution?.release_target!==product.product_version||product.status!=="source_candidate_not_released"||product.live_verified!==false||product.contains_credentials!==false)fail("Invalid product manifest.");
  if(product.source_sha!==null&&(typeof product.source_sha!=="string"||!sha.test(product.source_sha)))fail("Invalid candidate source identity.");
  if(expectedSourceSha!==undefined&&product.source_sha!==expectedSourceSha)fail("Candidate source SHA mismatch.");
  for(const mode of ["standard","mcp"]){
    for(const notice of ["LICENSE.md","THIRD_PARTY_NOTICES.md","AUTHORS.md","SUPPORT.md"])if(hash(join(root,mode,notice))!==hash(join(root,notice)))fail("Runtime license notice mismatch.");
    const pkg=json(mode+"/package.json"),lock=json(mode+"/package-lock.json");
    if(pkg.version!==product.product_version||lock.version!==pkg.version||lock.packages?.[""]?.version!==pkg.version||pkg.name!==lock.name||product.modes?.[mode]?.path!==mode)fail("Runtime version or layout mismatch.");
    // A valid checksum inventory cannot establish that npm can install
    // this independently staged manifest with its exact declared lock.
    // Compare direct dependency maps without depending on JSON member order.
    for(const field of ["dependencies","devDependencies","optionalDependencies","peerDependencies"]){
      const declared=pkg[field]===undefined?{}:pkg[field];
      const root=lock.packages?.[""];
      const locked=root[field]===undefined?{}:root[field];
      const valid=value=>value!==null&&typeof value==="object"&&!Array.isArray(value)&&Object.values(value).every(spec=>typeof spec==="string"&&spec.length>0);
      if(!valid(declared)||!valid(locked)||Object.keys(declared).length!==Object.keys(locked).length||
        Object.keys(declared).some(name=>!Object.hasOwn(locked,name)||declared[name]!==locked[name]))fail("Runtime lock declaration mismatch: "+mode+"/"+field);
    }
    const forbidden=mode==="standard"?/(?:^|\/)node_modules\/(?:@modelcontextprotocol\/[^/]+|agents)(?:\/|$)/:/(?:^|\/)node_modules\/(?:@cloudflare\/[^/]+|wrangler|workerd|miniflare|agents)(?:\/|$)/;
    if(lock.lockfileVersion!==3||Object.keys(lock.packages??{}).some(path=>forbidden.test(path)))fail("Runtime lock isolation mismatch.");
  }
  for(const path of files)if(path.startsWith("standard/editions/mcp/")||path==="standard/src/index.ts"||path==="mcp/wrangler.toml")fail("Runtime isolation mismatch.");
  return {product_id:product.product_id,product_version:product.product_version,source_sha:product.source_sha,files_verified:files.size,technology_records_verified:technologyRecords,integrity:"passed",authenticity_verified:false,live_verified:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{if(process.argv.length<3||process.argv.length>4)fail("Usage: node verify-product.mjs /path/to/candidate [expected-source-sha]");console.log(JSON.stringify(verifyProduct(process.argv[2],process.argv[3]),null,2));}
  catch(error){console.error("FAIL: "+(error instanceof Error?error.message:"Verification failed."));process.exitCode=1;}
}
