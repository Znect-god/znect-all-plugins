import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=()=>readFileSync(new URL("./index.html",import.meta.url),"utf8");
const ids=["complete","gap","partial","stale","conflict","mixed"];
function model(){
 const html=read(),tag='<script id="resource-preview-model">',a=html.indexOf(tag),b=html.indexOf('</script>',a);assert.ok(a>=0&&b>a);
 const m=new Function(html.slice(a+tag.length,b)+';return typeof buildResourceTrendView==="function"?{buildResourceTrendView,RESOURCE_TREND_SERIES_IDS,RESOURCE_TREND_SERIES,RESOURCE_HISTORY_FIXTURES}:null;')();
 assert.ok(m,"local usage trend model missing");return m;
}
const windows=v=>v.timeline.filter(x=>x.kind==="window"),gaps=v=>v.timeline.filter(x=>x.kind==="gap");
const w=(v,id)=>windows(v).find(x=>x.id===id);
test("trend series reuse only fixed historical records; no arbitrary selection, mutable or fabricated rows",()=>{
 const m=model();assert.deepEqual(m.RESOURCE_TREND_SERIES_IDS,ids);
 assert.ok(Object.isFrozen(m.RESOURCE_TREND_SERIES_IDS)&&Object.isFrozen(m.RESOURCE_TREND_SERIES));
 for(const id of ids){assert.ok(Object.isFrozen(m.RESOURCE_TREND_SERIES[id]));for(const item of m.RESOURCE_TREND_SERIES[id])assert.ok(Object.hasOwn(m.RESOURCE_HISTORY_FIXTURES,item));}
 for(const bad of ["external","constructor","__proto__",null,{}]){
  const v=m.buildResourceTrendView(bad,"en");assert.equal(v.status,"unknown-series");assert.deepEqual(v.timeline,[]);assert.equal(v.scaleMilli,null);
 }
 const a=m.buildResourceTrendView("complete","en"),b=m.buildResourceTrendView("complete","en");assert.deepEqual(a,b);assert.notEqual(a,b);assert.notEqual(a.timeline,b.timeline);assert.ok(Object.isFrozen(a)&&Object.isFrozen(a.timeline));for(const r of a.timeline)assert.ok(Object.isFrozen(r));
});
test("complete sequence shows four distinct known intervals, exact observed values and relative-only meters including real example zero",()=>{
 const {buildResourceTrendView:b}=model(),v=b("complete","en");
 assert.equal(v.status,"complete-example");assert.equal(v.scaleMilli,125250);assert.match(v.scaleText,/125\.250 credits \(example\)/);
 assert.deepEqual(windows(v).map(x=>x.id),["earlier","later","zero","same-amount"]);assert.equal(gaps(v).length,0);
 assert.deepEqual(windows(v).map(x=>x.consumedValue),["100.125","125.250","0","100.125"]);
 assert.deepEqual(windows(v).map(x=>x.meterValue),[100125,125250,0,100125]);assert.ok(windows(v).every(x=>x.state==="observed"&&x.chartable));
 assert.equal(w(v,"zero").consumedKnown,true);assert.equal(w(v,"zero").consumedText,"0 credits (example)");
 for(const key of ["total","sum","balance","remaining","rate","percent","cost"])assert.ok(!(key in v));
});
test("missing interval and unknown amount are explicit gaps, neither fabricated zero nor interpolated values",()=>{
 const {buildResourceTrendView:b}=model(),v=b("gap","en");
 assert.equal(v.status,"partial-example");assert.equal(v.scaleMilli,125250);
 assert.deepEqual(v.timeline.map(x=>x.kind),["window","window","gap","window"]);assert.equal(gaps(v).length,1);
 assert.equal(gaps(v)[0].start,"2026-12-15T00:00:00.000Z");assert.equal(gaps(v)[0].end,"2026-12-22T00:00:00.000Z");
 assert.ok(!("meterValue" in gaps(v)[0]));assert.equal(w(v,"unknown").consumedText,"Unknown");
 assert.equal(w(v,"unknown").consumedKnown,false);assert.equal(w(v,"unknown").chartable,false);assert.equal(w(v,"unknown").meterValue,null);assert.equal(w(v,"unknown").state,"unknown-amount");
 assert.deepEqual(windows(v).filter(x=>x.chartable).map(x=>x.id),["earlier","later"]);
});
test("partial or stale observation retains its supplied value but is not charted as a comparable complete period",()=>{
 const {buildResourceTrendView:b}=model();
 for(const [series,state] of [["partial","partial-window"],["stale","stale-observation"]]){
  const v=b(series,"en"),x=w(v,series);assert.equal(v.status,"partial-example");
  assert.equal(x.state,state);assert.equal(x.consumedValue,"42.000");assert.equal(x.consumedKnown,true);
  assert.equal(x.chartable,false);assert.equal(x.meterValue,null);assert.equal(v.scaleMilli,125250);
  assert.ok(x.coverageText&&x.freshnessText&&x.asOfText);
 }
});
test("overlap or conflicting records are both visible but excluded; no arbitrary winner",()=>{
 const {buildResourceTrendView:b}=model(),v=b("conflict","en");
 assert.equal(v.status,"partial-example");assert.equal(windows(v).length,5);
 for(const id of ["same-amount","unknown"]){const x=w(v,id);assert.equal(x.state,"overlap-conflict");assert.equal(x.chartable,false);assert.equal(x.meterValue,null);}
 assert.equal(w(v,"same-amount").consumedValue,"100.125");assert.equal(w(v,"unknown").consumedValue,null);
 assert.deepEqual(windows(v).filter(x=>x.chartable).map(x=>x.id),["earlier","later","zero"]);
});
test("different scope/unit/source/duration cannot use one relative scale; row source values remain visible",()=>{
 const {buildResourceTrendView:b}=model(),v=b("mixed","en");
 assert.equal(v.status,"incomparable-series");assert.equal(v.scaleMilli,null);
 assert.ok(windows(v).every(x=>!x.chartable&&x.meterValue===null&&x.state==="incompatible-context"));
 assert.equal(w(v,"other-scope").scopeText,"demo-org / other-project / demo-circleci");
 assert.equal(w(v,"other-unit").unitText,"CPU minutes (example)");
 assert.equal(w(v,"other-source").sourceText,"Owner snapshot (fictional example)");
 assert.equal(gaps(v).length,0);
});
test("independent all-series bilingual oracle; exact known bars and no rejected row meters",()=>{
 const m=model();let cases=0,rows=0,meters=0;
 const eligible={complete:["earlier","later","zero","same-amount"],gap:["earlier","later"],partial:["earlier","later","zero"],stale:["earlier","later","zero"],conflict:["earlier","later","zero"],mixed:[]};
 const amount=s=>{const [a,b=""]=s.split(".");return Number(BigInt(a)*1000n+BigInt(b.padEnd(3,"0")));};
 for(const id of ids)for(const locale of ["en","ru"]){
  const v=m.buildResourceTrendView(id,locale),actual=windows(v).filter(x=>x.chartable);
  assert.deepEqual(actual.map(x=>x.id),eligible[id]);assert.equal(v.locale,locale);
  assert.ok(locale==="ru"?v.disclaimer.toLowerCase().includes("вымышлен"):v.disclaimer.includes("Fictional"));
  for(const x of windows(v)){const f=m.RESOURCE_HISTORY_FIXTURES[x.id];assert.equal(x.consumedValue,f.consumed);assert.equal(x.scopeText,f.scope);assert.equal(x.meterValue,x.chartable?amount(f.consumed):null);rows++;}
  if(actual.length)assert.equal(v.scaleMilli,Math.max(1,...actual.map(x=>x.meterValue)));else assert.equal(v.scaleMilli,null);
  meters+=actual.length;cases++;
 }
 assert.equal(cases,12);assert.equal(rows,50);assert.equal(meters,30);
});
test("local trend is closed native details, one additional fixed selector, no network/inputs/actions",()=>{
 const html=read();assert.match(html,/<details id="resource-trend" class="card">/);assert.doesNotMatch(html,/<details[^>]*id="resource-trend"[^>]*\bopen\b/);
 assert.match(html,/<label[^>]*for="resource-trend-series"/);
 const match=html.match(/<select id="resource-trend-series">([\s\S]*?)<\/select>/);assert.ok(match);
 assert.deepEqual([...match[1].matchAll(/<option value="([^"]+)"/g)].map(x=>x[1]),ids);assert.equal((html.match(/<select\b/g)||[]).length,7);assert.match(html,/<select id="resource-attempt-baseline">/);assert.match(html,/<select id="resource-attempt-current">/);
 assert.match(html,/id="resource-trend-status"[^>]*role="status"[^>]*aria-live="polite"/);
 assert.doesNotMatch(html,/<(?:script|link|img|iframe)\b[^>]*(?:src|href)\s*=|https?:\/\/|fetch\s*\(|XMLHttpRequest|new\s+WebSocket|EventSource|sendBeacon|navigator\.|localStorage|sessionStorage|\.innerHTML\s*=|<(?:input|form|button)\b/i);
 assert.equal([...html.matchAll(/<script(?:\s[^>]*)?>[\s\S]*?<\/script>/g)].length,2);
});
test("actual local selector renders only known native meters with exact adjacent text; previous UI independent",()=>{
 const html=read(),scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]);assert.equal(scripts.length,2);
 function node(tag=""){return {tag,textContent:"",value:"",open:false,children:[],dataset:{},attributes:{},events:{},options:[],
 replaceChildren(...v){this.children=v;},append(...v){this.children.push(...v);},appendChild(v){this.children.push(v);return v;},setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;}};}
 const keys=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])),nodes=new Map([...keys].map(id=>[id,node()]));
 const get=id=>{const n=nodes.get(id);assert.ok(n,id);return n;};
 for(const id of ["resource-scenario","resource-language","resource-history-baseline","resource-history-current","resource-trend-series"]){
  const match=html.match(new RegExp('<select id="'+id+'">([\\s\\S]*?)<\\/select>'));assert.ok(match,id);
  const select=get(id);select.options=[...match[1].matchAll(/<option value="([^"]+)"([^>]*)>([^<]*)<\/option>/g)].map(m=>({value:m[1],textContent:m[3],selected:/\bselected\b/.test(m[2])}));
  select.value=(select.options.find(x=>x.selected)??select.options[0]).value;
 }
 const document={documentElement:{lang:"en"},title:"",getElementById:get,createElement:tag=>node(tag)};
 new Function("document",scripts.join("\n"))(document);
 const flatten=n=>[n,...n.children.flatMap(flatten)],list=get("resource-trend-list"),select=get("resource-trend-series");
 const meters=()=>flatten(list).filter(x=>x.tag==="meter");
 assert.deepEqual(meters().map(x=>x.value),[100125,125250,0,100125]);assert.ok(meters().every(n=>n.max===125250&&n.attributes["aria-hidden"]==="true"));
 const initial=[JSON.stringify(get("resource-metrics").children),JSON.stringify(get("resource-attempt-list").children),get("resource-history-result").textContent];
 get("resource-trend").open=true;select.value="gap";select.events.change();
 assert.deepEqual(meters().map(x=>x.value),[100125,125250]);assert.ok(flatten(list).some(n=>n.textContent.includes("Unknown")));
 assert.deepEqual([JSON.stringify(get("resource-metrics").children),JSON.stringify(get("resource-attempt-list").children),get("resource-history-result").textContent],initial);
 select.value="mixed";select.events.change();assert.equal(meters().length,0);assert.equal(get("resource-trend-status").dataset.kind,"incomparable-series");
 get("resource-language").value="ru";get("resource-language").events.change();
 assert.equal(select.value,"mixed");assert.equal(get("resource-trend").open,true);assert.equal(meters().length,0);assert.equal(document.documentElement.lang,"ru");
});

