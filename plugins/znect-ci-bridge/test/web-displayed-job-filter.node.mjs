import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const content=n=>readFileSync(new URL("../src/"+n,import.meta.url),"utf8");
const source=process.env.BRIDGE_UI_BASELINE?readFileSync(process.env.BRIDGE_UI_BASELINE,"utf8"):content("ui.ts");
const prefs=content("ui-preferences.ts");
const section=(a,b)=>{const x=source.indexOf(a),y=source.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return source.slice(x,y);};
const load=section("  function loadDetails(id){","  function fillChoices(");
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
class Node{
 constructor(tag="div",className="",text=""){Object.assign(this,{tag,className,textContent:String(text??""),dataset:{},style:{},attributes:{},children:[],parentNode:null,events:{},hidden:false,value:"",disabled:false});}
 appendChild(n){n.parentNode=this;this.children.push(n);return n;}
 insertBefore(n,ref){const i=this.children.indexOf(ref);assert.ok(i>=0);n.parentNode=this;this.children.splice(i,0,n);return n;}
 replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];nodes.forEach(n=>this.appendChild(n));}
 addEventListener(k,fn){this.events[k]=fn;}
 setAttribute(k,v){this.attributes[k]=String(v);}
 scrollIntoView(){}
}
const descendants=n=>[n,...n.children.flatMap(descendants)];
const id=(n,key)=>descendants(n).find(x=>x.id===key);
const clone=x=>JSON.parse(JSON.stringify(x));
const job=(id,name,status)=>({id,name,status});
const wf=(name,jobs,extra={})=>({workflow:{name},jobs,jobs_status:"available",jobs_total:jobs.length,jobs_truncated:false,...extra});
const data=(id,workflows)=>({run:{id,projectId:"fixture-project",status:"success"},workflows});
const settle=()=>new Promise(r=>setImmediate(r));
export function fixture(){
 const root=new Node(),panel=new Node(),raw=new Node("pre"),req=[],messages=[],calls=[],opened=[],analysis=[],retention=[],formats=new Map(),plain=new Map();
 const outer=new Node();outer.appendChild(panel);panel.appendChild(root);const rootBefore=outer;
 let language="en";
 const tr=k=>String(language==="ru"?(dict.get(k)??k):k);
 const element=(tag,cls,t)=>new Node(tag,cls,t);
 const uiElement=(tag,cls,key)=>{const node=element(tag,cls,tr(key));plain.set(node,key);return node;};
 const uiFormat=(node,fn)=>{formats.set(node,fn);node.textContent=fn(tr);return node;};
 const formatted=(tag,cls,fn)=>uiFormat(element(tag,cls),fn);
 const request=path=>new Promise((resolve,reject)=>req.push({path,resolve,reject}));
 const api=new Function("detailsPanel","detailsBox","rawBox","request","setMessage","clearAnalysis","clearJob","pipelineObservation","scopeQuery","startAnalysis","errorKey","element","uiElement","formatted","uiFormat","validJobId","openJob","showRunDetailRetention","clearRunDetailRetention",`
 let sessionVersion=1,detailsRequestId=0,lastDetails=null,currentProject="fixture-project";
 ${load}
 return {loadDetails,state(){return {sessionVersion,detailsRequestId,lastDetails};},reset(){sessionVersion++;detailsRequestId++;lastDetails=null;detailsPanel.hidden=true;detailsBox.replaceChildren();rawBox.textContent="";}};
 `)(panel,root,raw,request,(...a)=>messages.push(a),()=>calls.push("clear-analysis"),()=>calls.push("clear-job"),()=>null,()=>"project_id=fixture-project&connection_id=fixture-connection",x=>analysis.push(x),()=>"Request failed.",element,uiElement,formatted,uiFormat,x=>typeof x==="string"&&x.startsWith("fixture-"),(...a)=>opened.push(a),(...a)=>retention.push(a),()=>retention.push(["cleared"]));
 const sections=()=>root.children.filter(x=>x.tag==="section"),rows=()=>sections().flatMap(s=>s.children.filter(n=>n.className==="job"));
 return {...api,root,panel,raw,req,messages,calls,opened,analysis,retention,sections,rows,
   lang(next){language=next;const live=new Set(descendants(rootBefore));for(const [n,key] of plain)if(live.has(n))n.textContent=tr(key);for(const [n,fn] of formats)if(live.has(n))n.textContent=fn(tr);},
   async show(value){api.loadDetails(value.run.id);req.at(-1).resolve(value);await settle();return this;},
   search(){return id(root,"displayed-job-search");},clear(){return id(root,"displayed-job-clear");},count(){return id(root,"displayed-job-count");},
   query(q){const n=this.search();assert.ok(n,"expected local job search");n.value=q;n.events.input();},
   shown(){return rows().filter(r=>!r.hidden).map(r=>r.children[0].textContent);},
   snapshot(){return {sections:sections().map(s=>({header:s.children[0].textContent,notices:s.children.filter(n=>n.tag==="p").map(n=>n.textContent),rows:s.children.filter(n=>n.className==="job").map(n=>n.children.map(c=>c.textContent))})),raw:raw.textContent,state:clone(api.state()),messages:clone(messages),calls:clone(calls),analysis:clone(analysis),retention:clone(retention),requests:req.map(x=>x.path)};}
 };
}
const mixed=id=>data(id,[wf("Compile Linux",[job("fixture-1","Build α","success"),job("fixture-2","Build α","failed"),job("fixture-3","Lint","running")],{jobs_status:"partial",jobs_observed:10}),wf("Проверка Android",[job("fixture-4","СБОРКА 😀","failed"),job("fixture-5","Unit tests","success"),job("fixture-6",null,undefined)],{jobs_truncated:true,jobs_total:12}),wf("Unknown coverage",[],{jobs_status:"unavailable"})]);

