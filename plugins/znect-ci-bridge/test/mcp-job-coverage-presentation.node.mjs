import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const ui=read("mcp-panel.ts"),prefs=read("ui-preferences.ts"),jobSource=read("job-diagnostics-ui.ts");
function section(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const renderer=section(ui,"  function renderJobs(","  function fillChoices(");
const coverage=ui.includes("  function appendJobListCoverage(")?section(ui,"  function appendJobListCoverage(","  var githubContext="):"";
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
function flow(w,jobs){return {workflow:{id:w,name:w},jobs};}
function fallback(w,failed){return {workflow:{id:w,name:w},failed_jobs:failed};}
function freeze(o){if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
function fixture(data,locale="en",translationEnabled=true){
 const box=new Node("div"),summary=new Node("div"),opened=[],prior=new Node("p","Existing summary");
 summary.appendChild(prior);let lang=locale;
 const tr=k=>lang==="ru"?(words[k]??k):k;
 const window=translationEnabled?{bridgeSetUiFormat(n,f){n.textContent=f(tr);n.render=f;},bridgeSetUiText(n,k){n.textContent=tr(k);n.staticKey=k;}}:{};
 const get=k=>({["mcp-job-list"]:box,["mcp-details-summary"]:summary}[k]??assert.fail("unexpected DOM access"));
 const fn=new Function("get","element","window","project","selectedRun","openJob",valid+"\n"+formatter+"\n"+renderer+"\n"+coverage+"\nreturn {renderJobs,appendJobListCoverage:typeof appendJobListCoverage==='function'?appendJobListCoverage:()=>{}};")(get,(tag,text="")=>new Node(tag,text),window,{value:project},run,(...v)=>opened.push(v));
 const snapshot=JSON.stringify(data);fn.renderJobs(freeze(data));fn.appendJobListCoverage(data);assert.equal(JSON.stringify(data),snapshot);
 return {box,summary,opened,lines:()=>summary.children.slice(1).map(n=>n.textContent),cards:()=>box.children.map(row=>flatten(row).map(n=>n.textContent)),language(next){lang=next;for(const n of flatten(summary)){if(n.render)n.textContent=n.render(tr);else if(n.staticKey)n.textContent=tr(n.staticKey);}}};
}
test("already admitted original job rows and Open coordinates remain exact",()=>{
 const f=fixture({workflows:[flow("w",[j(1,"w","first"),j(2,"w","second")])]});
 assert.equal(f.box.children.length,2);for(const row of f.box.children)flatten(row).find(n=>n.tag==="button").listeners.click();
 assert.deepEqual(f.opened,[[id(1),"first"],[id(2),"second"]]);assert.equal(f.summary.children[0].textContent,"Existing summary");
});
test("direct and fallback denominators match actual renderer precedence and displayed unique cards",()=>{
 const data={workflows:[flow("a",[j(1,"a"),j(2,"a"),j(1,"a")]),fallback("b",[{job:j(3,"b","fail","failed")},{job:j(4,"b","fail2","failed")},{}])]};
 const f=fixture(data);assert.equal(f.box.children.length,4);
 assert.equal(f.lines()[0],"Displayed jobs: 4 · Returned candidate job records: 6");
 assert.equal(f.lines()[1],"Job-list records: 3 · Failed-job fallback records: 3");
 assert.ok(f.lines().includes("Failed-job fallback may omit successful jobs."));
 assert.ok(f.lines().includes("Some returned candidates are not displayed by existing local identity, deduplication or display limits."));
 assert.ok(f.lines().includes("Provider total is not inferred from these cards."));
});
test("normal jobs array wins over fallback even if empty",()=>{
 const f=fixture({workflows:[{...flow("a",[]),failed_jobs:[{job:j(1,"a")}]},flow("b",[j(2,"b")])]});
 assert.equal(f.box.children.length,1);assert.equal(f.lines()[1],"Job-list records: 1 · Failed-job fallback records: 0");
 assert.ok(!f.lines().includes("Failed-job fallback may omit successful jobs."));
});
test("absent arrays, true candidate-empty and empty failed-job fallback remain distinct",()=>{
 for(const data of [{},{workflows:[]},{workflows:[null,{},false]}]){
  const f=fixture(data);assert.equal(f.box.children.length,0);
  assert.equal(f.lines()[0],"Displayed jobs: 0 · Returned candidate job records: Not available");
  assert.ok(f.lines().includes("No job-list array was returned; total unknown."));
 }
 const empty=fixture({workflows:[flow("a",[])]});
 assert.equal(empty.lines()[0],"Displayed jobs: 0 · Returned candidate job records: 0");assert.ok(empty.lines().includes("Returned job-list arrays contain zero candidates; total unknown."));
 const failed=fixture({workflows:[fallback("a",[])]});assert.equal(failed.lines()[1],"Job-list records: 0 · Failed-job fallback records: 0");
 assert.ok(failed.lines().includes("Failed-job fallback may omit successful jobs."));
});
test("unknown workflow entries remain explicit beside observed candidates",()=>{
 const f=fixture({workflows:[flow("a",[j(1,"a")]),{},null]});
 assert.equal(f.lines()[0],"Displayed jobs: 1 · Returned candidate job records: 1");
 assert.ok(f.lines().includes("Some returned workflow entries have no job-list array."));
});
test("existing scope, duplicates, malformed records and 200 limit keep precise count without extrapolation",()=>{
 const many=Array.from({length:205},(_,i)=>j(i+1,"w"));
 const data={workflows:[flow("w",[{...j(900,"w"),projectId:"other"},many[0],...many]),fallback("f",[{job:j(999,"f")},{}])]};
 const f=fixture(data);assert.equal(f.box.children.length,200);
 assert.equal(f.lines()[0],"Displayed jobs: 200 · Returned candidate job records: 209");
 assert.equal(f.lines()[1],"Job-list records: 207 · Failed-job fallback records: 2");
 assert.ok(f.lines().includes("Some returned candidates are not displayed by existing local identity, deduplication or display limits."));
 assert.ok(f.lines().includes("Provider total is not inferred from these cards."));
});
test("RU then EN updates only explanatory labels, exact counts and original cards preserved",()=>{
 const f=fixture({workflows:[fallback("w",[{job:j(1,"w")}])]}),original=f.cards();f.language("ru");
 assert.equal(f.lines()[0],"Показано заданий: 1 · Получено записей-кандидатов заданий: 1");
 assert.equal(f.lines()[1],"Записи из списка заданий: 0 · Резервные записи неудачных заданий: 1");
 assert.ok(f.lines().includes("Резервный список неудачных заданий может не включать успешные задания."));
 f.language("en");assert.equal(f.lines()[0],"Displayed jobs: 1 · Returned candidate job records: 1");assert.deepEqual(f.cards(),original);
});
test("receipt attaches only after existing render and does not alter clearing or request/controls",()=>{
 assert.ok(ui.includes("renderSummary(data);renderJobs(data);appendJobListCoverage(data);fillComparisonChoices();"));
 const open=section(ui,"  function openRun(","  // Only job identifiers observed");
 assert.ok(open.includes('get("mcp-details-summary").replaceChildren()'));
 const clear=section(ui,"  function clearDetails(){","  function renderSummary(");
 assert.ok(clear.includes('get("mcp-details-summary").replaceChildren()'));
});
