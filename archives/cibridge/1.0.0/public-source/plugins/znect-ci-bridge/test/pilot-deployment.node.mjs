import test from "node:test";
import assert from "node:assert/strict";
import {verifyBuildIdentity,verifyChecks} from "../scripts/pilot-deploy.mjs";
const sha="a".repeat(40),branch="deploy/cibridge-pilot-verified";
const env={WORKERS_CI:"1",WORKERS_CI_BRANCH:branch,WORKERS_CI_COMMIT_SHA:sha};
const run={id:123,event:"push",head_branch:"work/cibridge-setup-wizard",head_sha:sha,head_repository:{full_name:"Znect-god/znect-all-plugins"}};
const names=["TypeScript, tests, audit and Worker dry-run","Independent standard package","Independent mcp package","Unified verified source candidate (not release)"];
const jobs=names.map(name=>({name,status:"completed",conclusion:"success"}));
const get=(r=run,j=jobs)=>async path=>path.startsWith("workflows/")?{workflow_runs:[r]}:{jobs:j};
test("requires exact Cloudflare build identity",()=>{
 assert.equal(verifyBuildIdentity(env),sha);
 for(const wrong of [{WORKERS_CI:"0"},{WORKERS_CI_BRANCH:"main"},{WORKERS_CI_COMMIT_SHA:"abc"}])assert.throws(()=>verifyBuildIdentity({...env,...wrong}));
});
test("accepts only exact successful four-job push gate",async()=>assert.equal(await verifyChecks(sha,get()),123));
test("rejects foreign revision, PR, branch, repository",async()=>{
 for(const wrong of [{head_sha:"b".repeat(40)},{event:"pull_request"},{head_branch:"main"},{head_repository:{full_name:"other/repo"}}])await assert.rejects(verifyChecks(sha,get({...run,...wrong})));
});
test("rejects missing, failed, unfinished or duplicate checks",async()=>{
 for(const bad of [jobs.slice(1),[{...jobs[0],conclusion:"failure"},...jobs.slice(1)],[{...jobs[0],status:"in_progress"},...jobs.slice(1)],[...jobs,jobs[0]]])await assert.rejects(verifyChecks(sha,get(run,bad)));
});
test("API failure blocks deployment",async()=>assert.rejects(verifyChecks(sha,async()=>{throw Error("offline")})));
