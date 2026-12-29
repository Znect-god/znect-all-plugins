import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=n=>readFileSync(new URL("../src/"+n,import.meta.url),"utf8");
const webSource=read("ui.ts"),mcpSource=read("mcp-panel.ts"),prefs=read("ui-preferences.ts"),jobs=read("job-diagnostics-ui.ts");
function section(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return s.slice(x,y);}
const validId=new Function(section(jobs,"function validJobId(","\n")+"\nreturn validJobId;")();
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
function node(tag,cls="",text=""){return {tag,className:cls,_text:String(text??""),dataset:{},style:{},children:[],parentNode:null,attributes:{},events:{},value:"",hidden:false,disabled:false,id:"",
 get textContent(){return this._text+this.children.map(n=>n.textContent).join("");},set textContent(v){this._text=String(v??"");this.replaceChildren();},
 appendChild(x){x.parentNode=this;this.children.push(x);return x;},replaceChildren(...items){for(const n of this.children)n.parentNode=null;this.children=[];for(const n of items)this.appendChild(n);},setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,fn){this.events[k]=fn;},fire(k){this.events[k]?.();}};}
const PROJECT="fixture-project",CONNECTION="fixture-connection",id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const run=(n,phase,status="success",extra={})=>({id:id(n),projectId:PROJECT,status,providerPhase:phase,commitMessage:"same title",branch:"main",commitSha:"ab".repeat(20),createdAt:"2026-12-29T04:05:06.123Z",...extra});
const settle=()=>new Promise(r=>setImmediate(r));
function env(){
 let locale="en";const formats=new Map(),plain=new Map();
 const tr=k=>locale==="ru"?(dict.get(k)??k):k;
 const uiFormat=(n,f)=>{formats.set(n,f);plain.delete(n);n.textContent=f(tr);return n;};
 const uiSet=(n,k)=>{formats.delete(n);plain.set(n,k);n.textContent=tr(k);return n;};
 const uiElement=(tag,cls,k)=>uiSet(node(tag,cls),k),formatted=(tag,cls,f)=>uiFormat(node(tag,cls),f);
 return {tr,uiFormat,uiSet,uiElement,formatted,lang(v){locale=v;for(const [n,k] of plain)n.textContent=tr(k);for(const [n,f] of formats)n.textContent=f(tr);}};
}
function webFixture(src=webSource){
 const e=env(),root=node("div"),nodes=new Map([["refresh",node("button")],["export-report",node("button")]]),message=node("p"),requests=[],opened=[],messages=[],updates=[];
 const request=path=>new Promise((resolve,reject)=>requests.push({path,resolve,reject}));
 const block=section(src,"  function loadRuns(){","  function loadEventCorrelations(){");
 const api=new Function("document","runsBox","message","request","uiElement","formatted","uiFormat","element","validJobId","addAnalysisChoice","updateAnalysisChoices","loadDetails","setMessage","errorKey","scopeQuery",`
 let token="synthetic",sessionActive=false,currentProject="${PROJECT}",currentConnection="${CONNECTION}",runsPending=false,sessionVersion=1,runsRequestId=0,registeredProjects=[{id:currentProject,name:"Fixture"}],observedRuns=[],analysisRun="existing-run";
 ${block}
 return {loadRuns,reset(){sessionVersion++;runsRequestId++;runsPending=false;runsBox.replaceChildren();observedRuns=[];},state(){return {observedRuns,runsPending,sessionVersion,runsRequestId};}};
 `)({getElementById:x=>nodes.get(x)},root,message,request,e.uiElement,e.formatted,e.uiFormat,node,validId,(...a)=>updates.push(a),()=>updates.push("update"),x=>opened.push(x),(...a)=>messages.push(a),()=>"Request failed.",()=>"project_id="+PROJECT+"&connection_id="+CONNECTION);
 return {...api,...e,root,requests,opened,messages,updates,rows:()=>root.children.filter(n=>n.className==="run"),
  async load(items){api.loadRuns();requests.at(-1).resolve({runs:items});await settle();return this;},
  query(q){const search=[...root.children.flatMap(x=>x.children)].find(n=>n.id==="recent-run-search");assert.ok(search);search.value=q;search.fire("input");}
 };
}
function mcpFixture(src=mcpSource){
 const e=env(),root=node("div"),nodes=new Map([["mcp-runs-status",node("p")]]),requests=[],opened=[];
 const get=k=>{if(!nodes.has(k))nodes.set(k,node("div"));return nodes.get(k);};
 const call=(name,args)=>new Promise((resolve,reject)=>requests.push({name,args,resolve,reject}));
 const code=[section(src,"  function status(","\n"),section(src,"  function formatLine(","\n"),section(src,"  async function fetchRuns(","  function connect(resume)")].join("\n");
 const api=new Function("get","runs","window","call","element","validJobId","openRun",`
 let epoch=1,observedRuns=new Map(),project={value:"${PROJECT}"},connection={value:"${CONNECTION}"};
 function scope(){return {project_id:project.value,connection_id:connection.value};}function clearDetails(){}
 ${code}
 return {begin(){const version=epoch;return fetchRuns({},()=>epoch===version);},reset(){epoch++;runs.replaceChildren();observedRuns.clear();},state(){return [...observedRuns];}};
 `)(get,root,{bridgeSetUiText:e.uiSet,bridgeSetUiFormat:e.uiFormat},call,(tag,t)=>node(tag,"",t),validId,(...a)=>opened.push(a));
 return {...api,...e,root,requests,opened,rows:()=>root.children.filter(n=>n.className==="run"),
  async load(items,p=PROJECT){const task=api.begin();requests.at(-1).resolve({project:{id:p,provider:"circleci"},runs:items});await task;return this;}
 };
}
const phaseLine=r=>r.children[0].children.find(n=>n.className==="meta run-lifecycle");
const label=(v,phase)=>{const n=phaseLine(v);assert.ok(n,"missing independent observed lifecycle");assert.equal(n.textContent,"Observed lifecycle phase: "+phase);};
const priorWebRow=r=>({title:r.children[0].children[0].textContent,date:r.children[0].children[1].textContent,context:r.children[0].children[2].textContent,button:r.children[1].textContent,outcome:r.children[2].textContent,hidden:r.hidden});
const priorMcpRow=r=>({title:r.children[0].children[0].textContent,outcome:r.children[0].children[1].textContent,context:r.children[0].children[2].textContent,button:r.children[1].textContent});
test("Web loaded runs distinguish the actual observed queued, started and ended phases from unchanged outcomes",async()=>{
 const data=[run(1,"started","success"),run(2,"queued","failed"),run(3,"ended","success")],f=await webFixture().load(data);
 for(const [i,p] of [[0,"Started"],[1,"Queued"],[2,"Ended"]])label(f.rows()[i],p);
 assert.deepEqual(f.rows().map(priorWebRow).map(r=>r.outcome),["success","failed","success"]);
 assert.deepEqual(f.state().observedRuns,data);assert.equal(f.requests.length,1);assert.equal(f.requests[0].path,"/api/v1/runs?limit=20&project_id="+PROJECT+"&connection_id="+CONNECTION);
 for(const r of f.rows())r.children[1].fire("click");assert.deepEqual(f.opened,data.map(x=>x.id));
});
test("human MCP loaded runs show an independent phase without altering admitted observation map or manual Open",async()=>{
 const data=[run(1,"started","success"),run(2,"queued","failure"),run(3,"ended","failed")],f=await mcpFixture().load(data);
 for(const [i,p] of [[0,"Started"],[1,"Queued"],[2,"Ended"]])label(f.rows()[i],p);
 assert.deepEqual(f.rows().map(priorMcpRow).map(r=>r.outcome),["main · success","main · failure","main · failed"]);
 assert.deepEqual(f.state(),data.map(r=>[r.id,{id:r.id,status:r.status,at:r.createdAt}]));
 assert.deepEqual(f.requests.map(({name,args})=>({name,args})),[{name:"list_recent_runs",args:{project_id:PROJECT,connection_id:CONNECTION,limit:20}}]);
 for(const r of f.rows())r.children[1].fire("click");assert.deepEqual(f.opened,data.map(r=>[r.id,false]));
});
test("unknown/malformed lifecycle is never guessed from prior queued/running/success outcomes",async()=>{
 const bad=[undefined,null,"running","success","Started","started ","ended!","",{},["queued"],0],data=bad.map((p,i)=>run(i+1,p,["queued","running","success","failed"][i%4]));
 const w=await webFixture().load(data),m=await mcpFixture().load(data);
 for(const f of [w,m])for(const r of f.rows())label(r,"Unknown");
 assert.deepEqual(w.state().observedRuns,data);assert.equal(m.state().length,data.length);
});
test("Web non-admitted foreign and invalid rows do not acquire a lifecycle claim; human MCP existing guard refuses foreign",async()=>{
 const good=run(1,"started"),foreign=run(2,"ended","success",{projectId:"foreign-project"}),invalid=run(3,"queued","failed",{id:"malformed"});
 const w=await webFixture().load([good,foreign,invalid]);label(w.rows()[0],"Started");label(w.rows()[1],"Unknown");label(w.rows()[2],"Unknown");
 assert.deepEqual(w.state().observedRuns,[good]);const m=mcpFixture();await assert.rejects(m.load([good,foreign]),/Invalid MCP response/);assert.equal(m.rows().length,0);
});
test("phase is separately localized, old literal search does not expand beyond existing selected fields",async()=>{
 const data=[run(1,"started","success"),run(2,"ended","failed")],w=await webFixture().load(data),m=await mcpFixture().load(data);
 w.query("started");assert.equal(w.rows().filter(n=>!n.hidden).length,0);
 w.query("failed");assert.equal(w.rows().filter(n=>!n.hidden).length,1);assert.equal(w.rows()[0].hidden,true);
 for(const f of [w,m]){label(f.rows()[0],"Started");label(f.rows()[1],"Ended");f.lang("ru");assert.equal(phaseLine(f.rows()[0]).textContent,"Наблюдаемая фаза запуска: Запущен");assert.equal(phaseLine(f.rows()[1]).textContent,"Наблюдаемая фаза запуска: Завершён");f.lang("en");label(f.rows()[0],"Started");}
 assert.equal(w.requests.length,1);assert.equal(m.requests.length,1);
});
test("existing late/reset guard does not show lifecycle from a different received sample",async()=>{
 const w=await webFixture().load([run(1,"started")]);w.loadRuns();const late=w.requests.at(-1);w.reset();
 await w.load([run(2,"ended")]);late.resolve({runs:[run(1,"queued")]});await settle();assert.equal(w.rows().length,1);label(w.rows()[0],"Ended");
 const m=mcpFixture();const pending=m.begin(),prior=m.requests.at(-1);m.reset();await m.load([run(2,"ended")]);prior.resolve({project:{id:PROJECT,provider:"circleci"},runs:[run(1,"queued")]});await pending;
 assert.equal(m.rows().length,1);label(m.rows()[0],"Ended");assert.equal(m.state()[0][0],id(2));
});
export {webFixture,mcpFixture,run,id,PROJECT,CONNECTION,priorWebRow,priorMcpRow,phaseLine};
