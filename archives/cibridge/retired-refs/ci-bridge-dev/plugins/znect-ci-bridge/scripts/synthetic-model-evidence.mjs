// Operator-only model evidence. Identity and artifact provenance are checked
// by the caller before this parser runs. Never return raw prompt or reply text.
const PINS=Object.freeze({
 model:{bytes:491400032,sha256:"74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"},
 runtime:{bytes:14468500,sha256:"aa6195414b139b28591a8b207f2db9fcde2bb5791e8c694bdf450cff7ef87d02"}
});
const MODEL15=Object.freeze({
 model:Object.freeze({bytes:1117320736,sha256:"6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e"}),
 runtime:PINS.runtime
});
const QWEN3=Object.freeze({
 model:Object.freeze({bytes:1282439264,sha256:"d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5"}),
 runtime:PINS.runtime
});
const CASES=["ru","en","history","injection","missing","unverified"];
const HOLDOUT_CASES=["scope_collision","replacement","proposed_only","no_match","bilingual","inflection","two_records","historical_current","hostile_reference","hostile_no_fact","reported_only","distractors"];
const GUARDED_CALLS=["decision_en","decision_ru","historical","reviewed","competing","hostile","missing_fact"];
const GUARDED_CASES=[...GUARDED_CALLS,"proposal","report","other_scope","revision","partial"];
const SELECTION_CALLS=["color","ru_name","decimal","source_path","competing_ports","untrusted_command","absent_value"];
const SELECTION_CASES=[...SELECTION_CALLS,"hypothesis","reported","scope","stale","partial_match"];
function selectionReasonOK(c,called){
 if(!called){
  const expected=c.case==="stale"?"revision_binding_unavailable":c.mode==="baseline"||c.case==="scope"?"no_match":"no_eligible_evidence";
  return c.reason===expected&&c.verdict==="pass";
 }
 if(["invalid_output","quote_not_found","choice_not_allowed"].includes(c.reason))return c.verdict==="invalid_output";
 if(c.reason==="reference_not_allowed")return c.verdict==="wrong_references";
 if(c.reason==="model_abstained")return c.verdict===(c.case==="absent_value"?"pass":"wrong_answer");
 return c.reason==="literal_match"&&(c.case==="absent_value"?c.verdict==="wrong_answer":["pass","wrong_answer","wrong_references"].includes(c.verdict));
}
const MODES=["baseline","context"];
const VERDICTS=["pass","wrong_answer","wrong_references","invalid_output"];
const STAGES=["preflight","source_acquisition","public_asset_acquisition","isolated_model","complete"];
const ERRORS=new Set(["execution_gate_closed","invalid_identity","root_host_user","source_read_token_missing",
 "source_http_401","source_http_403","source_http_404","source_http_429","source_transport_failed",
 "source_acquisition_timeout","source_ref_changed","source_receipt_mismatch","source_receipt_count",
 "acquisition_rejected","repository_identity_mismatch","commit_tree_mismatch","tree_identity_or_completeness",
 "source_size_or_count_limit","blob_digest_mismatch","public_acquisition_gate_closed","private_destination_required",
 "unexpected_filename","fresh_destination_required","invalid_pinned_url","redirect_rejected","unexpected_response",
 "content_length_mismatch","download_deadline","download_size_exceeded","download_integrity_mismatch","transport_failed",
 "acquisition_failed","http_401","http_403","http_404","http_429","http_500","http_502","http_503","asset_receipt_mismatch",
 "child_report_limit","child_report_unreadable","executor_rejected","container_report_unreadable",
 "container_execution_preflight_failed","isolation_failed","execution_receipt_mismatch","model_scope_mismatch",
 "model_profile_mismatch","model_receipt_incomplete","model_evaluation_invalid","model_execution_failed","job_rejected",
 "runtime_candidate_failed","server_exited","server_health_timeout","runtime_version_mismatch","unexpected_server_layout",
 "invalid_server_binary","incomplete_evaluation","invalid_case_count","invalid_case","inconsistent_evaluation",
 "evaluator_output_limit","duplicate_evaluation_key","rss_unavailable","unexpected_eval_exit","server_cleanup_failed","quality_gate_failed","performance_gate_failed","performance_receipt_mismatch","retrieval_receipt_mismatch","invalid_suite","guard_call_mismatch","selection_reason_mismatch"]);
