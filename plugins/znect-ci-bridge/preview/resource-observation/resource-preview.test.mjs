import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=()=>readFileSync(new URL('./index.html',import.meta.url),'utf8');
function model(){
 const html=read(),open='<script id="resource-preview-model">',start=html.indexOf(open),end=html.indexOf('</script>',start);
 assert.ok(start>=0&&end>start);
 return new Function(html.slice(start+open.length,end)+';return {buildResourceView,RESOURCE_SCENARIO_IDS};')();
}
const expectedIds=['unavailable','observed','zero-observed','stale-snapshot','supplied-estimate'];
const row=(v,id)=>v.metrics.find(x=>x.id===id);
test('fixed scenario-only local preview, unknown inputs fall back to unavailable',()=>{
 const {buildResourceView,RESOURCE_SCENARIO_IDS}=model();
 assert.deepEqual(RESOURCE_SCENARIO_IDS,expectedIds);
 assert.equal(buildResourceView('unknown-external-scenario','en').id,'unavailable');
 assert.equal(buildResourceView('constructor','en').id,'unavailable');
 assert.equal(buildResourceView({},'en').id,'unavailable');
 assert.equal(buildResourceView('observed','unknown-locale').locale,'en');
 assert.ok(Object.isFrozen(RESOURCE_SCENARIO_IDS));
});
test('missing information remains unknown, no fabricated zero or balance',()=>{
 const {buildResourceView}=model(),v=buildResourceView('unavailable','en');
 assert.equal(v.asOfText,'Unknown');
 assert.equal(v.periodText,'Unknown');
 assert.equal(v.freshnessKind,'unknown');
 assert.equal(v.balanceKind,'unknown');
 for(const id of ['consumed','included','remaining']){
  assert.equal(row(v,id).value,null);assert.equal(row(v,id).known,false);assert.equal(row(v,id).display,'Unknown');
 }
});
test('observed usage and explicit zero never imply remaining balance',()=>{
 const {buildResourceView}=model(),a=buildResourceView('observed','en'),z=buildResourceView('zero-observed','en');
 assert.equal(a.sourceKind,'provider-usage-example');assert.equal(a.freshnessKind,'fresh-example');
 assert.equal(row(a,'consumed').value,'125.250');assert.equal(row(a,'consumed').display,'125.250 credits (example)');
 assert.equal(row(a,'remaining').value,null);assert.equal(a.balanceKind,'unknown');
 assert.equal(row(z,'consumed').value,'0');assert.equal(row(z,'consumed').known,true);
 assert.equal(row(z,'included').value,'200');assert.equal(row(z,'remaining').value,null);
 assert.match(row(z,'remaining').qualifier,/not calculated/);
});
test('stale example snapshot and supplied estimate remain explicitly non-live and separate',()=>{
 const {buildResourceView}=model(),s=buildResourceView('stale-snapshot','en'),e=buildResourceView('supplied-estimate','en');
 assert.equal(s.freshnessKind,'stale-example');assert.equal(s.balanceKind,'snapshot-example');
 assert.equal(row(s,'remaining').value,'15');assert.match(row(s,'remaining').qualifier,/stale example/i);
 assert.equal(e.sourceKind,'estimate-example');assert.equal(e.freshnessKind,'unknown');
 assert.equal(e.balanceKind,'estimate-example');assert.equal(row(e,'consumed').value,'75.125');assert.equal(row(e,'included').value,'100');
 assert.equal(row(e,'remaining').value,'18.5');assert.match(row(e,'remaining').qualifier,/supplied example estimate/i);
 assert.notEqual(Number(row(e,'remaining').value),Number(row(e,'included').value)-Number(row(e,'consumed').value));
 assert.match(e.disclaimer,/not real CircleCI data/i);assert.match(s.disclaimer,/not real CircleCI data/i);
});
test('10 bilingual views, independent immutable fields and exact values',()=>{
 const {buildResourceView}=model();let count=0;
 for(const id of expectedIds)for(const locale of ['en','ru']){
  const a=buildResourceView(id,locale),b=buildResourceView(id,locale);
  assert.deepEqual(a,b);assert.notEqual(a,b);assert.notEqual(a.metrics,b.metrics);assert.ok(Object.isFrozen(a)&&Object.isFrozen(a.metrics));
  for(const field of a.metrics){assert.ok(Object.isFrozen(field));assert.equal(field.known,field.value!==null);assert.ok(field.display&&field.label&&field.qualifier);}
  assert.throws(()=>a.metrics[0].display='mutated',TypeError);
  assert.deepEqual(buildResourceView(id,locale),b);
  assert.equal(a.locale,locale);assert.equal(a.id,id);assert.ok(a.sourceText&&a.freshnessText&&a.asOfText&&a.periodText);
  assert.ok(locale==='ru'?a.disclaimer.includes('не реальные данные CircleCI'):a.disclaimer.includes('not real CircleCI data'));count++;
 }
 assert.equal(count,10);
 const ru=buildResourceView('zero-observed','ru');assert.equal(row(ru,'consumed').display,'0 кредитов (пример)');assert.equal(row(ru,'remaining').display,'Неизвестно');
});
test('static preview is self-contained with no external assets, data input or network APIs',()=>{
 const html=read();
 assert.doesNotMatch(html,/<(?:script|link|img|iframe)\b[^>]*(?:src|href)\s*=/i);
 assert.doesNotMatch(html,/https?:\/\/|fetch\s*\(|XMLHttpRequest|new\s+WebSocket|EventSource|sendBeacon|navigator\.|localStorage|sessionStorage|\.innerHTML\s*=/i);
 assert.doesNotMatch(html,/<(?:input|form|button)\b/i);
 assert.equal((html.match(/<select\b/g)||[]).length,7);assert.match(html,/<select id="resource-attempt-baseline">/);assert.match(html,/<select id="resource-attempt-current">/);
 assert.match(html,/<select id="resource-trend-series">/);
 assert.match(html,/<select id="resource-history-baseline">/);
 assert.match(html,/<select id="resource-history-current">/);
 assert.match(html,/id="resource-disclaimer"/);
});
test('static accessible selectors, source/freshness details and responsive layout',()=>{
 const html=read();
 assert.match(html,/<label[^>]*for="resource-scenario"/);
 assert.match(html,/<select id="resource-scenario"/);
 assert.match(html,/<label[^>]*for="resource-language"/);
 assert.match(html,/<select id="resource-language"/);
 assert.match(html,/id="resource-status"[^>]*role="status"[^>]*aria-live="polite"/);
 for(const id of ['resource-source','resource-freshness','resource-as-of','resource-period','resource-metrics','resource-balance'])assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(html,/@media\s*\(max-width:\s*560px\)/);
 assert.match(html,/:focus-visible/);
});

test('inert DOM fixture exercises actual selectors, complete localized labels and replacement without network',()=>{
 const html=read(),scripts=Array.from(html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g),m=>m[1]);
 assert.equal(scripts.length,2);
 function node(){return {textContent:'',value:'',children:[],dataset:{},attributes:{},events:{},options:[],
   replaceChildren(...v){this.children=v;},append(...v){this.children.push(...v);},appendChild(v){this.children.push(v);return v;},
   setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;}};}
 const ids=new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>m[1]));
 const nodes=new Map(Array.from(ids,id=>[id,node()]));
 const scenario=nodes.get('resource-scenario'),language=nodes.get('resource-language');
 scenario.value='unavailable';scenario.options=expectedIds.map(id=>({value:id,textContent:''}));
 language.value='en';
 const doc={documentElement:{lang:'en'},title:'',getElementById:id=>{assert.ok(nodes.has(id),'missing actual markup '+id);return nodes.get(id);},createElement:()=>node()};
 new Function('document',scripts.join('\n'))(doc);
 assert.equal(doc.title,'Resource observation · local preview · CI Bridge 3.0');
 assert.equal(nodes.get('resource-controls').attributes['aria-label'],'Preview controls');
 const metrics=()=>nodes.get('resource-metrics').children;
 assert.equal(metrics().length,3);assert.equal(metrics()[2].children[1].textContent,'Unknown');
 scenario.value='zero-observed';scenario.events.change();
 assert.equal(metrics()[0].children[1].textContent,'0 credits (example)');
 assert.equal(metrics()[2].children[1].textContent,'Unknown');
 language.value='ru';language.events.change();
 assert.equal(doc.documentElement.lang,'ru');assert.equal(doc.title,'Наблюдение ресурсов · локальный макет · CI Bridge 3.0');
 assert.equal(nodes.get('resource-controls').attributes['aria-label'],'Управление макетом');
 assert.equal(metrics()[0].children[1].textContent,'0 кредитов (пример)');
 assert.equal(metrics()[2].children[1].textContent,'Неизвестно');
 scenario.value='stale-snapshot';scenario.events.change();
 assert.equal(metrics()[2].children[1].textContent,'15 кредитов (пример)');
 assert.equal(nodes.get('resource-balance').dataset.kind,'snapshot-example');
 assert.match(nodes.get('resource-balance').textContent,/Устаревший пример/);
 scenario.value='arbitrary-unavailable-input';scenario.events.change();
 assert.equal(scenario.value,'unavailable');assert.equal(metrics()[2].children[1].textContent,'Неизвестно');
});
