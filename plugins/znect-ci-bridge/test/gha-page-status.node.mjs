import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/github-actions-ui.ts",import.meta.url),"utf8"),prefs=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const SCOPE={project_id:"project-1",connection_id:"github-actions"},RUN="gha-run:123:1",ALT="gha-run:124:1";
const run=(i=123)=>({id:"gha-run:"+i+":1",name:"Fixture",status:"success",branch:"fixture"});
const job=(i=999)=>({id:"gha-job:123:1:"+i,runId:RUN,name:"Job "+i,status:"failed",nativeSteps:[]});
const artifact=(i=456)=>({id:"gha-artifact:123:"+i,attempt:null,jobId:null,name:"Artifact "+i,expired:false,size:42});
const env=(items,page=1,hasMore=false,scope=SCOPE)=>({provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result:{items,page,perPage:10,hasMore}});
const rows=[run(),run(124)],jobs=[job(),job(998)],artifacts=[artifact(),artifact(457)];
const runInfo=f=>f.get("page-info"),itemInfo=f=>f.get("item-page-info");
const expected=(kind,n,count,more)=>(kind==="run"?"Run rows received on this page":kind==="job"?"Job rows received on this page":"Artifact rows received on this page (before filtering)")+": "+count+" · "+(more?n>=10?"More pages indicated; this view is limited to 10 pages.":"Next page indicated by this response.":"No next page indicated; catalog completeness is not verified.");
function fixture(mode="web",translation=true,src=source){
 let lang="en";const nodes=new Map(),formats=new Map(),requests=[];
 function node(tag="div"){return {tag,textContent:"",value:"",hidden:true,disabled:false,children:[],dataset:{},handlers:{},append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;this.value="";},get options(){return this.children;},addEventListener(type,cb){this.handlers[type]=cb;}};}
 const get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const tr=k=>lang==="ru"?(dict.get(k)??k):k;
 const format=(n,fn)=>{delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,fn);n.textContent=fn(tr);};
 const set=(n,k)=>{formats.delete(n);delete n.dataset.uiFormat;n.dataset.uiText=k;n.textContent=tr(k);};
 const window=translation?{bridgeSetUiFormat:format,bridgeSetUiText:set,bridgeTranslate:tr}:{};
 const document={createElement:node};
 const read=(path,name,args,signal)=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});requests.push({path,name,args,signal,resolve,reject});return promise;};
 const lifecycle=cut(src,"const num=","async function bounded("),work=cut(src,"function work(fn){","function validKey("),runBlock=cut(src,"function resultOf(",'get("read-text").onclick='),itemBlock=cut(src,"function combinedLogBodyReceipt(","// REST routes carry identity"),keyEdit=cut(src,'get("key").addEventListener("input"','function privateSelection(');
 const api=new Function("get","window","document","read","mode","scope",lifecycle+work+`
 let textArtifact=null,reviewedReport=null,artifactPage=[],observedRuns=[],privateProjects=[],context=null;const binary=false;verified=true;
 `+runBlock+itemBlock+keyEdit+`
 return {runs(n=1){return work((s,c)=>loadRuns(n,s,c));},items(kind,n=1){return work((s,c)=>loadItems(kind,n,s,c));},choose(i){get("runs").children[i].onclick();},filter(value){get("artifact-search").value=value;get("artifact-search").handlers.input();},reset(){disconnect();},editKey(){get("key").handlers.input();},snapshot(){return {verified,page,more,run,itemKind,itemPage,itemMore,runRows:get("runs").children.map(x=>x.textContent),itemRows:get("items").children.map(x=>x.textContent),runPage:get("page").textContent,itemPageText:get("item-page").textContent,runPanel:get("run-panel").hidden,baseline:get("baseline").value,baselineOptions:get("baseline").children.map(x=>x.value),status:get("status").textContent,raw:get("output").textContent,steps:get("steps").textContent,next:get("next").disabled,prev:get("prev").disabled,itemNext:get("item-next").disabled,itemPrev:get("item-prev").disabled,artifactCount:get("artifact-count").textContent};}};
 `)(get,window,document,read,mode,SCOPE);
 return {...api,get,requests,language(next){lang=next;for(const n of [...nodes.values(),...get("runs").children,...get("items").children,...get("baseline").children]){if(formats.has(n)&&n.dataset.uiFormat)n.textContent=formats.get(n)(tr);else if(n.dataset.uiText)n.textContent=tr(n.dataset.uiText);}}};
}
async function listed(f,items=rows,n=1,more=false){const task=f.runs(n);f.requests.at(-1).resolve(env(items,n,more));await task;return f;}
async function itemList(f,kind,items,n=1,more=false){const task=f.items(kind,n);f.requests.at(-1).resolve(env(items,n,more));await task;return f;}
function check(node,kind,n,count,more){assert.equal(node.hidden,false);assert.equal(node.textContent,expected(kind,n,count,more));}
function cleared(node){assert.equal(node.hidden,true);assert.equal(node.textContent,"");}
test("existing run page number and requests preserved, separate observed row count explains next",async()=>{
 for(const mode of ["web","mcp"]){const f=await listed(fixture(mode),rows,1,true);assert.equal(f.get("page").textContent,"1 +");assert.equal(f.get("next").disabled,false);assert.equal(f.get("prev").disabled,true);
 assert.deepEqual(f.requests.map(({path,name,args})=>[path,name,args]),[["/api/v1/github-actions/runs","github_actions_list_runs",{...SCOPE,limit:10,page:1}]]);check(runInfo(f),"run",1,2,true);cleared(itemInfo(f));}
});
test("at existing page-10 cap more indicated is not an unexplained disabled Next",async()=>{
 const f=await listed(fixture(),rows,10,true);assert.equal(f.get("page").textContent,"10 +");assert.equal(f.get("next").disabled,true);assert.equal(f.get("prev").disabled,false);check(runInfo(f),"run",10,2,true);assert.equal(f.requests.length,1);
 await listed(f,rows,10,false);assert.equal(f.get("page").textContent,"10");assert.equal(f.get("next").disabled,true);check(runInfo(f),"run",10,2,false);
});
test("no next indication, including zero rows, never claims full catalog or no runs",async()=>{
 const f=await listed(fixture(),[],1,false);assert.equal(f.get("page").textContent,"1");assert.equal(f.get("status").textContent,"No GitHub runs in this page.");check(runInfo(f),"run",1,0,false);
 await listed(f,[],2,true);check(runInfo(f),"run",2,0,true);
});
test("jobs and artifacts report exact received page row count, artifact filtering never changes receipt",async()=>{
 const f=await listed(fixture(),rows,1,true);f.choose(0);cleared(itemInfo(f));await itemList(f,"job",jobs,1,true);assert.equal(f.get("item-page").textContent,"1 +");check(itemInfo(f),"job",1,2,true);assert.equal(f.get("item-next").disabled,false);
 await itemList(f,"artifact",artifacts,10,true);assert.equal(f.get("item-page").textContent,"10 +");assert.equal(f.get("item-next").disabled,true);check(itemInfo(f),"artifact",10,2,true);
 f.filter("Artifact 456");assert.equal(f.get("items").children.length,1);check(itemInfo(f),"artifact",10,2,true);f.filter("no match");assert.equal(f.get("items").children.length,0);check(itemInfo(f),"artifact",10,2,true);
 assert.deepEqual(f.requests.slice(1).map(({path,name,args})=>[path,name,args]),[["/api/v1/github-actions/runs/"+RUN+"/jobs","github_actions_list_jobs",{...SCOPE,run_id:RUN,limit:10,page:1}],["/api/v1/github-actions/runs/"+RUN+"/artifacts","github_actions_list_artifacts",{...SCOPE,run_id:RUN,limit:10,page:10}]]);
});
test("run refresh error retains prior accepted page; item pending/error clears old receipt with existing rows",async()=>{
 const f=await listed(fixture(),rows,1,true);f.choose(0);await itemList(f,"job",jobs,1,true);
 let task=f.runs(2);f.requests.at(-1).reject(Error("GitHub request failed."));await task;check(runInfo(f),"run",1,2,true);check(itemInfo(f),"job",1,2,true);assert.equal(f.get("status").textContent,"GitHub request failed.");
 task=f.items("artifact",2);const pending=[itemInfo(f).hidden,itemInfo(f).textContent,f.get("item-page").textContent,f.get("items").children.length];f.requests.at(-1).reject(Error("GitHub request failed."));await task;assert.deepEqual(pending,[true,"","",0]);cleared(itemInfo(f));check(runInfo(f),"run",1,2,true);
});
test("selection, key edit, disconnect and late/cross-scope list guards cannot restore stale captions",async()=>{
 const f=await listed(fixture(),rows,1,true);f.choose(0);await itemList(f,"job",jobs,1,false);f.choose(1);cleared(itemInfo(f));check(runInfo(f),"run",1,2,true);
 let task=f.runs(2);f.requests.at(-1).resolve(env(rows,2,false,{...SCOPE,project_id:"foreign"}));await task;check(runInfo(f),"run",1,2,true);
 task=f.runs(2);const req=f.requests.at(-1);f.editKey();req.resolve(env(rows,2,true));await task;cleared(runInfo(f));cleared(itemInfo(f));assert.equal(f.get("runs").children.length,0);
 const k=await listed(fixture(),rows);k.choose(0);task=k.items("job",1);const req2=k.requests.at(-1);k.reset();req2.resolve(env(jobs));await task;cleared(runInfo(k));cleared(itemInfo(k));
});
test("RU/EN labels preserve prior raw page number/selection/requests, plain fallback works",async()=>{
 const f=await listed(fixture(),rows,10,true);f.choose(0);await itemList(f,"artifact",artifacts,2,false);const before=f.snapshot();f.language("ru");assert.equal(runInfo(f).textContent,"Получено строк запусков на этой странице: 2 · Указаны дополнительные страницы; это представление ограничено 10 страницами.");assert.equal(itemInfo(f).textContent,"Получено строк артефактов на этой странице (до фильтрации): 2 · Следующая страница не указана; полнота каталога не подтверждена.");
 assert.equal(f.get("page").textContent,"10 +");assert.equal(f.get("item-page").textContent,"2");f.language("en");assert.deepEqual(f.snapshot(),before);check(runInfo(f),"run",10,2,true);assert.equal(f.requests.length,2);
 const plain=await listed(fixture("mcp",false),rows,1,true);check(runInfo(plain),"run",1,2,true);
});
test("page receipts are separate initially hidden status labels, no new controls",()=>{
 for(const id of ["gha-page-info","gha-item-page-info"]){const tag=source.match(new RegExp('<p[^>]*id="'+id+'"[^>]*>'))?.[0];assert.ok(tag);assert.match(tag,/role="status"/);assert.match(tag,/aria-live="polite"/);assert.match(tag,/\bhidden\b/);assert.equal(source.split('id="'+id+'"').length-1,1);}
 assert.match(source,/<p id="gha-page"><\/p>/);assert.match(source,/<p id="gha-item-page"><\/p>/);
});
export {fixture,listed,itemList,run,job,artifact,rows,jobs,artifacts,env,runInfo,itemInfo,expected,RUN,ALT,SCOPE};
