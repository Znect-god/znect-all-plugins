import {test} from "node:test";
import assert from "node:assert/strict";
import {parsePilot,pollPilot} from "../scripts/private-pilot-scheduler.mjs";
const now=Date.parse("2026-11-25T16:00:00.000Z");
const pilot={request_id:"forge-pilot-001",project_id:"znect-forge",build_target:"android-debug",recipe_sha:"a".repeat(40),source_sha:"b".repeat(40),recipe_branch:"work/forge-0.7.0-apk-artifact",not_before:"2026-11-25T15:00:00.000Z",expires_at:"2026-11-25T17:00:00.000Z"};
const run={id:"123e4567-e89b-42d3-a456-426614174001",projectId:"znect-build",commitSha:pilot.recipe_sha,branch:pilot.recipe_branch,createdAt:"2026-11-25T15:30:00.000Z",status:"failed"};
const envelope=runs=>({project:{id:"znect-build",provider:"circleci"},runs});
const invoke=(runs,publish=async()=>({published:true}),extra={})=>pollPilot({enabled:true,config:JSON.stringify(pilot),now,readRuns:async()=>envelope(runs),publish,...extra});
test("disabled or expired performs no I/O",async()=>{
 const fail=()=>{throw Error("unexpected I/O")};
 assert.deepEqual(await invoke([],fail,{enabled:false,readRuns:fail}),{status:"disabled"});
 assert.deepEqual(await invoke([],fail,{now:Date.parse(pilot.expires_at),readRuns:fail}),{status:"outside_window"});
});
test("rejects wrong project, branch, unbounded window and extra fields",()=>{
 for(const patch of [{project_id:"clockwork"},{recipe_branch:"main"},{expires_at:"2026-12-01T00:00:00.000Z"},{other:true}])assert.throws(()=>parsePilot(JSON.stringify({...pilot,...patch}),now));
});
test("only exact in-window SHA and branch; no guesses from missing revision",async()=>{
 const fail=()=>{throw Error("unexpected publish")};
 assert.equal((await invoke([{...run,commitSha:undefined}],fail)).status,"missing_recipe_revision");
 assert.equal((await invoke([{...run,commitSha:"c".repeat(40)}],fail)).status,"recipe_revision_mismatch");
 assert.equal((await invoke([{...run,createdAt:"2026-11-25T14:00:00.000Z"}],fail)).status,"awaiting_exact_run");
 assert.equal((await invoke([{...run,branch:"main"}],fail)).status,"awaiting_exact_run");
 assert.equal((await invoke([{...run,status:"running"}],fail)).status,"awaiting_terminal");
 assert.equal((await invoke([run,{...run,id:"123e4567-e89b-42d3-a456-426614174002"}],fail)).status,"ambiguous_run");
});
test("one exact terminal run yields only scoped immutable request",async()=>{
 const result=await invoke([run],async r=>{assert.deepEqual(r,{request_id:pilot.request_id,project_id:pilot.project_id,build_target:pilot.build_target,recipe_sha:pilot.recipe_sha,source_sha:pilot.source_sha,run_id:run.id});return {published:true};});
 assert.equal(result.status,"published");
 assert.equal((await invoke([run],async()=>({published:false,reason:"already_exists"}))).status,"already_exists");
});

test("unique push request branch must be derived from exact request ID",async()=>{
 const p={...pilot,recipe_branch:"requests/forge/"+pilot.request_id};
 const result=await invoke([{...run,branch:p.recipe_branch}],async()=>({published:true}),{config:JSON.stringify(p)});
 assert.equal(result.status,"published");
 assert.throws(()=>parsePilot(JSON.stringify({...p,recipe_branch:"requests/forge/forge-other"}),now));
});

test("one-time acceptance branch bound to its date-specific request",()=>{const p={...pilot,request_id:"forge-acceptance-20261125",recipe_branch:"work/forge-0.7.0-once-20261125"};assert.equal(parsePilot(JSON.stringify(p),now).recipe_branch,p.recipe_branch);assert.throws(()=>parsePilot(JSON.stringify({...p,recipe_branch:"work/forge-0.7.0-once-20261126"}),now));});
