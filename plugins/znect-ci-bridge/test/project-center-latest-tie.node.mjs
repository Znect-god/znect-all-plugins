import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read = name => readFileSync(new URL("../src/"+name, import.meta.url),"utf8");
const preferences=read("ui-preferences.ts"), web=read("ui.ts"), mcp=read("mcp-panel.ts"), job=read("job-diagnostics-ui.ts");
function section(s, start, end){const i=s.indexOf(start),j=s.indexOf(end,i+start.length);assert.ok(i>=0&&j>i,"actual source section "+start);return s.slice(i,j);}
const helper=section(preferences,"export const PROJECT_CENTER_HELPER=String.raw\x60","\x60;").split("\x60")[1];
const valid=section(job,"function validJobId(","\n");
const history=new Function(valid+"\n"+helper+"\nreturn centerHistory;")();
const translation=new Function("return "+section(preferences,"export const UI_TRANSLATIONS:Readonly<Record<string,string>>={","\n};").split("={")[1].replace(/^/,"({")+"\n});")();
const row={key:"alpha",project:"p",connection:"c",provider:"circleci",name:"Alpha"};
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const stamp1="2026-01-01T01:00:00Z",stamp2="2026-01-02T01:00:00Z",stamp2Offset="2026-01-02T03:00:00+02:00";
function run(n,created_at,status="success",phase="ended"){return {run_id:id(n),created_at,status,phase,branch:"fixture"};}
const payload=(runs,scope=row)=>({history_version:1,source:"circleci_verified_run_window",project_id:scope.project,connection_id:scope.connection,provider:scope.provider,read_only:true,history_complete:false,requested_limit:5,runs,observed_runs:runs.length});
const classify=(runs,scope=row)=>history(payload(runs,scope),scope);
const tiedText="Multiple runs share the latest observed date; no single latest run is confirmed.";
const tiedOption="Latest date tied in sample";

