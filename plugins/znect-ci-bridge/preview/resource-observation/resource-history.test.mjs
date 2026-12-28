import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=()=>readFileSync(new URL("./index.html",import.meta.url),"utf8");
const ids=["earlier","later","zero","same-amount","unknown","partial","stale","other-source","other-scope","other-unit","short-window","overlap-window"];
function model(){
 const html=read(),open='<script id="resource-preview-model">',start=html.indexOf(open),end=html.indexOf('</script>',start);
 assert.ok(start>=0&&end>start);
 const result=new Function(html.slice(start+open.length,end)+';return typeof buildResourceHistoryView==="function"?{buildResourceHistoryView,compareResourceHistoryFixtures,parseResourceHistoryAmount,formatResourceHistoryDelta,RESOURCE_HISTORY_IDS,RESOURCE_HISTORY_FIXTURES}:null;')();
 assert.ok(result,"historical comparison model missing");return result;
}
test("fixed fictional history examples are separate, immutable, and selectable only by known IDs",()=>{
 const m=model();assert.deepEqual(m.RESOURCE_HISTORY_IDS,ids);
 assert.ok(Object.isFrozen(m.RESOURCE_HISTORY_IDS)&&Object.isFrozen(m.RESOURCE_HISTORY_FIXTURES));
 for(const id of ids)assert.ok(Object.isFrozen(m.RESOURCE_HISTORY_FIXTURES[id]));
 const good=m.buildResourceHistoryView("earlier","later","en"),again=m.buildResourceHistoryView("earlier","later","en");
 assert.deepEqual(good,again);assert.notEqual(good,again);assert.notEqual(good.baseline,again.baseline);
 assert.ok(Object.isFrozen(good)&&Object.isFrozen(good.baseline)&&Object.isFrozen(good.choices));
 for(const bad of ["external","constructor","__proto__",null,{}]){
  const v=m.buildResourceHistoryView(bad,"later","en");assert.equal(v.status,"not-comparable");assert.equal(v.reason,"unknown-selection");
  assert.equal(v.deltaValue,null);assert.equal(v.baseline,null);
 }
});
test("exact signed decimal differences for chronological compatible fictional periods, zero remains known",()=>{
 const {buildResourceHistoryView:b}=model();
 for(const [base,current,want] of [["earlier","later","+25.125"],["later","zero","-125.250"],["earlier","zero","-100.125"],["earlier","same-amount","0.000"],["zero","same-amount","+100.125"]]){
  const r=b(base,current,"en");assert.equal(r.status,"comparable");assert.equal(r.reason,null);
  assert.equal(r.deltaValue,want);assert.ok(r.resultText.includes(want+" credits (example)"));
  assert.equal(r.baseline.consumedKnown,true);assert.equal(r.current.consumedKnown,true);
  assert.ok(r.baseline.scopeText&&r.baseline.sourceText&&r.baseline.windowText&&r.baseline.asOfText);
  assert.ok(!("remaining" in r)&&!("cost" in r)&&!("percentage" in r));
 }
 const zero=b("later","zero","en");assert.equal(zero.current.consumedValue,"0");assert.equal(zero.current.consumedText,"0 credits (example)");
});
test("incomparable windows report exact reason; no calculation or fabricated zero",()=>{
 const {buildResourceHistoryView:b}=model();
 for(const [base,current,reason] of [
  ["earlier","earlier","same-observation"],["earlier","unknown","unknown-consumption"],["earlier","partial","incomplete-window"],["earlier","stale","stale-observation"],
  ["earlier","other-source","source-mismatch"],["earlier","other-scope","scope-mismatch"],["earlier","other-unit","unit-mismatch"],
  ["earlier","short-window","unequal-window"],["earlier","overlap-window","window-overlap-or-order"],["later","earlier","window-overlap-or-order"]
 ]){
  const v=b(base,current,"en");assert.equal(v.status,"not-comparable",reason);assert.equal(v.reason,reason);
  assert.equal(v.deltaValue,null);assert.ok(v.resultText&&v.reasonText,reason);assert.ok(v.resultText.includes(v.reasonText));
 }
 const unknown=b("earlier","unknown","en");assert.equal(unknown.current.consumedKnown,false);assert.equal(unknown.current.consumedText,"Unknown");
});
test("a future malformed fictional fixture cannot compare absent scope, units, observation time or invalid amounts",()=>{
 const m=model(),a=m.RESOURCE_HISTORY_FIXTURES.earlier,b=m.RESOURCE_HISTORY_FIXTURES.later;
 for(const [left,right,why] of [
  [{...a,scope:null},{...b,scope:null},"scope-mismatch"],
  [{...a,unit:"mystery"},{...b,unit:"mystery"},"unit-mismatch"],
  [a,{...b,asOf:null},"stale-observation"],
  [a,{...b,asOf:"2026-12-09T00:00:00Z"},"incomplete-window"],
  [a,{...b,start:"invalid"},"unequal-window"],
  [a,{...b,consumed:"not-a-number"},"unknown-consumption"]
 ]){
  const x=m.compareResourceHistoryFixtures(left,right);
  assert.equal(x.status,"not-comparable",why);assert.equal(x.reason,why);assert.equal(x.deltaValue,null);
 }
});
test("amount parser and integer-scaled decimal difference are exact and bounded",()=>{
 const {parseResourceHistoryAmount:p,formatResourceHistoryDelta:f}=model();
 for(const [input,want] of [["0",0],["0.001",1],["0.125",125],["12.3",12300],["1.002",1002],["999999999.999",999999999999]])assert.equal(p(input),want,input);
 for(const bad of [null,undefined,0,{}, "", "-1","+1","1e3","Infinity","NaN","1.2345","1000000000","00.1","1."," .1","1 "])assert.equal(p(bad),null,String(bad));
 for(const [n,want] of [[0,"0.000"],[1,"+0.001"],[-1,"-0.001"],[25125,"+25.125"],[-125250,"-125.250"],[999999999999,"+999999999.999"],[-999999999999,"-999999999.999"]])assert.equal(f(n),want);
 let checked=0;
 for(let i=0;i<1000;i++){
  const a=(i*7919)%1000000,b=(i*11939+37)%1000000;
  const text=n=>String(Math.floor(n/1000))+"."+String(n%1000).padStart(3,"0");
  const x=BigInt(a)-BigInt(b),sign=x>0n?"+":x<0n?"-":"",mag=x<0n?-x:x;
  const expected=sign+(mag/1000n).toString()+"."+(mag%1000n).toString().padStart(3,"0");
  assert.equal(f(p(text(a))-p(text(b))),expected);checked++;
 }
 assert.equal(checked,1000);
});
test("all fixed pair combinations preserve scope/source/window identity, with independent comparable oracle",()=>{
 const m=model(),f=m.RESOURCE_HISTORY_FIXTURES;let count=0,comparable=0;
 for(const a of ids)for(const b of ids)for(const l of ["en","ru"]){
  const v=m.buildResourceHistoryView(a,b,l),x=f[a],y=f[b];
  const duration=z=>Date.parse(z.end)-Date.parse(z.start);
  const allowed=a!==b&&x.scope===y.scope&&x.unit===y.unit&&x.source===y.source&&x.source==="provider-usage-example"&&x.freshness==="recorded-example"&&y.freshness==="recorded-example"&&x.coverage==="complete-example"&&y.coverage==="complete-example"&&duration(x)===duration(y)&&Date.parse(x.end)<=Date.parse(y.start)&&x.consumed!==null&&y.consumed!==null;
  assert.equal(v.status,allowed?"comparable":"not-comparable",a+"/"+b);
  assert.equal(v.baseline.id,a);assert.equal(v.current.id,b);assert.equal(v.locale,l);
  assert.equal(v.deltaValue!==null,allowed);assert.equal(v.baseline.consumedValue,x.consumed);assert.equal(v.current.consumedValue,y.consumed);
  assert.ok(l==="en"?v.disclaimer.includes("Fictional"):v.disclaimer.toLowerCase().includes("вымышленные"));count++;if(allowed)comparable++;
 }
 assert.equal(count,288);assert.ok(comparable>0&&comparable<count);
});
test("historical comparison retains its two fixed selects, trend separate, no external data paths",()=>{
 const html=read();
 assert.match(html,/<details id="resource-history" class="card">/);assert.doesNotMatch(html,/<details[^>]*id="resource-history"[^>]*\bopen\b/);
 for(const name of ["baseline","current"]){
  assert.match(html,new RegExp('<label[^>]*for="resource-history-'+name+'"'));
  const match=html.match(new RegExp('<select id="resource-history-'+name+'">([\\s\\S]*?)<\\/select>'));
  assert.ok(match);const actual=[...match[1].matchAll(/<option value="([^"]+)"/g)].map(x=>x[1]);assert.deepEqual(actual,ids);
 }
 assert.equal((html.match(/<select\b/g)||[]).length,7);assert.match(html,/<select id="resource-attempt-baseline">/);assert.match(html,/<select id="resource-attempt-current">/);
 assert.match(html,/<select id="resource-trend-series">/);
 assert.match(html,/id="resource-history-result"[^>]*role="status"[^>]*aria-live="polite"/);
 assert.doesNotMatch(html,/<(?:script|link|img|iframe)\b[^>]*(?:src|href)\s*=/i);
 assert.doesNotMatch(html,/https?:\/\/|fetch\s*\(|XMLHttpRequest|new\s+WebSocket|EventSource|sendBeacon|navigator\.|localStorage|sessionStorage|\.innerHTML\s*=|<(?:input|form|button)\b/i);
 assert.equal([...html.matchAll(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/g)].length,2);
});
test("actual local handlers change comparison only; previous snapshot and disclosure state preserved",()=>{
 const html=read(),scripts=Array.from(html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g),m=>m[1]);assert.equal(scripts.length,2);
 function node(){return {textContent:"",value:"",open:false,children:[],dataset:{},attributes:{},events:{},options:[],
 replaceChildren(...v){this.children=v;},append(...v){this.children.push(...v);},appendChild(v){this.children.push(v);return v;},setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;}};}
 const keys=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])),nodes=new Map([...keys].map(id=>[id,node()]));
 const get=id=>{const n=nodes.get(id);assert.ok(n,id);return n;};
 for(const selectId of ["resource-scenario","resource-language","resource-history-baseline","resource-history-current"]){
  const match=html.match(new RegExp('<select id="'+selectId+'">([\\s\\S]*?)<\\/select>'));assert.ok(match,selectId);
  const select=get(selectId),options=[...match[1].matchAll(/<option value="([^"]+)"([^>]*)>([^<]*)<\/option>/g)].map(m=>({value:m[1],textContent:m[3],selected:/\bselected\b/.test(m[2])}));
  select.options=options;select.value=(options.find(x=>x.selected)??options[0]).value;
 }
 const document={documentElement:{lang:"en"},title:"",getElementById:get,createElement:()=>node()};
 new Function("document",scripts.join("\n"))(document);
 const base=get("resource-history-baseline"),current=get("resource-history-current"),result=get("resource-history-result"),history=get("resource-history");
 const before=JSON.stringify(get("resource-metrics").children),attempts=JSON.stringify(get("resource-attempt-list").children);
 assert.ok(result.textContent.includes("+25.125"));assert.equal(history.open,false);
 history.open=true;base.value="later";current.value="zero";base.events.change();assert.ok(result.textContent.includes("-125.250"));
 assert.equal(JSON.stringify(get("resource-metrics").children),before);assert.equal(JSON.stringify(get("resource-attempt-list").children),attempts);
 current.value="unknown";current.events.change();assert.equal(result.dataset.kind,"not-comparable");assert.ok(!result.textContent.includes("-125.250"));
 get("resource-language").value="ru";get("resource-language").events.change();
 assert.equal(base.value,"later");assert.equal(current.value,"unknown");assert.equal(history.open,true);assert.equal(document.documentElement.lang,"ru");
 assert.ok(result.textContent.includes("Неизвестно")||result.textContent.includes("неизвест"));
});

