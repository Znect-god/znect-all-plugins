// Generate a standalone Standard template from an integrity-verified unified source candidate.
// No network, account creation, secrets, commits, or deployment.
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { verifyProduct } from "./verify-product.mjs";
import {stageTechnologyDocs} from "./stage-technology-docs.mjs";

export function configureTemplate(pkg, config, worker, rate, previewRate) {
  if (!/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/.test(worker) || ["znect-ci-bridge","znect-ci-bridge-standard"].includes(worker))
    throw Error("Choose a distinct Worker name (3–63 lowercase characters, letters/digits/hyphens).");
  const validRate=v=>typeof v==="string"&&/^[1-9][0-9]{0,15}$/.test(v)&&BigInt(v)<=BigInt(Number.MAX_SAFE_INTEGER);
  if(!validRate(rate)||!validRate(previewRate)||rate===previewRate)throw Error("Choose two distinct, positive, safe-integer namespace IDs unique in your account.");
  if(pkg.name!=="znect-ci-bridge-standard"||typeof config!=="string"||
     !config.includes('main = "src/standard.ts"')||!config.includes('name = "API_RATE_LIMITER"')||
     !config.includes('class_name = "BuildEventStore"')||!config.includes('new_sqlite_classes = ["BuildEventStore"]')||
     /^\s*\[triggers\]/m.test(config)||/^\s*keep_vars\s*=/m.test(config)||
     !/^name = "znect-ci-bridge-standard"$/m.test(config)||
     (config.match(/^namespace_id = "[0-9]+"$/gm)||[]).length!==2)
    throw Error("Unexpected Standard template configuration; review the new source before staging.");
  let i=0;
  const wrangler=config.replace(/^name = "znect-ci-bridge-standard"$/m,'name = "'+worker+'"\nkeep_vars = true')
    .replace(/^namespace_id = "[0-9]+"$/gm,()=> 'namespace_id = "'+[rate,previewRate][i++]+'"');
  const packageJson={...pkg,scripts:{...pkg.scripts,build:"npm run check",deploy:"wrangler deploy"},
    cloudflare:{bindings:{
      ZNECT_SETUP_ADMIN_TOKEN:{description:"Generate a unique cryptographically random setup key (32+ ASCII characters); keep it securely. Enter provider/access tokens in your own Worker after deployment."}
    }}};
  return {packageJson,wrangler};
}
export function stageCloudflareTemplate(input,output,expectedSha,worker,rate,previewRate){
  if(typeof expectedSha!=="string"||!/^[a-f0-9]{40}$/.test(expectedSha))throw Error("A trusted exact source SHA is required.");
  const source=realpathSync(input);
  verifyProduct(source,expectedSha);
  if(!isAbsolute(output)||existsSync(output))throw Error("Use a new absolute destination.");
  const dest=join(realpathSync(dirname(resolve(output))),resolve(output).split(sep).pop());
  const rel=relative(source,dest);
  if(!rel||(!rel.startsWith(".."+sep)&&rel!==".."))throw Error("Destination must be outside the verified candidate.");
  const standard=join(source,"standard");
  const {packageJson,wrangler}=configureTemplate(JSON.parse(readFileSync(join(standard,"package.json"),"utf8")),readFileSync(join(standard,"wrangler.toml"),"utf8"),worker,rate,previewRate);
  mkdirSync(dest);
  try{
    // Explicit roots only; exclude source history, combined/MCP runtime and any operator config.
    for(const name of ["src","test","scripts","tsconfig.json","package-lock.json","LICENSE.md","THIRD_PARTY_NOTICES.md"])cpSync(join(standard,name),join(dest,name),{recursive:true});
    for(const name of ["COPYRIGHT.md","AUTHORS.md","PROVENANCE.md","IP_RECORD.json","SUPPORT.md"])cpSync(join(source,name),join(dest,name));
    stageTechnologyDocs(source,dest);
    mkdirSync(join(dest,"documentation"),{recursive:true});
    cpSync(join(source,"README_FOR_AI.md"),join(dest,"README_FOR_AI.md"));
    for(const name of ["AUTONOMOUS_CIRCLECI_FOR_AI.md","SETUP_WIZARD.html","SETUP_WIZARD.md","START_HERE.md","DUAL_EDITION_SETUP.md","PROJECT_REGISTRY.md","RECOVERY_AND_ROLLBACK.md","CLOUDFLARE_TEMPLATE.md","SAVED_CONNECTIONS.md","E9_5_OBSERVED_LOG_CLIENT.md","E9_5_ARTIFACT_CLIENT.md","SHARED_REPAIR_CONTRIBUTION.md"])cpSync(join(source,"documentation",name),join(dest,"documentation",name));
    writeFileSync(join(dest,"package.json"),JSON.stringify(packageJson,null,2)+"\n");
    writeFileSync(join(dest,"wrangler.toml"),wrangler);
    writeFileSync(join(dest,".dev.vars.example"),"ZNECT_SETUP_ADMIN_TOKEN=\n");
    writeFileSync(join(dest,".gitignore"),"node_modules/\ndist/\n.wrangler/\n.dev.vars*\n!.dev.vars.example\n.env*\n!.env.example\nproject-registry.json\n");
    writeFileSync(join(dest,"TEMPLATE.json"),JSON.stringify({format_version:1,source_sha:expectedSha,edition:"standard",status:"engineering_candidate",live_verified:false,contains_credentials:false},null,2)+"\n");
    writeFileSync(join(dest,"README.md"),"# Znect CI Bridge — Standard template\n\nEngineering candidate, not an approved public release. Read LICENSE.md and THIRD_PARTY_NOTICES.md. [Support the original author](SUPPORT.md). Follow documentation/CLOUDFLARE_TEMPLATE.md and open documentation/SETUP_WIZARD.html locally. This template has no secrets, registered projects, Cron triggers, or MCP runtime. Set only the setup key in Cloudflare, then open the Worker first-run page to enter your own credentials and projects. No real deployment is implied by generation.\n");
    return {destination:dest,source_sha:expectedSha,live_verified:false};
  }catch(error){rmSync(dest,{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length!==8)throw Error("Usage: node stage-cloudflare-template.mjs VERIFIED_PRODUCT NEW_ABSOLUTE_DIR EXPECTED_SHA WORKER_NAME RATE_ID PREVIEW_RATE_ID");
    console.log(JSON.stringify(stageCloudflareTemplate(...process.argv.slice(2)),null,2));
  }catch(error){console.error("FAIL: "+(error instanceof Error?error.message:"Template generation failed."));process.exitCode=1;}
}
