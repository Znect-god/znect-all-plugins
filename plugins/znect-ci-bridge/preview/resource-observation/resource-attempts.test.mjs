import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=()=>readFileSync(new URL('./index.html',import.meta.url),'utf8');
function script(){
 const html=read(),open='<script id="resource-preview-model">',a=html.indexOf(open),b=html.indexOf('</script>',a);assert.ok(a>=0&&b>a);return html.slice(a+open.length,b);
}
const model=()=>new Function(script()+';return {buildResourceView,buildResourceAttemptsView};')();
const ids=['unavailable','observed','zero-observed','stale-snapshot','supplied-estimate'];
const field=(row,id)=>row.metrics.find(x=>x.id===id);
test('previous synthetic snapshot semantics independently preserved',()=>{
 const build=new Function(script()+';return buildResourceView;')();
 const a=build('observed','en'),b=build('zero-observed','en');
 assert.equal(a.metrics[0].value,'125.250');assert.equal(a.metrics[2].value,null);
 assert.equal(b.metrics[0].value,'0');assert.equal(b.metrics[1].value,'200');assert.equal(b.metrics[2].value,null);
});
test('observed fixed job examples distinguish same job across exact attempts and separate identities',()=>{
 const {buildResourceAttemptsView}=model(),v=buildResourceAttemptsView('observed','en');
 assert.equal(v.id,'observed');assert.equal(v.rows.length,3);
 const [a,b,c]=v.rows;
 assert.deepEqual(a.identity,{project:'demo-project',pipeline:'demo-pipeline-01',workflow:'verify',job:'unit-tests',attempt:'1'});
 assert.deepEqual(b.identity,{project:'demo-project',pipeline:'demo-pipeline-01',workflow:'verify',job:'unit-tests',attempt:'2'});
 assert.equal(c.identity.job,'lint');assert.equal(c.identity.attempt,'1');
 assert.match(a.identityText,/Project: demo-project · Pipeline: demo-pipeline-01 · Workflow: verify · Job: unit-tests · Attempt: 1/);
 assert.notEqual(a.heading,b.heading);assert.match(v.countText,/3 example records/);
 assert.match(v.disclaimer,/not summed, not actual cost/);
 assert.match(v.disclaimer,/not a complete provider inventory/);
});
test('executor, class, duration, credits, CPU and RAM are independent fixture fields, null not zero',()=>{
 const {buildResourceAttemptsView}=model(),a=buildResourceAttemptsView('observed','en').rows;
 assert.deepEqual(a[0].metrics.map(m=>m.id),['executor','resource-class','duration','credits','cpu','ram']);
 assert.equal(field(a[0],'executor').value,'example-container');assert.equal(field(a[0],'resource-class').value,'example-medium');
 assert.equal(field(a[0],'duration').display,'9500 ms (example)');
 assert.equal(field(a[0],'credits').display,'0.250 credits (example)');
 assert.equal(field(a[0],'cpu').display,'27.5 % (example)');assert.equal(field(a[0],'ram').display,'128 MiB (example)');
 assert.equal(field(a[1],'credits').value,'0.125');assert.equal(field(a[1],'cpu').value,null);assert.equal(field(a[1],'cpu').display,'Unknown');
 assert.equal(field(a[2],'credits').value,null);assert.equal(field(a[2],'credits').known,false);
 assert.equal(a[0].sourceKind,'provider-usage-example');assert.equal(a[0].freshnessKind,'fresh-example');
 assert.equal('total' in a[0],false);
 const z=buildResourceAttemptsView('zero-observed','en');
 assert.equal(z.rows.length,1);assert.equal(field(z.rows[0],'credits').display,'0 credits (example)');
 assert.equal(field(z.rows[0],'credits').known,true);assert.equal(field(z.rows[0],'cpu').display,'0 % (example)');
 assert.equal(field(z.rows[0],'ram').display,'Unknown');
});
test('unavailable, stale snapshot and estimate do not fabricate job-attempt detail or totals',()=>{
 const {buildResourceAttemptsView}=model();
 for(const id of ['unavailable','stale-snapshot','supplied-estimate','arbitrary','constructor']){
  const v=buildResourceAttemptsView(id,'en');assert.deepEqual(v.rows,[]);
  assert.match(v.emptyText,/No job-attempt records in this fixture/);
  assert.match(v.emptyText,/Do not infer/);
  assert.equal('total' in v,false);
 }
});
test('bilingual fixed views, immutable identities/metrics and known states',()=>{
 const {buildResourceAttemptsView}=model();let views=0,rows=0;
 for(const id of ids)for(const locale of ['en','ru']){
  const a=buildResourceAttemptsView(id,locale),b=buildResourceAttemptsView(id,locale);
  assert.deepEqual(a,b);assert.notEqual(a,b);assert.notEqual(a.rows,b.rows);
  assert.ok(Object.isFrozen(a)&&Object.isFrozen(a.rows));
  for(const row of a.rows){
   assert.ok(Object.isFrozen(row)&&Object.isFrozen(row.identity)&&Object.isFrozen(row.metrics));
   assert.ok(row.sourceText&&row.freshnessText&&row.identityText&&row.heading);
   for(const f of row.metrics){assert.ok(Object.isFrozen(f));assert.equal(f.known,f.value!==null);}
   assert.throws(()=>row.identity.attempt='modified',TypeError);rows++;
  }
  assert.deepEqual(buildResourceAttemptsView(id,locale),b);views++;
 }
 assert.equal(views,10);assert.equal(rows,8);
 const ru=buildResourceAttemptsView('observed','ru');
 assert.equal(ru.title,'Примеры наблюдавшихся попыток заданий');
 assert.match(ru.rows[0].identityText,/Проект: demo-project/);
 assert.equal(field(ru.rows[0],'credits').display,'0.250 кредитов (пример)');
 assert.equal(field(ru.rows[1],'cpu').display,'Неизвестно');
});
test('attempt section stays a closed native details; only fixed preview/history/trend selectors, no external data paths',()=>{
 const html=read();
 assert.match(html,/<details id="resource-attempts" class="card">/);
 assert.doesNotMatch(html,/<details\b[^>]*id="resource-attempts"[^>]*\bopen\b/);
 assert.match(html,/<summary id="resource-attempts-title"[^>]*>/);
 assert.equal((html.match(/<select\b/g)||[]).length,7);assert.match(html,/<select id="resource-attempt-baseline">/);assert.match(html,/<select id="resource-attempt-current">/);
 assert.match(html,/<select id="resource-trend-series">/);
 assert.match(html,/<select id="resource-history-baseline">/);
 assert.match(html,/<select id="resource-history-current">/);
 assert.doesNotMatch(html,/<(?:input|form|button)\b|fetch\s*\(|XMLHttpRequest|new\s+WebSocket|EventSource|sendBeacon|navigator\.|localStorage|sessionStorage|\.innerHTML\s*=/i);
});
test('actual local selection handler changes only the fictional rows; user-controlled disclosure state preserved',()=>{
 const html=read(),scripts=Array.from(html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g),m=>m[1]);assert.equal(scripts.length,2);
 function node(){return {textContent:'',value:'',open:false,children:[],dataset:{},attributes:{},events:{},options:[],
   replaceChildren(...v){this.children=v;},append(...v){this.children.push(...v);},appendChild(v){this.children.push(v);return v;},
   setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;}};}
 const keys=new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>m[1]));
 const nodes=new Map(Array.from(keys,id=>[id,node()]));
 const scenario=nodes.get('resource-scenario'),language=nodes.get('resource-language');
 scenario.value='unavailable';scenario.options=ids.map(id=>({value:id,textContent:''}));language.value='en';
 const doc={documentElement:{lang:'en'},title:'',getElementById:id=>{assert.ok(nodes.has(id),id);return nodes.get(id);},createElement:()=>node()};
 new Function('document',scripts.join('\n'))(doc);
 const details=nodes.get('resource-attempts'),list=nodes.get('resource-attempt-list'),count=nodes.get('resource-attempt-count');
 assert.ok(details&&list&&count);assert.equal(details.open,false);assert.equal(list.children.length,1);
 assert.match(list.children[0].textContent,/No job-attempt records/);
 scenario.value='observed';scenario.events.change();assert.equal(list.children.length,3);assert.equal(details.open,false);
 details.open=true;language.value='ru';language.events.change();
 assert.equal(details.open,true);assert.equal(nodes.get('resource-attempts-title').textContent,'Примеры наблюдавшихся попыток заданий');
 scenario.value='zero-observed';scenario.events.change();assert.equal(details.open,true);assert.equal(list.children.length,1);
 scenario.value='supplied-estimate';scenario.events.change();assert.equal(details.open,true);
 assert.equal(list.children.length,1);assert.match(list.children[0].textContent,/Нет записей попыток/);
 scenario.value='observed';scenario.events.change();assert.equal(list.children.length,3);
});
