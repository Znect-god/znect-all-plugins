import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const source=read("mcp-panel.ts"),prefs=read("ui-preferences.ts"),job=read("job-diagnostics-ui.ts");
const section=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x);return s.slice(x,y);};
const decoder=prefs.split("export const RUN_ANALYSIS_HELPER=String.raw\x60")[1].split("\x60;")[0];
const renderer=section(source,"  function formatLine(","  function compareObserved(");
const valid=section(job,"function validJobId(","\n");
const dict=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),p="fixture-project",c="fixture-connection",base=id(1),curr=id(2);
const states=["newly_observed","repeated","not_observed","baseline_unknown","current_unknown","unknown"];
const tr=(s,lang)=>lang==="ru"?(dict[s]??s):s;
function evidence(run,n){return {run_id:run,job_id:id(n),step_num:0,execution:1,stream:"stderr",line_start:1,line_end:2};}
function finding(status,n){const counts={newly_observed:[0,1],repeated:[1,1],not_observed:[1,0],baseline_unknown:[null,1],current_unknown:[1,null],unknown:[null,null]}[status],b=counts[0],a=counts[1];return {fingerprint:"cibridge-rules-v1:fixture:issue_"+n,status,baseline_occurrences:b,current_occurrences:a,baseline_evidence:b?[evidence(base,n+3)]:[],current_evidence:a?[evidence(curr,n+80)]:[]};}
function payload(statuses,partial=false){return {comparison_version:1,baseline_run_id:base,current_run_id:curr,scope:{project_id:p,connection_id:c,provider:"circleci"},read_only:true,data_trust:"untrusted_ci_output",resolution_verified:false,incomplete:partial,compatible:true,diagnostics_incomplete:false,branch_relation:"same",findings:statuses.map(finding),job_comparison:{attempt_identity_verified:false,execution_equivalence_verified:false,duration_unit:"ms",test_counts_are_observed_records_not_suite_totals:true,incomplete:false,pairs:[{workflow_name:"fixture",job_name:"test",baseline_job_id:id(151),current_job_id:id(152),baseline_duration_ms:100,current_duration_ms:110,delta_duration_ms:10,observed_test_records:null}]}};}
class Node{
 constructor(tag="",v=""){this.tag=tag;this.textContent=v;this.children=[];this.parentNode=null;this.listeners={};this.hidden=false;this.attributes={};this.dataset={};this.value="";}
 appendChild(n){if(n.parentNode){const a=n.parentNode.children;a.splice(a.indexOf(n),1);}this.children.push(n);n.parentNode=this;return n;}
 replaceChildren(...items){for(const n of this.children)n.parentNode=null;this.children=[];for(const n of items)this.appendChild(n);}
 addEventListener(k,f){this.listeners[k]=f;}
 setAttribute(k,v){this.attributes[k]=v;}
}
const flat=n=>[n,...n.children.flatMap(flat)],freeze=o=>{if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o);}return o;};
function fixture(lang="en"){
 const nodes=new Map(),output=new Node("pre"),get=k=>{if(!nodes.has(k))nodes.set(k,new Node());return nodes.get(k);};
 const formats=new Map(),durationCalls=[],window={bridgeSetUiFormat(n,f){formats.set(n,f);n.textContent=f(k=>tr(k,lang));},bridgeAppendDurationPair(n,a,b){durationCalls.push([a,b]);n.appendChild(new Node("span",a+" → "+b));}};
 const f=new Function("get","element","window","output", "let raw='',reviewKind=null;\n"+valid+"\n"+decoder+"\n"+renderer+"\nreturn {show(data,p,c,b,a){showComparison(data,decodeRunComparison(data,p,c,b,a));},status:()=>({raw,reviewKind,output:output.textContent})};")(get,(t,v)=>new Node(t,v),window,output);
 const box=get("mcp-analysis-results"),select=()=>flat(box).find(n=>n.id==="mcp-comparison-findings-filter"),count=()=>flat(box).find(n=>n.id==="mcp-comparison-findings-filter-count");
 return {box,select,count,status:f.status,durationCalls,get,format(lang2){lang=lang2;for(const n of [...flat(box),get("mcp-analysis-meta")])if(formats.has(n))n.textContent=formats.get(n)(k=>tr(k,lang));},show(data){const raw=JSON.stringify(data,null,2);f.show(freeze(data),p,c,base,curr);assert.deepEqual(f.status(),{raw,reviewKind:"comparison",output:raw});},choose(v){const selectNode=select();assert.ok(selectNode,"missing MCP comparison findings filter control");selectNode.value=v;selectNode.listeners.change();},rows:()=>box.children.filter(n=>n.tag==="section"&&n.className==="workflow"),pairs:()=>box.children.filter(n=>n.tag==="div"&&n.className==="workflow")};
}
const rowText=n=>flat(n).map(x=>x.textContent);
test("zero returned findings are explicit and a single finding needs no filter",()=>{
 const f=fixture("ru");f.show(payload([]));assert.ok(flat(f.box).some(n=>n.textContent===dict["No comparison findings were returned."]));assert.equal(f.select(),undefined);assert.equal(f.pairs().length,1);
 f.show(payload(["unknown"]));assert.equal(f.rows().length,1);assert.equal(f.select(),undefined);assert.equal(f.rows()[0].hidden,false);assert.equal(f.count(),undefined);
});
test("all six returned statuses select only original corresponding cards, never alter raw or pairs",()=>{
 const f=fixture(),d=payload([...states,"repeated"],true);f.show(d);assert.ok(f.select(),"missing MCP comparison findings filter control");
 assert.deepEqual(f.select().children.map(x=>x.value),["all",...states]);assert.equal(f.select().value,"all");
 const rows=f.rows(),texts=rows.map(rowText),pair=f.pairs()[0],before=f.status();
 assert.equal(f.count().attributes["aria-live"],"polite");assert.equal(f.count().attributes.role,"status");
 assert.equal(flat(f.box).find(n=>n.tag==="label")?.htmlFor,f.select().id);
 assert.ok(flat(f.box).some(n=>n.textContent==="Filtering affects this view only, not report export."));
 for(const s of states){f.choose(s);assert.deepEqual(f.rows(),rows);assert.deepEqual(rows.map(x=>x.hidden),d.findings.map(x=>x.status!==s));assert.deepEqual(rows.map(rowText),texts);assert.equal(f.pairs()[0],pair);assert.equal(pair.hidden,false);assert.deepEqual(f.status(),before);assert.equal(f.count().textContent,"Showing returned comparison findings (view only): "+d.findings.filter(x=>x.status===s).length+" / 7");}
 assert.deepEqual(f.durationCalls,[[100,110]]);
});
test("blank result and invalid local selection remain truthful without implying resolution",()=>{
 const f=fixture();f.show(payload(["repeated","repeated"]));f.choose("not_observed");assert.ok(f.rows().every(x=>x.hidden));assert.match(f.count().textContent,/0 \/ 2 · No returned findings with this status\.$/);
 assert.ok(flat(f.box).some(n=>n.textContent==="Observed comparison only; resolution is not verified."));
 f.choose("other");assert.equal(f.select().value,"all");assert.ok(f.rows().every(x=>!x.hidden));assert.match(f.count().textContent,/2 \/ 2$/);
});
test("language switch preserves selection, visible rows, raw report and exact counts",()=>{
 const f=fixture("ru"),d=payload(["repeated","unknown","repeated"]);f.show(d);f.choose("unknown");
 const rows=f.rows(),raw=f.status(),mask=rows.map(n=>n.hidden);
 assert.equal(f.count().textContent,dict["Showing returned comparison findings (view only)"]+": 1 / 3");assert.equal(f.select().children[0].textContent,dict["All returned findings"]);
 f.format("en");assert.equal(f.select().value,"unknown");assert.deepEqual(rows.map(n=>n.hidden),mask);assert.equal(f.count().textContent,"Showing returned comparison findings (view only): 1 / 3");assert.deepEqual(f.status(),raw);
});
test("new comparison defaults to all and detached callback cannot affect replacement",()=>{
 const f=fixture();f.show(payload(["repeated","unknown"]));const old=f.select();f.choose("repeated");
 f.show(payload(["not_observed","unknown","current_unknown"]));const rows=f.rows(),raw=f.status();assert.equal(f.select().value,"all");old.value="unknown";old.listeners.change();assert.ok(rows.every(n=>!n.hidden));assert.match(f.count().textContent,/3 \/ 3$/);assert.deepEqual(f.status(),raw);
});
test("matrix: all valid sizes up to 64 keep raw text, order, original row identities and filter exact",()=>{
 let cases=0,positions=0;
 for(let n=2;n<=64;n++){const f=fixture(),d=payload(Array.from({length:n},(_,i)=>states[(i+n)%states.length]));f.show(d);const rows=f.rows(),raw=f.status();for(const state of ["all",...states]){f.choose(state);assert.deepEqual(f.rows(),rows);assert.deepEqual(rows.map(x=>x.hidden),d.findings.map(x=>state!=="all"&&x.status!==state));assert.deepEqual(f.status(),raw);assert.equal(f.pairs().length,1);cases++;positions+=n;}}
 assert.equal(cases,441);assert.equal(positions,14553);
});
