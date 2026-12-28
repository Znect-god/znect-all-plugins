import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=n=>readFileSync(new URL("../src/"+n,import.meta.url),"utf8"),source=read("ui.ts"),prefs=read("ui-preferences.ts");
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const validJobId=id=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
const decode=new Function("validJobId",cut(prefs,"function analysisNatural(n){","\n"+String.fromCharCode(96)+";")+";return decodeRunComparison;")(validJobId);
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const baseline="11111111-1111-4111-8111-111111111111",current="22222222-2222-4222-8222-222222222222";
const scope={project_id:"fixture-project",connection_id:"fixture-connection",provider:"circleci"};
function counts(failed){const total=Math.max(1,failed);return {total,failed,passed:total-failed,skipped:0,unknown:0};}
function report(values){
 return {comparison_version:1,baseline_run_id:baseline,current_run_id:current,scope,read_only:true,data_trust:"untrusted_ci_output",response_truncated:false,resolution_verified:false,incomplete:false,compatible:true,diagnostics_incomplete:false,branch_relation:"same",findings:[],
 job_comparison:{attempt_identity_verified:false,execution_equivalence_verified:false,duration_unit:"ms",test_counts_are_observed_records_not_suite_totals:true,incomplete:false,pairs:values.map((x,i)=>{
  const [failed,bd,ad]=x,old=failed===null?null:counts(Math.max(0,-failed)),now=failed===null?null:counts(Math.max(0,failed));
  const tests=failed===null?null:{baseline:old,current:now,delta_failed:now.failed-old.failed,delta_total:now.total-old.total};
  return {workflow_name:"Fixture",job_name:"J"+i,baseline_job_id:"33333333-3333-4333-8333-"+String(i+1).padStart(12,"0"),current_job_id:"44444444-4444-4444-8444-"+String(i+1).padStart(12,"0"),baseline_duration_ms:bd,current_duration_ms:ad,delta_duration_ms:bd===null||ad===null?null:ad-bd,observed_test_records:tests};
 })}};
}
const project=d=>decode(d,scope.project_id,scope.connection_id,baseline,current);
function node(tag,cls,text=""){return {tag,cls,textContent:String(text??""),id:"",value:"",parentNode:null,children:[],events:{},attributes:{},dataset:{},hidden:false,
 appendChild(child){if(child.parentNode){const all=child.parentNode.children,i=all.indexOf(child);assert.ok(i>=0);all.splice(i,1);}child.parentNode=this;this.children.push(child);return child;},
 replaceChildren(...items){for(const n of this.children)n.parentNode=null;this.children=[];items.forEach(n=>this.appendChild(n));},
 addEventListener(k,f){this.events[k]=f;},change(value){this.value=value;this.events.change?.();},setAttribute(k,v){this.attributes[k]=v;}
};}
function fixture(src=source){
 let lang="en";const box=node("root",""),meters=[],formats=new Map(),plain=new Map(),tr=k=>lang==="ru"?(dict.get(k)??k):k;
 const element=(tag,cls,txt)=>node(tag,cls,txt),uiElement=(tag,cls,key)=>{const n=element(tag,cls,tr(key));plain.set(n,key);return n;},uiFormat=(n,f)=>{formats.set(n,f);n.textContent=f(tr);return n;},formatted=(tag,cls,f)=>uiFormat(element(tag,cls),f);
 const render=new Function("analysisNode","element","uiElement","formatted","uiFormat","window",cut(src,"  function analysisValue(","  async function runAnalysis(")+";return renderComparison;")(x=>{assert.equal(x,"results");return box;},element,uiElement,formatted,uiFormat,{bridgeAppendDurationPair:(n,before,after)=>meters.push({n,before,after})});
 const rows=()=>box.children.filter(x=>x.tag==="div"&&x.cls==="workflow"),walk=n=>[n,...n.children.flatMap(walk)],sort=()=>walk(box).find(n=>n.id==="comparison-pair-sort");
 return {box,meters,render,rows,sort,names:()=>rows().map(r=>r.children[0].textContent),language(next){lang=next;for(const n of walk(box)){if(formats.has(n))n.textContent=formats.get(n)(tr);else if(plain.has(n))n.textContent=tr(plain.get(n));}},snapshot(){return {rows:rows().map(r=>r.children.map(n=>n.textContent)),headings:box.children.filter(n=>["p","h3"].includes(n.tag)).map(n=>n.textContent),meters:meters.map(x=>[x.before,x.after]),sort:sort()?.value};}};
}
const key="failed-test-delta",caption="Failed observed test records delta (highest first)";
const examples=[[null,100,500],[3,0,1000],[0,1000,500],[-8,null,1200],[3,100,null],[-1,100,500],[10000,300,100],[-10000,10,20],[null,0,0]];
const order=indices=>indices.map(i=>"Fixture / J"+i);
function sameRows(actual,expected){assert.deepEqual(actual.map(x=>x.children[0].textContent),expected.map(x=>x.children[0].textContent));assert.equal(actual.length,expected.length);actual.forEach((x,i)=>assert.ok(x===expected[i],"row reference "+i));}
const reference=(view,pairs,key)=>pairs.map((p,i)=>({i,n:p[key]})).sort((a,b)=>a.n===null?(b.n===null?a.i-b.i:1):b.n===null?-1:a.n===b.n?a.i-b.i:a.n>b.n?-1:1).map(x=>view[x.i]);
test("existing zero/one pair and admitted signed arithmetic/raw remain unchanged",()=>{
 for(const x of [[],[[0,0,0]]]){const result=project(report(x)),f=fixture();f.render(result);assert.equal(f.sort(),undefined);assert.equal(f.rows().length,x.length);}
 assert.deepEqual(project(report(examples)).pairs.map(x=>x.failed),examples.map(x=>x[0]));
});
test("existing sort control adds one local observed failed-record delta mode, original is default",()=>{
 const f=fixture();f.render(project(report(examples)));const s=f.sort();assert.equal(s.value,"original");
 assert.deepEqual(s.children.map(n=>[n.value,n.textContent]),[["original","Original order"],["current-duration","Current observed duration (longest first)"],["duration-increase","Observed duration increase (largest first)"],[key,caption]]);
 assert.deepEqual(f.names(),order(examples.map((_,i)=>i)));
});
test("sort exact signed observed deltas highest first with null last, stable ties and original row restoration",()=>{
 const d=report(examples),raw=JSON.stringify(d),data=project(d),f=fixture();f.render(data);const rows=f.rows(),prior=rows.map(r=>r.children.map(c=>c.textContent)),s=f.sort();
 s.change(key);assert.deepEqual(f.names(),order([6,1,4,2,5,3,7,0,8]));
 sameRows(f.rows(),reference(rows,data.pairs,"failed"));assert.equal(f.meters.length,rows.length);
 s.change("original");sameRows(f.rows(),rows);assert.deepEqual(f.rows().map(r=>r.children.map(c=>c.textContent)),prior);assert.equal(JSON.stringify(d),raw);
});
test("existing duration sorts and unknown-mode restoration remain unchanged after new mode",()=>{
 const d=project(report(examples)),f=fixture();f.render(d);const rows=f.rows(),s=f.sort();
 for(const [mode,k] of [["current-duration","afterDuration"],["duration-increase","duration"],[key,"failed"],["current-duration","afterDuration"]]){s.change(mode);sameRows(f.rows(),reference(rows,d.pairs,k));}
 s.change("unknown-mode");sameRows(f.rows(),rows);s.change("original");sameRows(f.rows(),rows);
});
test("all 200 admitted pairs keep exact original row identity, signed boundaries and stable ties",()=>{
 const values=Array.from({length:200},(_,i)=>[[null,0,-10000,10000,3,-3,0,3][i%8],i%3?i:null,i%4?0:null]);
 const d=project(report(values)),f=fixture();f.render(d);const rows=f.rows();f.sort().change(key);sameRows(f.rows(),reference(rows,d.pairs,"failed"));assert.equal(f.rows().length,200);
 assert.ok(f.rows().slice(0,25).every(r=>r.children[1].textContent.endsWith("10000")));assert.ok(f.rows().slice(-25).every(r=>r.children[1].textContent.endsWith("Not available")));
});
test("RU/EN retranslation changes caption only and preserves current sorting",()=>{
 const f=fixture();f.render(project(report(examples)));const s=f.sort();s.change(key);const names=f.names();f.language("ru");
 assert.equal(s.value,key);assert.equal(s.children.at(-1).textContent,"Изменение числа неуспешных наблюдаемых записей тестов (сначала наибольшее)");assert.deepEqual(f.names(),names);
 f.language("en");assert.equal(s.children.at(-1).textContent,caption);assert.deepEqual(f.names(),names);
});
test("old detached sort cannot act on new report; malformed or mismatched deltas still reject",()=>{
 const f=fixture();f.render(project(report(examples)));const old=f.sort();f.render(project(report([[1,1,2],[-2,3,4]])));const rows=f.rows();old.change(key);sameRows(f.rows(),rows);
 for(const mutate of [d=>{d.scope={...scope,project_id:"foreign"};},d=>d.job_comparison.pairs[0].observed_test_records.delta_failed=1,d=>d.job_comparison.pairs[0].observed_test_records.current.total=0,d=>d.job_comparison.pairs.push(structuredClone(d.job_comparison.pairs[0]))]){
  const d=report([[0,0,1]]);mutate(d);assert.throws(()=>project(d),/Analysis unavailable or invalid/);
 }
});
export {fixture,report,project,examples,reference,key,caption,dict};
