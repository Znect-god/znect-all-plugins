import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const ui=read("mcp-panel.ts"),prefs=read("ui-preferences.ts"),jobs=read("job-diagnostics-ui.ts");
function section(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const code=[section(jobs,"function validJobId(","\n"),section(ui,"  function formatLine(","\n"),section(ui,"  function appendJobListCoverage(","\n  var githubContext"),section(ui,"  function renderJobs(","  function fillChoices(")].join("\n");
const words=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
class Node{
 constructor(tag,text=""){this.tag=tag;this.textContent=String(text);this.children=[];this.parentNode=null;this.className="";this.listeners={};this.style={};this.attrs={};this.value="";this.hidden=false;}
 appendChild(n){if(n.parentNode)n.parentNode.children.splice(n.parentNode.children.indexOf(n),1);n.parentNode=this;this.children.push(n);return n;}
 replaceChildren(...items){for(const n of this.children)n.parentNode=null;this.children=[];items.forEach(n=>this.appendChild(n));}
 addEventListener(k,f){this.listeners[k]=f;}
 setAttribute(k,v){this.attrs[k]=String(v);}
}
const flatten=n=>[n,...n.children.flatMap(flatten)];
const project="fixture-project",run="00000000-0000-4000-8000-000000009999",id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const job=(n,w,name="test",status="success")=>({id:id(n),name,status,projectId:project,runId:run,workflowId:w});
const flow=(w,name,jobs)=>({workflow:{id:w,name},jobs});
const dataset=()=>({workflows:[flow("wf-a","Build",[job(1,"wf-a","compile","failed"),job(2,"wf-a","test","success")]),flow("wf-b","Audit",[job(3,"wf-b","test","queued")])]});
function freeze(o){if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
function fixture(dictionary=true,initial="en"){
 const root=new Node("div"),summary=root.appendChild(new Node("div")),holder=root.appendChild(new Node("div")),list=root.appendChild(new Node("div")),clicks=[];
 let locale=initial;
 const tr=k=>locale==="ru"?(words[k]??k):k;
 const window=dictionary?{bridgeSetUiFormat(n,f){n.render=f;n.textContent=f(tr);},bridgeSetUiText(n,k){n.render=t=>t(k);n.textContent=tr(k);}}:{};
 const get=k=>({"mcp-details-summary":summary,"mcp-job-search-holder":holder,"mcp-job-list":list})[k];
 const api=new Function("get","element","window","project","selectedRun","openJob",code+"\nreturn {renderJobs,appendJobListCoverage,search:typeof renderJobSearch==='function'?renderJobSearch:null};")(get,(t,v)=>new Node(t,v),window,{value:project},run,(...a)=>clicks.push(a));
 const open=data=>{summary.replaceChildren();let snapshot=JSON.stringify(data);let shown=api.renderJobs(freeze(data));api.appendJobListCoverage(data);api.search?.(shown);assert.equal(JSON.stringify(data),snapshot);};
 const find=k=>flatten(holder).find(n=>n.id===k),input=()=>find("mcp-displayed-job-search");
 const query=q=>{const n=input();assert.ok(n,"local job search should exist");n.value=q;n.listeners.input();};
 const count=()=>find("mcp-displayed-job-count")?.textContent;
 const visible=()=>list.children.filter(n=>!n.hidden);
 const switchLocale=l=>{locale=l;for(const n of flatten(root))if(n.render)n.textContent=n.render(tr);};
 const rows=()=>list.children;
 return {open,summary,holder,list,find,input,query,count,visible,switchLocale,rows,clicks};
}
test("native search only when more than one already displayed job; coverage counts stay unchanged",()=>{
 const f=fixture();f.open(dataset());assert.ok(f.input(),"missing local job search");assert.equal(f.input().type,"search");assert.equal(f.input().maxLength,160);assert.equal(f.input().autocomplete,"off");assert.equal(flatten(f.holder).find(n=>n.tag==="label")?.htmlFor,f.input().id);
 const count=f.find("mcp-displayed-job-count");assert.equal(count.attrs.role,"status");assert.equal(count.attrs["aria-live"],"polite");assert.match(f.count(),/3 \/ 3/);
 assert.equal(f.summary.children[0].textContent,"Displayed jobs: 3 · Returned candidate job records: 3");
 f.open({workflows:[flow("w","One",[job(4,"w")])]});assert.equal(f.holder.children.length,0);assert.equal(f.rows().length,1);
 f.open({workflows:[]});assert.equal(f.holder.children.length,0);assert.equal(f.rows().length,0);
});
test("search only prior rendered names/workflow IDs/job IDs/shown status and preserve row/target identities",()=>{
 const f=fixture();f.open(dataset());const prior=f.rows().slice(),visible=ns=>assert.deepEqual(f.visible(),ns.map(i=>prior[i]));
 f.query("  TeSt ");visible([1,2]);assert.match(f.count(),/2 \/ 3/);
 f.query("wf-b");visible([2]);f.query(id(1));visible([0]);f.query("failed");visible([0]);f.query("Job details");visible([]);
 assert.match(f.count(),/0 \/ 3.*No matching job rows/);assert.equal(f.clicks.length,0);
 f.query("audit");visible([2]);prior[2].children.find(n=>n.tag==="button").listeners.click();assert.deepEqual(f.clicks,[[id(3),"test"]]);
 f.find("mcp-displayed-job-clear").listeners.click();visible([0,1,2]);assert.equal(f.input().value,"");assert.equal(f.find("mcp-displayed-job-clear").disabled,true);assert.deepEqual(f.rows(),prior);
});
test("localized status query updates immediately on locale change even when search count is before job rows",()=>{
 const f=fixture();f.open(dataset());f.query(words.failed);assert.equal(f.visible().length,0);
 f.switchLocale("ru");assert.match(f.count(),/1 \/ 3/);assert.equal(f.visible()[0],f.rows()[0]);
 assert.equal(f.rows()[0].children[0].children[2].textContent,words["Job ID"]+": "+id(1)+" · "+words["Observed job status"]+": "+words.failed);
 f.switchLocale("en");assert.equal(f.visible().length,0);f.query("failed");assert.equal(f.visible().length,1);f.switchLocale("ru");assert.equal(f.visible().length,0);
});
test("existing scope, deduplication, fallback, 200-row cap and data immutability remain unchanged",()=>{
 const f=fixture();const w="selected",valid=Array.from({length:210},(_,i)=>job(i+1,w,"row "+(i+1),i===199?"failed":"success"));
 const data={workflows:[{workflow_id:"fall",failed_jobs:[{job:job(400,"fall","fallback","queued")},{job:job(401,"other","invalid-workflow")},{}]},flow(w,"Build",[{...job(500,w,"invalid-project"),projectId:"outside"},{...job(501,w,"invalid-run"),runId:"outside"},{...job(502,w,"invalid-id"),id:"bogus"},valid[0],...valid])]};
 f.open(data);assert.equal(f.rows().length,200);assert.equal(f.summary.children[0].textContent,"Displayed jobs: 200 · Returned candidate job records: 217");
 f.query("fallback");assert.equal(f.visible().length,1);f.query("invalid-");assert.equal(f.visible().length,0);f.query(id(199));assert.equal(f.visible().length,1);f.query(id(200));assert.equal(f.visible().length,0);
 f.query(" ".repeat(160)+"fallback");assert.equal(f.visible().length,200);
 assert.equal(f.rows().length,200);assert.equal(f.clicks.length,0);
});
test("a refreshed or cleared run resets local search and detached callbacks cannot alter replacement cards",()=>{
 const f=fixture();f.open(dataset());const old=f.input(),oldClear=f.find("mcp-displayed-job-clear"),oldRows=f.rows().slice();f.query("failed");assert.equal(f.visible().length,1);
 f.open({workflows:[flow("x","Next",[job(11,"x","target","queued"),job(12,"x","other","success")])]});f.query("target");const now=f.rows().slice();old.value="success";old.listeners.input();oldClear.listeners.click();
 assert.deepEqual(f.visible(),[now[0]]);assert.deepEqual(f.rows(),now);assert.equal(oldRows[0].hidden,false);assert.equal(oldRows[1].hidden,true);assert.equal(f.input().value,"target");
 f.open({workflows:[]});assert.equal(f.holder.children.length,0);old.listeners.input();assert.equal(f.rows().length,0);
});
test("without dictionary, literal fallback labels and filtering work",()=>{
 const f=fixture(false,"ru");f.open(dataset());f.query("failed");assert.equal(f.visible().length,1);assert.match(f.count(),/^Showing displayed job rows \(view only\): 1 \/ 3/);
});
test("search is mounted from existing run result and cleared with the old job list",()=>{
 assert.ok(ui.includes('<div id="mcp-job-search-holder"></div>\n<div id="mcp-job-list"></div>'),"missing holder");
 const render=section(ui,"  function openRun(","  // Only job identifiers");
 assert.match(render,/var displayedJobs=renderJobs\(data\);appendJobListCoverage\(data\);renderJobSearch\(displayedJobs\);/);
 for(const body of [render,section(ui,"  function clearDetails(","\n")])assert.match(body,/get\("mcp-job-search-holder"\)\.replaceChildren\(\)/);
});
