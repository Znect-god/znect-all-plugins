// One public-candidate build entrypoint. No live upload, secrets or production mutations.
import {execFileSync} from "node:child_process";
import {readFileSync,mkdtempSync,rmSync,realpathSync,existsSync} from "node:fs";
import {dirname,join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-dev";
const remote="https://github.com/"+repo+".git",api="https://api.github.com/repos/"+repo+"/actions/";
const required=["TypeScript, tests, audit and Worker dry-run","Independent standard package","Independent mcp package","Unified verified source candidate (not release)"];
const validSha=s=>typeof s==="string"&&/^[a-f0-9]{40}$/.test(s);
export function verifyIdentity(env,checkout,tip){
 if(env.WORKERS_CI!=="1"||env.WORKERS_CI_BRANCH!==branch)throw Error("Wrong Cloudflare build branch");
 if(!validSha(checkout)||env.WORKERS_CI_COMMIT_SHA!==checkout||tip!==checkout)throw Error("Stale or mismatched Cloudflare checkout");
 return checkout;
}
export async function verifyChecks(sha,get){
 if(!validSha(sha))throw Error("Invalid SHA");
 const data=await get("workflows/znect-ci-bridge.yml/runs?event=push&head_sha="+sha+"&per_page=30");
 if(!Array.isArray(data.workflow_runs))throw Error("Invalid CI response");
 for(const r of data.workflow_runs){
  if(r.head_sha!==sha||r.head_branch!==branch||r.event!=="push"||r.head_repository?.full_name!==repo||r.status!=="completed"||r.conclusion!=="success"||!Number.isSafeInteger(r.id))continue;
  const jobs=await get("runs/"+r.id+"/jobs?filter=latest&per_page=100");
  if(!Array.isArray(jobs.jobs))throw Error("Invalid CI jobs");
  if(required.every(n=>jobs.jobs.filter(x=>x.name===n).length===1&&jobs.jobs.some(x=>x.name===n&&x.status==="completed"&&x.conclusion==="success")))return r.id;
 }
 throw Error("Exact-revision engineering CI not passed; no upload");
}
export function configForSource(template){
 const config=template.replace('main = "../../src/public-worker.ts"','main = "src/public-worker.ts"').replace('\ncwd = "../.."','');
 if(config===template||!config.includes('name = "znect-ci-bridge-public-candidate"')||!config.includes('workers_dev = false')||!config.includes('preview_urls = false')||/\[\[?(?:triggers|routes)\]?\]/.test(config))throw Error("Unsafe public configuration");
 return config;
}
const git=(cwd,args)=>execFileSync("git",args,{cwd,encoding:"utf8",timeout:60000}).trim();
const get=async path=>{
 const r=await fetch(api+path,{headers:{Accept:"application/vnd.github+json","User-Agent":"Znect-Public-Candidate"},redirect:"error",signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error("GitHub CI verification unavailable: HTTP "+r.status);
 return r.json();
};
const run=(cmd,args,cwd)=>execFileSync(cmd,args,{cwd,stdio:"inherit",timeout:600000});
async function main(){
 const args=process.argv.slice(2),local=args.length===1&&args[0]==="--local-check";
 if(args.length&&!local)throw Error("Only --local-check is supported; uploads are disabled");
 const here=realpathSync(dirname(fileURLToPath(import.meta.url))),root=realpathSync(join(here,"../.."));
 const top=git(root,["rev-parse","--show-toplevel"]);
 if(realpathSync(join(top,"plugins/znect-ci-bridge"))!==root)throw Error("Unexpected repository layout");
 const sha=git(root,["rev-parse","HEAD"]);
 if(!validSha(sha))throw Error("Invalid checkout SHA");
 const tip=()=>{const line=git(root,["ls-remote",remote,"refs/heads/"+branch]);const m=/^([a-f0-9]{40})\trefs\/heads\/ci-bridge-dev$/.exec(line);if(!m)throw Error("Cannot verify remote branch");return m[1];};
 if(!local){
  verifyIdentity(process.env,sha,tip());
  const id=await verifyChecks(sha,get);
  console.log("Verified public source "+sha+" CI "+id);
 }
 const cfg=readFileSync(join(here,"wrangler.toml"),"utf8");
 if(configForSource(cfg)!==readFileSync(join(root,"wrangler.public.toml"),"utf8"))throw Error("Public compatibility config differs from canonical root");
 if(!existsSync(join(root,"package-lock.json")))throw Error("Missing locked dependencies");
 const temp=mkdtempSync(join(tmpdir(),"znect-public-check-"));
 try{
  run("npm",["ci"],root);
  // Invoke the locked Wrangler directly. Its custom build runs the native test suite.
  run(join(root,"node_modules/.bin/wrangler"),["deploy","--config",join(here,"wrangler.toml"),"--dry-run","--outdir",temp,"--var","ZNECT_PUBLIC_SOURCE_SHA:"+sha],here);
  if(!existsSync(join(temp,"public-worker.js")))throw Error("Expected public entry bundle not generated");
  if(!local)verifyIdentity(process.env,sha,tip());
  console.log(JSON.stringify({source_sha:sha,worker:"znect-ci-bridge-public-candidate",dry_run:true,uploaded:false,activated:false,local_fixture:local}));
 }finally{rmSync(temp,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("FAIL: "+e.message);process.exitCode=1;});
