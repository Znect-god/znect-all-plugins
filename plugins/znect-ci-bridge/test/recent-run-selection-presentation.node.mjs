import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/ui.ts",import.meta.url),"utf8");
const prefs=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
const start=source.indexOf("  function loadRuns(){"),end=source.indexOf("  function loadEventCorrelations(){",start);
assert.ok(start>=0&&end>start);
const block=source.slice(start,end);
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
function node(tag,cls="",text=""){return {tag,className:cls,_text:String(text??""),dataset:{},style:{},children:[],parentNode:null,attributes:{},events:{},value:"",hidden:false,disabled:false,id:"",
 get textContent(){return this._text+this.children.map(n=>n.textContent).join("");},set textContent(s){this._text=String(s??"");this.replaceChildren();},
 appendChild(x){x.parentNode=this;this.children.push(x);return x;},replaceChildren(...items){for(const n of this.children)n.parentNode=null;this.children=[];for(const n of items)this.appendChild(n);},setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,fn){this.events[k]=fn;},fire(k){this.events[k]?.();}};}
function fixture(){
 let lang="en";const formats=new Map(),messages=[],requests=[],opened=[],added=[],updates=[];
 const nodes=new Map([["refresh",node("button")],["export-report",node("button")]]);
 const runsBox=node("div");
 const t=k=>lang==="ru"?(dict.get(k)??k):k;
 const uiFormat=(n,fn)=>{formats.set(n,fn);n.dataset.uiFormat="x";n.textContent=fn(t);return n;};
 const uiElement=(tag,cls,key)=>uiFormat(node(tag,cls),tr=>tr(key));
 const formatted=(tag,cls,fn)=>uiFormat(node(tag,cls),fn);
 const request=path=>{let resolve,reject;const p=new Promise((a,b)=>{resolve=a;reject=b;});requests.push({path,resolve,reject});return p;};
 const api=new Function("document","runsBox","message","request","uiElement","formatted","uiFormat","element","validJobId","addAnalysisChoice","updateAnalysisChoices","loadDetails","setMessage","errorKey","scopeQuery",`
 var token="fictional",sessionActive=false,currentProject="project-a",currentConnection="conn-a",runsPending=false,sessionVersion=1,runsRequestId=0,registeredProjects=[{id:"project-a",name:"Fixture"}],observedRuns=[],analysisRun="fixture-existing";
 ${block}
 return {loadRuns,reset(){sessionVersion++;runsRequestId++;runsPending=false;runsBox.replaceChildren();},state(){return {observedRuns,runsPending,sessionVersion,runsRequestId};}};
 `)({getElementById:id=>nodes.get(id)},runsBox,node("p"),request,uiElement,formatted,uiFormat,node,id=>typeof id==="string"&&id.startsWith("run-"),(...x)=>added.push(x),()=>updates.push("updated"),id=>opened.push(id),(...x)=>messages.push(x),()=>"Request failed.",()=>"project_id=project-a&connection_id=conn-a");
 const search=id=>{const all=n=>[n,...n.children.flatMap(all)];return all(runsBox).find(n=>n.id===id);};
 const rows=()=>runsBox.children.filter(n=>n.className==="run");
 const searchTerm=q=>{const input=search("recent-run-search");assert.ok(input,"run search control missing");input.value=q;input.fire("input");};
 return {...api,runsBox,opened,requests,added,updates,messages,rows,search,searchTerm,language(v){lang=v;for(const [n,fn] of formats)if(n.dataset.uiFormat)n.textContent=fn(t);}};
}
const A={id:"run-111",projectId:"project-a",commitMessage:"Same headline",branch:"feature-one",commitSha:"a".repeat(40),createdAt:"2026-12-01T12:00:00Z",status:"success"};
const B={id:"run-222",projectId:"project-a",commitMessage:"Same headline",branch:"feature-two",commitSha:"b".repeat(40),createdAt:"2026-12-01T13:00:00Z",status:"failed"};
const C={id:"run-333",projectId:"project-a",branch:"dev",commitSha:null,status:"running"};
const D={id:"run-444",projectId:"project-a",commitMessage:"<literal 😀>",branch:"",commitSha:"",status:""};
const rows=[A,B,C,D];
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function loaded(f,items=rows){f.loadRuns();f.requests.at(-1).resolve({runs:items});await settle();return f;}
const visible=f=>f.rows().filter(n=>!n.hidden).map(n=>n.children[0].children[1].textContent.split(" · ")[0]);
const count=f=>f.search("recent-run-count")?.textContent??"";
const context=f=>f.rows().map(n=>n.children[0].children[2]?.textContent??"");
test("default previous visible order, original titles, exact observedRuns and Open click target preserved",async()=>{
 const f=await loaded(fixture());assert.deepEqual(f.rows().map(n=>n.children[0].children[0].textContent),["Same headline","Same headline","dev","<literal 😀>"]);
 assert.deepEqual(visible(f),["Run run-111","Run run-222","Run run-333","Run run-444"]);
 assert.deepEqual(f.state().observedRuns,rows);for(const n of f.rows())n.children[1].fire("click");
 assert.deepEqual(f.opened,rows.map(r=>r.id));assert.equal(f.requests.length,1);
});
test("branch and revision remain exact when identical commit headline hides them in old view; unknown separate",async()=>{
 const f=await loaded(fixture());assert.deepEqual(context(f),["Branch: feature-one · Commit revision: "+A.commitSha,"Branch: feature-two · Commit revision: "+B.commitSha,"Branch: dev · Commit revision: Not available","Branch: Not available · Commit revision: Not available"]);
 assert.equal(f.rows()[3].children[0].children[0].textContent,"<literal 😀>");
});
test("literal case-insensitive lookup of visible IDs, title, branch, revision and provider status is local only",async()=>{
 const f=await loaded(fixture()),before=f.state().observedRuns,original=f.rows().slice();
 for(const [q,wanted] of [[" RUN-222 ",["Run run-222"]],["feature-one",["Run run-111"]],[B.commitSha.slice(0,12),["Run run-222"]],["SAME HEADLINE",["Run run-111","Run run-222"]],["failed",["Run run-222"]],["literal",["Run run-444"]],["no-such-run",[]],["",visible(f)]]){
   f.searchTerm(q);if(q!=="")assert.deepEqual(visible(f),wanted);
   assert.equal(f.requests.length,1);assert.equal(f.state().observedRuns,before);assert.deepEqual(f.rows(),original);
 }
 assert.deepEqual(visible(f),["Run run-111","Run run-222","Run run-333","Run run-444"]);
});
test("show only returned sample count and zero match differs from empty provider page",async()=>{
 const f=await loaded(fixture());assert.equal(count(f),"Showing runs from the loaded sample: 4 / 4");
 f.searchTerm("feature-two");assert.equal(count(f),"Showing runs from the loaded sample: 1 / 4");
 f.searchTerm("missing");assert.equal(count(f),"Showing runs from the loaded sample: 0 / 4 · No matching runs in this loaded sample.");
 assert.equal(f.search("recent-run-count").attributes["aria-live"],"polite");
 const clear=f.search("recent-run-clear");assert.equal(clear.type,"button");clear.fire("click");assert.equal(count(f),"Showing runs from the loaded sample: 4 / 4");assert.equal(f.search("recent-run-search").value,"");
 const none=await loaded(fixture(),[]);assert.equal(none.search("recent-run-search"),undefined);assert.equal(none.runsBox.children[0].textContent,"No recent runs were returned.");
});
test("RU/EN metadata and count localize while applied filter remains stable",async()=>{
 const f=await loaded(fixture());f.searchTerm("run-222");f.language("ru");
 assert.equal(context(f)[1],"Ветка: feature-two · Ревизия коммита: "+B.commitSha);
 assert.equal(context(f)[3],"Ветка: Недоступно · Ревизия коммита: Недоступно");
 assert.equal(count(f),"Показано запусков из загруженной выборки: 1 / 4");assert.equal(f.rows().filter(n=>!n.hidden).length,1);
 f.language("en");assert.equal(count(f),"Showing runs from the loaded sample: 1 / 4");assert.deepEqual(visible(f),["Run run-222"]);
});
test("refresh drops prior local filter; detached old input, new scope and late old result cannot affect new list",async()=>{
 const f=await loaded(fixture());f.searchTerm("run-222");const prior=f.search("recent-run-search");f.loadRuns();assert.equal(f.search("recent-run-search"),undefined);
 f.requests.at(-1).resolve({runs:[C,D]});await settle();assert.equal(f.search("recent-run-search").value,"");assert.deepEqual(visible(f),["Run run-333","Run run-444"]);
 prior.value="nothing";prior.fire("input");assert.deepEqual(visible(f),["Run run-333","Run run-444"]);
 f.loadRuns();const stale=f.requests.at(-1);f.reset();f.loadRuns();f.requests.at(-1).resolve({runs:[A]});await settle();stale.resolve({runs:[B]});await settle();
 assert.deepEqual(visible(f),["Run run-111"]);assert.equal(count(f),"Showing runs from the loaded sample: 1 / 1");
});
test("failure leaves original local failure state with no stale search and no inferred empty sample",async()=>{
 const f=await loaded(fixture());f.searchTerm("run-222");f.loadRuns();f.requests.at(-1).reject(Error("synthetic"));await settle();
 assert.equal(f.search("recent-run-search"),undefined);assert.equal(f.runsBox.children[0].textContent,"Request failed.");assert.equal(f.requests.length,2);
});
test("20-item loaded sample search preserves every row/selection and previous no extra source request",async()=>{
 const list=Array.from({length:20},(_,i)=>({id:"run-"+(i+1000),projectId:"project-a",commitMessage:"build "+i,branch:"topic-"+i,commitSha:(i%10).toString().repeat(40),status:i%3?"success":"failed"}));
 const f=await loaded(fixture(),list),projection=f.state().observedRuns;
 for(let i=0;i<20;i++){f.searchTerm(list[i].id);assert.deepEqual(visible(f),["Run "+list[i].id]);assert.equal(f.state().observedRuns,projection);}
 assert.equal(f.rows().length,20);assert.equal(f.requests.length,1);
});

