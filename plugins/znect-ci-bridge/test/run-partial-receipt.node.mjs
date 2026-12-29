import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fixture as webFixture} from "./web-observed-job-timing.node.mjs";
const read=n=>readFileSync(new URL("../src/"+n,import.meta.url),"utf8");
const mcpSource=read("mcp-panel.ts"),prefs=read("ui-preferences.ts"),jobs=read("job-diagnostics-ui.ts");
function extract(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return s.slice(x,y);}
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const RUN="00000000-0000-4000-8000-000000000101",NEXT="00000000-0000-4000-8000-000000000102",WORK="00000000-0000-4000-8000-000000000201",JOB="00000000-0000-4000-8000-000000000301";
const PROJECT="fixture-project",CONNECTION="fixture-connection";
const payload=(flags={},id=RUN,p=PROJECT,c=CONNECTION)=>({project:{id:p,provider:"circleci"},connection:{id:c,provider:"circleci"},run:{id,projectId:p,status:"success"},workflows:[{workflow:{id:WORK,name:"Build"},jobs:[{id:JOB,projectId:p,workflowId:WORK,runId:id,name:"Build job",status:"success"}],jobs_status:"available",jobs_total:1,jobs_truncated:false}],diagnostics_summary:{incomplete:false},...flags});
function node(tag="",text=""){return {tag,className:"",textContent:String(text??""),children:[],dataset:{},style:{},hidden:false,value:"",events:{},appendChild(n){this.children.push(n);return n;},replaceChildren(...items){this.children=items;},addEventListener(k,fn){this.events[k]=fn;}};}
const parts=[
 extract(jobs,"function validJobId(","\n"),
 extract(mcpSource,"  function status(","\n"),
 extract(mcpSource,"  function artifactFormatText(","\n"),
 extract(mcpSource,"  function clearAnalysis(","  function clearDetails("),
 extract(mcpSource,"  function renderSummary(","  var githubContext="),
 extract(mcpSource,"  function openRun(","  // Only job identifiers observed"),
 extract(mcpSource,"  function renderJobs(","  function fillChoices("),
 extract(mcpSource,"  function formatLine(","  function showCompact(")
].join("\n");
function mcpFixture(srcParts=parts){
 let language="en";const nodes=new Map(),plain=new Map(),formats=new Map(),requests=[],pending=[],opened=[],renders=[];
 const tr=k=>language==="ru"?(dict.get(k)??k):k;
 const get=id=>{if(!nodes.has(id))nodes.set(id,node(id));return nodes.get(id);};
 const set=(n,k)=>{formats.delete(n);delete n.dataset.uiFormat;n.dataset.uiText=k;plain.set(n,k);n.textContent=tr(k);};
 const format=(n,fn)=>{plain.delete(n);delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,fn);n.textContent=fn(tr);};
 const window={bridgeSetUiText:set,bridgeSetUiFormat:format};
 const call=(name,args)=>new Promise((resolve,reject)=>requests.push({name,args,resolve,reject}));
 const api=new Function("get","window","call","node","RUN","NEXT","PROJECT","CONNECTION","pending","opened","renders",`
 let epoch=1,active=null,selectedRun="",token="synthetic",sessionActive=false,verifiedAccess=true,raw="",reviewKind=null,compactSnapshot=null;
 let project={value:PROJECT},connection={value:CONNECTION};const output=get("mcp-output"),observedRuns=new Map([[RUN,{}],[NEXT,{}]]);
 function scope(){return {project_id:project.value,connection_id:connection.value};}
 function element(tag,text){return node(tag,text);}
 function clearJob(){renders.push("clear-job");}function pipelineObservation(){return null;}
 function openJob(id,name){opened.push([id,name]);}
 function fillComparisonChoices(){renders.push("fill-comparison");}function scrollToDetails(panel,version,id){if(version===epoch&&selectedRun===id&&!panel.hidden)renders.push("scroll");}
 function perform(work,id){const version=++epoch;active={};const task=work({},()=>epoch===version).catch(e=>{if(epoch===version)status(id,e.message,"error");}).finally(()=>{if(epoch===version)active=null;});pending.push(task);return task;}
 ${srcParts}
 return {openRun,reset(p=PROJECT,c=CONNECTION){epoch++;active=null;project.value=p;connection.value=c;selectedRun="";raw="";output.textContent="";clearAnalysis(true);get("mcp-job-list").replaceChildren();get("mcp-details-summary").replaceChildren();},state(){return {raw,selectedRun};}};
 `)(get,window,call,node,RUN,NEXT,PROJECT,CONNECTION,pending,opened,renders);
 return {...api,get,requests,pending,opened,renders,
  lang(v){language=v;for(const [n,k] of plain)if(n.dataset.uiText!==undefined)n.textContent=tr(k);for(const [n,fn] of formats)if(n.dataset.uiFormat)n.textContent=fn(tr);},
  async show(d,diagnose=false){api.openRun(d.run.id,diagnose);requests.at(-1).resolve(d);await pending.at(-1);return this;},
  snapshot(){const row=n=>({tag:n.tag,cls:n.className,text:n.textContent,children:n.children.map(row)});return {state:api.state(),output:get("mcp-output").textContent,meta:get("mcp-raw-meta").textContent,status:get("mcp-details-status").textContent,cls:get("mcp-details-status").className,summary:get("mcp-details-summary").children.map(row),jobs:get("mcp-job-list").children.map(row),requests:requests.map(({name,args})=>({name,args})),opened:[...opened],renders:[...renders]};}
 };
}
function exactWeb(f,d){
 assert.equal(f.raw.textContent,JSON.stringify(d,null,2));assert.deepEqual(f.state().lastDetails,d);
 assert.equal(f.req.at(-1).path,"/api/v1/runs/"+d.run.id+"?project_id="+PROJECT+"&connection_id="+CONNECTION);
 assert.equal(f.rows().length,1);f.rows()[0].children[2].events.click();assert.deepEqual(f.opened,[[JOB,"Build job"]]);
}
function exactMcp(f,d,diagnose=false){
 assert.equal(f.state().raw,JSON.stringify(d,null,2));assert.equal(f.get("mcp-output").textContent,f.state().raw);
 assert.deepEqual(f.requests.at(-1).name,diagnose?"diagnose_run":"get_run_details");
 assert.deepEqual(f.requests.at(-1).args,{project_id:d.project.id,connection_id:d.connection.id,run_id:d.run.id,...diagnose?{mode:"observed"}:{}});
 assert.equal(f.get("mcp-job-list").children.length,1);f.get("mcp-job-list").children[0].children[1].events.click();assert.deepEqual(f.opened,[[JOB,"Build job"]]);
}
test("Web primary status identifies explicitly size-truncated accepted run instead of green success",async()=>{
 const d=payload({response_truncated:true}),f=await webFixture().show(d);
 assert.deepEqual(f.messages.at(-1),["Run details loaded partially.","error"]);exactWeb(f,d);
});
test("Web honors an explicit returned budget limit even if summary flag is false",async()=>{
 const d=payload({network_budget:{limit_reached:true}}),f=await webFixture().show(d);
 assert.deepEqual(f.messages.at(-1),["Run details loaded partially.","error"]);exactWeb(f,d);
});
test("MCP accepted truncated run raw receipt and primary status cannot contradict",async()=>{
 const d=payload({response_truncated:true}),f=await mcpFixture().show(d);
 assert.match(f.get("mcp-raw-meta").textContent,/Coverage is incomplete\./);
 assert.equal(f.get("mcp-details-status").textContent,"Run details loaded partially.");
 assert.equal(f.get("mcp-details-status").className,"status");exactMcp(f,d);
 f.lang("ru");assert.equal(f.get("mcp-details-status").textContent,dict.get("Run details loaded partially."));
 assert.match(f.get("mcp-raw-meta").textContent,new RegExp(dict.get("Coverage is incomplete.")));f.lang("en");
 assert.equal(f.get("mcp-details-status").textContent,"Run details loaded partially.");
});
test("MCP accepted diagnostic already showing explicit budget exhaustion avoids green receipt",async()=>{
 const d=payload({network_budget:{limit_reached:true}}),f=await mcpFixture().show(d,true);
 assert.match(f.get("mcp-raw-meta").textContent,/Coverage is incomplete\./);
 assert.equal(f.get("mcp-details-status").textContent,"Run details loaded partially.");
 assert.equal(f.get("mcp-details-status").className,"status");exactMcp(f,d,true);
});
test("both primary status preserve prior normal and previously partial marker; strings do not become new truncation flags",async()=>{
 for(const flags of [{},{response_truncated:false,network_budget:{limit_reached:false}},{response_truncated:"true",network_budget:{limit_reached:"true"}},{diagnostics_summary:undefined},{diagnostics_summary:{incomplete:true}}]){
  const d=payload(flags),partial=flags.diagnostics_summary?.incomplete===true,w=await webFixture().show(d),m=await mcpFixture().show(d);
  assert.deepEqual(w.messages.at(-1),partial?["Run details loaded partially.","error"]:["Run details loaded.","good"]);
  assert.equal(m.get("mcp-details-status").textContent,partial?"Run details loaded partially.":"MCP response received.");
  assert.equal(m.get("mcp-details-status").className,partial?"status":"status good");
  exactWeb(w,d);exactMcp(m,d);
 }
 // Preserve the prior conservative MCP handling of malformed truthy summary value.
 const d=payload({diagnostics_summary:{incomplete:"malformed"}}),f=await mcpFixture().show(d);
 assert.equal(f.get("mcp-details-status").textContent,"Run details loaded partially.");assert.equal(f.get("mcp-details-status").className,"status");
});
test("prior Web late/failure and MCP stale/foreign-scope guards still decide what may be displayed",async()=>{
 const f=await webFixture().show(payload());
 f.loadDetails(NEXT);const late=f.req.at(-1);f.loadDetails(RUN);const good=f.req.at(-1);
 good.resolve(payload());await new Promise(r=>setImmediate(r));const prior=f.snapshot();
 late.resolve(payload({response_truncated:true},NEXT));await new Promise(r=>setImmediate(r));assert.deepEqual(f.snapshot(),prior);
 f.loadDetails(NEXT);f.req.at(-1).reject(Error("synthetic"));await new Promise(r=>setImmediate(r));assert.deepEqual(f.messages.at(-1),["Request failed.","error"]);assert.equal(f.raw.textContent,prior.raw);
 const m=mcpFixture();m.openRun(RUN,false);const old=m.requests.at(-1),oldTask=m.pending.at(-1);m.reset("other-project","other-connection");
 const next=payload({},NEXT,"other-project","other-connection");await m.show(next);const current=m.snapshot();
 old.resolve(payload({response_truncated:true}));await oldTask;assert.deepEqual(m.snapshot(),current);
 m.openRun(NEXT,false);m.requests.at(-1).resolve(payload({response_truncated:true},NEXT,"foreign","other-connection"));await m.pending.at(-1);
 assert.equal(m.state().raw,"");assert.equal(m.get("mcp-raw-meta").textContent,"");assert.equal(m.get("mcp-details-status").className,"status error");
});
export {mcpFixture,webFixture,payload,parts,RUN,NEXT,PROJECT,CONNECTION};
