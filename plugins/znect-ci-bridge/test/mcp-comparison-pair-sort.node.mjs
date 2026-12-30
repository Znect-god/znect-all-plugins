import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const source=read("mcp-panel.ts"),prefs=read("ui-preferences.ts"),job=read("job-diagnostics-ui.ts");
const section=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x);return s.slice(x,y);};
const decoder=prefs.split("export const RUN_ANALYSIS_HELPER=String.raw\x60")[1].split("\x60;")[0],renderer=section(source,"  function formatLine(","  function compareObserved("),valid=section(job,"function validJobId(","\n");
const dict=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),p="fixture-project",c="fixture-connection",base=id(1),curr=id(2);
const tr=(s,l)=>l==="ru"?(dict[s]??s):s;
const modes=["original","current-duration","duration-increase","failed-test-delta"];
const labels=["Original order","Current observed duration (longest first)","Observed duration increase (largest first)","Failed observed test records delta (highest first)"];
function pair(n,b,a,f=null,g=null){
 const counts=x=>({total:Math.max(1,x),passed:Math.max(1,x)-x,failed:x,skipped:0,unknown:0});
 return {workflow_name:"fixture",job_name:"job "+n,baseline_job_id:id(n+1000),current_job_id:id(n+2000),baseline_duration_ms:b,current_duration_ms:a,delta_duration_ms:b===null||a===null?null:a-b,observed_test_records:f===null||g===null?null:{baseline:counts(f),current:counts(g),delta_failed:g-f,delta_total:Math.max(1,g)-Math.max(1,f)}};
}
function payload(pairs,findings=false){
 return {comparison_version:1,baseline_run_id:base,current_run_id:curr,scope:{project_id:p,connection_id:c,provider:"circleci"},read_only:true,data_trust:"untrusted_ci_output",resolution_verified:false,incomplete:false,compatible:true,diagnostics_incomplete:false,branch_relation:"same",findings:findings?["repeated","unknown"].map((status,i)=>({fingerprint:"cibridge-rules-v1:fixture:issue_"+i,status,baseline_occurrences:status==="unknown"?null:1,current_occurrences:status==="unknown"?null:1,baseline_evidence:status==="unknown"?[]:[{run_id:base,job_id:id(90),step_num:0,execution:1,stream:"stderr",line_start:1,line_end:2}],current_evidence:status==="unknown"?[]:[{run_id:curr,job_id:id(91),step_num:0,execution:1,stream:"stderr",line_start:1,line_end:2}]})):[],job_comparison:{attempt_identity_verified:false,execution_equivalence_verified:false,duration_unit:"ms",test_counts_are_observed_records_not_suite_totals:true,incomplete:false,pairs}};
}
class Node{
 constructor(tag="",v=""){this.tag=tag;this.textContent=v;this.children=[];this.parentNode=null;this.listeners={};this.hidden=false;this.attributes={};this.dataset={};this.value="";}
 appendChild(n){if(n.parentNode){const a=n.parentNode.children;a.splice(a.indexOf(n),1);}this.children.push(n);n.parentNode=this;return n;}
 replaceChildren(...items){for(const n of this.children)n.parentNode=null;this.children=[];for(const n of items)this.appendChild(n);}
 addEventListener(k,f){this.listeners[k]=f;}
 setAttribute(k,v){this.attributes[k]=v;}
}
const flat=n=>[n,...n.children.flatMap(flat)],freeze=o=>{if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o);}return o;};
function fixture(lang="en",dictionary=true){
 const nodes=new Map(),output=new Node("pre"),get=k=>{if(!nodes.has(k))nodes.set(k,new Node());return nodes.get(k);};
 const formats=new Map(),durationCalls=[],window={bridgeAppendDurationPair(n,a,b){durationCalls.push([a,b]);n.appendChild(new Node("span",a+" → "+b));}};
 if(dictionary)window.bridgeSetUiFormat=(n,f)=>{formats.set(n,f);n.textContent=f(k=>tr(k,lang));};
 const f=new Function("get","element","window","output","let raw='',reviewKind=null;\n"+valid+"\n"+decoder+"\n"+renderer+"\nreturn {show(data,p,c,b,a){showComparison(data,decodeRunComparison(data,p,c,b,a));},status:()=>({raw,reviewKind,output:output.textContent})};")(get,(t,v)=>new Node(t,v),window,output);
 const box=get("mcp-analysis-results"),find=k=>flat(box).find(n=>n.id===k),select=()=>find("mcp-comparison-pair-sort");
 return {box,select,status:f.status,durationCalls,get,format(lang2){lang=lang2;for(const n of [...flat(box),get("mcp-analysis-meta")])if(formats.has(n))n.textContent=formats.get(n)(k=>tr(k,lang));},show(data){const raw=JSON.stringify(data,null,2);f.show(freeze(data),p,c,base,curr);assert.deepEqual(f.status(),{raw,reviewKind:"comparison",output:raw});},choose(v){const n=select();assert.ok(n,"missing local MCP matched job sort");n.value=v;n.listeners.change();},find,rows:()=>box.children.filter(n=>n.tag==="div"&&n.className==="workflow"),findings:()=>box.children.filter(n=>n.tag==="section"&&n.className==="workflow")};
}
const rowText=n=>flat(n).map(x=>x.textContent);
const sample=()=>[pair(0,20,10,5,0),pair(1,null,30,0,3),pair(2,30,30,1,1),pair(3,0,0,null,null),pair(4,100,null,0,3),pair(5,70,30,5,0),pair(6,0,50,0,3)];
test("zero and single matched pairs preserve the existing empty and one-row presentation; multiple exact pairs gain native labeled sort",()=>{
 const f=fixture("ru");f.show(payload([]));assert.ok(flat(f.box).some(n=>n.textContent===dict["No comparable job pairs were observed."]));assert.equal(f.select(),undefined);
 f.show(payload([pair(0,1,2)]));assert.equal(f.rows().length,1);assert.equal(f.select(),undefined);
 f.show(payload(sample()));const n=f.select();assert.ok(n,"missing local MCP matched job sort");assert.equal(n.tag,"select");assert.equal(n.value,"original");
 assert.deepEqual(n.children.map(x=>x.value),modes);assert.deepEqual(n.children.map(x=>x.textContent),labels.map(k=>dict[k]));assert.equal(flat(f.box).find(x=>x.tag==="label")?.htmlFor,n.id);
});
test("sort known durations and signed deltas descending, stable ties and unknown last; original exact row identities restored",()=>{
 const f=fixture(),d=payload(sample());f.show(d);const rows=f.rows(),texts=rows.map(rowText),raw=f.status(),meters=f.durationCalls.slice();
 const expected={
  "current-duration":[6,1,2,5,0,3,4],
  "duration-increase":[6,2,3,0,5,1,4],
  "failed-test-delta":[1,4,6,2,0,5,3],
  original:[0,1,2,3,4,5,6]
 };
 for(const v of [...modes.slice(1),"original","failed-test-delta","original"]){f.choose(v);assert.deepEqual(f.rows(),expected[v].map(i=>rows[i]));assert.deepEqual(rows.map(rowText),texts);assert.deepEqual(f.status(),raw);assert.deepEqual(f.durationCalls,meters);}
 f.choose("bogus");assert.equal(f.select().value,"original");assert.deepEqual(f.rows(),rows);
});
test("safe-integer extremes do not confuse known zero, unknown, or signed duration deltas",()=>{
 const max=Number.MAX_SAFE_INTEGER;
 const f=fixture();f.show(payload([pair(0,max,0),pair(1,0,max),pair(2,null,null),pair(3,0,0)]));const rows=f.rows();
 f.choose("duration-increase");assert.deepEqual(f.rows(),[rows[1],rows[3],rows[0],rows[2]]);
 f.choose("current-duration");assert.deepEqual(f.rows(),[rows[1],rows[0],rows[3],rows[2]]);
});
test("findings filter, selected sort and locale coexist without changing findings, row contents or raw review",()=>{
 const f=fixture("ru"),d=payload(sample(),true);f.show(d);const findings=f.findings(),rows=f.rows(),raw=f.status(),meter=f.durationCalls.slice();
 const filter=f.find("mcp-comparison-findings-filter");filter.value="unknown";filter.listeners.change();const hidden=findings.map(n=>n.hidden);
 f.choose("duration-increase");assert.deepEqual(f.rows(),[6,2,3,0,5,1,4].map(i=>rows[i]));assert.deepEqual(f.findings(),findings);assert.deepEqual(findings.map(n=>n.hidden),hidden);
 f.format("en");assert.equal(f.select().value,"duration-increase");assert.deepEqual(f.select().children.map(x=>x.textContent),labels);assert.deepEqual(f.rows(),[6,2,3,0,5,1,4].map(i=>rows[i]));assert.deepEqual(f.status(),raw);
 filter.value="all";filter.listeners.change();assert.deepEqual(f.rows(),[6,2,3,0,5,1,4].map(i=>rows[i]));assert.deepEqual(f.durationCalls,meter);assert.ok(findings.every(n=>!n.hidden));
});
test("new comparison defaults to original order and detached old control cannot reorder its replacement",()=>{
 const f=fixture();f.show(payload(sample()));const old=f.select();assert.ok(old,"missing local MCP matched job sort");f.choose("failed-test-delta");
 f.show(payload([pair(9,3,0),pair(8,0,1),pair(7,0,2)]));const rows=f.rows(),raw=f.status();assert.equal(f.select().value,"original");
 old.value="duration-increase";old.listeners.change();assert.deepEqual(f.rows(),rows);assert.deepEqual(f.status(),raw);
 f.choose("duration-increase");assert.deepEqual(f.rows(),[rows[2],rows[1],rows[0]]);
});
test("exact cap and fallback translation; decoded source rows only, no sorting of rejected pairs",()=>{
 const f=fixture("ru",false),pairs=Array.from({length:200},(_,i)=>pair(i,40,i%5?i%17:null,i%6?i%5:null,i%6?i%7:null));
 f.show(payload(pairs));assert.equal(f.rows().length,200);assert.ok(f.select(),"missing local MCP matched job sort");assert.deepEqual(f.select().children.map(x=>x.textContent),labels);
 const rows=f.rows(),projection=f.status(),n=f.select();for(const [mode,field] of [[modes[1],x=>x.current_duration_ms],[modes[2],x=>x.delta_duration_ms],[modes[3],x=>x.observed_test_records?.delta_failed??null]]){
  const indices=pairs.map((_,i)=>i).sort((a,b)=>{const x=field(pairs[a]),y=field(pairs[b]);return x===null?y===null?a-b:1:y===null?-1:x===y?a-b:x>y?-1:1;});f.choose(mode);assert.deepEqual(f.rows(),indices.map(i=>rows[i]));assert.deepEqual(f.status(),projection);
 }
 f.choose("original");assert.deepEqual(f.rows(),rows);
 assert.throws(()=>f.show(payload([...pairs,pair(201,0,1)])),/Analysis unavailable or invalid/);assert.deepEqual(f.rows(),rows);assert.equal(f.select(),n);assert.deepEqual(f.status(),projection);
});
