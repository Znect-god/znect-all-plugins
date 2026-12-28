import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/github-actions-ui.ts",import.meta.url),"utf8"),prefs=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const RUN="gha-run:123:1",ALT="gha-run:124:1",JOB="gha-job:123:1:999",OTHER="gha-job:123:1:998",ART="gha-artifact:123:456",SCOPE={project_id:"project-1",connection_id:"github-actions"};
const steps=[{number:1,name:"Compile",status:"failed"},{number:3,name:"Тест <tag>",status:"success"}];
const row=(id=JOB,nativeSteps=steps)=>({id,runId:RUN,name:"Build",status:"failed",nativeSteps});
const envelope=(result,scope=SCOPE)=>({provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result});
const log=(id=JOB,output="body",extras={})=>({job_id:id,run_id:RUN,log_scope:"job_combined_log",step_logs_verified:false,provider_full_log_verified:false,coverage:{view:"tail"},output,...extras});
const list=(items,page=1,hasMore=false)=>envelope({items,page,perPage:10,hasMore});
const meta=f=>f.get("step-meta"),rawSteps=f=>f.get("steps").textContent,rawLog=f=>f.get("output").textContent;
const expected=(id,n)=>"Observed step metadata (not step logs) · Job ID: "+id+" · "+(n?"Observed step rows: "+n:"No observed step rows returned (0); this does not establish that no steps ran.")+" · Provider-original completeness not independently verified.";
const raw=d=>JSON.stringify({job_id:d.job_id,coverage:d.coverage,provider_full_log_verified:d.provider_full_log_verified},null,2)+"\n\n"+d.output;
const rawRows=a=>a.map(x=>String(x.number)+" · "+(typeof x.name==="string"?x.name.slice(0,256):"")+" · "+(typeof x.status==="string"?x.status.slice(0,256):"")).join("\n");
function fixture(mode="web",translation=true,src=source,dictSource=dict){
 let lang="en";const nodes=new Map(),formats=new Map(),requests=[];
 function node(){return {textContent:"",value:"",hidden:true,disabled:false,children:[],dataset:{},handlers:{},append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;this.value="";},get options(){return this.children;},addEventListener(type,cb){this.handlers[type]=cb;}};}
 function get(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);}
 const tr=k=>lang==="ru"?(dictSource.get(k)??k):k;
 const format=(n,fn)=>{delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,fn);n.textContent=fn(tr);};
 const set=(n,k)=>{formats.delete(n);delete n.dataset.uiFormat;n.dataset.uiText=k;n.textContent=tr(k);};
 const window=translation?{bridgeSetUiFormat:format,bridgeSetUiText:set,bridgeTranslate:tr}:{};
 const document={createElement:node};
 const button=(parent,label,fn)=>{const b=node();b.textContent=label;b.call=fn;parent.children.push(b);return b;};
 const read=(path,name,args,signal)=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});requests.push({path,name,args,signal,resolve,reject});return promise;};
 const lifecycle=cut(src,"const num=","function disconnect(){"),messages=cut(src,"const messages=","async function bounded("),work=cut(src,"function work(fn){","function validKey("),validators=cut(src,"function resultOf(","function button("),basics=cut(src,"function text(x,","// UI-only projections");
 // The actual run list and text callbacks are present but invoked only in inert fixture.
 const analysis=cut(src,"function analysisLine(","function currentReviewedReport("),load=cut(src,"function combinedLogBodyReceipt(","// REST routes carry identity");
 const api=new Function("get","window","document","read","button","mode","scope","RUN","ALT",lifecycle+messages+work+validators+`
 let textArtifact=null,reviewedReport=null,artifactPage=[],observedRuns=[],privateProjects=[],context=null;const binary=false,privateMode=false;run=RUN;verified=true;
 `+basics+analysis+load+`
 return {loadItems(kind="job",page=1){const version=epoch;return loadItems(kind,page,{},()=>version===epoch);},choose(index){const b=get("items").children[index];return b.call();},reset(){abort();clearRun();run=ALT;say("New scope");},cancel(){abort();controls();},showDiagnostic(){const result={fixture:"diagnostic"};const outer={provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result};showAnalysis(outer,{observed:2,failed:1,inspected:1,lines:2,findings:[]},"diagnostic",run);return JSON.stringify(outer,null,2);},snapshot(){return {run,itemKind,itemPage,itemMore,status:get("status").textContent,steps:get("steps").textContent,output:get("output").textContent,items:get("items").children.length,readDisabled:get("read-text").disabled,controlsHidden:get("text-controls").hidden,selectedArtifact:textArtifact};}};
 `)(get,window,document,read,button,mode,SCOPE,RUN,ALT);
 return {...api,get,requests,language(next){lang=next;for(const n of nodes.values()){if(formats.has(n)&&n.dataset.uiFormat)n.textContent=formats.get(n)(tr);else if(n.dataset.uiText)n.textContent=tr(n.dataset.uiText);}}};
}
async function listed(f,items=[row()],page=1,kind="job",more=false){const task=f.loadItems(kind,page);f.requests.at(-1).resolve(list(items,page,more));await task;return f;}
async function accepted(f,d,index=0){const task=f.choose(index);f.requests.at(-1).resolve(envelope(d));await task;return f;}
test("accepted job selection shows observed step metadata immediately and preserves exact raw/request after combined log",async()=>{
 for(const mode of ["web","mcp"]){const f=await listed(fixture(mode));assert.equal(meta(f).hidden,true);const d=log();const task=f.choose(0);
 const pending=[rawSteps(f),rawLog(f),meta(f).hidden,meta(f).textContent];f.requests[1].resolve(envelope(d));await task;
 assert.deepEqual(pending,[rawRows(steps),"",false,expected(JOB,2)]);
 assert.deepEqual(f.requests[1].args,{...SCOPE,job_id:JOB,view:"tail",max_chars:12000,...(mode==="web"?{log_version:2}:{})});assert.equal(f.requests[1].path,"/api/v1/github-actions/jobs/"+JOB+"/logs");
 assert.equal(rawLog(f),raw(d));assert.equal(meta(f).textContent,expected(JOB,2));assert.equal(f.requests.length,2);}
});
test("observed zero is distinct from no selection and never proves no steps ran",async()=>{
 const f=await listed(fixture(),[row(JOB,[])]);assert.equal(meta(f).hidden,true);
 await accepted(f,log(JOB,""));assert.equal(rawSteps(f),"");assert.equal(meta(f).hidden,false);assert.equal(meta(f).textContent,expected(JOB,0));assert.match(f.get("status").textContent,/returned log body is empty/);
});
test("failure and cancellation retain existing step metadata only, not a false log receipt",async()=>{
 const f=await listed(fixture());let task=f.choose(0);f.requests.at(-1).reject(Error("GitHub request failed."));await task;
 assert.equal(rawSteps(f),rawRows(steps));assert.equal(rawLog(f),"");assert.equal(f.get("status").textContent,"GitHub request failed.");assert.equal(meta(f).textContent,expected(JOB,2));
 task=f.choose(0);const req=f.requests.at(-1);f.cancel();assert.equal(req.signal.aborted,true);req.resolve(envelope(log(JOB,"late")));await task;assert.equal(rawLog(f),"");assert.equal(meta(f).textContent,expected(JOB,2));
});
test("changing selected job updates just exact admitted job identity and row count",async()=>{
 const f=await listed(fixture(),[row(),row(OTHER,[steps[0]])]);await accepted(f,log());
 await accepted(f,log(OTHER,"new"),1);assert.equal(meta(f).textContent,expected(OTHER,1));assert.equal(rawSteps(f),rawRows([steps[0]]));assert.equal(rawLog(f),raw(log(OTHER,"new")));
});
test("existing invalid step metadata and mismatched response do not overwrite valid previous labels or invent success",async()=>{
 const f=await listed(fixture(),[row(),row(OTHER,new Array(501).fill(steps[0]))]);await accepted(f,log());const n=f.requests.length;await f.choose(1);
 assert.equal(f.requests.length,n);assert.equal(meta(f).textContent,expected(JOB,2));assert.equal(rawSteps(f),rawRows(steps));assert.equal(f.get("status").textContent,"Invalid GitHub response.");
 const task=f.choose(0);f.requests.at(-1).resolve(envelope(log(OTHER,"wrong")));await task;assert.equal(rawLog(f),"");assert.equal(meta(f).textContent,expected(JOB,2));assert.equal(f.get("status").textContent,"Invalid GitHub response.");
});
test("page/selection clear and late scope response cannot restore old caption",async()=>{
 const f=await listed(fixture());await accepted(f,log());
 const load=f.loadItems("job",2);assert.equal(meta(f).hidden,true);assert.equal(meta(f).textContent,"");assert.equal(rawSteps(f),"");f.requests.at(-1).resolve(list([row()],2));await load;assert.equal(meta(f).hidden,true);
 const task=f.choose(0),request=f.requests.at(-1);f.reset();f.language("ru");assert.equal(meta(f).hidden,true);assert.equal(meta(f).textContent,"");request.resolve(envelope(log()));await task;assert.equal(rawLog(f),"");assert.equal(rawSteps(f),"");assert.equal(meta(f).hidden,true);assert.equal(f.get("status").textContent,dict.get("New scope")??"New scope");
});
test("existing reviewed report or artifact list replacement clears step metadata but preserves previous raw semantics",async()=>{
 const f=await listed(fixture());await accepted(f,log());const report=f.showDiagnostic();assert.equal(rawLog(f),report);assert.equal(rawSteps(f),"");assert.equal(meta(f).hidden,true);assert.equal(meta(f).textContent,"");
 await listed(f,[row()]);await accepted(f,log());await listed(f,[{id:ART,attempt:null,jobId:null,expired:true,name:"fixture",size:42}],1,"artifact");assert.equal(meta(f).hidden,true);assert.equal(rawSteps(f),"");assert.equal(rawLog(f),"");assert.equal(f.get("items").children.length,1);
});
test("RU/EN labels retain captured count, exact status/raw and plain fallback",async()=>{
 const rs=steps.map(s=>({...s})),f=await listed(fixture(),[row(JOB,rs)]);await accepted(f,log());const before=f.snapshot();rs.push({number:4,name:"additional fixture step",status:"failed"});f.language("ru");
 assert.equal(meta(f).textContent,"Наблюдаемые метаданные шагов (не журналы шагов) · ID задания: "+JOB+" · Наблюдаемые строки шагов: 2 · Полнота исходных данных провайдера независимо не подтверждена.");
 f.language("en");assert.equal(meta(f).textContent,expected(JOB,2));assert.deepEqual(f.snapshot(),before);assert.equal(f.requests.length,2);
 const plain=await listed(fixture("mcp",false),[row(JOB,[])]);await accepted(plain,log());assert.equal(meta(plain).textContent,expected(JOB,0));
});
test("caption is a distinct initially hidden status, not a new control or replacement of raw steps pre",()=>{
 const tag=source.match(/<p[^>]*id="gha-step-meta"[^>]*>/)?.[0];assert.ok(tag);assert.match(tag,/role="status"/);assert.match(tag,/aria-live="polite"/);assert.match(tag,/\bhidden\b/);assert.match(source,/<pre id="gha-steps" tabindex="0"><\/pre>/);assert.equal(source.split('id="gha-step-meta"').length-1,1);
});
export {fixture,listed,accepted,row,steps,log,raw,rawRows,expected,meta,JOB,OTHER,SCOPE,RUN,ALT,envelope,list};