test("zero or one shown job needs no filter; existing request, content and button remain exact",async()=>{
 for(const jobs of [[],[job("fixture-one","Only","success")]]){
  const f=await fixture().show(data("fixture-run",[wf("One",jobs)]));
  assert.equal(f.search(),undefined);assert.equal(f.rows().length,jobs.length);assert.equal(f.req.length,1);
  if(jobs.length)f.rows()[0].children[2].events.click();
  assert.deepEqual(f.opened,jobs.length?[["fixture-one","Only"]]:[]);
 }
});
test("manual filter matches only displayed job names/status/workflow and preserves warnings and raw",async()=>{
 const f=await fixture().show(mixed("fixture-run"));
 const snapshot=f.snapshot(),sections=f.sections().slice(),rows=f.rows().slice();
 assert.ok(f.search(),"filter is absent in current baseline");
 assert.equal(f.count().textContent,"Showing displayed job rows (view only): 6 / 6");
 assert.equal(f.clear().disabled,true);
 for(const [q,expected] of [["fail",["Build α","СБОРКА 😀"]],["  сБорКа  ",["СБОРКА 😀"]],["compile linux",["Build α","Build α","Lint"]],["fixture-6",["fixture-6"]],["fixture-1",["Build α"]],["absent",[]],["",["Build α","Build α","Lint","СБОРКА 😀","Unit tests","fixture-6"]]]){
  f.query(q);assert.deepEqual(f.shown(),expected);assert.equal(f.count().textContent,"Showing displayed job rows (view only): "+expected.length+" / 6"+(!expected.length?" · No matching job rows in this displayed list.":""));
  assert.deepEqual(f.sections(),sections);assert.deepEqual(f.rows(),rows);assert.ok(sections.every(s=>!s.hidden));assert.deepEqual(f.snapshot(),snapshot);
 }
 f.query("failed");f.rows()[1].children[2].events.click();assert.deepEqual(f.opened,[["fixture-2","Build α"]]);
 f.clear().events.click();assert.equal(f.search().value,"");assert.equal(f.clear().disabled,true);assert.equal(f.shown().length,6);
});
test("language changes recalculate matching currently visible localized status and captions",async()=>{
 const f=await fixture().show(mixed("fixture-run"));assert.ok(f.search(),"filter absent");
 const ruFailed=dict.get("failed");assert.ok(ruFailed&&ruFailed!=="failed");f.lang("ru");
 f.query(ruFailed.toLowerCase());assert.deepEqual(f.shown(),["Build α","СБОРКА 😀"]);
 assert.equal(f.count().textContent,"Показано строк заданий (только вид): 2 / 6");
 f.lang("en");assert.equal(f.shown().length,0);assert.equal(f.count().textContent,"Showing displayed job rows (view only): 0 / 6 · No matching job rows in this displayed list.");
 f.lang("ru");assert.deepEqual(f.shown(),["Build α","СБОРКА 😀"]);
 f.clear().events.click();assert.equal(f.shown().length,6);
});
test("new accepted run replaces filter, stale pending success and detached controls cannot change it",async()=>{
 const f=await fixture().show(mixed("first"));assert.ok(f.search(),"filter absent");f.query("failed");
 const oldInput=f.search(),oldClear=f.clear();f.loadDetails("late");const late=f.req.at(-1);f.loadDetails("next");const next=f.req.at(-1);
 late.resolve(mixed("late"));await settle();assert.equal(f.search(),oldInput);
 next.resolve(mixed("next"));await settle();assert.notEqual(f.search(),oldInput);assert.equal(f.search().value,"");assert.equal(f.shown().length,6);
 oldInput.value="missing";oldInput.events.input();oldClear.events.click();assert.equal(f.search().value,"");assert.equal(f.shown().length,6);
 f.query("lint");f.loadDetails("failed");f.req.at(-1).reject(Error("fixture"));await settle();assert.deepEqual(f.shown(),["Lint"]);assert.equal(f.state().lastDetails.run.id,"next");assert.match(f.raw.textContent,/"id": "next"/);
 const pending=f.search();f.reset();pending.value="x";pending.events.input();assert.equal(f.rows().length,0);assert.equal(f.search(),undefined);
});
test("bounded whitespace, long terms, all original row controls and non-job notices remain",async()=>{
 const long="a".repeat(160),f=await fixture().show(data("many",[wf("Workflow",Array.from({length:120},(_,i)=>job("fixture-"+i,i===117?long:"row "+i,i%2?"failed":"success")),{jobs_status:"partial",jobs_observed:170}),wf("No workflow data",[],{jobs_status:"unavailable"})]));
 assert.ok(f.search(),"filter absent");f.query(long+"ignored");assert.deepEqual(f.shown(),[long]);f.query("   ");assert.equal(f.shown().length,120);f.query("row 119");assert.deepEqual(f.shown(),["row 119"]);f.rows()[119].children.at(-1).events.click();assert.deepEqual(f.opened,[["fixture-119","row 119"]]);
 assert.equal(f.req.length,1);assert.equal(f.sections()[0].children[1].textContent,"Job list is partial; total unknown. · Displayed jobs: 120 · Observed jobs: 170");
 assert.equal(f.sections()[1].children[1].textContent,"Job list unavailable; total unknown. · Displayed jobs: 0");
});
