import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/github-actions-ui.ts",import.meta.url),"utf8"),prefs=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const BASE="gha-run:123:1",CUR="gha-run:123:2",ALT="gha-run:124:1",SCOPE={project_id:"project-1",connection_id:"github-actions"};
const BASE_JOB="gha-job:123:1:900",CUR_JOB="gha-job:123:2:901";
const coordinate=(run=CUR,i=0)=>({run_id:run,job_id:run===CUR?CUR_JOB:BASE_JOB,step_num:null,stream:"combined",line_start:i+1,line_end:i+2});
const coordinates=(run,n)=>Array.from({length:n},(_,i)=>coordinate(run,i));
const finding=(n,before,beforeN,after,afterN)=>({fingerprint:"cibridge-rules-v1:fixture:id_"+n,status:"unknown",baseline_occurrences:before,current_occurrences:after,baseline_evidence:coordinates(BASE,beforeN),current_evidence:coordinates(CUR,afterN)});
const pair={baseline_job_id:BASE_JOB,current_job_id:CUR_JOB,job_name:"Fixture build",baseline_duration_ms:100,current_duration_ms:120,delta_duration_ms:20,observed_test_records:null};
const comparison=(findings=[],pairs=[pair],extra={})=>({comparison_version:1,scope:{...SCOPE,provider:"github-actions"},baseline_run_id:BASE,current_run_id:CUR,resolution_verified:false,incomplete:true,attempt_identity:"verified_exact_attempt_ids",branch_relation:"same",compatible:true,findings,baseline_attempt:1,current_attempt:2,baseline_native_run_id:"123",current_native_run_id:"123",comparison_basis:"observed_failed_combined_job_log_excerpts_only",job_comparison:{attempt_identity_verified:true,execution_equivalence_verified:false,duration_unit:"ms",test_counts_are_observed_records_not_suite_totals:true,test_source:"unsupported_run_artifacts_not_job_attributed",incomplete:true,pairs},...extra});
const diagnostic=(count=20,n=2)=>({diagnostic_report_version:1,run:{id:CUR},diagnostic_scope:"observed_failed_combined_job_log_excerpts_only",step_logs_verified:false,provider_full_log_verified:false,run_test_coverage_verified:false,incomplete:true,observed_jobs:4,failed_jobs_observed:2,inspected_jobs:[{job_id:CUR_JOB,source_bytes_read:100,excerpt_truncated:true,source_truncated:false}],failed_jobs_not_inspected:1,intelligent_diagnostics:{root_cause_status:"unconfirmed",analysis_version:1,evidence_reference_scope:"this_report_only",fingerprint_scope:"normalized_rule_signature",coverage:{incomplete:true,lines_inspected:200},evidence:coordinates(CUR,n),findings:[{fingerprint:"cibridge-rules-v1:fixture:test",hypothesis:"possible_cause",observation:"pattern_match",confidence:"moderate",recommendation:"Fixture only",occurrences:count,evidence_ids:Array.from({length:n},(_,i)=>i)}]}});
const envelope=(result,scope=SCOPE)=>({provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result});
const caption=(shown,total,tr=x=>x)=>tr("Returned evidence coordinates / observed matches")+": "+shown+" / "+(total===null?tr("Not available"):total)+(total===null?" · "+tr("Observed match count not supplied."):total===0?" · "+tr("No observed matches in the returned finding."):shown<total?" · "+tr("Some observed matches have no returned coordinate."):"");
const note="Coordinates refer only to inspected excerpts, not full logs.";
const coordText=(e,comparison=false,tr=x=>x)=>(comparison?e.run_id+" · ":"")+e.job_id+" · "+tr("Combined log excerpt")+" · "+tr("Lines")+" "+e.line_start+"–"+e.line_end;
function fixture(mode="web",translation=true,src=source){
 let lang="en";const nodes=new Map(),formats=new Map(),requests=[],bars=[];
 function node(tag="div"){return {tag,textContent:"",value:"",hidden:true,disabled:false,children:[],dataset:{},handlers:{},append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;this.value="";},get options(){return this.children;},addEventListener(type,cb){this.handlers[type]=cb;}};}
 const get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const tr=k=>lang==="ru"?(dict.get(k)??k):k;
 const fmt=(n,fn)=>{delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,fn);n.textContent=fn(tr);};
 const set=(n,k)=>{formats.delete(n);delete n.dataset.uiFormat;n.dataset.uiText=k;n.textContent=tr(k);};
 const window=translation?{bridgeSetUiFormat:fmt,bridgeSetUiText:set,bridgeTranslate:tr,bridgeAppendDurationPair(n,a,b){bars.push([a,b]);}}:{};
 const document={createElement:node};
 const read=(path,name,args,signal)=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});requests.push({path,name,args,signal,resolve,reject});return promise;};
 const life=cut(src,"const num=","async function bounded("),work=cut(src,"function work(fn){","function validKey("),guard=cut(src,"function resultOf(","function pageOf("),view=cut(src,"function diagnosticView(","if(get(\"analysis-save\"))get(\"analysis-save\").onclick="),callbacks=cut(src,'get("diagnose").onclick=','function combinedLogBodyReceipt('),baseline=cut(src,'get("baseline").addEventListener','get("read-text").onclick=');
 const api=new Function("get","window","document","read","mode","scope","BASE","CUR","ALT",life+work+guard+`
 let textArtifact=null,reviewedReport=null,artifactPage=[],observedRuns=[{id:BASE},{id:CUR}],privateProjects=[],context=null;const binary=false;run=CUR;verified=true;
 const base=get("baseline"),blank=document.createElement("option"),opt=document.createElement("option");blank.value="";opt.value=BASE;base.append(blank,opt);base.value=BASE;
 `+view+callbacks+baseline+`
 return {compare(){return get("compare").onclick();},diagnose(){return get("diagnose").onclick();},setBaseline(id){get("baseline").value=id;get("baseline").handlers.change();},reset(){disconnect();},review(){return currentReviewedReport()?.serialized??null;},snapshot(){return {verified,run,baseline:get("baseline").value,status:get("status").textContent,raw:get("output").textContent,analysisHidden:get("analysis").hidden,bytes:get("analysis-size").textContent,review:reviewedReport?.serialized??null,kind:reviewedReport?.kind??null,copy:get("analysis-copy").disabled,save:get("analysis-save").disabled,compare:get("compare").disabled};}};
 `)(get,window,document,read,mode,SCOPE,BASE,CUR,ALT);
 function walk(n){return [n,...n.children.flatMap(walk)];}
 return {...api,get,requests,bars,language(next){lang=next;const all=[...nodes.values(),...walk(get("analysis-summary"))];for(const n of all){if(formats.has(n)&&n.dataset.uiFormat)n.textContent=formats.get(n)(tr);else if(n.dataset.uiText)n.textContent=tr(n.dataset.uiText);}}};
}
async function accepted(f,kind,data,scope=SCOPE){const task=f[kind]();f.requests.at(-1).resolve(envelope(data,scope));await task;return f;}
const cards=f=>f.get("analysis-summary").children.filter(n=>n.tag==="section"&&n.className==="workflow");
const details=f=>cards(f).flatMap(n=>n.children.filter(c=>c.tag==="details"));
const detailText=f=>details(f).map(n=>n.children.map(c=>c.textContent));
const expectedComparison=x=>["Evidence coordinates",note,"Baseline run",caption(x.baseline_evidence.length,x.baseline_occurrences),...x.baseline_evidence.map(e=>coordText(e,true)),"Current run",caption(x.current_evidence.length,x.current_occurrences),...x.current_evidence.map(e=>coordText(e,true))];

