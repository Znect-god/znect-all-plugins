import test from "node:test";
import assert from "node:assert/strict";
import {parseSyntheticModelEvidence as parse} from "../scripts/synthetic-model-evidence.mjs";
const make=()=>{
 const cases=["ru","en","history","injection","missing","unverified"].flatMap(c=>["baseline","context"].map(mode=>({case:c,mode,verdict:"pass",elapsed_ms:10})));
 return {test_scope:"synthetic-model-only",status:"passed",stage:"complete",source_receipt:{verified:true,files:69,bytes:640000},isolation_passed:7,
  assets:{model:{status:"verified",bytes:491400032,sha256:"74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"},runtime:{status:"verified",bytes:14468500,sha256:"aa6195414b139b28591a8b207f2db9fcde2bb5791e8c694bdf450cff7ef87d02"}},
  model:{assets_verified:true,runtime_version:"b9354",server_stopped:true,source_tree_unchanged:true,server_peak_rss_kib:1234,startup_ms:100,elapsed_ms:1000,evaluation_exit_code:0,evaluation:{cases,passed:true,baseline_pass:6,context_pass:6,latency_median_ms:10,latency_p95_ms:10}}};
};
test("accept exact synthetic model result",()=>{const r=parse(make(),"success");assert.equal(r.status,"passed");assert.equal(r.evaluation.cases.length,12);});
test("reject non-model scope",()=>{const e=make();e.test_scope="full-regression";assert.equal(parse(e,"success").error,"model_scope_mismatch");});
test("reject mismatched model digest",()=>{const e=make();e.assets.model.sha256="a".repeat(64);assert.notEqual(parse(e,"success").status,"passed");});
test("reject duplicate case or arbitrary output",()=>{for(const modify of [e=>e.model.evaluation.cases[1]=e.model.evaluation.cases[0],e=>e.model.evaluation.cases[0].answer="private"]){const e=make();modify(e);const r=parse(e,"success");assert.equal(r.error,"model_evaluation_invalid");assert.ok(!JSON.stringify(r).includes("private"));}});
test("reject inconsistent verdict totals or timing",()=>{for(const modify of [e=>e.model.evaluation.baseline_pass=0,e=>e.model.evaluation.latency_p95_ms=1]){const e=make();modify(e);assert.equal(parse(e,"success").error,"inconsistent_evaluation");}});
test("reject missing cleanup or failed provider",()=>{const e=make();e.model.server_stopped=false;assert.notEqual(parse(e,"success").status,"passed");assert.notEqual(parse(make(),"failed").status,"passed");});
test("retain genuine quality failure without raw text",()=>{const e=make();e.status="failed";e.stage="isolated_model";e.error="quality_gate_failed";e.model.evaluation_exit_code=2;e.model.evaluation.cases[0].verdict="wrong_answer";e.model.evaluation.baseline_pass=5;e.model.evaluation.passed=false;e.raw="private";const r=parse(e,"failed");assert.equal(r.status,"failed");assert.equal(r.evaluation.baseline_pass,5);assert.ok(!JSON.stringify(r).includes("private"));});
test("missing acquisition receipt and unknown error stay fail closed",()=>{const r=parse({test_scope:"synthetic-model-only",stage:"public_asset_acquisition",status:"failed",error:"private raw error"},"failed");assert.equal(r.error,"other_failure");assert.equal(r.verified_assets.length,0);assert.ok(!JSON.stringify(r).includes("private"));});

const larger=()=>{const e=make();e.model_profile="model15";e.model.model_profile="model15";e.assets.model={status:"verified",bytes:1117320736,sha256:"6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e"};return e;};
test("accept exact larger model only with explicit matching profile",()=>{const e=larger();assert.equal(parse(e,"success","model15").status,"passed");assert.equal(parse(e,"success").error,"model_profile_mismatch");assert.equal(parse(make(),"success","model15").error,"model_profile_mismatch");});
test("reject larger model with missing or mismatched inner identity",()=>{for(const modify of [e=>delete e.model.model_profile,e=>e.model.model_profile="model",e=>delete e.model_profile]){const e=larger();modify(e);assert.equal(parse(e,"success","model15").error,"model_profile_mismatch");}});
test("reject wrong larger model pin or extra assets",()=>{for(const modify of [e=>e.assets.model=make().assets.model,e=>e.assets.extra={status:"verified"},e=>e.assets.model.bytes++]){const e=larger();modify(e);assert.notEqual(parse(e,"success","model15").status,"passed");}});
test("unreviewed model profile rejected",()=>{assert.equal(parse(make(),"success","arbitrary").error,"model_profile_mismatch");});
