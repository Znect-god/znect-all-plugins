// Standalone interactive Combined installer from the exact clean Git checkout.
// No deploy, secrets, legacy scheduled publisher or public release.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync, realpathSync, rmSync, lstatSync } from "node:fs";
import { dirname, join, relative, resolve, isAbsolute, sep } from "node:path";
import { fileURLToPath,pathToFileURL } from "node:url";
import {stageTechnologyDocs} from "./stage-technology-docs.mjs";
const root=realpathSync(fileURLToPath(new URL("../",import.meta.url)));
const git=(args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",maxBuffer:10_000_000});
export function combinedWrangler(worker,rate,previewRate){
 if(!/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/.test(worker)||["znect-ci-bridge","znect-ci-bridge-standard"].includes(worker))throw Error("Choose a unique new Worker name.");
 const valid=v=>typeof v==="string"&&/^[1-9][0-9]{0,15}$/.test(v)&&BigInt(v)<=BigInt(Number.MAX_SAFE_INTEGER);
 if(!valid(rate)||!valid(previewRate)||rate===previewRate)throw Error("Choose distinct account-unique rate limit namespaces.");
 return [
 'name = "'+worker+'"','main = "src/index.ts"','compatibility_date = "2026-11-11"','compatibility_flags = ["nodejs_compat"]','keep_vars = true','',
 '[observability]','enabled = false','','[build]','command = "npm run build"','',
 '[[ratelimits]]','name = "MCP_RATE_LIMITER"','namespace_id = "'+rate+'"','[ratelimits.simple]','limit = 60','period = 60','',
 '[[previews.ratelimits]]','name = "MCP_RATE_LIMITER"','namespace_id = "'+previewRate+'"','[previews.ratelimits.simple]','limit = 60','period = 60','',
 '[[durable_objects.bindings]]','name = "EVENT_STORE"','class_name = "BuildEventStore"','',
 '[[durable_objects.bindings]]','name = "SETUP_STORE"','class_name = "SetupConfigurationStore"','',
 '[[migrations]]','tag = "v1"','new_sqlite_classes = ["BuildEventStore", "SetupConfigurationStore"]','',
 '[[previews.durable_objects.bindings]]','name = "EVENT_STORE"','class_name = "BuildEventStore"','',
 '[[previews.durable_objects.bindings]]','name = "SETUP_STORE"','class_name = "SetupConfigurationStore"',''
 ].join("\n");
}
// Strip only the two reviewed legacy defaults; any source drift fails closed.
export function stripLegacyEventDefaults(source){
 const entries=[
  ['const DEFAULT_WEBHOOK_PROJECT_SLUGS = new Set(["gh/Znect-god/znect-forge"]);','const DEFAULT_WEBHOOK_PROJECT_SLUGS = new Set<string>();'],
  ['const DEFAULT_PROJECT_SLUGS = new Set([\n  "gh/Znect-god/znect-forge",\n  "github/Znect-god/znect-forge"\n]);','const DEFAULT_PROJECT_SLUGS = new Set<string>();']
 ];
 let data=source;
 for(const [before,after] of entries){
  if(data.split(before).length!==2)throw Error("Cannot remove legacy default project safely.");
  data=data.replace(before,after);
 }
 if(data.includes("Znect-god/znect-forge"))throw Error("Cannot remove legacy default project safely.");
 return data;
}
// The owner enrollment control plane belongs only to the owner's internal Worker.
// Interactive and public packages reuse the shared event store but never ship or
// expose the owner enrollment actor, its host secrets, or its private dispatch.
export function stripOwnerRelayControl(source){
 const constructorLine="  constructor(private readonly state: DurableObjectState, private readonly env?: { ZNECT_PROJECT_REGISTRY?: string; ZNECT_RELAY_POLICY?: string; ZNECT_RELAY_ENROLLMENT?: string; ZNECT_RELAY_ENROLLMENT_ENABLED?:string; ZNECT_RELAY_ENROLLED_ARTIFACT_ENABLED?:string; ZNECT_RELAY_ENROLLED_ARTIFACT?:string; ZNECT_PRIVATE_RELAY_ENABLED?: string; ZNECT_PRIVATE_RELAY_GITHUB_TOKEN?: string; EVENT_STORE?: DurableObjectNamespace }) {";
 const safeConstructor="  constructor(private readonly state: DurableObjectState, private readonly env?: { ZNECT_PROJECT_REGISTRY?: string }) {";
 const importLine='import { OWNER_RELAY_CONTROL_ORIGIN, ownerRelayControlName, dispatchOwnerRelayControl } from "../scripts/owner-relay-control-storage.mjs";';
 const startMarker="    // Exact separate owner enrollment actor, activated only by trusted";
 const endLine='    if(url.origin===OWNER_RELAY_CONTROL_ORIGIN)return new Response("Not found",{status:404});';
 if(source.split(importLine).length!==2||source.split(startMarker).length!==2)throw Error("Cannot remove owner relay control safely.");
 const start=source.indexOf(startMarker),end=source.indexOf(endLine,start);
 if(end<0||source.indexOf(endLine,end+endLine.length)>=0)throw Error("Cannot remove owner relay control safely.");
 const block=source.slice(start,end+endLine.length);
 for(const marker of ["ownerRelayControlName(","dispatchOwnerRelayControl(request", "ZNECT_RELAY_ENROLLMENT", "ZNECT_PRIVATE_RELAY_GITHUB_TOKEN", "ZNECT_RELAY_ENROLLMENT_ENABLED", "ZNECT_RELAY_ENROLLED_ARTIFACT_ENABLED"]){if(!block.includes(marker))throw Error("Cannot remove owner relay control safely.");}
 const denied='    if(url.origin==="https://owner-relay-control")return new Response("Not found",{status:404});';
 const withoutOwnerBlock=source.slice(0,start)+denied+source.slice(end+endLine.length);
 if(source.split(constructorLine).length!==2)throw Error("Cannot remove owner relay control safely.");
 const output=withoutOwnerBlock.replace(importLine+"\n","").replace(constructorLine,safeConstructor);
 if(["OWNER_RELAY_CONTROL_ORIGIN","ownerRelayControlName","dispatchOwnerRelayControl","owner-relay-control-storage.mjs","ZNECT_RELAY_ENROLLMENT","ZNECT_RELAY_POLICY","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_RELAY_ENROLLED_ARTIFACT","DurableObjectNamespace"].some(marker=>output.includes(marker)))throw Error("Owner relay control remains in interactive package.");
 if(!output.includes("ZNECT_PROJECT_REGISTRY"))throw Error("Project registry dependency was removed unexpectedly.");
 return output;
}

export function stageCombined(output,sha,worker,rate,previewRate){
 if(!isAbsolute(output)||existsSync(output)||!/^[a-f0-9]{40}$/.test(sha||""))throw Error("Use a new absolute destination and exact source SHA.");
 const wrangler=combinedWrangler(worker,rate,previewRate);
 if(git(["rev-parse","HEAD"]).trim()!==sha||git(["status","--porcelain","--untracked-files=all","--","."]).trim())throw Error("Clean exact source checkout required.");
 const dest=join(realpathSync(dirname(resolve(output))),resolve(output).split(sep).pop()),rel=relative(root,dest);
 if(!rel||(!rel.startsWith(".."+sep)&&rel!==".."))throw Error("Destination must be outside source.");
 const files=git(["ls-files","-z","--","src"]).split("\0").filter(Boolean);
 // Owner-only entry and admission are not shipped in interactive/public packages.
 const exclusions=new Set(["src/standard.ts","src/private-pilot.ts","src/configured-relay.ts","src/native-owner-worker.ts","src/owner-artifact-admission.ts"]);
 // Explicitly reviewed E5 JS runtime modules and their type declarations.
 const runtimeModules=new Set(["src/github-actions-config.mjs","src/github-actions-config.d.mts","src/github-actions-zip.mjs","src/github-actions-zip.d.mts","src/providers/github-actions.mjs","src/providers/github-actions.d.mts"]);
 const write=(path,data)=>{const target=join(dest,path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,data);};
 const read=path=>{const p=join(root,path);if(!lstatSync(p).isFile()||lstatSync(p).isSymbolicLink())throw Error("Unexpected source file.");return readFileSync(p,"utf8");};
 mkdirSync(dest);
 try{
  for(const path of files){
   if(exclusions.has(path))continue;
   if(path!=="src/native-digest.d.ts"&&!runtimeModules.has(path)&&!/^src\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.ts$/.test(path))throw Error("Unexpected runtime path.");
   let data=read(path);
   if(path==="src/index.ts"){
    const before=data;
    data=data.replace('import { runPrivatePilotScheduled } from "./private-pilot";\n',"").replace("resolveSetup,setupEnabled,SetupConfigurationStore","resolveSetup,SetupConfigurationStore").replace(/  async scheduled\(_controller: ScheduledController, env: Env, _ctx: ExecutionContext\): Promise<void> \{\n[\s\S]*?\n  \},\n/,"");
    const marker="    // PRIVATE_RELAY_STATUS_BEGIN\n",end="    // PRIVATE_RELAY_STATUS_END\n";
    if(data.split(marker).length!==2||data.split(end).length!==2||data.indexOf(marker)>=data.indexOf(end))throw Error("Cannot remove private relay status safely.");
    data=data.slice(0,data.indexOf(marker))+data.slice(data.indexOf(end)+end.length);
    data=data.replace('import { summarizeConfiguredRelay, compareConfiguredRelayPolicy } from "./configured-relay";\n',"");
    if(data===before||data.includes("runPrivatePilotScheduled")||data.includes("async scheduled(")||data.includes("compareConfiguredRelayPolicy")||data.includes("summarizeConfiguredRelay")||data.includes("/internal/relay-policy-status"))throw Error("Cannot remove scheduled relay safely.");
   }
   if(path==="src/events.ts"){data=stripLegacyEventDefaults(data);data=stripOwnerRelayControl(data);}
   if(/znect699\.workers\.dev|(?:from\s+["'].*(?:private-pilot|configured-relay|owner-artifact-admission|native-owner-worker))/.test(data))throw Error("Unexpected private relay dependency: "+path);
   write(path,data);
  }
  for(const path of ["package-lock.json","tsconfig.json","LICENSE.md","THIRD_PARTY_NOTICES.md","COPYRIGHT.md","AUTHORS.md","PROVENANCE.md","IP_RECORD.json","SUPPORT.md"])write(path,read(path));
  stageTechnologyDocs(root,dest);
  write("scripts/combined-template-smoke.mjs",read("scripts/combined-template-smoke.mjs"));
  for(const file of ["observed-log-client.mjs","artifact-client.mjs","observed-run-report.mjs","run-report-client.mjs","observed-run-report.d.mts","report-json.mjs","report-json.d.mts","repair-contribution.mjs"])write("scripts/"+file,read("scripts/"+file));
  write("README_FOR_AI.md",read("README_FOR_AI.md"));
  for(const path of ["AUTONOMOUS_CIRCLECI_FOR_AI.md","SETUP_WIZARD.html","SETUP_WIZARD.md","PROJECT_REGISTRY.md","MCP_REMOTE_ACCEPTANCE.md","RECOVERY_AND_ROLLBACK.md","SAVED_CONNECTIONS.md","E9_5_OBSERVED_LOG_CLIENT.md","E9_5_ARTIFACT_CLIENT.md","FULL_RUN_REPORT.md","SHARED_REPAIR_CONTRIBUTION.md"])write("documentation/"+path,read("documentation/"+path));
  const pkg=JSON.parse(read("package.json")),lock=JSON.parse(read("package-lock.json"));
  if(pkg.name!=="znect-ci-bridge"||pkg.name!==lock.name||pkg.version!==lock.version)throw Error("Package/lock mismatch.");
  pkg.scripts={build:"tsc --noEmit",deploy:"wrangler deploy","dry-run":"wrangler deploy --dry-run","test:local":"node scripts/combined-template-smoke.mjs dist/index.js"};
  pkg.cloudflare={bindings:{ZNECT_SETUP_ADMIN_TOKEN:{description:"Generate a unique 32+ character random setup key. Enter other credentials in your own Worker after deployment."}}};
  write("package.json",JSON.stringify(pkg,null,2)+"\n");
  write("wrangler.toml",wrangler);
  write(".dev.vars.example","ZNECT_SETUP_ADMIN_TOKEN=\n");
  write(".gitignore","node_modules/\ndist/\n.wrangler/\n.dev.vars*\n!.dev.vars.example\n.env*\nproject-registry.json\n");
  write("TEMPLATE.json",JSON.stringify({format_version:1,source_sha:sha,edition:"combined",profile:"interactive_only",status:"engineering_candidate",live_verified:false,contains_credentials:false,scheduled_relay:false},null,2)+"\n");
  write("README.md",[
    "# Znect CI Bridge — Combined interactive candidate",
    "Both browser modes: Standard and MCP. Optional external OAuth endpoint. No scheduled publisher or default projects.",
    "This is a candidate from "+sha+", not a public release. Review LICENSE.md and THIRD_PARTY_NOTICES.md. [Support the original author](SUPPORT.md).",
    "1. Choose unique Worker and rate-limit namespace IDs in wrangler.toml before deployment. Review Cloudflare costs.",
    "2. Run npm ci, npm run build and npm run dry-run. Use your own trusted Cloudflare account to deploy only after approval.",
    "3. Add ZNECT_SETUP_ADMIN_TOKEN as a strong random runtime Secret. Open your Worker root, enter own project links and CircleCI token, generate separate web/MCP credentials and save them securely, then Check and connect.",
    "4. Both tabs and Settings use the same origin and theme. External OAuth is optional advanced configuration: documentation/MCP_REMOTE_ACCEPTANCE.md.",
    "5. Confirm live two-project reads, cross-project denial, logs, token replacement, device/browser navigation, and external AI authentication before release.",
    "This interactive profile intentionally excludes scheduled relay code and Cron triggers. Managed configuration does not enable webhook ingress. No credentials, account access or live deployment supplied."
  ].join("\n\n")+"\n");
  return {destination:dest,source_sha:sha,edition:"combined",scheduled_relay:false,live_verified:false};
 }catch(e){rmSync(dest,{recursive:true,force:true});throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{if(process.argv.length!==7)throw Error("Usage: node stage-combined-template.mjs NEW_ABSOLUTE_DIR SHA WORKER RATE PREVIEW_RATE");console.log(JSON.stringify(stageCombined(...process.argv.slice(2)),null,2));}catch(e){console.error("FAIL: "+(e instanceof Error?e.message:"staging failure"));process.exitCode=1;}
}
