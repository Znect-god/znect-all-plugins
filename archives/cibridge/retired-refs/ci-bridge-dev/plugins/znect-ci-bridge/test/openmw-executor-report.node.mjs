import test from "node:test";
import assert from "node:assert/strict";
import {executorMeasurement} from "../scripts/openmw-executor-report.mjs";
const d={project:"znect-openmw-se",request_id:"r",recipe_sha:"sha",build_filesystem:"/tmp",required_free_bytes:20*1024**3,free_bytes:2,linux_x86_64:false,sensitive_env_detected:true,provider_policy_verified:false,native_build_started:false};
test("classifies independent blockers without forwarding arbitrary fields",()=>{
 const m=executorMeasurement(JSON.stringify({...d,extra:"sensitive fixture"}),"r","sha");
 assert.equal(m.next_checks.length,3); assert.ok(!JSON.stringify(m).includes("sensitive fixture"));
});
test("rejects foreign, incomplete and malformed reports",()=>{
 for(const data of [null,{}, {...d,recipe_sha:"other"},{...d,request_id:"other"},{...d,free_bytes:-1},{...d,native_build_started:true}])
   assert.equal(executorMeasurement(JSON.stringify(data),"r","sha"),null);
});