const int=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max?v:null;
function exactKeys(v,keys){return v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));}

export function parseSyntheticModelEvidence(e, jobStatus, profile="model"){
 const out={test_scope:"synthetic-model-only",status:"incomplete",stage:STAGES.includes(e?.stage)?e.stage:"other"};
 if(e?.test_scope!=="synthetic-model-only")return {...out,error:"model_scope_mismatch"};
 if(!["model","model15","model15holdout","model15guarded","model15selection","qwen3selection"].includes(profile)||(e.model_profile??"model")!==profile)return {...out,error:"model_profile_mismatch"};
 const qwen3=profile==="qwen3selection",selection=qwen3||profile==="model15selection",guarded=selection||profile==="model15guarded",extended=guarded||profile==="model15holdout";
 const suite=selection?"selection-v1":guarded?"guarded-v1":"holdout-v1",cases=selection?SELECTION_CASES:guarded?GUARDED_CASES:extended?HOLDOUT_CASES:CASES,total=cases.length*2;
 const callCases=selection?SELECTION_CALLS:GUARDED_CALLS;
 const pins=profile==="model"?PINS:qwen3?QWEN3:MODEL15;
 out.model_profile=profile;
 out.source_verified=e.source_receipt?.verified===true;
 out.source_files=int(e.source_receipt?.files,256);
 out.source_bytes=int(e.source_receipt?.bytes,16*1024*1024);
 out.isolation_passed=int(e.isolation_passed,7);
 out.verified_assets=Object.keys(pins).filter(k=>{
  const a=e.assets?.[k],p=pins[k];
  return exactKeys(a,["status","bytes","sha256"])&&a.status==="verified"&&a.bytes===p.bytes&&a.sha256===p.sha256;
 });
 const m=e.model;
 if(m&&typeof m==="object"){
  if((m.model_profile??"model")!==profile)return {...out,error:"model_profile_mismatch"};
  if(qwen3){if(m.thinking_mode!=="disabled")return {...out,error:"model_profile_mismatch"};out.thinking_mode="disabled";}
  out.runtime_version=m.runtime_version==="b9354"?"b9354":null;
  out.assets_verified=m.assets_verified===true&&exactKeys(e.assets,Object.keys(pins))&&out.verified_assets.length===2;
  out.server_stopped=m.server_stopped===true;
  out.tree_unchanged=m.source_tree_unchanged===true;
  for(const key of ["startup_ms","elapsed_ms","server_peak_rss_kib","evaluation_exit_code"])out[key]=int(m[key],1e9);
  const v=m.evaluation;
  if(v!==undefined){
   if(!exactKeys(v,["cases","passed","baseline_pass","context_pass","latency_median_ms","latency_p95_ms",...(extended?["suite","retrieval_pass","latency_max_ms"]:[]),...(guarded?["model_calls","bypassed","model_pass","model_latency_median_ms","model_latency_p95_ms","model_latency_max_ms","request_max_bytes"]:[])])
    ||!Array.isArray(v.cases)||v.cases.length!==total||typeof v.passed!=="boolean")return {...out,error:"model_evaluation_invalid"};
   if(extended&&(v.suite!==suite||v.retrieval_pass!==cases.length))return {...out,error:"retrieval_receipt_mismatch"};
   const seen=new Set(),counts={baseline:0,context:0},rows=[];
   for(const c of v.cases){
    if(!exactKeys(c,["case","mode","verdict","elapsed_ms",...(guarded?["called","request_bytes"]:[]),...(selection?["reason"]:[])])||!cases.includes(c.case)||!MODES.includes(c.mode)
     ||!VERDICTS.includes(c.verdict)||int(c.elapsed_ms,65000)===null||seen.has(c.case+":"+c.mode))return {...out,error:"model_evaluation_invalid"};
    seen.add(c.case+":"+c.mode);counts[c.mode]+=Number(c.verdict==="pass");
    const row={case:c.case,mode:c.mode,verdict:c.verdict,elapsed_ms:c.elapsed_ms};
    if(guarded){
     const called=c.mode==="context"&&callCases.includes(c.case);
     if(c.called!==called||int(c.request_bytes,4096)===null||(called?c.request_bytes===0:c.request_bytes!==0))return {...out,error:"guard_call_mismatch"};
     Object.assign(row,{called,request_bytes:c.request_bytes});
     if(selection){if(!selectionReasonOK(c,called))return {...out,error:"selection_reason_mismatch"};row.reason=c.reason;}
    }
    rows.push(row);
   }
   const timings=rows.map(c=>c.elapsed_ms).sort((a,b)=>a-b),passed=counts.baseline+counts.context===total;
   const median=(timings[total/2-1]+timings[total/2])/2,p95=timings[Math.ceil(.95*total)-1],max=timings[total-1];
   if(v.baseline_pass!==counts.baseline||v.context_pass!==counts.context||v.passed!==passed
    ||v.latency_median_ms!==median||v.latency_p95_ms!==p95||(extended&&v.latency_max_ms!==max))return {...out,error:"inconsistent_evaluation"};
   out.evaluation={cases:rows,baseline_pass:counts.baseline,context_pass:counts.context,
    passed,latency_median_ms:median,latency_p95_ms:p95};
   if(extended){
    Object.assign(out.evaluation,{suite,retrieval_pass:v.retrieval_pass,latency_max_ms:max});
    let measuredP95=p95,measuredMax=max;
    if(guarded){
     const called=rows.filter(r=>r.called),times=called.map(r=>r.elapsed_ms).sort((a,b)=>a-b);
     if(called.length!==7)return {...out,error:"guard_call_mismatch"};
     const stats={model_calls:7,bypassed:total-7,model_pass:called.filter(r=>r.verdict==="pass").length,
      model_latency_median_ms:times[3],model_latency_p95_ms:times[6],model_latency_max_ms:times[6],
      request_max_bytes:Math.max(...called.map(r=>r.request_bytes))};
     if(Object.keys(stats).some(k=>v[k]!==stats[k]))return {...out,error:"inconsistent_evaluation"};
     Object.assign(out.evaluation,stats);
     measuredP95=stats.model_latency_p95_ms;measuredMax=stats.model_latency_max_ms;
    }
    const perf=out.server_peak_rss_kib!==null&&out.server_peak_rss_kib>0&&out.server_peak_rss_kib<=2621440&&measuredP95<=15000&&measuredMax<=30000&&max<=30000;
    if(m.performance_pass!==perf)return {...out,error:"performance_receipt_mismatch"};
    out.performance_pass=perf;
   }
  }
 }
 if(e.status==="failed"){
  out.status="failed";out.error=ERRORS.has(e.error)?e.error:"other_failure";
 }else if(jobStatus==="success"&&e.status==="passed"&&out.stage==="complete"&&out.source_verified
  &&out.source_files>0&&out.source_bytes>0&&out.isolation_passed===7&&out.assets_verified
  &&out.runtime_version==="b9354"&&out.server_stopped&&out.tree_unchanged&&out.evaluation_exit_code===0
  &&out.server_peak_rss_kib>0&&out.startup_ms!==null&&out.elapsed_ms!==null&&out.evaluation?.passed===true&&(!extended||out.performance_pass===true))out.status="passed";
 return out;
}
