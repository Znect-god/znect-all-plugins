// Build an offline public Worker candidate from a clean exact revision. Never deploy.
import {stageCombined} from "./stage-combined-template.mjs";
import {readFileSync,writeFileSync,readdirSync,rmSync,lstatSync} from "node:fs";
import {join,relative,sep} from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
export function stagePublic(output,sha,worker,admission,read){
 if(!/^znect-ci-bridge-public-[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(worker)||worker.length>63)throw Error("Choose a distinct public candidate Worker name.");
 const built=stageCombined(output,sha,worker,admission,read),dest=built.destination;
 const path=n=>join(dest,n),put=(n,x)=>writeFileSync(path(n),x);
 try{
  // stageCombined strips the private scheduled publisher and default webhook projects.
  // Public entrypoint still reuses internal read-only handlers.
  for(const name of ["src/public-worker.ts","src/public-sessions.ts","src/public-ui.ts","src/ai-tutor.ts"])if(!lstatSync(path(name)).isFile())throw Error("Missing public runtime source");
  let config=readFileSync(join(root,"deploy/public/wrangler.toml"),"utf8").replace('main = "../../src/public-worker.ts"','main = "src/public-worker.ts"').replace('\ncwd = "../.."','');
  config=config.replace('name = "znect-ci-bridge-public-candidate"','name = "'+worker+'"').replace('namespace_id = "2026112701"','namespace_id = "'+admission+'"').replace('namespace_id = "2026112702"','namespace_id = "'+read+'"').replace('command = "npm ci && npm run check"','command = "npm run build"');
  if(!config.includes('workers_dev = false')||!config.includes('preview_urls = false')||!config.includes('main = "src/public-worker.ts"')||/\[\[?triggers\]?\]|\[\[?routes\]?\]/.test(config))throw Error("Unsafe public template");
  config=config.replace("[observability]","[vars]\nZNECT_PUBLIC_SOURCE_SHA = \""+sha+"\"\n\n[observability]");
  if(!config.includes('ZNECT_PUBLIC_SOURCE_SHA = "'+sha+'"'))throw Error("Missing configured source marker");
  put("wrangler.toml",config);
  const pkg=JSON.parse(readFileSync(path("package.json"),"utf8"));
  pkg.scripts={build:"tsc --noEmit","dry-run":"wrangler deploy --dry-run"};
  pkg.cloudflare={bindings:{PUBLIC_SESSION_KEY:{description:"Separate 64-character random lowercase hexadecimal runtime secret. Never share or reuse existing Worker secrets."}}};
  put("package.json",JSON.stringify(pkg,null,2)+"\n");
  put(".dev.vars.example","PUBLIC_SESSION_KEY=\n");
  rmSync(path("scripts/combined-template-smoke.mjs"));
  put("scripts/public-live-probe.mjs",readFileSync(join(root,"scripts/public-live-probe.mjs"),"utf8"));
  for(const name of ["PUBLIC_SESSIONS.md","RELEASE_1_0_0.md","PUBLIC_STAGING.md"])put("documentation/"+name,readFileSync(join(root,"documentation",name),"utf8"));
  put("TEMPLATE.json",JSON.stringify({format_version:1,source_sha:sha,product_version:pkg.version,edition:"public",profile:"isolated_sessions",status:"engineering_candidate",live_verified:false,contains_credentials:false,scheduled_relay:false,public_routes_enabled:false},null,2)+"\n");
  put("README.md",[
    "# Znect CI Bridge "+pkg.version+" — isolated public Worker candidate",
    "NOT an approved public service or release. Read LICENSE.md, THIRD_PARTY_NOTICES.md and documentation/PUBLIC_STAGING.md. [Support the original author](SUPPORT.md).",
    "Run npm ci, npm run build and npm run dry-run. This package contains no deployment command, actual credentials, scheduled publisher, enabled route or public hostname. Keep public routes disabled until authorized staging.",
    "Only PUBLIC_SESSION_KEY is required as a runtime secret; user CircleCI tokens are supplied by the session page, not deployment variables. Use a distinct Worker and account-unique rate-limit IDs. Existing private Worker is independent.",
    "The public mode supports manual JSON and compatible static Bearer MCP. Optional OAuth delegation is disabled by default; see documentation/MCP_REMOTE_ACCEPTANCE.md for required isolated staging. Never claim real external AI connectivity without acceptance. AI developers: read documentation/AUTONOMOUS_CIRCLECI_FOR_AI.md. The bridge remains read-only.",
    "After authorized staging, use scripts/public-live-probe.mjs with two previously registered test connections. Compare the health source marker against Cloudflare deployment metadata; the marker alone is not deployment provenance. See documentation/PUBLIC_STAGING.md."
  ].join("\n\n")+"\n");
  const sums=[];
  function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){const full=join(dir,e.name);if(e.isDirectory())walk(full);else if(e.isFile())sums.push(createHash("sha256").update(readFileSync(full)).digest("hex")+"  "+relative(dest,full).split(sep).join("/"));else throw Error("Unexpected source entry");}}
  walk(dest);put("SHA256SUMS",sums.join("\n")+"\n");
  return {destination:dest,source_sha:sha,product_version:pkg.version,public_routes_enabled:false,live_verified:false};
 }catch(e){rmSync(dest,{recursive:true,force:true});throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{if(process.argv.length!==7)throw Error("Usage: node stage-public-template.mjs NEW_ABSOLUTE_DIR SHA PUBLIC_WORKER ADMISSION_RATE_ID READ_RATE_ID");console.log(JSON.stringify(stagePublic(...process.argv.slice(2)),null,2));}catch(e){console.error("FAIL: "+(e instanceof Error?e.message:"staging failure"));process.exitCode=1;}
}
