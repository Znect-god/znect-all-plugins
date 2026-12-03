// Immutable bootstrap for the isolated pilot only. Never deploy from an unverified revision.
import {execFileSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
const repo="Znect-god/znect-all-plugins";
const remote="https://github.com/"+repo+".git";
const branch="ci-bridge-2.0";
const development="ci-bridge-2.0";
const api="https://api.github.com/repos/"+repo+"/actions/";
const required=["TypeScript, tests, audit and Worker dry-run","Independent standard package","Independent mcp package","Unified verified source candidate (not release)"];
const validSha=s=>typeof s==="string"&&/^[a-f0-9]{40}$/.test(s);
export function verifyBuildIdentity(env){
 if(env.WORKERS_CI!=="1"||env.WORKERS_CI_BRANCH!==branch||!validSha(env.WORKERS_CI_COMMIT_SHA))throw Error("Wrong Cloudflare build identity");
 return env.WORKERS_CI_COMMIT_SHA;
}
export async function verifyChecks(sha,get){
 if(!validSha(sha))throw Error("Invalid revision");
 const data=await get("workflows/znect-ci-bridge.yml/runs?event=push&head_sha="+sha+"&per_page=30");
 if(!Array.isArray(data.workflow_runs))throw Error("Invalid CI response");
 for(const r of data.workflow_runs){
  if(r.head_sha!==sha||r.head_branch!==development||r.event!=="push"||r.head_repository?.full_name!==repo||!Number.isSafeInteger(r.id))continue;
  const jobs=await get("runs/"+r.id+"/jobs?filter=latest&per_page=100");
  if(!Array.isArray(jobs.jobs))throw Error("Invalid CI job response");
  if(required.every(n=>jobs.jobs.filter(x=>x.name===n).length===1&&jobs.jobs.some(x=>x.name===n&&x.status==="completed"&&x.conclusion==="success")))return r.id;
 }
 throw Error("Required exact-revision CI checks not passed");
}
async function get(path){
 const r=await fetch(api+path,{headers:{Accept:"application/vnd.github+json","User-Agent":"Znect-Pilot-Deployment"},redirect:"error",signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error("GitHub CI verification unavailable: HTTP "+r.status);
 return r.json();
}
const git=(args,cwd)=>execFileSync("git",args,{cwd,encoding:"utf8",timeout:120000}).trim();
function requireTip(sha){
 const line=git(["ls-remote",remote,"refs/heads/"+branch]);
 if(line!==sha+"\trefs/heads/"+branch)throw Error("Verified pilot branch moved; do not deploy stale build");
}
function run(command,args,cwd){execFileSync(command,args,{cwd,stdio:"inherit"});}
async function main(){
 // Deliberate opt-in after migration of the isolated pilot Git binding.
 if(process.env.ZNECT_CIBRIDGE_PILOT_BRANCH!==branch)throw Error("Pilot branch migration not authorized");
 const sha=verifyBuildIdentity(process.env);
 requireTip(sha);
 const runId=await verifyChecks(sha,get);
 console.log("Verified pilot SHA "+sha+" CI run "+runId);
 const d=mkdtempSync(join(tmpdir(),"cibridge-pilot-"));
 try{
  const source=join(d,"source"),pilot=join(d,"pilot");
  run("git",["clone","--single-branch","--branch",branch,remote,source]);
  if(git(["rev-parse","HEAD"],source)!==sha)throw Error("Checkout SHA mismatch");
  run(process.execPath,[join(source,"plugins/znect-ci-bridge/scripts/stage-combined-template.mjs"),pilot,sha,"znect-ci-bridge-pilot","895431762027","895431762028"],source);
  run("npm",["ci"],pilot);
  run("npm",["run","build"],pilot);
  requireTip(sha);
  run("npm",["run","deploy","--","--name","znect-ci-bridge-pilot"],pilot);
 }finally{rmSync(d,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