test("visible localized provider status is searchable without expanding the selected fields",async()=>{
 const data=[{...A,providerPhase:"started"},{...B,providerPhase:"queued"},C,D],f=await loaded(fixture(),data),original=f.rows().slice(),observed=f.state().observedRuns;
 f.language("ru");assert.equal(f.rows()[1].children[2].textContent,"ошибка");
 for(const [q,index] of [[" ОШИБКА ",1],["успешно",0],["выполняется",2],["failed",1],["SUCCESS",0],["running",2]]){
   f.searchTerm(q);assert.deepEqual(f.rows().map(n=>n.hidden),original.map((_,i)=>i!==index));
   assert.equal(count(f),"Показано запусков из загруженной выборки: 1 / 4");
   assert.equal(f.state().observedRuns,observed);assert.deepEqual(f.rows(),original);assert.equal(f.requests.length,1);
 }
 f.searchTerm("Запущен");assert.ok(f.rows().every(n=>n.hidden),"independent lifecycle is not a searchable outcome field");
 f.searchTerm("started");assert.ok(f.rows().every(n=>n.hidden));
});
test("locale changes recompute the current translated outcome query and count without reloading",async()=>{
 const f=await loaded(fixture());f.searchTerm("ошибка");assert.ok(f.rows().every(n=>n.hidden));
 f.language("ru");assert.equal(f.search("recent-run-search").value,"ошибка");assert.deepEqual(f.rows().map(n=>n.hidden),[true,false,true,true]);
 assert.equal(count(f),"Показано запусков из загруженной выборки: 1 / 4");
 f.language("en");assert.ok(f.rows().every(n=>n.hidden));assert.equal(count(f),"Showing runs from the loaded sample: 0 / 4 · No matching runs in this loaded sample.");
 f.searchTerm("failed");assert.deepEqual(f.rows().map(n=>n.hidden),[true,false,true,true]);
 f.language("ru");assert.deepEqual(f.rows().map(n=>n.hidden),[true,false,true,true]);assert.equal(f.requests.length,1);
});
