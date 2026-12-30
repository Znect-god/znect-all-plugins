import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const sources={web:read("ui.ts"),mcp:read("mcp-panel.ts")},prefs=read("ui-preferences.ts"),jobs=read("job-diagnostics-ui.ts");
const line=(s,start)=>{const a=s.split("\n").find(x=>x.startsWith(start));assert.ok(a,start);return a;};
const section=(s,start,end)=>{const a=s.indexOf(start),b=s.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return s.slice(a,b);};
const valid=line(jobs,"function validJobId(");
const words=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
function fixture(mode,enabled=true){
 const s=sources[mode],nodes=new Map(),formats=new Map(),calls=[],clears=[],scrolls=[];let language="en";
 const get=k=>{if(!nodes.has(k))nodes.set(k,{textContent:"",hidden:true,value:"",dataset:{},children:[],replaceChildren(...c){this.children=c;},scrollIntoView(arg){scrolls.push([k,arg]);}});return nodes.get(k);};
 const tr=k=>language==="ru"?(words[k]??k):k;
 const window=enabled?{bridgeTranslate:tr,bridgeSetUiFormat(n,f){delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,f);n.textContent=f(tr);}}:{};
 const open=mode==="web"?section(s,"  function openJob(","  function jobTextReceipt("):line(s,"  function openJob(");
 const clear=line(s,"  function clearJob(");
 const ui=mode==="web"?line(s,"  function uiT(")+"\n"+line(s,"  function uiFormat("):"";
 const f=new Function("get","window","calls","clears","scrolls",`
 const document={getElementById:get},jobPanel=get("job-panel"),jobOutput=get("job-output"),jobStatus=get("job-status"),jobStepCoverage=get("job-step-coverage"),jobSteps=get("job-step"),jobArtifacts=get("job-artifact");
 let token="fixture-local",sessionActive=false,active=false,selectedRun="fixture-run",epoch=1,selectedJob="",activeJob=null,jobEpoch=0,jobTransfer=null,stepChoices=[];
 function resetArtifactFilter(){clears.push("filter")}function resetDownloads(){clears.push("downloads")}function jobControls(b){clears.push(["web",b])}function controls(b){clears.push(["mcp",b])}function status(k,v){get(k).textContent=v}
 function loadJob(op){calls.push([op,${mode==="web"?"activeJob":"selectedJob"}]);}
 function scrollToDetails(){throw Error("no promise from mock loader")}
 ${valid}
 ${ui}
 ${clear}
 ${open}
 return {openJob,clearJob,state(){return {id:${mode==="web"?"activeJob":"selectedJob"},token,active,selectedRun,sessionActive};},setState(v){if("token" in v)token=v.token;if("active" in v)active=v.active;if("selectedRun" in v)selectedRun=v.selectedRun;if("sessionActive" in v)sessionActive=v.sessionActive;}};
 `)(get,window,calls,clears,scrolls);
 const name=get(mode==="web"?"job-name":"mcp-job-name"),panel=get(mode==="web"?"job-panel":"mcp-job-panel");
 return {...f,name,panel,calls,clears,scrolls,language(next){language=next;for(const [n,render] of formats)if(n.dataset.uiFormat)n.textContent=render(tr);}};
}
for(const mode of ["web","mcp"]){
 test(mode+": same-named jobs have distinct selected headings before any response",()=>{
  const f=fixture(mode);f.openJob(id(1),"tests");assert.equal(f.name.textContent,"tests · Job ID: "+id(1));assert.equal(f.panel.hidden,false);
  f.openJob(id(2),"tests");assert.equal(f.name.textContent,"tests · Job ID: "+id(2));assert.equal(f.state().id,id(2));
  assert.deepEqual(f.calls,[["details",id(1)],["details",id(2)]]);
 });
 test(mode+": locale switches retain literal title and captured ID",()=>{
  const f=fixture(mode);f.language("ru");f.openJob(id(1),"名前 <test> 😀");assert.equal(f.name.textContent,"名前 <test> 😀 · "+words["Job ID"]+": "+id(1));
  f.language("en");assert.equal(f.name.textContent,"名前 <test> 😀 · Job ID: "+id(1));
  f.openJob(id(2),id(2));f.language("ru");assert.equal(f.name.textContent,id(2)+" · "+words["Job ID"]+": "+id(2));
  assert.deepEqual(f.calls,[["details",id(1)],["details",id(2)]]);
 });
 test(mode+": original invalid and inactive guards never replace selection",()=>{
  const f=fixture(mode);f.openJob(id(1),"tests");const head=f.name.textContent,prior=f.clears.slice();
  f.openJob("bad-id","foreign");assert.equal(f.name.textContent,head);assert.deepEqual(f.clears,prior);
  f.setState({token:"",sessionActive:false});f.openJob(id(2),"ignored");assert.equal(f.name.textContent,head);
  if(mode==="mcp"){f.setState({token:"fixture-local",active:true});f.openJob(id(2),"busy");f.setState({active:false,selectedRun:""});f.openJob(id(3),"no run");}
  assert.deepEqual(f.calls,[["details",id(1)]]);
 });
 test(mode+": clear removes identity and formatter before any later retranslation",()=>{
  const f=fixture(mode);f.openJob(id(8),"keep");f.clearJob();assert.equal(f.panel.hidden,true);assert.equal(f.name.textContent,"");assert.equal(f.name.dataset.uiFormat,undefined);
  f.language("ru");assert.equal(f.name.textContent,"");assert.deepEqual(f.calls,[["details",id(8)]]);
  f.openJob(id(9),"new");assert.equal(f.name.textContent,"new · "+words["Job ID"]+": "+id(9));
 });
 test(mode+": translation helper absent still gives exact English identity",()=>{
  const f=fixture(mode,false);f.openJob(id(3),"tests");assert.equal(f.name.textContent,"tests · Job ID: "+id(3));assert.deepEqual(f.calls,[["details",id(3)]]);
 });
}
