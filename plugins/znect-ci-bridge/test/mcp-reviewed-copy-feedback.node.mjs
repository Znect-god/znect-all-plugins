import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const source=read("mcp-panel.ts"),prefs=read("ui-preferences.ts");
const section=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x);return s.slice(x,y);};
const line=(s,a)=>{const x=s.split("\n").find(n=>n.startsWith(a));assert.ok(x,a);return x;};
const helpers=section(source,"  function status(","  function element(");
const handlers=[line(source,'  function clearAnalysis('),line(source,'  get("mcp-baseline").addEventListener("change",'),line(source,'  get("mcp-analysis-discard").addEventListener("click",'),line(source,'  get("mcp-save-json").addEventListener("click",'),line(source,'  get("mcp-copy-json").addEventListener("click",')].join("\n");
const dict=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
const feedbackId="mcp-reviewed-copy-status",mainId="mcp-details-status",oldText="Analysis loaded.",success="Run JSON copied.",failure="Clipboard access is unavailable in this browser.",saved="Prepared reviewed JSON.";
class Node{
 constructor(){this.textContent="";this.className="";this.dataset={};this.hidden=false;this.listeners={};this.children=[];}
 replaceChildren(...n){this.children=n;}
 addEventListener(k,f){this.listeners[k]=f;}
}
function fixture(locale="en",dictionary=true,throws=false){
 const nodes=new Map(),get=k=>{if(!nodes.has(k))nodes.set(k,new Node());return nodes.get(k);};
 const tr=k=>locale==="ru"?(dict[k]??k):k;
 const window=dictionary?{bridgeSetUiText(n,k){n.dataset.uiText=k;delete n.dataset.uiFormat;n.textContent=tr(k);}}:{};
 const pending=[],writes=[],saves=[],controls=[];
 const output=get("mcp-output"),copy=get(feedbackId),main=get(mainId);copy.hidden=true;main.textContent=tr(oldText);if(dictionary)main.dataset.uiText=oldText;
 const clipboard={writeText(value){writes.push(value);if(throws)throw Error("inert clipboard refused");return new Promise((resolve,reject)=>pending.push({resolve,reject}));}};
 const api=new Function("get","window","navigator","output","requestReviewedJsonDownload","controls",
  'let active=false,verifiedAccess=true,selectedRun="run-1",raw="initial",epoch=0,reviewKind="comparison",compactSnapshot={keep:true};const project={value:"fixture-project"};output.textContent=raw;\n'+helpers+"\n"+handlers+
  '\nreturn {replace(value,id=selectedRun){clearAnalysis(false);raw=value;output.textContent=value;selectedRun=id;reviewKind="comparison";},set(state){if("active" in state)active=state.active;if("verifiedAccess" in state)verifiedAccess=state.verifiedAccess;if("selectedRun" in state)selectedRun=state.selectedRun;if("epoch" in state)epoch=state.epoch;if("raw" in state)raw=state.raw;if("output" in state)output.textContent=state.output;if("reviewKind" in state)reviewKind=state.reviewKind;},state:()=>({raw,output:output.textContent,selectedRun,reviewKind,epoch,verifiedAccess,active,compactSnapshot})};'
 )(get,window,{clipboard},output,(...v)=>{saves.push(v);return saved;},v=>controls.push(v));
 const manual=(k,event="click")=>get(k).listeners[event]();
 return {api,get,copy,main,pending,writes,saves,controls,manual,click:()=>manual("mcp-copy-json"),save:()=>manual("mcp-save-json"),discard:()=>manual("mcp-analysis-discard"),baseline:()=>manual("mcp-baseline","change"),format(l){locale=l;for(const n of nodes.values())if(n.dataset.uiText!==undefined)n.textContent=tr(n.dataset.uiText);}};
}
test("existing manual Copy JSON sends precisely the reviewed bytes and only its own receipt changes",async()=>{
 const f=fixture(),before=f.api.state();const promise=f.click();assert.deepEqual(f.writes,["initial"]);f.pending[0].resolve();await promise;
 assert.equal(f.main.textContent,oldText,"copy completion must not overwrite review status");assert.equal(f.copy.hidden,false);assert.equal(f.copy.textContent,success);assert.deepEqual(f.api.state(),before);
});
test("delayed failure after a reviewed save does not overwrite that newer status or its payload",async()=>{
 const f=fixture();const p=f.click();f.save();assert.deepEqual(f.saves,[["initial","fixture-project"]]);assert.equal(f.main.textContent,saved);f.pending[0].reject(Error("inert refused"));await p;
 assert.equal(f.main.textContent,saved,"copy must not overwrite the save result");assert.equal(f.copy.textContent,failure);assert.equal(f.copy.hidden,false);
});
test("latest explicit copy alone receives success or failure even if older completion arrives later",async()=>{
 for(const successFirst of [true,false]){
  const f=fixture();const a=f.click(),b=f.click();assert.deepEqual(f.writes,["initial","initial"]);
  if(successFirst)f.pending[1].resolve();else f.pending[1].reject(Error("inert refused"));await b;
  assert.equal(f.copy.textContent,successFirst?success:failure);
  if(successFirst)f.pending[0].reject(Error("inert refused"));else f.pending[0].resolve();await a;
  assert.equal(f.copy.textContent,successFirst?success:failure);assert.equal(f.main.textContent,oldText);assert.equal(f.copy.hidden,false);
 }
});
test("existing discard or comparison baseline change clears the review and cannot receive old copy feedback",async()=>{
 for(const action of ["discard","baseline"])for(const fail of [true,false]){
  const f=fixture();const p=f.click();const before=f.api.state();f[action]();assert.equal(f.api.state().epoch,before.epoch);assert.equal(f.api.state().raw,"");assert.equal(f.api.state().output,"");
  if(fail)f.pending[0].reject(Error("inert refused"));else f.pending[0].resolve();await p;
  assert.equal(f.main.textContent,oldText,"obsolete copy cannot relabel a blank review");assert.equal(f.copy.hidden,true);assert.equal(f.copy.textContent,"");assert.deepEqual(f.writes,["initial"]);
 }
});
test("successful old receipt clears with a new review, identical replacement, and stale request or output change",async()=>{
 const f=fixture();let p=f.click();f.pending[0].resolve();await p;assert.equal(f.copy.textContent,success);f.api.replace("next","run-2");assert.equal(f.copy.hidden,true);assert.equal(f.copy.textContent,"");
 const variants=[g=>g.api.replace("initial"),g=>g.api.set({epoch:1}),g=>g.api.set({output:"different"}),g=>g.api.set({raw:"different",output:"different"}),g=>g.api.set({selectedRun:"run-2"}),g=>g.api.set({verifiedAccess:false}),g=>g.get("mcp-details-panel").hidden=true];
 for(const vary of variants){const g=fixture(),p=g.click();vary(g);g.pending[0].resolve();await p;assert.equal(g.main.textContent,oldText);assert.equal(g.copy.hidden,true);assert.equal(g.copy.textContent,"");}
});
test("all previous copy and save admission refusals preserve no-write behavior",async()=>{
 for(const s of [{active:true},{verifiedAccess:false},{selectedRun:""},{raw:"",output:""},{output:"different"}]){
  const f=fixture();f.api.set(s);await f.click();f.save();assert.deepEqual(f.writes,[]);assert.deepEqual(f.saves,[]);assert.equal(f.copy.textContent,"");assert.equal(f.main.textContent,oldText);
 }
});
test("localized or synchronous clipboard failure is separate, and clearing removes all old translation metadata",async()=>{
 const f=fixture("ru",true,true);await f.click();assert.equal(f.copy.textContent,dict[failure]);assert.equal(f.copy.hidden,false);assert.deepEqual(f.writes,["initial"]);assert.equal(f.main.textContent,dict[oldText]);
 f.format("en");assert.equal(f.copy.textContent,failure);f.discard();assert.equal(f.copy.hidden,true);assert.equal(f.copy.textContent,"");f.format("ru");assert.equal(f.copy.textContent,"");
 const g=fixture("ru",false,true);await g.click();assert.equal(g.copy.textContent,failure);assert.equal(g.main.textContent,dict[oldText]);
});
test("separate initially hidden live status exists next to existing reviewed JSON controls",()=>{
 assert.ok(source.includes('<p id="mcp-reviewed-copy-status" class="status" role="status" aria-live="polite" hidden></p>'),"missing reviewed-copy live receipt");
});
