import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const source=read("github-actions-ui.ts"),prefs=read("ui-preferences.ts");
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const prefix=cut(source,"const num=","function disconnect(){");
const body=cut(source,"function resultOf(",'get("read-text").onclick=');
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const SCOPE={project_id:"project-1",connection_id:"github-actions"},NOW="2026-12-28T01:02:03.045Z",THEN="2026-12-27T10:11:12.000Z";
const R1="gha-run:123:1",R2="gha-run:124:1",R3="gha-run:123:2",SHA1="a".repeat(40),SHA2="b".repeat(40),SHA3="C".repeat(40);
const runRow=(id,commitSha,createdAt,extra={})=>({id,name:"same workflow",status:"success",branch:"same-branch",commitSha,createdAt,...extra});
const rows=[runRow(R1,SHA1,NOW),runRow(R2,SHA2,THEN),runRow(R3,SHA3,NOW)];
const envelope=(items,page=1,hasMore=false,scope=SCOPE)=>({provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result:{items,page,perPage:10,hasMore}});
function fixture(mode="web",translation=true,src=source){
 const nodes=new Map(),formats=new Map(),requests=[];let lang="en";
 function node(tag="div"){
  return {tag,textContent:"",value:"",hidden:true,disabled:false,children:[],dataset:{},handlers:{},append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;this.value="";},get options(){return this.children;},addEventListener(type,cb){this.handlers[type]=cb;}};
 }
 const get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const tr=k=>lang==="ru"?(dict.get(k)??k):k;
 const format=(n,f)=>{formats.set(n,f);delete n.dataset.uiText;n.dataset.uiFormat="1";n.textContent=f(tr);};
 const set=(n,k)=>{formats.delete(n);delete n.dataset.uiFormat;n.dataset.uiText=k;n.textContent=tr(k);};
 const window=translation?{bridgeTranslate:tr,bridgeSetUiFormat:format,bridgeSetUiText:set}:{};
 const document={createElement:node};
 const read=(path,name,args,signal)=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});requests.push({path,name,args,signal,resolve,reject});return promise;};
 const oldScope={...SCOPE};
 const a=cut(src,"const num=","function disconnect(){"),b=cut(src,"function resultOf(",'get("read-text").onclick=');
 const api=new Function("get","window","document","read","scope","mode",a+`
 let textArtifact=null,reviewedReport=null,artifactPage=[],observedRuns=[],privateProjects=[],context=null;verified=true;
 `+b+`
 return {loadRuns(n=1){const version=epoch;return loadRuns(n,{},()=>epoch===version);},choose(i){get("runs").children[i].onclick();},baseline(id){get("baseline").value=id;get("baseline").handlers.change();},reset(){abort();clearRun();get("runs").replaceChildren();},setReviewed(kind,raw){reviewedReport={kind};get("output").textContent=raw;},snapshot(){return {run,page,more,itemKind,itemPage,itemMore,baseline:get("baseline").value,compareDisabled:get("compare").disabled,baselineDisabled:get("baseline").disabled,raw:get("output").textContent,steps:get("steps").textContent,runPanel:get("run-panel").hidden,items:get("items").children.length,options:get("baseline").children.map(x=>x.value),runCount:get("runs").children.length,report:reviewedReport?.kind??null};}};
 `)(get,window,document,read,oldScope,mode);
 return {...api,get,requests,language(next){lang=next;for(const n of [...nodes.values(),...get("runs").children,...get("baseline").children]){if(formats.has(n)&&n.dataset.uiFormat)n.textContent=formats.get(n)(tr);else if(n.dataset.uiText)n.textContent=tr(n.dataset.uiText);}}};
}
async function listed(f,items=rows,page=1,hasMore=false){const task=f.loadRuns(page);f.requests.at(-1).resolve(envelope(items,page,hasMore));await task;return f;}
const expected=(row,commit=row.commitSha,date=row.createdAt)=>[row.id,row.name,row.status,row.branch].filter(Boolean).join(" · ")+" · Commit revision: "+commit+" · Observed creation time: "+date;
const labels=f=>f.get("runs").children.map(x=>x.textContent);
const baselineLabels=f=>f.get("baseline").children.slice(1).map(x=>x.textContent);
test("all same-name and same-branch runs expose exact observed revision and creation time in both human views",async()=>{
 for(const mode of ["web","mcp"]){const f=await listed(fixture(mode));assert.deepEqual(labels(f),rows.map(x=>expected(x)));assert.equal(new Set(labels(f)).size,3);
 assert.deepEqual(f.requests.map(({path,name,args})=>({path,name,args})),[{path:"/api/v1/github-actions/runs",name:"github_actions_list_runs",args:{...SCOPE,limit:10,page:1}}]);}
});
test("selected run title and every existing comparison candidate describe the same accepted identity",async()=>{
 const f=await listed(fixture());f.choose(1);assert.equal(f.get("run-heading").textContent,expected(rows[1]));
 assert.deepEqual(baselineLabels(f),[expected(rows[0]),expected(rows[2])]);assert.deepEqual(f.snapshot().options,["",R1,R3]);
 f.baseline(R3);assert.equal(f.snapshot().run,R2);assert.equal(f.snapshot().baseline,R3);assert.equal(f.snapshot().compareDisabled,false);assert.equal(f.requests.length,1);
 f.setReviewed("comparison","old-local-raw");f.baseline(R1);assert.equal(f.snapshot().raw,"");assert.equal(f.snapshot().report,null);assert.equal(f.requests.length,1);
});
test("missing and malformed optional fields are explicitly unknown, never inferred from execution date",async()=>{
 const cases=[runRow(R1,undefined,undefined,{startedAt:NOW}),runRow(R2,"bad","2026-02-30T00:00:00.000Z"),runRow(R3,"a".repeat(39),"2026-12-28T01:02:03+00:00")];
 const f=await listed(fixture(),cases);assert.deepEqual(labels(f),cases.map(x=>expected(x,"Unknown","Unknown")));
 f.choose(1);assert.equal(f.get("run-heading").textContent,expected(cases[1],"Unknown","Unknown"));assert.deepEqual(baselineLabels(f),[expected(cases[0],"Unknown","Unknown"),expected(cases[2],"Unknown","Unknown")]);
});
test("labels retain exact raw name and branch text, and localization does not change selection or requests",async()=>{
 const rs=[runRow(R1,SHA1,NOW,{name:"сборка <tag>",branch:"ветка"}),rows[1]];
 const f=await listed(fixture(),rs);f.choose(0);f.baseline(R2);const before=f.snapshot();f.language("ru");
 const ru=[R1,"сборка <tag>","success","ветка"].join(" · ")+" · Ревизия коммита: "+SHA1+" · Наблюдаемое время создания: "+NOW;
 assert.equal(f.get("runs").children[0].textContent,ru);assert.equal(f.get("run-heading").textContent,ru);assert.match(baselineLabels(f)[0],/Ревизия коммита: b{40}/);assert.deepEqual(f.snapshot(),before);assert.equal(f.requests.length,1);
 f.language("en");assert.equal(f.get("run-heading").textContent,expected(rs[0]));assert.deepEqual(f.snapshot(),before);
 const plain=await listed(fixture("mcp",false));plain.choose(0);assert.equal(plain.get("run-heading").textContent,expected(rows[0]));
});
test("next page replaces prior labels and preserves previous page and selection behavior",async()=>{
 const f=await listed(fixture(),rows,1,true);f.choose(2);f.baseline(R1);await listed(f,[rows[1]],2,false);
 assert.deepEqual(labels(f),[expected(rows[1])]);assert.equal(f.snapshot().run,null);assert.equal(f.snapshot().runPanel,true);assert.equal(f.snapshot().page,2);assert.equal(f.get("page").textContent,"2");assert.deepEqual(f.snapshot().options,[]);assert.equal(f.get("run-heading").textContent,"");
 f.language("ru");assert.equal(f.get("run-heading").textContent,"");f.choose(0);assert.deepEqual(f.snapshot().options,[""]);assert.equal(f.snapshot().baselineDisabled,true);
});
test("cross-scope, duplicate and late list results never replace the existing observed page",async()=>{
 const f=await listed(fixture());for(const response of [envelope(rows,1,false,{...SCOPE,project_id:"foreign"}),envelope([rows[0],rows[0]]),envelope(rows,2)]){let task=f.loadRuns();f.requests.at(-1).resolve(response);await assert.rejects(task,/Invalid GitHub response/);assert.deepEqual(labels(f),rows.map(x=>expected(x)));}
 f.choose(1);const pending=f.loadRuns();const request=f.requests.at(-1);f.reset();request.resolve(envelope(rows));await pending;assert.deepEqual(labels(f),[]);assert.equal(f.get("run-heading").textContent,"");assert.equal(f.snapshot().run,null);
});
export {fixture,listed,rows,runRow,envelope,expected,R1,R2,R3,SHA1,SHA2,SHA3,NOW,THEN};