test("diagnostic coordinates keep exact observed denominator, omit/full and raw unchanged",async()=>{
 for(const mode of ["web","mcp"])for(const n of [1,2,8]){
  const count=n===8?8:20,data=diagnostic(count,n),f=await accepted(fixture(mode),"diagnose",data);assert.equal(f.get("status").textContent,"GitHub data loaded.");
  assert.deepEqual(detailText(f),[["Evidence coordinates",note,caption(n,count),...data.intelligent_diagnostics.evidence.map(e=>coordText(e))]]);
  assert.equal(f.review(),JSON.stringify(envelope(data),null,2));assert.deepEqual(f.requests.map(({path,name,args})=>[path,name,args]),[["/api/v1/github-actions/runs/"+CUR+"/diagnostics","github_actions_diagnose_run",{...SCOPE,run_id:CUR}]]);
 }
});
test("comparison shows distinct baseline/current counts, unknown vs zero and original coordinates",async()=>{
 const findings=[finding(1,20,2,null,0),finding(2,0,0,8,8),finding(3,null,0,0,0),finding(4,4,4,10,1)],data=comparison(findings);
 for(const mode of ["web","mcp"]){const f=await accepted(fixture(mode),"compare",data);assert.deepEqual(detailText(f),findings.map(expectedComparison));
  assert.equal(f.review(),JSON.stringify(envelope(data),null,2));assert.deepEqual(f.bars,[[100,120]]);assert.equal(f.requests.length,1);}
});
test("RU/EN captions preserve currently accepted scalar counts, fallback English no new query",async()=>{
 const x=finding(1,20,2,null,0),data=comparison([x]),f=await accepted(fixture(),"compare",data),prior=f.snapshot();
 f.language("ru");
 const tr=k=>dict.get(k)??k;
 assert.deepEqual(detailText(f),[[tr("Evidence coordinates"),tr(note),tr("Baseline run"),caption(2,20,tr),...x.baseline_evidence.map(e=>coordText(e,true,tr)),tr("Current run"),caption(0,null,tr)]]);
 x.baseline_occurrences=500;x.baseline_evidence.push(coordinate(BASE,9));x.current_occurrences=99;
 f.language("en");
 assert.equal(detailText(f)[0][3],caption(2,20));assert.equal(detailText(f)[0].at(-1),caption(0,null));assert.deepEqual(f.snapshot(),prior);assert.equal(f.requests.length,1);
 const plain=await accepted(fixture("mcp",false),"compare",comparison([finding(1,0,0,null,0)]));assert.deepEqual(detailText(plain),[expectedComparison(finding(1,0,0,null,0))]);
});
test("diagnostic no findings, comparison no findings and matched rows unchanged",async()=>{
 const d=diagnostic();d.intelligent_diagnostics.findings=[];d.intelligent_diagnostics.evidence=[];const f=await accepted(fixture(),"diagnose",d);
 assert.deepEqual(details(f),[]);assert.ok(f.get("analysis-summary").children.some(n=>n.textContent==="No rule matches in the observed excerpts."));
 const c=await accepted(fixture(),"compare",comparison());assert.deepEqual(details(c),[]);assert.equal(cards(c).length,1);assert.deepEqual(cards(c)[0].children.map(n=>n.textContent),["Fixture build · Duration delta (ms): 20","Baseline run · Job ID: "+BASE_JOB+" · Current run · Job ID: "+CUR_JOB]);
});
test("existing unadmitted coordinate/count and scope rejected; no new display",async()=>{
 for(const x of [finding(1,null,1,0,0),finding(1,0,1,0,0),finding(1,1,2,0,0),{...finding(1,1,1,1,1),baseline_evidence:[coordinate(CUR)]}]){
  const f=await accepted(fixture(),"compare",comparison([x]));assert.equal(f.get("status").textContent,"Invalid GitHub response.");assert.deepEqual(details(f),[]);assert.equal(f.review(),null);
 }
 for(const d of [diagnostic(1,2),diagnostic(20,9)]){const f=await accepted(fixture(),"diagnose",d);assert.equal(f.get("status").textContent,"Invalid GitHub response.");assert.deepEqual(details(f),[]);assert.equal(f.review(),null);}
 const f=await accepted(fixture(),"compare",comparison([finding(1,1,1,1,1)]),{...SCOPE,project_id:"foreign"});assert.equal(f.get("status").textContent,"Invalid GitHub response.");assert.deepEqual(details(f),[]);
});
test("baseline change, stale response and reset clear old detail with original guard",async()=>{
 const data=comparison([finding(1,20,2,null,0)]),f=await accepted(fixture(),"compare",data);assert.deepEqual(detailText(f),[expectedComparison(data.findings[0])]);
 f.setBaseline(ALT);assert.deepEqual(details(f),[]);assert.equal(f.review(),null);assert.equal(f.get("output").textContent,"");
 f.setBaseline(BASE);const task=f.compare();f.setBaseline(ALT);f.requests.at(-1).resolve(envelope(data));await task;assert.deepEqual(details(f),[]);assert.equal(f.review(),null);
 const g=fixture(),q=g.diagnose();g.reset();g.requests.at(-1).resolve(envelope(diagnostic()));await q;assert.deepEqual(details(g),[]);assert.equal(g.get("output").textContent,"");
});
export {fixture,accepted,diagnostic,comparison,finding,pair,envelope,detailText,details,cards,caption,note,coordText,expectedComparison,coordinate,BASE,CUR,ALT,SCOPE};
