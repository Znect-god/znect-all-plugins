import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const ui=read("mcp-panel.ts"),prefs=read("ui-preferences.ts"),jobs=read("job-diagnostics-ui.ts");
function section(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const helpers=ui.includes("  function mcpReviewScope(")?section(ui,"  function mcpReviewScope(","  function showCompact("):"";
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const RUN="00000000-0000-4000-8000-000000000001",BASE="00000000-0000-4000-8000-000000000002",NEXT="00000000-0000-4000-8000-000000000003";
const PROJECT="fixture-project",CONNECTION="fixture-connection";
const full=(id=RUN,p=PROJECT,c=CONNECTION)=>({project:{id:p,provider:"circleci"},connection:{id:c,provider:"circleci"},run:{id,projectId:p},workflows:[],diagnostics_summary:{incomplete:false}});
const compact=(profile="compact",id=RUN,p=PROJECT,c=CONNECTION)=>{const report=full(id,p,c);return {profile,bytes:42,serialized:JSON.stringify({fictional:profile,run:id}),full:report,checkpoint:"fixture-checkpoint",baseline:profile==="delta"?"previous-checkpoint":null,unchanged:0};}
const comparison=(id=RUN,base=BASE,p=PROJECT,c=CONNECTION)=>({scope:{project_id:p,connection_id:c,provider:"circleci"},baseline_run_id:base,current_run_id:id,fictional:true});
const decoded={findings:[],incomplete:true},view={findings:[],pairs:[],incomplete:true,branch:"same"};
function node(tag="",text=""){return {tag,textContent:String(text??""),children:[],dataset:{},style:{},hidden:false,value:"",appendChild(n){this.children.push(n);return n;},replaceChildren(...items){this.children=items;},addEventListener(){}};}
function fixture(){
 let lang="en";const nodes=new Map(),formats=new Map(),requests=[],pending=[];
 const tr=k=>lang==="ru"?(dict.get(k)??k):k;
 const get=id=>{if(!nodes.has(id))nodes.set(id,node(id));return nodes.get(id);};
 const set=(n,k)=>{formats.delete(n);delete n.dataset.uiFormat;n.dataset.uiText=k;n.textContent=tr(k);};
 const format=(n,fn)=>{delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,fn);n.textContent=fn(tr);};
 const window={bridgeSetUiText:set,bridgeSetUiFormat:format};
 const call=(name,args)=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});requests.push({name,args,resolve,reject});return promise;};
 const pieces=[section(jobs,"function validJobId(","\n"),section(ui,"  function status(","\n"),section(ui,"  function artifactFormatText(","\n"),section(ui,"  function formatLine(","\n"),section(ui,"  function clearAnalysis(","  function clearDetails("),section(ui,"  function appendJobListCoverage(","  var githubContext="),section(ui,"  function openRun(","  // Only job identifiers observed"),section(ui,"  function evidenceCoverageText(","  function showCompact("),section(ui,"  function showCompact(","  function fillComparisonChoices("),section(ui,"  function showComparison(","  get(\"mcp-baseline\")")].join("\n");
 // scope helper is inside evidenceCoverageText→showCompact when present.
 const result=new Function("get","window","call","node","RUN","BASE","NEXT","PROJECT","CONNECTION","decoded","view","pending",`
 let epoch=1,active=false,selectedRun=RUN,token="fictional",sessionActive=false,verifiedAccess=true,raw="",reviewKind=null,compactSnapshot=null;
 let project={value:PROJECT},connection={value:CONNECTION};const output=get("mcp-output"),observedRuns=new Map([[RUN,{}],[BASE,{}],[NEXT,{}]]);
 function scope(){return {project_id:project.value,connection_id:connection.value};}
 function element(tag,text){return node(tag,text);}
 function clearJob(){}function renderSummary(){get("mcp-details-summary").replaceChildren();}
 function renderJobs(){get("mcp-job-list").replaceChildren();}
 function fillComparisonChoices(){}function scrollToDetails(){}function controls(){}
 function perform(work,id){const version=epoch;active=true;const task=work({},()=>epoch===version).catch(e=>{if(epoch===version)status(id,e.message);}).finally(()=>{if(epoch===version)active=false;});pending.push(task);return task;}
 function prepareCompactPreview(data,p,c,id,prior){return data;}
 function decodeRunAnalysis(d,p,c,id){if(d.project.id!==p||d.connection.id!==c||d.run.id!==id)throw Error("wrong scope");return decoded;}
 function decodeRunComparison(d,p,c,base,id){if(d.scope.project_id!==p||d.scope.connection_id!==c||d.baseline_run_id!==base||d.current_run_id!==id)throw Error("wrong scope");return view;}
 ${pieces}
 return {openRun,showCompact,previewCompact,showComparison,compareObserved,clearAnalysis,reset(p,c,id){epoch++;active=false;project.value=p;connection.value=c;selectedRun=id;clearAnalysis(true);get("mcp-details-summary").replaceChildren();raw="";output.textContent="";},state(){return {raw,reviewKind,compactSnapshot};}};
 `)(get,window,call,node,RUN,BASE,NEXT,PROJECT,CONNECTION,decoded,view,pending);
 get("mcp-baseline").value=BASE;
 return {...result,get,requests,pending,language(v){lang=v;for(const [n,fn] of formats)if(n.dataset.uiFormat)n.textContent=fn(tr);}};
}
const rawMeta=f=>f.get("mcp-raw-meta").textContent,analysisMeta=f=>f.get("mcp-analysis-meta").textContent;
const scopeText=(kind,p,c,id,base=null)=>"Report scope: "+kind+" · Project: "+p+" · CI connection: "+c+" · "+(base?"Baseline run: "+base+" · Current run: "+id:"Run ID: "+id);
async function opened(f,id=RUN,diagnose=false,data=full(id)){f.openRun(id,diagnose);f.requests.at(-1).resolve(data);await f.pending.at(-1);return f;}
test("existing accepted run details request/raw exactly preserved",async()=>{
 const f=await opened(fixture());assert.equal(f.state().raw,JSON.stringify(full(),null,2));assert.equal(f.get("mcp-output").textContent,f.state().raw);
 assert.deepEqual(f.requests[0],{...f.requests[0],name:"get_run_details",args:{project_id:PROJECT,connection_id:CONNECTION,run_id:RUN}});
});
test("opened details and diagnosis display exact accepted response scope even with empty jobs",async()=>{
 for(const diagnose of [false,true]){const f=await opened(fixture(),RUN,diagnose);assert.ok(rawMeta(f).endsWith(scopeText(diagnose?"Observed run diagnosis":"Run details",PROJECT,CONNECTION,RUN)));assert.equal(f.get("mcp-output").textContent,JSON.stringify(full(),null,2));}
});
test("compact and delta report scope captured from validated full response, exact serialized and checkpoint unchanged",()=>{
 const f=fixture();
 for(const kind of ["compact","delta"]){const r=compact(kind),s=r.serialized;f.showCompact(r,decoded);assert.equal(f.state().raw,s);assert.equal(f.get("mcp-output").textContent,s);assert.ok(analysisMeta(f).endsWith(scopeText(kind==="delta"?"Report changes":"Compact report",PROJECT,CONNECTION,RUN)));
 assert.match(f.get("mcp-analysis-checkpoint").textContent,/fixture-checkpoint/);r.full.project.id="mutated";f.language("ru");assert.match(analysisMeta(f),/fixture-project/);assert.ok(!analysisMeta(f).includes("mutated"));f.language("en");}
});
test("comparison empty findings still identifies exact baseline/current, size/raw untouched",()=>{
 const f=fixture(),d=comparison(),s=JSON.stringify(d,null,2);f.showComparison(d,view);assert.equal(f.state().raw,s);assert.equal(f.get("mcp-output").textContent,s);
 assert.ok(analysisMeta(f).endsWith(scopeText("Comparison report",PROJECT,CONNECTION,RUN,BASE)));
 d.baseline_run_id=NEXT;f.language("ru");assert.match(analysisMeta(f),new RegExp(BASE));assert.ok(!analysisMeta(f).includes(NEXT));
});
test("job cards remain opened-response observations, explicitly not the later compact/comparison preview",async()=>{
 const f=await opened(fixture());const label="Job cards reflect the opened run response, not subsequent report previews.";
 assert.ok(f.get("mcp-details-summary").children.some(n=>n.textContent===label));
 f.showCompact(compact("compact"),decoded);assert.ok(f.get("mcp-details-summary").children.some(n=>n.textContent===label));assert.match(analysisMeta(f),/Compact report/);
});
test("late/cross-project detail response cannot overwrite current accepted review provenance",async()=>{
 const f=fixture();f.openRun(RUN,false);const old=f.requests.at(-1);f.reset("new-project","new-connection",NEXT);
 const valid=full(NEXT,"new-project","new-connection");await opened(f,NEXT,false,valid);assert.ok(rawMeta(f).endsWith(scopeText("Run details","new-project","new-connection",NEXT)));
 old.resolve(full());await f.pending[0];assert.ok(rawMeta(f).endsWith(scopeText("Run details","new-project","new-connection",NEXT)));
 f.openRun(NEXT,false);f.requests.at(-1).resolve(full(NEXT,"other","new-connection"));await f.pending.at(-1);assert.equal(rawMeta(f),"");assert.equal(f.state().raw,"");
});
test("actual compact/comparison caller stale guards and existing clear drop scopes without new state",async()=>{
 const f=fixture();f.previewCompact(false);const pending=f.requests.at(-1);f.reset("new-project","new-connection",NEXT);pending.resolve(compact());await f.pending.at(-1);
 assert.equal(analysisMeta(f),"");assert.equal(rawMeta(f),"");assert.equal(f.state().raw,"");
 f.get("mcp-baseline").value=BASE;f.compareObserved();const req=f.requests.at(-1);f.reset(PROJECT,CONNECTION,RUN);req.resolve(comparison(NEXT,BASE,"new-project","new-connection"));await f.pending.at(-1);assert.equal(analysisMeta(f),"");
 f.showComparison(comparison(),view);f.clearAnalysis(false);f.language("ru");assert.equal(analysisMeta(f),"");assert.equal(rawMeta(f),"");
});
