import {describe,it,expect} from "vitest";
// @ts-expect-error engineering JS helper
import {verifyIdentity,verifyChecks,configForSource} from "../deploy/public/build.mjs";
const sha="a".repeat(40),env={WORKERS_CI:"1",WORKERS_CI_BRANCH:"ci-bridge-dev",WORKERS_CI_COMMIT_SHA:sha};
const names=["TypeScript, tests, audit and Worker dry-run","Independent standard package","Independent mcp package","Unified verified source candidate (not release)"];
const run={head_sha:sha,head_branch:"ci-bridge-dev",event:"push",head_repository:{full_name:"Znect-god/znect-all-plugins"},status:"completed",conclusion:"success",id:12};
const jobs=names.map(name=>({name,status:"completed",conclusion:"success"}));
const fixture=(r=run,j=jobs)=>async(path:string)=>path.startsWith("workflows/")?{workflow_runs:[r]}:{jobs:j};
describe("public build identity and exact CI gate",()=>{
 it("accepts only matching Cloudflare checkout and current branch tip",()=>{
  expect(verifyIdentity(env,sha,sha)).toBe(sha);
  expect(()=>verifyIdentity({...env,WORKERS_CI_BRANCH:"old"},sha,sha)).toThrow("Wrong");
  expect(()=>verifyIdentity(env,sha,"b".repeat(40))).toThrow("Stale");
  expect(()=>verifyIdentity(env,"b".repeat(40),"b".repeat(40))).toThrow("Stale");
 });
 it("requires the exact successful workflow and all four distinct jobs",async()=>{
  expect(await verifyChecks(sha,fixture())).toBe(12);
  await expect(verifyChecks(sha,fixture({...run,head_sha:"b".repeat(40)}))).rejects.toThrow("not passed");
  await expect(verifyChecks(sha,fixture({...run,conclusion:"failure"}))).rejects.toThrow("not passed");
  await expect(verifyChecks(sha,fixture(run,jobs.slice(1)))).rejects.toThrow("not passed");
  await expect(verifyChecks(sha,fixture(run,[...jobs,jobs[0]]))).rejects.toThrow("not passed");
  await expect(verifyChecks(sha,fixture(run,[...jobs.slice(1),{...jobs[0],conclusion:"failure"}]))).rejects.toThrow("not passed");
 });
 it("derives compatibility config but refuses another target or enabled public routes",()=>{
  const base='name = "znect-ci-bridge-public-candidate"\nmain = "../../src/public-worker.ts"\nworkers_dev = false\npreview_urls = false\n[build]\ncwd = "../.."';
  expect(configForSource(base)).toContain('main = "src/public-worker.ts"');
  expect(()=>configForSource(base.replace("workers_dev = false","workers_dev = true"))).toThrow("Unsafe");
  expect(()=>configForSource(base.replace("public-candidate","other"))).toThrow("Unsafe");
  expect(()=>configForSource(base+"\n[[routes]]")).toThrow("Unsafe");
 });
});