// Only these existing pure card-rendering functions run. Native element and translations are inert in-memory fixtures.
// No user button callbacks (including open/refresh), external reads, or actual MCP capability are invoked.
class Node {
 constructor(tag="",text=""){this.tag=tag;this.textContent=text;this.children=[];this.listeners={};this.value="";}
 appendChild(n){this.children.push(n);return n;}
 replaceChildren(...nodes){this.children=nodes;}
 addEventListener(kind,fn){this.listeners[kind]=fn;}
}
function flatten(n){return [n,...n.children.flatMap(flatten)];}
function fixture(mode,entries,filter="all",sort="name",locale="en",provider="all",query="",page=0){
 const nodes=new Map(),get=k=>{if(!nodes.has(k))nodes.set(k,new Node());return nodes.get(k);};
 const tr=k=>locale==="ru"?(translation[k]??k):k;
 const names=mode==="web"?["search","provider","status-filter","sort"]:["mcp-center-search","mcp-center-provider","mcp-center-status-filter","mcp-center-sort"];
 [query,provider,filter,sort].forEach((v,i)=>get(names[i]).value=v);
 const records=entries.map(({row})=>row),observations=new Map(entries.filter(x=>x.data).map(x=>[x.row.key,{...x.data,checked:1000}]));
 const blocked=()=>{throw Error("No external action or button handler allowed in local fixture");};
 let result;
 if(mode==="web"){
   const view=section(web,"  function centerView(){","  function openCenterScope(");
   const rendering=section(web,"  function renderCenter(){","  async function checkCenter(");
   const element=(tag,cls="",txt="")=>new Node(tag,txt),uiElement=(tag,cls,key)=>new Node(tag,tr(key)),formatted=(tag,cls,f)=>new Node(tag,f(tr)),uiFormat=(n,f)=>{n.textContent=f(tr);return n;};
   result=new Function("centerNode","centerCatalog","centerObservations","centerPage","element","uiElement","formatted","uiFormat","openCenterScope", "verifiedAccess","centerBusy",view+rendering+"\nconst viewResult=centerView();renderCenter();return {view:viewResult,page:centerPage};")(get,records,observations,page,element,uiElement,formatted,uiFormat,blocked,true,false);
 }else{
   const view=section(mcp,"  function catalogView(){","  function catalogControls(");
   const rendering=section(mcp,"  function catalogControls(","  function checkCatalog(");
   const element=(tag,txt="")=>new Node(tag,txt),window={bridgeSetUiText(n,key){n.textContent=tr(key);},bridgeSetUiFormat(n,f){n.textContent=f(tr);}};
   result=new Function("get","catalog","catalogObservations","catalogPage","element","window","openCatalog","verifiedAccess","active",view+rendering+"\nconst viewResult=catalogView();renderCatalog();return {view:viewResult,page:catalogPage};")(get,records,observations,page,element,window,blocked,true,false);
 }
 return {...result,rendered:flatten(get(mode==="web"?"rows":"mcp-center-rows"))};
}
test("genuine no-date and unique latest statuses preserve existing semantics",()=>{
 assert.equal(classify([]).group,"undated");
 assert.equal(classify([run(1,null),run(2,"nonsense")]).group,"undated");
 assert.equal(classify([run(1,stamp1,"failed"),run(2,stamp2)]).group,"success");
 assert.equal(classify([run(1,stamp2,"failure"),run(2,stamp1)]).group,"failed");
 assert.equal(classify([run(1,stamp2,"success","started")]).group,"other");
 const actual=classify([run(1,stamp1),run(2,stamp1),run(3,stamp2,"failed")]);assert.equal(actual.latest.id,id(3));assert.equal(actual.group,"failed");
});
test("equal greatest instants with conflicting status never select either run, and are not undated",()=>{
 const runs=[run(1,stamp2,"success"),run(2,stamp1,"failed"),run(3,stamp2Offset,"failed")];
 for(const order of [runs,[runs[2],runs[0],runs[1]],[runs[1],runs[2],runs[0]]]){
   const result=classify(order);
   assert.equal(result.latest,null);assert.equal(result.group,"tied");assert.equal(result.observed,3);
   assert.deepEqual(result.runs.map(x=>x.id),order.map(x=>x.run_id));
   assert.deepEqual(result.runs.map(x=>x.status),order.map(x=>x.status));
 }
});
test("all same latest statuses, undated mixed in, and >2 tied records remain ambiguous",()=>{
 const sample=classify([run(1,stamp2),run(2,null),run(3,stamp2),run(4,stamp2Offset),run(5,stamp1)]);
 assert.equal(sample.group,"tied");assert.equal(sample.latest,null);assert.equal(sample.runs.length,5);
});
test("strict existing source/identity/history-window validation remains enforced",()=>{
 for(const mutate of [d=>d.project_id="other",d=>d.connection_id="other",d=>d.history_complete=true,d=>d.observed_runs=3,d=>d.requested_limit=6,d=>d.runs[1].run_id=d.runs[0].run_id,d=>d.runs[1].run_id="invalid"]){
   const d=payload([run(1,stamp1),run(2,stamp2)]);mutate(d);assert.throws(()=>history(d,row),/Invalid run history response/);
 }
});
test("each actual project card distinguishes tied vs no-date and retains historical navigation",()=>{
 const tied=classify([run(1,stamp2),run(2,stamp2,"failed")]);
 const undated=classify([run(1,null)]);
 for(const mode of ["web","mcp"]){
   const render=(data)=>fixture(mode,[{row,data}]).rendered;
   const actual=render(tied);assert.ok(actual.some(n=>n.textContent===tiedText),mode);
   assert.ok(!actual.some(n=>n.textContent==="No dated run in sample"||n.textContent.startsWith("Latest dated run in a limited sample")),mode);
   assert.ok(actual.some(n=>n.textContent==="Observed sample: 2/5"),mode);
   assert.ok(actual.some(n=>n.tag==="summary"&&n.textContent==="Observed run history"),mode);
   assert.equal(actual.filter(n=>n.tag==="button"&&n.textContent==="Open project").length,1,mode);
   assert.equal(actual.filter(n=>n.tag==="button"&&n.textContent==="Open observed run").length,mode==="web"?2:0,mode);
   const ordinary=render(undated);assert.ok(ordinary.some(n=>n.textContent==="No dated run in sample"),mode);
   assert.ok(!ordinary.some(n=>n.textContent===tiedText),mode);
   const unique=render(classify([run(1,stamp1),run(2,stamp2)]));
   assert.ok(unique.some(n=>n.textContent.startsWith("Latest dated run in a limited sample")),mode);
   assert.equal(unique.filter(n=>n.tag==="button"&&n.textContent==="Open observed run").length,mode==="web"?3:0,mode);
 }
});
test("filter keeps ambiguity separate, and status sorting preserves historical groups in both views",()=>{
 const entries=[
  {row:{...row,key:"u",name:"U"},data:classify([run(1,null)])},
  {row:{...row,key:"t",name:"T"},data:classify([run(1,stamp2),run(2,stamp2)])},
  {row:{...row,key:"s",name:"S"},data:classify([run(1,stamp2)])},
  {row:{...row,key:"o",name:"O"},data:classify([run(1,stamp2,"queued","queued")])},
  {row:{...row,key:"f",name:"F"},data:classify([run(1,stamp2,"failed")])},
  {row:{...row,key:"a",name:"A"},data:{group:"unavailable"}},
  {row:{...row,key:"n",name:"N"}}
 ];
 for(const mode of ["web","mcp"]){
   const keys=x=>x.view.rows.map(r=>r.key);
   assert.deepEqual(keys(fixture(mode,entries,"tied","status")),["t"]);
   assert.deepEqual(keys(fixture(mode,entries,"undated","status")),["u"]);
   assert.deepEqual(keys(fixture(mode,entries,"all","status")),["f","o","s","t","u"]);
   assert.deepEqual(keys(fixture(mode,entries,"all","status","en","all","",1)),["a","n"]);
   assert.deepEqual(keys(fixture(mode,entries,"tied","status","en","github-actions")),[]);
   assert.deepEqual(keys(fixture(mode,entries,"tied","status","en","all","missing")),[]);
 }
});
test("existing native filter option and Russian UI distinguish the tied state",()=>{
 for(const [mode,source] of [["web",web],["mcp",mcp]]){
  assert.ok(source.includes('<option value="tied">'+tiedOption+'</option>'),mode);
  assert.equal(translation[tiedOption],"В выборке совпадает самая свежая дата");
  assert.equal(translation[tiedText],"У нескольких запусков совпадает самая свежая наблюдаемая дата; единственный последний запуск не подтверждён.");
  const rendered=fixture(mode,[{row,data:classify([run(1,stamp2),run(2,stamp2)])}],"all","name","ru").rendered;
  assert.ok(rendered.some(n=>n.textContent===translation[tiedText]),mode);
 }
});
test("enumerated date/status matrix preserves row observations and never guesses a latest tied run",()=>{
 let checked=0,ambiguous=0;
 const dates=[null,stamp1,stamp2,stamp2Offset,"2026-01-03T01:00:00Z"];
 for(const a of dates)for(const b of dates)for(const c of dates)for(const status of ["success","failed","unknown"]){
  const runs=[run(1,a,status),run(2,b,"failed"),run(3,c,"success","started")];
  const r=classify(runs), dated=runs.filter(x=>x.created_at!==null);
  const times=dated.map(x=>new Date(x.created_at).valueOf());
  const max=times.length?Math.max(...times):null;
  const winners=dated.filter(x=>new Date(x.created_at).valueOf()===max);
  const expected=!winners.length?"undated":winners.length>1?"tied":winners[0].phase!=="ended"?"other":winners[0].status==="success"?"success":winners[0].status==="failed"?"failed":"other";
  assert.equal(r.group,expected);
  assert.equal(r.latest?.id??null,winners.length===1?winners[0].run_id:null);
  assert.deepEqual(r.runs.map(x=>x.id),runs.map(x=>x.run_id));
  assert.deepEqual(r.runs.map(x=>x.at),runs.map(x=>x.created_at===null?null:new Date(x.created_at).valueOf()));
  checked++;if(winners.length>1)ambiguous++;
 }
 assert.equal(checked,375);assert.ok(ambiguous>100);
});

