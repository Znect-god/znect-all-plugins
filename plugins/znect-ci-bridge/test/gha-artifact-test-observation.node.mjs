import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const source=read("github-actions-ui.ts"),prefs=read("ui-preferences.ts");
function section(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const prefix=section(source,"const num=","let token="),validators=section(source,"function resultOf(","function button(");
const display=section(source,"function combinedLogBodyReceipt(","async function loadItems(");
const load=section(source,"async function loadItems(","function changeArtifactFilter(");
const stepMeta=section(source,"function clearDisplayedSteps(","function clearText()");
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const RUN="gha-run:123:1",ALT="gha-run:124:1",ART="gha-artifact:123:456",OTHER="gha-artifact:123:457";
const SCOPE={project_id:"project-1",connection_id:"github-actions"};
const envelope=(result,scope=SCOPE)=>({provider:"github-actions",...scope,read_only:true,data_trust:"untrusted_ci_output",result});
const row={id:ART,name:"synthetic-junit",size:500,expired:false,attempt:null,jobId:null,runNativeId:"123"};
const summary=(extras={})=>({status:"available",sources:"junit_only",count_scope:"observed_records",total:12,passed:8,failed:2,skipped:1,unknown:1,jsonl_records:0,junit_records:12,duplicate_reports_removed:0,duplicate_identities_retained:0,ambiguous_duplicate_groups:0,conflicting_statuses:0,malformed_jsonl_records:0,malformed_junit_reports:0,incomplete:false,...extras});
const result=(s,extras={})=>({artifact_id:ART,run_native_id:"123",attempt:null,job_id:null,artifact_scope:"run_only_attempt_unverified",archive_sha256_verified:true,archive_bytes:500,inventory:[],summary:s,run_test_coverage_verified:false,...extras});
const zero={total:0,passed:0,failed:0,skipped:0,unknown:0,junit_records:0};
function fixture(mode="web",translation=true){
 let lang="en";const nodes=new Map(),formats=new Map(),requests=[];
 function get(id){if(!nodes.has(id))nodes.set(id,{textContent:"",value:"",children:[],dataset:{},replaceChildren(){this.children=[];}});return nodes.get(id);}
 const tr=k=>lang==="ru"?(dict.get(k)??k):k;
 const say=key=>{const n=get("status");formats.delete(n);delete n.dataset.uiFormat;n.textContent=tr(key);};
 const format=(n,fn)=>{n.dataset.uiFormat="1";formats.set(n,fn);n.textContent=fn(tr);};
 const window=translation?{bridgeSetUiFormat:format,bridgeTranslate:tr}:{};
 const read=(path,name,args)=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});requests.push({path,name,args,resolve,reject});return promise;};
 const button=(parent,label,call)=>{const b={label,call,dataset:{}};parent.children.push(b);return b;};
 const api=new Function("get","window","read","button","say","scope","mode","RUN","ALT",prefix+validators+stepMeta+display+`
 let run=RUN,itemKind="",itemMore=false,itemPage=1,artifactPage=[],epoch=1,textArtifact=null;
 const binary=false;
 function clearNative(){}function clearText(){textArtifact=null;}function resetArtifactPage(){artifactPage=[];}
 function paging(node,n,more){node.textContent=String(n)+(more?" +":"");}
 function text(x,fallback=""){return typeof x==="string"?x.slice(0,256):fallback;}
 function work(fn){const currentEpoch=epoch;say("Checking access…");return fn({},()=>epoch===currentEpoch).catch(e=>{if(epoch===currentEpoch)say(e.message);});}
 `+load+`\nreturn {loadItems,reset(){epoch++;run=ALT;say("New scope");get("output").textContent="";}};`)(get,window,read,button,say,SCOPE,mode,RUN,ALT);
 return {...api,get,requests,language(next){lang=next;const n=get("status");if(formats.has(n))n.textContent=formats.get(n)(tr);}};
}
async function listed(f,items=[row]){const task=f.loadItems("artifact",1,{},()=>true);f.requests.at(-1).resolve(envelope({items,page:1,perPage:10,hasMore:false}));await task;return f;}
async function show(f,d,scope=SCOPE){const task=f.get("items").children[0].call();f.requests.at(-1).resolve(envelope(d,scope));await task;return f;}
const status=f=>f.get("status").textContent,scopeLabel="Artifact only; attempt, job and full-run test coverage are not verified.";
const label="Artifact test observations: ";
const counts="Observed records (not suite totals): 12 · Passed: 8 · Failed: 2 · Skipped: 1 · Unknown: 1";
const modes=["web","mcp"];
test("existing raw summary and exact selected artifact request remain unchanged in both human views",async()=>{
 for(const mode of modes){const f=await listed(fixture(mode)),d=result(summary());await show(f,d);
 assert.equal(f.get("output").textContent,JSON.stringify(d,null,2));assert.equal(f.requests.length,2);
 assert.equal(f.requests[1].path,"/api/v1/github-actions/artifacts/"+ART+"/test-summary");
 assert.equal(f.requests[1].name,"github_actions_test_summary");
 assert.deepEqual(f.requests[1].args,{...SCOPE,artifact_id:ART});
 assert.equal(f.get("steps").textContent,"");assert.equal(f.get("text-controls").hidden,false);}
});
test("accepted complete observed summary is legible without reading JSON and never claims full suite coverage",async()=>{
 for(const mode of modes){const f=await listed(fixture(mode));await show(f,result(summary()));
  assert.equal(status(f),label+counts+" · "+scopeLabel);}
});
test("partial observations preserve valid observed counts and declare missing records possible",async()=>{
 const f=await listed(fixture());await show(f,result(summary({status:"partial",incomplete:true})));
 assert.equal(status(f),label+counts+" · Partial summary; some records may be missing. · "+scopeLabel);
});
test("returned zero is explicitly observed zero, never proof that no tests ran",async()=>{
 const f=await listed(fixture());await show(f,result(summary({...zero,status:"empty",sources:"none"})));
 assert.equal(status(f),label+"No observed records returned (0); this does not establish that no tests ran. · "+scopeLabel);
});
test("unavailable observations never report fake zero test counts",async()=>{
 const f=await listed(fixture());await show(f,result(summary({...zero,status:"unavailable",sources:"none",incomplete:true})));
 assert.equal(status(f),label+"Test observations unavailable; counts are unknown. · "+scopeLabel);
});
test("inconsistent/missing counts or ambiguous scope/status remain unknown and leave raw response intact",async()=>{
 for(const s of [
  {},summary({total:13}),summary({failed:-1,total:9}),summary({passed:"8"}),summary({total:Number.MAX_SAFE_INTEGER+1}),
  summary({unknown:undefined}),summary({count_scope:"suite_totals"}),summary({status:"available",incomplete:true}),
  summary({status:"partial",incomplete:false}),summary({status:"empty"}),summary({...zero,status:"available"}),summary({status:"unavailable",incomplete:true})
 ]) {const f=await listed(fixture()),d=result(s);await show(f,d);
 assert.equal(status(f),label+"Observed test counts unavailable or inconsistent. · "+scopeLabel);assert.equal(f.get("output").textContent,JSON.stringify(d,null,2));}
});
test("captured exact labels localize and survive input object changes without changing raw JSON",async()=>{
 const f=await listed(fixture()),d=result(summary());await show(f,d);const before=f.get("output").textContent;d.summary.failed=999;
 f.language("ru");assert.equal(status(f),"Наблюдения тестов артефакта: Наблюдаемые записи (не полный набор тестов): 12 · Пройдено: 8 · Не пройдено: 2 · Пропущено: 1 · Неизвестно: 1 · Только артефакт; полнота тестов попытки, задания и всей сборки не подтверждена.");
 f.language("en");assert.equal(status(f),label+counts+" · "+scopeLabel);assert.equal(f.get("output").textContent,before);
 const plain=await listed(fixture("mcp",false));await show(plain,result(summary()));assert.equal(status(plain),label+counts+" · "+scopeLabel);
});
test("existing invalid and late responses do not acquire new success, cross-project output never shown",async()=>{
 for(const mode of modes){const f=await listed(fixture(mode));
  await show(f,result(summary(),{artifact_id:OTHER}));assert.equal(status(f),"Invalid GitHub response.");assert.equal(f.get("output").textContent,"");
  await show(f,result(summary()),{...SCOPE,project_id:"other"});assert.equal(status(f),"Invalid GitHub response.");assert.equal(f.get("output").textContent,"");
  await show(f,result(summary(),{run_test_coverage_verified:true}));assert.equal(status(f),"Invalid GitHub response.");assert.equal(f.get("output").textContent,"");
  const task=f.get("items").children[0].call();const req=f.requests.at(-1);f.reset();req.resolve(envelope(result(summary())));await task;assert.equal(status(f),"New scope");assert.equal(f.get("output").textContent,"");
 }
});
test("list-only and no matching artifacts do not falsely report test records",async()=>{
 const f=await listed(fixture());assert.equal(status(f),"GitHub data loaded.");const empty=await listed(fixture(),[]);assert.equal(status(empty),"No GitHub items in this page.");
});
