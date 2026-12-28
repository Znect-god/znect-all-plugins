import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("./index.html",import.meta.url),"utf8");
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
assert.equal(scripts.length,2);
const model=new Function(scripts[0]+";return {buildResourceView,buildResourceAttemptsView,buildResourceHistoryView,buildResourceTrendView,RESOURCE_ATTEMPT_FIXTURES,compareResourceAttemptRecords:typeof compareResourceAttemptRecords==='function'?compareResourceAttemptRecords:null,buildResourceAttemptComparisonView:typeof buildResourceAttemptComparisonView==='function'?buildResourceAttemptComparisonView:null};")();
const build=(scenario,a,b,lang="en")=>{assert.ok(model.buildResourceAttemptComparisonView,"missing local attempt comparison");return model.buildResourceAttemptComparisonView(scenario,a,b,lang);};
const cmp=(a,b)=>{assert.ok(model.compareResourceAttemptRecords,"missing exact attempt comparison");return model.compareResourceAttemptRecords(a,b);};
const [first,second,other]=model.RESOURCE_ATTEMPT_FIXTURES.observed;
test("original immutable fixture, existing snapshot, attempt and history remain exact",()=>{
 assert.equal(first.credits,"0.250");assert.equal(second.credits,"0.125");assert.equal(first.duration,"9500");assert.equal(second.duration,"8500");assert.ok(Object.isFrozen(first));
 assert.equal(model.buildResourceView("observed","en").metrics[0].value,"125.250");
 assert.equal(model.buildResourceAttemptsView("observed","en").rows.length,3);
 assert.equal(model.buildResourceHistoryView("earlier","later","en").deltaValue,"+25.125");
 assert.ok(model.buildResourceTrendView("complete","en").timeline.length>0);
});
test("compatible distinct attempts have exact signed observed differences, reversible ordering",()=>{
 let a=build("observed","1","2");assert.equal(a.status,"comparable");assert.equal(a.creditsDelta,"-0.125");assert.equal(a.durationDelta,"-1000");
 assert.equal(a.creditsText,"0.250 → 0.125 credits (example) · Difference: -0.125 credits (example)");
 assert.equal(a.durationText,"9500 → 8500 ms (example) · Difference: -1000 ms (example)");
 const b=build("observed","2","1");assert.equal(b.creditsDelta,"+0.125");assert.equal(b.durationDelta,"+1000");
 assert.match(a.statusText,/same job identity/);assert.match(a.note,/not actual cost or proof of equivalent execution/);
});
test("same observation, distinct job or cross project/pipeline/workflow not comparable, no guessed difference",()=>{
 const a=build("observed","1","1");assert.equal(a.reason,"same-attempt");assert.equal(a.creditsDelta,null);assert.equal(a.durationDelta,null);
 const b=build("observed","1","3");assert.equal(b.reason,"job-mismatch");assert.equal(b.creditsDelta,null);assert.equal(b.durationDelta,null);
 for(const field of ["project","pipeline","workflow","job"])assert.equal(cmp(first,{...second,[field]:"different"}).reason,"job-mismatch");
 assert.equal(cmp(first,{...second,project:""}).reason,"job-mismatch");assert.equal(cmp(first,{...second,attempt:""}).reason,"job-mismatch");
});
test("each metric independently known/unknown, zero exact and no false equivalence",()=>{
 for(const unknown of [null,"",undefined,"bad","-1","1.1234"]){
  const a=cmp(first,{...second,credits:unknown});assert.equal(a.status,"comparable");assert.equal(a.creditsDelta,null);assert.equal(a.durationDelta,"-1000");
 }
 for(const unknown of [null,"",undefined,"bad","-1","1.2","1\n","1\r\n"]){
  const a=cmp(first,{...second,duration:unknown});assert.equal(a.status,"comparable");assert.equal(a.durationDelta,null);assert.equal(a.creditsDelta,"-0.125");
 }
 const zero=cmp({...first,credits:"0",duration:"0"},{...second,credits:"0.000",duration:"0"});assert.equal(zero.creditsDelta,"0.000");assert.equal(zero.durationDelta,"0");
 assert.equal(cmp(first,{...second,credits:"0",duration:"0"}).creditsDelta,"-0.250");
 assert.equal(cmp(first,{...second,credits:"0",duration:"0"}).durationDelta,"-9500");
});
test("unavailable scenarios and invalid selection never borrow attempt IDs from elsewhere",()=>{
 for(const id of ["unavailable","stale-snapshot","supplied-estimate","unknown"]){const v=build(id,"1","2");assert.equal(v.choices.length,0);assert.equal(v.status,"not-comparable");assert.equal(v.creditsDelta,null);}
 const z=build("zero-observed","1","2");assert.equal(z.choices.length,1);assert.equal(z.reason,"selection-required");assert.equal(z.creditsDelta,null);
 for(const a of ["","0","3x","__proto__",1])assert.equal(build("observed",a,"2").reason,"selection-required");
});
test("immutable options identify existing full job scope and language does not change chosen values",()=>{
 const en=build("observed","1","2","en"),ru=build("observed","1","2","ru");
 assert.deepEqual(en.choices.map(x=>x.id),["1","2","3"]);assert.deepEqual(ru.choices.map(x=>x.id),["1","2","3"]);
 assert.match(en.choices[0].label,/Project: demo-project · Pipeline: demo-pipeline-01 · Workflow: verify · Job: unit-tests · Attempt: 1/);
 assert.match(ru.choices[1].label,/Проект: demo-project.*Попытка: 2/);
 assert.equal(ru.baselineId,"1");assert.equal(ru.currentId,"2");assert.equal(ru.creditsDelta,en.creditsDelta);assert.equal(ru.durationDelta,en.durationDelta);
 assert.ok(Object.isFrozen(en)&&Object.isFrozen(en.choices)&&Object.isFrozen(en.choices[0]));assert.equal(ru.creditsText,"0.250 → 0.125 кредитов (пример) · Разница: -0.125 кредитов (пример)");
});
function fixture(){
 function node(){return {textContent:"",value:"",open:false,hidden:false,disabled:false,children:[],dataset:{},attributes:{},events:{},options:[],
  replaceChildren(...v){this.children=v;},append(...v){this.children.push(...v);},appendChild(v){this.children.push(v);return v;},setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;}};}
 const keys=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])),nodes=new Map([...keys].map(id=>[id,node()]));
 const get=id=>{let n=nodes.get(id);assert.ok(n,id);return n;};
 for(const id of ["resource-scenario","resource-language","resource-history-baseline","resource-history-current","resource-trend-series"]){const match=html.match(new RegExp('<select id="'+id+'">([\\s\\S]*?)<\\/select>'));assert.ok(match,id);get(id).options=[...match[1].matchAll(/<option value="([^"]+)"/g)].map(m=>({value:m[1],textContent:""}));}
 for(const [id,value] of [["resource-scenario","observed"],["resource-language","en"],["resource-history-baseline","earlier"],["resource-history-current","later"],["resource-trend-series","complete"]])get(id).value=value;
 const document={documentElement:{lang:"en"},title:"",getElementById:get,createElement:()=>node()};
 new Function("document",scripts.join("\n"))(document);return {get,document};
}
test("actual local controls preserve separate snapshot/attempt/history/trend views on selection",()=>{
 const {get}=fixture(),a=get("resource-attempt-baseline"),b=get("resource-attempt-current"),result=get("resource-attempt-compare-result"),credits=get("resource-attempt-compare-credits"),duration=get("resource-attempt-compare-duration");
 assert.equal(a.value,"");assert.equal(b.value,"");assert.equal(result.dataset.kind,"not-comparable");
 const cards=get("resource-attempt-list").children.slice(),metrics=get("resource-metrics").children.slice(),history=get("resource-history-pairs").children.slice(),trend=get("resource-trend-list").children.slice();
 a.value="1";a.events.change();b.value="2";b.events.change();assert.equal(result.dataset.kind,"comparable");assert.match(credits.textContent,/-0.125/);assert.match(duration.textContent,/-1000/);
 assert.deepEqual(get("resource-metrics").children,metrics);assert.deepEqual(get("resource-attempt-list").children,cards);assert.deepEqual(get("resource-history-pairs").children,history);assert.deepEqual(get("resource-trend-list").children,trend);
});
test("locale keeps selected attempts and disclosure, scenario change resets and removes previous differences",()=>{
 const {get}=fixture(),a=get("resource-attempt-baseline"),b=get("resource-attempt-current");get("resource-attempts").open=true;
 a.value="1";a.events.change();b.value="2";b.events.change();
 get("resource-language").value="ru";get("resource-language").events.change();
 assert.equal(a.value,"1");assert.equal(b.value,"2");assert.equal(get("resource-attempts").open,true);assert.match(get("resource-attempt-compare-credits").textContent,/Разница: -0.125/);
 get("resource-scenario").value="zero-observed";get("resource-scenario").events.change();
 assert.equal(a.value,"");assert.equal(b.value,"");assert.equal(a.disabled,true);assert.equal(b.disabled,true);assert.equal(get("resource-attempt-compare-values").hidden,true);assert.equal(get("resource-attempt-compare-credits").textContent,"");
 get("resource-scenario").value="observed";get("resource-scenario").events.change();assert.equal(a.value,"");assert.equal(b.value,"");assert.equal(a.disabled,false);assert.equal(get("resource-attempts").open,true);
});
test("only two new named native local selects and no added data entry/transport",()=>{
 for(const id of ["resource-attempt-baseline","resource-attempt-current"])assert.match(html,new RegExp('<select id="'+id+'">'));
 assert.equal((html.match(/<select\b/g)||[]).length,7);assert.match(html,/<p id="resource-attempt-compare-result"[^>]*role="status"[^>]*aria-live="polite"/);
 assert.doesNotMatch(html,/<(?:input|form|button)\b|fetch\s*\(|XMLHttpRequest|new\s+WebSocket|EventSource|sendBeacon|navigator\.|localStorage|sessionStorage|\.innerHTML\s*=/i);
});
