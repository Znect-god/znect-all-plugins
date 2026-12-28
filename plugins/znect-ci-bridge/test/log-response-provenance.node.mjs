import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const web=read("ui.ts"),mcp=read("mcp-panel.ts"),prefs=read("ui-preferences.ts"),job=read("job-diagnostics-ui.ts");
function section(s,a,b){let x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return s.slice(x,y);}
const shared=section(job,"function validJobId(","// Accept only server-owned codes");
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const ID="00000000-0000-4000-8000-000000000001",NEXT="00000000-0000-4000-8000-000000000002";
const DATA=(choice,extras={})=>({job_id:ID,project_id:"project-a",connection_id:"conn-a",read_only:true,data_trust:"untrusted_ci_output",step_num:choice.step,execution:choice.execution,stream:choice.stream,output:"old log\n😀",...extras});
const first={step:7,execution:2,stream:"stdout"},second={step:8,execution:0,stream:"stderr"};
function fixture(mode){
 const src=mode==="web"?web:mcp,requests=[],nodes=new Map(),formats=new Map();
 let lang="en";
 const tr=k=>lang==="ru"?(dict.get(k)??k):k;
 const get=id=>{if(!nodes.has(id))nodes.set(id,{textContent:"",className:"",dataset:{},hidden:false,replaceChildren(){}});return nodes.get(id);};
 const uiSet=(node,key)=>{formats.delete(node);delete node.dataset.uiFormat;node.dataset.uiText=key;node.textContent=tr(key);};
 const uiFormat=(node,fn)=>{formats.set(node,fn);delete node.dataset.uiText;node.dataset.uiFormat="1";node.textContent=fn(tr);return node;};
 const window={bridgeSetUiFormat:uiFormat,bridgeSetUiText:uiSet,bridgeTranslate:tr};
 const request=(path,args)=>{let resolve,reject;const p=new Promise((a,b)=>{resolve=a;reject=b;});requests.push({path,args,resolve,reject});return p;};
 const helpers=mode==="web"?section(src,"  function jobTextReceipt(","  async function loadJob("):section(src,"  function mcpJobTextReceipt(","  function loadJob(");
 const load=mode==="web"?section(src,"  async function loadJob(","  function selectedDownload("):section(src,"  function loadJob(","  get(\"mcp-job-close\")");
 const context=mode==="web"?`
 let activeJob=ID,token="fictional",sessionActive=false,jobBusy=false,jobTransfer=null,nativePending=null,sessionVersion=1,jobEpoch=0,currentProject="project-a",currentConnection="conn-a",artifactPage=null,artifactReadPreview=false;
 const jobStatus=get("status"),jobOutput=get("output");
 function jobControls(busy){jobBusy=busy;}
 function reset(){sessionVersion++;jobEpoch++;activeJob=NEXT;jobBusy=false;jobOutput.textContent="";uiSet(jobStatus,"");}
 `:`
 let selectedJob=ID,token="fictional",sessionActive=false,active=null,epoch=1,artifactPage=null,artifactReadPreview=false;
 const jobStatus=get("mcp-job-status"),jobOutput=get("mcp-job-output");
 function controls(){}
 function scope(){return {project_id:"project-a",connection_id:"conn-a"};}
 ${section(src,"  function status(","\n")}
 ${section(src,"  function artifactFormatText(","\n")}
 ${section(src,"  function invalidate(","\n")}
 ${section(src,"  async function perform(","  // Reveal")}
 function call(name,args){return request(name,args);}
 function reset(){invalidate();selectedJob=NEXT;jobOutput.textContent="";status("mcp-job-status","");}
 `;
 const api=new Function("get","uiSet","uiFormat","window","request","ID","NEXT",shared+"\n"+context+"\n"+helpers+"\n"+load+"\nreturn {loadJob,reset,jobStatus,jobOutput};")(get,uiSet,uiFormat,window,request,ID,NEXT);
 return {...api,requests,language(next){lang=next;const fn=formats.get(api.jobStatus);if(fn)api.jobStatus.textContent=fn(tr);else if(api.jobStatus.dataset.uiText!==undefined)api.jobStatus.textContent=tr(api.jobStatus.dataset.uiText);}};
}
const modes=["web","mcp"],scopeText=(id,c)=>"Displayed log response scope: Job ID "+id+" · Step "+c.step+" · Execution "+c.execution+" · Stream "+c.stream+" · Changing selectors does not change this displayed response.";
async function receive(f,choice,data=DATA(choice)){const task=f.loadJob("logs",choice);assert.ok(task);f.requests.at(-1).resolve(data);await task;}
test("both ordinary panels pair actual returned log and exact captured job/step/attempt/stream",async()=>{
 for(const mode of modes){const f=fixture(mode);await receive(f,first);assert.equal(f.jobOutput.textContent,"old log\n😀");assert.ok(f.jobStatus.textContent.endsWith(scopeText(ID,first)));assert.equal(f.requests.length,1);}
});
test("changing selector references after response cannot relabel retained displayed content, including language switches",async()=>{
 for(const mode of modes){const f=fixture(mode),choice={...first},data=DATA(choice);await receive(f,choice,data);Object.assign(choice,second);Object.assign(data,{step_num:55,execution:9,stream:"stderr",job_id:NEXT});
  f.language("ru");assert.ok(f.jobStatus.textContent.endsWith("Область показанного ответа журнала: ID задания "+ID+" · Шаг 7 · Выполнение 2 · Поток stdout · Изменение выбора не меняет уже показанный ответ."));
  f.language("en");assert.ok(f.jobStatus.textContent.endsWith(scopeText(ID,first)));assert.equal(f.jobOutput.textContent,"old log\n😀");assert.equal(f.requests.length,1);}
});
test("new explicit read uses original validated request values, clears old provenance during loading, displays new only on success",async()=>{
 for(const mode of modes){const f=fixture(mode);await receive(f,first);
  const task=f.loadJob("logs",second);assert.equal(f.jobStatus.textContent,"Loading job data…");assert.equal(f.jobOutput.textContent,"");
  const req=f.requests.at(-1);
  if(mode==="web"){assert.ok(req.path.includes("step_num=8&execution=0&stream=stderr"));}else{assert.equal(req.path,"get_job_logs");assert.equal(req.args.step_num,8);assert.equal(req.args.execution,0);assert.equal(req.args.stream,"stderr");}
  req.resolve(DATA(second,{output:"new"}));await task;assert.equal(f.jobOutput.textContent,"new");assert.ok(f.jobStatus.textContent.endsWith(scopeText(ID,second)));
 }
});
test("scope mismatch and late old response cannot fabricate or revive previous provenance",async()=>{
 for(const mode of modes){const f=fixture(mode);await receive(f,first);
   const bad=f.loadJob("logs",second);f.requests.at(-1).resolve(DATA(first));await bad;assert.ok(!f.jobStatus.textContent.includes("Displayed log response scope"));assert.equal(f.jobOutput.textContent,"");
   const pending=f.loadJob("logs",first);const req=f.requests.at(-1);f.reset();req.resolve(DATA(first));await pending;f.language("ru");assert.equal(f.jobStatus.textContent,"");assert.equal(f.jobOutput.textContent,"");
 }
});
test("empty or metadata-only response keeps exact returned identity without claiming actual text",async()=>{
 for(const mode of modes){for(const output of ["",null,undefined]){const f=fixture(mode);await receive(f,first,DATA(first,{output}));assert.ok(f.jobStatus.textContent.endsWith(scopeText(ID,first)));assert.match(f.jobStatus.textContent,output===""?/returned text is empty/i:/No text field returned/);}}
});
test("explicit subsequent tests output clears log provenance and retains prior text/metadata status semantics",async()=>{
 for(const mode of modes){const f=fixture(mode);await receive(f,first);const task=f.loadJob("tests");f.requests.at(-1).resolve(DATA(first,{results:"test report"}));await task;
  assert.equal(f.jobOutput.textContent,"test report");assert.match(f.jobStatus.textContent,/Test report text/);assert.ok(!f.jobStatus.textContent.includes("Displayed log response scope"));}
});
test("Web existing copy-path fallback replaces displayed output provenance instead of claiming it is old log",()=>{
 const block=section(web,'    try{await navigator.clipboard.writeText(path);','  if(window.addEventListener)window.addEventListener("pagehide"');
 assert.ok(block.includes('jobOutput.textContent=path;uiSet(jobStatus,"Artifact download path displayed (not a log).");uiSet(downloadStatus'));
});
