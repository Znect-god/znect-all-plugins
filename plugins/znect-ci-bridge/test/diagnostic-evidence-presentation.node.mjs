import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const ui=read("ui.ts"),prefs=read("ui-preferences.ts"),mcp=read("mcp-panel.ts"),job=read("job-diagnostics-ui.ts");
function section(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return s.slice(x,y);}
const web=section(ui,"  function analysisValue(","  async function runAnalysis(");
const mcpViews=section(mcp,"  function formatLine(","  function previewCompact(")+section(mcp,"  function showComparison(","  function compareObserved(");
const dict=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
const valid=section(job,"function validJobId(","\n");
const analysis=section(prefs,"export const RUN_ANALYSIS_HELPER=String.raw\x60","\x60;").split("\x60")[1];
const {decodeRunAnalysis,decodeRunComparison}=new Function(valid+"\n"+analysis+"\nreturn {decodeRunAnalysis,decodeRunComparison};")();
class Node{
 constructor(tag="",cls="",text=""){this.tag=tag;this.className=cls;this.textContent=text;this.children=[];this.listeners={};}
 appendChild(n){this.children.push(n);n.parentNode=this;return n;}
 replaceChildren(...items){this.children=items;for(const n of items)n.parentNode=this;}
 addEventListener(k,f){this.listeners[k]=f;}
}
const flatten=n=>[n,...n.children.flatMap(flatten)];
const coordinates="Evidence coordinates";
const label="Returned evidence coordinates / observed matches";
const scope="Coordinates refer only to inspected excerpts, not full logs.";
const partial="Some observed matches have no returned coordinate.";
const unknown="Observed match count not supplied.";
const zero="No observed matches in the returned finding.";
const testsLabel="Failed / observed test records (not suite totals)";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const p="fixture-project",c="fixture-connection",baseline=id(90),current=id(91);
const fingerprint="cibridge-rules-v1:fixture:demo";
function coords(run,n){return Array.from({length:n},(_,i)=>({run_id:run,job_id:id(1+i),step_num:3,execution:0,stream:"stderr",line_start:10+i,line_end:10+i}));}
function freeze(o){if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
function diagnostic(count,refs){
 const evidence=coords(current,refs);
 const data={service:"znect-ci-bridge",diagnostic_report_version:1,report_format:"compact-v1",delivery:"full",read_only:true,data_trust:"untrusted_ci_output",project:{id:p,provider:"circleci"},connection:{id:c,provider:"circleci"},run:{id:current,projectId:p},completeness:{incomplete:false},intelligent_diagnostics:{status:"available",analysis_version:1,scope:"observed_failed_step_log_excerpts_only",fingerprint_scope:"normalized_rule_signature",evidence_reference_scope:"this_report_only",root_cause_status:"unconfirmed",coverage:{incomplete:false},evidence,findings:[{fingerprint,occurrences:count,confidence:"high",hypothesis:"possible_cause",observation:"pattern_match",recommendation:"fixture recommendation",evidence_ids:evidence.map((_,i)=>i),evidence_limited:refs<count}]}};
 return {data,view:decodeRunAnalysis(data,p,c,current)};
}
function counts(total,failed){return {total,failed,passed:total-failed,skipped:0,unknown:0};}
function pair(n,name,beforeTotal,afterTotal){
 return {workflow_name:"workflow",job_name:name,baseline_job_id:id(100+n),current_job_id:id(200+n),baseline_duration_ms:1000,current_duration_ms:1200,delta_duration_ms:200,observed_test_records:beforeTotal===null?null:{baseline:counts(beforeTotal,2),current:counts(afterTotal,2),delta_failed:0,delta_total:afterTotal-beforeTotal}};
}
function comparison(before,after,oldRefs,newRefs,status="repeated",pairs=[]){
 const data={comparison_version:1,baseline_run_id:baseline,current_run_id:current,scope:{project_id:p,connection_id:c,provider:"circleci"},read_only:true,data_trust:"untrusted_ci_output",resolution_verified:false,incomplete:false,compatible:true,diagnostics_incomplete:false,branch_relation:"same",findings:[{fingerprint,status,baseline_occurrences:before,current_occurrences:after,baseline_evidence:coords(baseline,oldRefs),current_evidence:coords(current,newRefs)}],job_comparison:{attempt_identity_verified:false,execution_equivalence_verified:false,duration_unit:"ms",test_counts_are_observed_records_not_suite_totals:true,incomplete:false,pairs}};
 return {data,view:decodeRunComparison(data,p,c,baseline,current)};
}
function render(mode,kind,fixture,locale="en"){
 const tr=k=>locale==="ru"?(dict[k]??k):k;
 const nodes=new Map(),get=k=>{if(!nodes.has(k))nodes.set(k,new Node());return nodes.get(k);};
 const durationCalls=[],window={bridgeSetUiFormat(n,f){n.textContent=f(tr);},bridgeAppendDurationPair(n,a,b){durationCalls.push([a,b]);}};
 const serialized=JSON.stringify(fixture.data,null,2);let raw=null,output=null;
 const frozenData=freeze(fixture.data),frozenView=freeze(fixture.view);
 if(mode==="web"){
  const element=(tag,cls="",txt="")=>new Node(tag,cls,txt),uiElement=(tag,cls,key)=>element(tag,cls,tr(key)),formatted=(tag,cls,f)=>element(tag,cls,f(tr));
  const fn=new Function("analysisNode","element","uiElement","formatted","window",web+"\nreturn {renderDiagnostic,renderComparison};")(get,element,uiElement,formatted,window);
  fn[kind==="diagnostic"?"renderDiagnostic":"renderComparison"](frozenView);
 }else{
  const element=(tag,txt="")=>new Node(tag,"",txt),out=new Node();
  const fn=new Function("get","element","window","output","let raw='',compactSnapshot=null,reviewKind='';\n"+mcpViews+"\nreturn {showCompact,showComparison,raw:()=>raw};")(get,element,window,out);
  if(kind==="diagnostic")fn.showCompact({profile:"compact",bytes:Buffer.byteLength(serialized),checkpoint:"fixture-checkpoint",serialized,full:frozenData},frozenView);
  else fn.showComparison(frozenData,frozenView);
  raw=fn.raw();output=out.textContent;
  assert.equal(raw,serialized);assert.equal(output,serialized);
 }
 assert.equal(JSON.stringify(frozenData,null,2),serialized,"raw data preserved");
 const result=get(mode==="web"?"results":"mcp-analysis-results"),all=flatten(result);
 const detailNodes=all.filter(n=>n.tag==="details");
 return {all,detailNodes,text:all.map(n=>n.textContent).filter(Boolean),durationCalls,raw,output};
}
const modes=["web","mcp"];
function detailsText(result){return flatten(result.detailNodes[0]).map(n=>n.textContent).filter(Boolean);}
test("actual decoded coordinates, old warning, possible cause and raw MCP report remain unchanged",()=>{
 const f=diagnostic(3,3);
 for(const mode of modes){
  const r=render(mode,"diagnostic",f);
  assert.ok(r.text.includes("Root cause is unconfirmed. Rule confidence is not causal probability."));
  assert.ok(r.text.includes(fingerprint));assert.ok(r.text.includes("fixture recommendation"));
  assert.ok(r.text.includes("Possible cause · Rule confidence: high · Occurrences: 3"));
  assert.ok(r.text.includes(coordinates));
  for(const e of f.view.findings[0].evidence)assert.ok(r.text.includes(e.job_id+" · Step 3 · stderr · Lines "+e.line_start+"–"+e.line_end+" · execution 0"));
 }
});
test("diagnostic evidence displays exact returned coordinates and observed occurrence denominator",()=>{
 for(const mode of modes){
  const limited=detailsText(render(mode,"diagnostic",diagnostic(80,8)));
  assert.ok(limited.includes(label+": 8 / 80 · "+partial),mode);
  assert.ok(limited.includes(scope),mode);
  const full=detailsText(render(mode,"diagnostic",diagnostic(3,3)));
  assert.ok(full.includes(label+": 3 / 3"),mode);assert.ok(full.includes(scope));assert.ok(!full.some(x=>x.includes(partial)));
 }
});
test("comparison shows each side separately with actual observed count and sample caveat",()=>{
 const f=comparison(80,2,8,2);
 for(const mode of modes){
  const r=render(mode,"comparison",f),d=detailsText(r);
  assert.ok(d.includes("Baseline run")&&d.includes("Current run"));
  assert.ok(d.includes(label+": 8 / 80 · "+partial),mode);assert.ok(d.includes(label+": 2 / 2"),mode);assert.ok(d.includes(scope),mode);
  assert.ok(r.text.includes("Observed comparison only; resolution is not verified."));
  const actual=d.filter(x=>/^[0-9a-f-]{36} · [0-9a-f-]{36} · Step 3/.test(x));assert.equal(actual.length,10);
 }
});
test("null and zero observed count remain distinct and never assert defect resolution",()=>{
 const unknownSide=comparison(6,null,4,0,"current_unknown");
 const absentSide=comparison(null,6,0,4,"newly_observed");
 const zeroSide=comparison(0,3,0,3,"unknown");
 for(const mode of modes){
  const x=detailsText(render(mode,"comparison",unknownSide)),y=detailsText(render(mode,"comparison",absentSide)),z=detailsText(render(mode,"comparison",zeroSide));
  for(const v of [x,y]){assert.ok(v.includes(label+": 0 / Not available · "+unknown),mode);assert.ok(!v.some(s=>s.includes(zero)),mode);}
  assert.ok(z.includes(label+": 0 / 0 · "+zero),mode);assert.ok(!z.some(s=>s.includes(unknown)),mode);
 }
});
test("matched jobs in both human interfaces distinguish 2/100→2/2 from 2/100→2/100",()=>{
 const f=comparison(2,2,2,2,"repeated",[pair(1,"shrunk",100,2),pair(2,"same",100,100),pair(3,"unknown",null,null)]);
 for(const mode of modes){
  const r=render(mode,"comparison",f);
  assert.ok(r.text.includes(testsLabel+": Baseline run 2 / 100 · Current run 2 / 2 · Observed records delta: -98"),mode);
  assert.ok(r.text.includes(testsLabel+": Baseline run 2 / 100 · Current run 2 / 100 · Observed records delta: 0"),mode);
  assert.ok(r.text.includes(testsLabel+": Not available"),mode);
  assert.deepEqual(r.durationCalls,[[1000,1200],[1000,1200],[1000,1200]],mode);
 }
});
test("new evidence labels are localized in actual human-visible RU rendering",()=>{
 for(const mode of modes){
  const r=render(mode,"comparison",comparison(80,null,8,0,"current_unknown"),"ru"),d=detailsText(r);
  for(const key of [label,scope,partial,unknown])assert.ok(dict[key]&&dict[key]!==key&&d.some(x=>x.includes(dict[key])),key);
 }
});
test("actual validated local evidence matrices preserve exact coordinates and occurrence distinction",()=>{
 let cases=0,rows=0;
 for(const count of [1,2,3,5,8,9,20,80,500,10000]){
  for(let refs=1;refs<=Math.min(count,8);refs++){
   const f=diagnostic(count,refs),expected=label+": "+refs+" / "+count+(refs<count?" · "+partial:"");
   for(const mode of modes){
    const d=detailsText(render(mode,"diagnostic",f));assert.ok(d.includes(expected),mode);
    const actual=d.filter(x=>/^[0-9a-f-]{36} · Step 3/.test(x));assert.equal(actual.length,refs);
    assert.deepEqual(actual,coords(current,refs).map(e=>e.job_id+" · Step 3 · stderr · Lines "+e.line_start+"–"+e.line_end+" · execution 0"));
    cases++;rows+=refs;
   }
  }
 }
 assert.equal(cases,118);assert.equal(rows,482);
});

