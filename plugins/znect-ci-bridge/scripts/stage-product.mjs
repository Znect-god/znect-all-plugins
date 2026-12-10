// Prepare ONE product source distribution with two independently installable runtimes.
// No dependency installation, network access, archive publication or deployment.
import { cpSync,existsSync,mkdirSync,readFileSync,realpathSync,readdirSync,writeFileSync,rmSync } from "node:fs";
import { dirname,isAbsolute,join,relative,resolve,sep } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {stageTechnologyDocs} from "./stage-technology-docs.mjs";
const root=realpathSync(fileURLToPath(new URL("../",import.meta.url)));
const output=process.argv[2];
if(!output||!isAbsolute(output)||process.argv.length!==3)throw Error("Usage: node scripts/stage-product.mjs /absolute/new-directory");
const dest=resolve(output);
if(existsSync(dest))throw Error("Destination must not exist.");
const parent=realpathSync(dirname(dest));
const canonical=join(parent, dest.split(sep).pop());
const rel=relative(root,canonical);
if(rel===""||(!rel.startsWith(".."+sep)&&rel!==".."))throw Error("Destination must be outside source.");
const readJson=path=>JSON.parse(readFileSync(join(root,path),"utf8"));
const plugin=readJson("plugin.json");
const version=plugin.version;
let sourceSha=null;
try {
  const git=(args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();
  const head=git(["rev-parse","HEAD"]);
  if(/^[a-f0-9]{40}$/.test(head)&&!git(["status","--porcelain","--untracked-files=all","--","."]))sourceSha=head;
}catch{/* Non-Git or dirty source is not exact-SHA evidence. */}
if(plugin.license!=="LicenseRef-ZNCL-1.1")throw Error("Unexpected non-commercial license.");
if(plugin.id!=="znect-ci-bridge"||typeof version!=="string"||!/^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/i.test(version))throw Error("Invalid product version.");
const versionSource=readFileSync(join(root,"src/bridge-info.ts"),"utf8");
if(!versionSource.includes('export const BRIDGE_VERSION = "'+version+'";'))throw Error("Runtime version does not match product version.");
if(plugin.product_distribution?.release_target!==version)throw Error("Release target mismatch.");
const rootPkg=readJson("package.json"),rootLock=readJson("package-lock.json");
if(rootPkg.version!==version||rootLock.version!==version||rootLock.packages?.[""]?.version!==version||rootPkg.name!==rootLock.name)throw Error("Root package version mismatch.");
for(const mode of ["standard","mcp"]){
  const pkg=readJson("editions/"+mode+"/package.json");
  const lock=readJson("editions/"+mode+"/package-lock.json");
  if(pkg.version!==version||lock.version!==version||lock.packages?.[""]?.version!==version||pkg.name!==lock.name)throw Error("Version mismatch in "+mode);
}
mkdirSync(canonical);
try{
  for(const mode of ["standard","mcp"]){
    execFileSync(process.execPath,[join(root,"scripts/stage-edition.mjs"),mode,join(canonical,mode)],{stdio:"inherit"});
  }
  mkdirSync(join(canonical,"documentation"));
  const docs=["AUTONOMOUS_CIRCLECI_FOR_AI.md","PROJECT_REGISTRY.md","RELEASE_AUDIT.md","UNIFIED_PRODUCT_ARCHITECTURE.md","DUAL_EDITION_SETUP.md","STANDARD_RUNTIME_ACCEPTANCE.md","MCP_REMOTE_ACCEPTANCE.md","FORGE_HANDOFF_CONTRACT.md","IMPLEMENTATION_ROADMAP.md","UI_ACCEPTANCE.md","RELEASE_ACCEPTANCE_MATRIX.md","START_HERE.md","RECOVERY_AND_ROLLBACK.md","PRIVATE_REPORT_RELAY.md","CONFIGURED_RELAY.md","REPOSITORY_TOPOLOGY.md","SETUP_WIZARD.md","SETUP_WIZARD.html","CLOUDFLARE_TEMPLATE.md","SAVED_CONNECTIONS.md","PUBLIC_SESSIONS.md","RELEASE_1_0_0.md","RELEASE_2_0_0.md","BRANCH_POLICY.md","E9_5_OBSERVED_LOG_CLIENT.md","E9_5_ARTIFACT_CLIENT.md","FULL_RUN_REPORT.md","SHARED_REPAIR_CONTRIBUTION.md"];
  for(const doc of docs)cpSync(join(root,"documentation",doc),join(canonical,"documentation",doc));
  cpSync(join(root,"README_FOR_AI.md"),join(canonical,"README_FOR_AI.md"));
  for(const name of ["LICENSE.md","THIRD_PARTY_NOTICES.md","COPYRIGHT.md","AUTHORS.md","PROVENANCE.md","IP_RECORD.json","plugin.json","SUPPORT.md"])cpSync(join(root,name),join(canonical,name));
  stageTechnologyDocs(root,canonical);
  mkdirSync(join(canonical,"scripts"));
  for(const script of ["verify-product.mjs","check-edition-lock.mjs","stage-cloudflare-template.mjs","stage-technology-docs.mjs","observed-log-client.mjs","artifact-client.mjs","observed-run-report.mjs","run-report-client.mjs","report-json.mjs","repair-contribution.mjs"])cpSync(join(root,"scripts",script),join(canonical,"scripts",script));
  const manifest={format_version:1,product_id:plugin.id,product_version:version,source_sha:sourceSha,status:"source_candidate_not_released",release_target:version,
    modes:{standard:{path:"standard",runtime:"Cloudflare Worker",requires_mcp:false,commands:["npm ci","npm run check","npm run dry-run"]},
      mcp:{path:"mcp",runtime:"Node.js",requires_worker:false,commands:["npm ci","npm run check"],optional_commands:["npm run stdio","npm run http","npm run https"]}},
    direct_clients:{runtime:"Node.js 22+",access:"independent_authorized_web",logs:"scripts/observed-log-client.mjs",artifacts:"scripts/artifact-client.mjs",reports:"scripts/run-report-client.mjs",hosted_verified:false},
    repair_contribution:{client:"scripts/repair-contribution.mjs",guide:"documentation/SHARED_REPAIR_CONTRIBUTION.md",default_enabled:false,hosted_verified:false},
    simultaneous_supported:true,live_verified:false,contains_credentials:false};
  writeFileSync(join(canonical,"PRODUCT.json"),JSON.stringify(manifest,null,2)+"\n");
  writeFileSync(join(canonical,"README.md"),"# Znect CI Bridge "+version+"\n\nOne product, two connection modes. Read documentation/START_HERE.md first, then UNIFIED_PRODUCT_ARCHITECTURE.md and DUAL_EDITION_SETUP.md. For AI developers read README_FOR_AI.md (universal Cibridge 2.0 instructions). Read LICENSE.md and THIRD_PARTY_NOTICES.md. ZNCL-1.1 permits non-commercial redistribution subject to attribution and notices. [Support the original author](SUPPORT.md). Stable package acceptance pending. Verify integrity before installing. Install only the required runtime under standard/ or mcp/; both can run independently. Optional dependency-free Node 22+ Web clients: documentation/E9_5_OBSERVED_LOG_CLIENT.md and documentation/E9_5_ARTIFACT_CLIENT.md. They require a separately authorized compatible 2.0 Web endpoint; real hosted/client acceptance remains open. This is source staging, not a released or deployed package. No credentials are included.\n");
  const files=[];
  function walk(dir){
    for(const entry of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
      const path=join(dir,entry.name);
      if(entry.isDirectory())walk(path);
      else if(entry.isFile())files.push(createHash("sha256").update(readFileSync(path)).digest("hex")+"  "+relative(canonical,path).split(sep).join("/"));
      else throw Error("Unexpected staged filesystem entry.");
    }
  }
  walk(canonical);writeFileSync(join(canonical,"SHA256SUMS"),files.join("\n")+"\n");
  console.log("Staged one product "+version+" (two optional runtimes), no deployment.");
}catch(error){rmSync(canonical,{recursive:true,force:true});throw error;}
