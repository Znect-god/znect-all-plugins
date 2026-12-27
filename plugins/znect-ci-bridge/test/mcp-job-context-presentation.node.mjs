import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const ui=read("mcp-panel.ts"),prefs=read("ui-preferences.ts"),jobSource=read("job-diagnostics-ui.ts");
function section(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const renderer=section(ui,"  function renderJobs(","  function fillChoices(");
const formatter=section(ui,"  function formatLine(","\n");
const valid=section(jobSource,"function validJobId(","\n");
const words=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
class Node{
 constructor(tag="",text=""){this.tag=tag;this.textContent=text;this.className="";this.children=[];this.listeners={};this.style={};}
 appendChild(n){this.children.push(n);return n;}
 replaceChildren(...items){this.children=items;}
 addEventListener(k,f){this.listeners[k]=f;}
}
const flatten=n=>[n,...n.children.flatMap(flatten)];
const project="fixture-project", run="00000000-0000-4000-8000-000000009999";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
function j(n,w,name="test",status="success"){return {id:id(n),name,status,projectId:project,runId:run,workflowId:w};}
function flow(w,name,jobs){return {workflow:{id:w,name},jobs};}
function freeze(o){if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
function fixture(data,locale="en",translationEnabled=true,rerenderLocale=null){
 const box=new Node("div"),tr=k=>locale==="ru"?(words[k]??k):k;
 const window=translationEnabled?{bridgeSetUiFormat(n,f){n.textContent=f(tr);n.render=f;},bridgeSetUiText(n,k){n.textContent=tr(k);n.staticKey=k;}}:{};
 const forbidden=()=>{throw Error("Click/transport forbidden in inert UI fixture");};
 const fn=new Function("get","element","window","project","selectedRun","openJob",valid+"\n"+formatter+"\n"+renderer+"\nreturn renderJobs;")(k=>{assert.equal(k,"mcp-job-list");return box;},(tag,text="")=>new Node(tag,text),window,{value:project},run,forbidden);
 const snapshot=JSON.stringify(data);fn(freeze(data));assert.equal(JSON.stringify(data),snapshot);
 if(rerenderLocale){const next=k=>rerenderLocale==="ru"?(words[k]??k):k;for(const n of flatten(box)){if(n.render)n.textContent=n.render(next);else if(n.staticKey)n.textContent=next(n.staticKey);}}
 return box.children.map(row=>{
  const nodes=flatten(row),buttons=nodes.filter(n=>n.tag==="button");
  assert.equal(buttons.length,1);assert.equal(buttons[0].type,"button");assert.equal(typeof buttons[0].listeners.click,"function");
  return {row,button:buttons[0].textContent,text:nodes.map(n=>n.textContent).filter(Boolean),title:nodes.find(n=>n.className==="run-title")?.textContent??nodes.find(n=>n.tag==="span")?.textContent,context:nodes.filter(n=>n.className==="meta").map(n=>({text:n.textContent,wrap:n.style.overflowWrap}))};
 });
}
const workflowLabel="Workflow";
const jobIdLabel="Job ID";
const statusLabel="Observed job status";
test("existing valid names and buttons stay visible, no job actions are invoked",()=>{
 const rows=fixture({workflows:[flow("w","Build",[j(1,"w","tests"),j(2,"w","lint")])]});
 assert.deepEqual(rows.map(x=>x.title),["tests","lint"]);assert.deepEqual(rows.map(x=>x.button),["Job details","Job details"]);
});
test("same job names in distinct or same workflows are visibly distinguishable by exact context",()=>{
 const rows=fixture({workflows:[flow("w1","Build",[j(1,"w1","test","failed"),j(2,"w1","test","success")]),flow("w2","Build",[j(3,"w2","test","queued")])]});
 assert.deepEqual(rows.map(x=>x.title),["test","test","test"]);
 assert.deepEqual(rows.map(x=>x.context[0]?.text),["Workflow: Build · w1","Workflow: Build · w1","Workflow: Build · w2"]);
 assert.deepEqual(rows.map(x=>x.context[1]?.text),[
  "Job ID: "+id(1)+" · Observed job status: failed",
  "Job ID: "+id(2)+" · Observed job status: success",
  "Job ID: "+id(3)+" · Observed job status: queued"
 ]);
 assert.equal(new Set(rows.map(x=>x.context[1].text)).size,3);
});
test("failed_jobs fallback shows the actual returned job and workflow context, not invented status",()=>{
 const data={workflows:[{workflow_id:"wf-fallback",failed_jobs:[{job:j(1,"wf-fallback","compile","failed")},{job:undefined},{job:j(2,"wf-fallback","test",undefined)}]}]};
 data.workflows[0].failed_jobs[2].job.status=undefined;
 const rows=fixture(data);
 assert.deepEqual(rows.map(x=>x.title),["compile","test"]);
 assert.deepEqual(rows.map(x=>x.context[0]?.text),["Workflow: wf-fallback","Workflow: wf-fallback"]);
 assert.equal(rows[0].context[1]?.text,"Job ID: "+id(1)+" · Observed job status: failed");
 assert.equal(rows[1].context[1]?.text,"Job ID: "+id(2)+" · Observed job status: unknown");
});
test("empty names/status use existing title fallback and explicit unknown workflow/status",()=>{
 const missing=j(1,undefined,"",null);
 const rows=fixture({workflows:[{jobs:[missing]},flow("w2","   ",[{...j(2,"w2","named"),status:"  "}]),flow("w3","w3",[j(3,"w3","name","custom-state")])]});
 assert.equal(rows[0].title,id(1));assert.equal(rows[0].context[0]?.text,"Workflow: Not available");
 assert.equal(rows[0].context[1]?.text,"Job ID: "+id(1)+" · Observed job status: unknown");
 assert.equal(rows[1].context[0]?.text,"Workflow: w2");
 assert.equal(rows[1].context[1]?.text,"Job ID: "+id(2)+" · Observed job status: unknown");
 assert.equal(rows[2].context[0]?.text,"Workflow: w3");assert.ok(rows[2].context[1]?.text.endsWith("custom-state"));
});
test("existing scope filters, order, duplicate and cap 200 are not widened",()=>{
 const many=Array.from({length:211},(_,i)=>j(i+1,"w","same"));
 const data={workflows:[flow("invalid","must-not-display",[
  {...j(800,"invalid","wrong-project"),projectId:"other"},{...j(801,"invalid","wrong-run"),runId:"other"},{...j(802,"wrong-workflow","foreign-workflow")},{...j(803,"invalid","bad-id"),id:"not-uuid"}
 ]),flow("w","Selected",[many[0],many[0],...many.slice(1)]),flow("w2","other-after-cap",[j(999,"w2","after")])]};
 const rows=fixture(data);
 assert.equal(rows.length,200);assert.deepEqual(rows.map(x=>x.title),Array(200).fill("same"));
 assert.deepEqual(rows.map(x=>x.context[1]?.text),Array.from({length:200},(_,i)=>"Job ID: "+id(i+1)+" · Observed job status: success"));
 assert.ok(rows.every(x=>x.context[0]?.text==="Workflow: Selected · w"));
});
test("RU labels and safe wrapping of identifiers use existing human-readable local rendering",()=>{
 const r=fixture({workflows:[flow("workflow-id","Build",[j(1,"workflow-id","test","failed")])]},"ru")[0];
 assert.equal(r.context[0]?.text,words.Workflow+": Build · workflow-id");
 assert.equal(r.context[1]?.text,words[jobIdLabel]+": "+id(1)+" · "+words[statusLabel]+": "+words.failed);
 assert.equal(r.button,words["Job details"]);assert.ok(words[jobIdLabel]&&words[statusLabel]);assert.ok(r.context.every(x=>x.wrap==="anywhere"));
 const fallback=fixture({workflows:[flow("workflow-id","Build",[j(1,"workflow-id","test","failed")])]},"ru",false)[0];
 assert.deepEqual(fallback.context.map(x=>x.text),["Workflow: Build · workflow-id","Job ID: "+id(1)+" · Observed job status: failed"]);
});
test("changing language after all rows render cannot substitute the last job context into earlier rows",()=>{
 const data={workflows:[flow("w1","Build",[j(1,"w1","test","failed"),j(2,"w1","test","queued")]),flow("w2","Lint",[j(3,"w2","test","success")])]};
 const rows=fixture(data,"en",true,"ru");
 assert.deepEqual(rows.map(x=>x.context[0].text),[words.Workflow+": Build · w1",words.Workflow+": Build · w1",words.Workflow+": Lint · w2"]);
 assert.deepEqual(rows.map(x=>x.context[1].text),[
 words[jobIdLabel]+": "+id(1)+" · "+words[statusLabel]+": "+words.failed,
 words[jobIdLabel]+": "+id(2)+" · "+words[statusLabel]+": "+words.queued,
 words[jobIdLabel]+": "+id(3)+" · "+words[statusLabel]+": "+words.success
 ]);
 assert.deepEqual(rows.map(x=>x.button),Array(3).fill(words["Job details"]));
});
test("matrix: contextual display only for previously admitted exact jobs",()=>{
 let runs=0,total=0;
 for(const names of ["same","same-name",null])for(const status of ["success","failed","queued",undefined])for(const n of [1,2,5,12]){
  const w1="w1",w2="w2",jobs1=Array.from({length:n},(_,i)=>({...j(i+1,w1,names),status})),jobs2=Array.from({length:n},(_,i)=>({...j(100+i,w2,names),status}));
  const rows=fixture({workflows:[flow(w1,"Build",jobs1),flow(w2,"Build",jobs2)]});
  assert.equal(rows.length,2*n);
  const all=[...jobs1,...jobs2];
  for(let i=0;i<all.length;i++){const x=all[i],r=rows[i];assert.equal(r.title,x.name||x.id);assert.ok(r.context[0]?.text.endsWith(x.workflowId));assert.equal(r.context[1]?.text,"Job ID: "+x.id+" · Observed job status: "+(status??"unknown"));}
  runs++;total+=rows.length;
 }
 assert.equal(runs,48);assert.equal(total,480);
});

