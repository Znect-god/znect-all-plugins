import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const source=read("github-actions-ui.ts"),prefs=read("ui-preferences.ts");
function section(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const prefix=section(source,"const num=","let token=");
const validators=section(source,"function resultOf(","function button(");
const helpers=source.includes("function combinedLogBodyReceipt(")?section(source,"function combinedLogBodyReceipt(","async function loadItems("):"";
const load=section(source,"async function loadItems(","function renderArtifactPage(");
const stepMeta=section(source,"function clearDisplayedSteps(","function clearText()");
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const RUN="gha-run:123:1",JOB="gha-job:123:1:999",ALT="gha-run:124:1",scope={project_id:"project-1",connection_id:"github-actions"};
const envelope=result=>({provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result});
const log=(output,extras={})=>({job_id:JOB,run_id:RUN,log_scope:"job_combined_log",step_logs_verified:false,provider_full_log_verified:false,coverage:{view:"tail"},output,...extras});
const row={id:JOB,runId:RUN,name:"Build",status:"failed",nativeSteps:[{number:1,name:"Compile",status:"failed"}]};
function raw(d){return JSON.stringify({job_id:d.job_id,coverage:d.coverage,provider_full_log_verified:d.provider_full_log_verified},null,2)+"\n\n"+d.output;}
function fixture(mode="web",translation=true){
 let lang="en";const nodes=new Map(),formats=new Map(),requests=[];
 function get(id){if(!nodes.has(id))nodes.set(id,{textContent:"",children:[],dataset:{},replaceChildren(){this.children=[];}});return nodes.get(id);}
 const tr=k=>lang==="ru"?(dict.get(k)??k):k;
 const say=key=>{const n=get("status");formats.delete(n);delete n.dataset.uiFormat;n.textContent=tr(key);};
 const format=(n,fn)=>{n.dataset.uiFormat="1";formats.set(n,fn);n.textContent=fn(tr);};
 const window=translation?{bridgeSetUiFormat:format}:{};
 const read=(path,name,args)=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});requests.push({path,name,args,resolve,reject});return promise;};
 const button=(parent,label,call)=>{const b={label,call};parent.children.push(b);return b;};
 const api=new Function("get","window","read","button","say","scope","mode","RUN","ALT",prefix+validators+stepMeta+helpers+`
 let run=RUN,itemKind="",itemMore=false,itemPage=1,artifactPage=[],epoch=1;
 function clearNative(){}function clearText(){}function resetArtifactPage(){}
 function paging(node,n,more){node.textContent=String(n)+(more?" +":"");}
 function text(x,fallback=""){return typeof x==="string"?x.slice(0,256):fallback;}
 function work(fn){var currentEpoch=epoch;say("Checking access…");return fn({},()=>epoch===currentEpoch).catch(e=>{if(epoch===currentEpoch)say(e.message);});}
 function renderArtifactPage(){throw Error("Unexpected artifact operation in fixture");}
 `+load+`\nreturn {loadItems,reset(){epoch++;run=ALT;say("New scope");get("output").textContent="";}};`)(get,window,read,button,say,scope,mode,RUN,ALT);
 return {...api,get,requests,language(next){lang=next;const n=get("status");if(formats.has(n))n.textContent=formats.get(n)(tr);}};
}
async function listed(f,items=[row]){const task=f.loadItems("job",1,{},()=>true);f.requests.at(-1).resolve(envelope({items,page:1,perPage:10,hasMore:false}));await task;return f;}
async function show(f,d){const task=f.get("items").children[0].call();f.requests.at(-1).resolve(envelope(d));await task;return f;}
const modes=["web","mcp"],status=f=>f.get("status").textContent;
const wording=n=>"Combined job log body: "+(n?"Returned text displayed":"The returned log body is empty; metadata is not log text.")+" · "+n+" B UTF-8 · Metadata not included in this count. · Combined job excerpt; step logs and provider-original completeness are not verified.";
test("prior actual list row and combined job request identities remain exact",async()=>{
 for(const mode of modes){const f=await listed(fixture(mode)),d=log("build");assert.equal(f.get("items").children[0].label,JOB+" · Build · failed");await show(f,d);assert.equal(f.get("output").textContent,raw(d));
  assert.deepEqual(f.requests[1].args,{...scope,job_id:JOB,view:"tail",max_chars:12000,...(mode==="web"?{log_version:2}:{})});assert.equal(f.requests[1].name,"github_actions_get_job_logs");assert.equal(f.requests.length,2);}
});
test("actual combined body receipt counts only returned log text bytes, not the metadata prefix",async()=>{
 for(const mode of modes){const f=await listed(fixture(mode)),d=log("line\n😀");await show(f,d);assert.equal(status(f),wording(new TextEncoder().encode(d.output).length));assert.equal(f.get("output").textContent,raw(d));assert.ok(f.get("output").textContent.length>d.output.length);}
});
test("empty log body is not falsely called nonempty because metadata is visible",async()=>{
 for(const mode of modes){const f=await listed(fixture(mode)),d=log("",{coverage:{view:"tail",known:123}});await show(f,d);
 assert.ok(f.get("output").textContent.length>0);assert.equal(f.get("output").textContent,raw(d));assert.equal(status(f),wording(0));}
});
test("byte count is exact for CRLF, Unicode, invalid surrogate code units and bounded long body",async()=>{
 for(const mode of modes)for(const output of ["a\r\nb","я😀","\ud800x",String.fromCodePoint(0x10ffff),"😀".repeat(15000)]){
  const f=await listed(fixture(mode));await show(f,log(output));assert.equal(status(f),wording(new TextEncoder().encode(output).length));}
});
test("no claim of provider completeness even if metadata field is true; raw metadata retained",async()=>{
 const f=await listed(fixture()),d=log("excerpt",{provider_full_log_verified:true,coverage:{view:"tail",partial:true}});await show(f,d);
 assert.equal(f.get("output").textContent,raw(d));assert.equal(status(f),wording(7));assert.match(status(f),/step logs and provider-original completeness are not verified/);
});
test("RU and EN labels update captured byte count without modifying original output or metadata",async()=>{
 const f=await listed(fixture()),d=log("😀");await show(f,d);d.output="changed outside fixture";d.coverage={};
 f.language("ru");assert.equal(status(f),"Тело объединённого журнала задания: Возвращённый текст показан · 4 B UTF-8 · Метаданные не входят в этот счётчик. · Фрагмент объединённого журнала задания; журналы отдельных шагов и полнота оригинала провайдера не подтверждены.");
 f.language("en");assert.equal(status(f),wording(4));assert.match(f.get("output").textContent,/😀$/);
 const plain=await listed(fixture("web",false));await show(plain,log("x"));assert.equal(status(plain),wording(1));
});
test("existing mismatch/late scope guards do not produce stale success or change requests",async()=>{
 for(const mode of modes){const f=await listed(fixture(mode));await show(f,log("bad",{run_id:ALT}));assert.equal(status(f),"Invalid GitHub response.");assert.equal(f.get("output").textContent,"");
 const task=f.get("items").children[0].call();const request=f.requests.at(-1);f.reset();request.resolve(envelope(log("late")));await task;assert.equal(status(f),"New scope");assert.equal(f.get("output").textContent,"");}
});
test("other operations and empty list keep prior labels",async()=>{
 const f=await listed(fixture());assert.equal(status(f),"GitHub data loaded.");const none=await listed(fixture(),[]);assert.equal(status(none),"No GitHub items in this page.");
});
