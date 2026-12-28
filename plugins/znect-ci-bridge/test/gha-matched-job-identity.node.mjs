import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/github-actions-ui.ts",import.meta.url),"utf8"),prefs=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const BASE="gha-run:123:1",CUR="gha-run:123:2",ALT="gha-run:124:1",SCOPE={project_id:"project-1",connection_id:"github-actions"};
const pair=(i=0,name="Same job",before=100,after=150)=>({baseline_job_id:"gha-job:123:1:"+(900+i),current_job_id:"gha-job:123:2:"+(950+i),job_name:name,baseline_duration_ms:before,current_duration_ms:after,delta_duration_ms:before===null||after===null?null:after-before,observed_test_records:null});
const payload=(pairs=[pair(0),pair(1)],extras={})=>({comparison_version:1,scope:{...SCOPE,provider:"github-actions"},baseline_run_id:BASE,current_run_id:CUR,resolution_verified:false,incomplete:true,attempt_identity:"verified_exact_attempt_ids",branch_relation:"same",compatible:true,findings:[],baseline_attempt:1,current_attempt:2,baseline_native_run_id:"123",current_native_run_id:"123",comparison_basis:"observed_failed_combined_job_log_excerpts_only",job_comparison:{attempt_identity_verified:true,execution_equivalence_verified:false,duration_unit:"ms",test_counts_are_observed_records_not_suite_totals:true,test_source:"unsupported_run_artifacts_not_job_attributed",incomplete:true,pairs},...extras});
const envelope=(result,scope=SCOPE)=>({provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result});
const expected=x=>"Baseline run · Job ID: "+x.baseline_job_id+" · Current run · Job ID: "+x.current_job_id;
const oldRow=x=>x.job_name+" · Duration delta (ms): "+(x.delta_duration_ms===null?"Not available":x.delta_duration_ms);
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
 const life=cut(src,"const num=","async function bounded("),work=cut(src,"function work(fn){","function validKey("),guard=cut(src,"function resultOf(","function pageOf("),view=cut(src,"function comparisonView(","if(get(\"analysis-save\"))get(\"analysis-save\").onclick="),compare=cut(src,'get("compare").onclick=','function combinedLogBodyReceipt('),baseline=cut(src,'get("baseline").addEventListener','get("read-text").onclick=');
 const api=new Function("get","window","document","read","mode","scope","BASE","CUR","ALT",life+work+guard+`
 let textArtifact=null,reviewedReport=null,artifactPage=[],observedRuns=[{id:BASE},{id:CUR}],privateProjects=[],context=null;const binary=false;run=CUR;verified=true;
 const base=get("baseline"),blank=document.createElement("option"),opt=document.createElement("option");blank.value="";opt.value=BASE;base.append(blank,opt);base.value=BASE;
 `+view+compare+baseline+`
 return {compare(){return get("compare").onclick();},setBaseline(id){get("baseline").value=id;get("baseline").handlers.change();},reset(){disconnect();},showDiagnostic(){const result={fixture:"diagnostic"},outer={provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result};showAnalysis(outer,{observed:1,failed:1,inspected:1,lines:2,findings:[]},"diagnostic",run);return JSON.stringify(outer,null,2);},review(){return currentReviewedReport()?.serialized??null;},snapshot(){return {verified,run,baseline:get("baseline").value,status:get("status").textContent,raw:get("output").textContent,analysisHidden:get("analysis").hidden,bytes:get("analysis-size").textContent,review:reviewedReport?.serialized??null,kind:reviewedReport?.kind??null,copy:get("analysis-copy").disabled,save:get("analysis-save").disabled,compare:get("compare").disabled};}};
 `)(get,window,document,read,mode,SCOPE,BASE,CUR,ALT);
 function walk(n){return [n,...n.children.flatMap(walk)];}
 return {...api,get,requests,bars,language(next){lang=next;const all=[...nodes.values(),...walk(get("analysis-summary"))];for(const n of all){if(formats.has(n)&&n.dataset.uiFormat)n.textContent=formats.get(n)(tr);else if(n.dataset.uiText)n.textContent=tr(n.dataset.uiText);}}};
}
async function accepted(f,data=payload(),scope=SCOPE){const task=f.compare();f.requests.at(-1).resolve(envelope(data,scope));await task;return f;}
const matched=f=>f.get("analysis-summary").children.filter(n=>n.tag==="section"&&n.className==="workflow");
const texts=f=>matched(f).map(n=>n.children.map(c=>c.textContent));
test("same named matched jobs expose both exact accepted identities while old row and output remain identical",async()=>{
 for(const mode of ["web","mcp"]){const f=fixture(mode),data=payload([pair(0),pair(1)]);await accepted(f,data);
 assert.deepEqual(texts(f),data.job_comparison.pairs.map(x=>[oldRow(x),expected(x)]));assert.deepEqual(f.bars,[[100,150],[100,150]]);assert.equal(f.get("output").textContent,JSON.stringify(envelope(data),null,2));assert.equal(f.review(),f.get("output").textContent);assert.equal(f.get("status").textContent,"GitHub data loaded.");
 assert.deepEqual(f.requests.map(({path,name,args})=>[path,name,args]),[["/api/v1/github-actions/comparison","github_actions_compare_runs",{...SCOPE,baseline_run_id:BASE,current_run_id:CUR}]]);}
});
test("unknown duration retains exact old unknown and exact observed job IDs without claiming equivalence",async()=>{
 const f=fixture(),p=[pair(1,"Same",null,200),pair(2,"Same",300,null),pair(3,"Same",0,0)];await accepted(f,payload(p));
 assert.deepEqual(texts(f),p.map(x=>[oldRow(x),expected(x)]));assert.deepEqual(f.bars,[[null,200],[300,null],[0,0]]);
 assert.ok(f.get("analysis-summary").children.some(n=>n.textContent==="Execution equivalence is not verified."));
});
test("bilingual labels retain captured exact IDs, prior raw and controls unchanged",async()=>{
 const data=payload([pair(0,"Сборка <tag>"),pair(1,"Сборка <tag>")]),f=await accepted(fixture(),data),prior=f.snapshot(),p=data.job_comparison.pairs[0],id=p.baseline_job_id,cid=p.current_job_id;
 p.baseline_job_id="new local fixture";p.current_job_id="other local fixture";f.language("ru");
 assert.equal(texts(f)[0][1],"Базовый запуск · ID задания: "+id+" · Текущий запуск · ID задания: "+cid);
 f.language("en");assert.equal(texts(f)[0][1],"Baseline run · Job ID: "+id+" · Current run · Job ID: "+cid);assert.deepEqual(f.snapshot(),prior);assert.equal(f.requests.length,1);
 const plain=await accepted(fixture("mcp",false),payload([pair(2)]));assert.deepEqual(texts(plain),[[oldRow(pair(2)),expected(pair(2))]]);
});
test("existing empty/branch-incompatible comparison has no fabricated job identity rows",async()=>{
 const f=await accepted(fixture(),payload([],{branch_relation:"different",compatible:false}));assert.deepEqual(matched(f),[]);assert.ok(f.get("analysis-summary").children.some(n=>n.textContent==="No comparable job pairs were observed."));
});
test("malformed pair, wrong attempt, malformed duration, foreign scope still reject before any display",async()=>{
 const cases=[payload([{...pair(),baseline_job_id:"gha-job:123:2:900"}]),payload([{...pair(),current_job_id:"gha-job:124:2:950"}]),payload([{...pair(),delta_duration_ms:999}]),payload([{...pair(),observed_test_records:0}])];
 for(const d of cases){const f=await accepted(fixture(),d);assert.equal(f.get("status").textContent,"Invalid GitHub response.");assert.deepEqual(matched(f),[]);assert.equal(f.get("output").textContent,"");assert.equal(f.review(),null);}
 const f=await accepted(fixture(),payload(),{...SCOPE,project_id:"foreign"});assert.equal(f.get("status").textContent,"Invalid GitHub response.");assert.deepEqual(matched(f),[]);
});
test("baseline change and stale reply retain original rejection/clear semantics, no stale accepted IDs",async()=>{
 const f=await accepted(fixture());f.setBaseline(ALT);assert.deepEqual(matched(f),[]);assert.equal(f.review(),null);assert.equal(f.get("output").textContent,"");
 f.setBaseline(BASE);const task=f.compare(),req=f.requests.at(-1);f.setBaseline(ALT);req.resolve(envelope(payload()));await task;assert.deepEqual(matched(f),[]);assert.equal(f.review(),null);
 const k=fixture(),p=k.compare(),r=k.requests.at(-1);k.reset();r.resolve(envelope(payload()));await p;assert.deepEqual(matched(k),[]);assert.equal(k.get("output").textContent,"");
});
test("diagnostic existing display is not altered or given matched-job caption",()=>{
 const f=fixture(),raw=f.showDiagnostic();assert.equal(f.get("output").textContent,raw);assert.equal(f.get("analysis-summary").children.some(n=>n.textContent.includes("Baseline run · Job ID")),false);assert.deepEqual(f.bars,[]);
});
export {fixture,accepted,payload,pair,envelope,matched,texts,expected,oldRow,BASE,CUR,ALT,SCOPE};
