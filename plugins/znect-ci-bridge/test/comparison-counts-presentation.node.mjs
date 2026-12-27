import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const prefs=readFileSync(new URL('../src/ui-preferences.ts',import.meta.url),'utf8');
const ui=readFileSync(new URL('../src/ui.ts',import.meta.url),'utf8');
const a=prefs.indexOf('function analysisNatural(n){');
const b=prefs.indexOf('\n'+String.fromCharCode(96)+';',prefs.indexOf('function decodeRunComparison('));
const r0=ui.indexOf('  function analysisValue('), r1=ui.indexOf('  async function runAnalysis(',r0);
assert.ok(a>=0&&b>a&&r0>=0&&r1>r0);
// Isolate unchanged data-only analysis helpers and comparison rendering. Fixture UUID
// predicate mirrors the inherited local validJobId helper; no session/admission code
// outside this pure decoder block, external transport, actual report or browser runs.
const validJobId=id=>typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
const decode=new Function('validJobId',prefs.slice(a,b)+';return decodeRunComparison;')(validJobId);
const dictionary=new Map();
for(const line of prefs.split('\n')){
  const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);
  if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));
}
function node(tag,cls,text=''){
 return {tag,cls,textContent:String(text??''),children:[],appendChild(child){this.children.push(child);return child;},
   replaceChildren(...children){this.children=children;}};
}
function render(result,language='en'){
  const box=node('root',''),meters=[],t=language==='ru'?x=>dictionary.get(x)??x:x=>x;
  const element=(tag,cls,text='')=>node(tag,cls,text);
  const uiElement=(tag,cls,key)=>node(tag,cls,t(key));
  const formatted=(tag,cls,f)=>node(tag,cls,f(t));
  const fn=new Function('analysisNode','element','uiElement','formatted','window',ui.slice(r0,r1)+';return renderComparison;')(
    id=>{assert.equal(id,'results');return box;},element,uiElement,formatted,{bridgeAppendDurationPair:(line,before,after)=>meters.push([before,after])});
  fn(result);
  const rows=box.children.filter(n=>n.tag==='div'&&n.cls==='workflow').map(x=>x.children.map(c=>c.textContent));
  return {rows,meters,headings:box.children.filter(n=>n.tag==='p'||n.tag==='h3').map(n=>n.textContent)};
}
const baseline='11111111-1111-4111-8111-111111111111',current='22222222-2222-4222-8222-222222222222';
const oldJob='33333333-3333-4333-8333-333333333333',newJob='44444444-4444-4444-8444-444444444444';
function counts(total,failed){return {total,failed,passed:total-failed,skipped:0,unknown:0};}
function report(before=counts(100,2),after=counts(2,2),durations=[1000,2000]){
 const [bd,ad]=durations,observed=before===null||after===null?null:{baseline:before,current:after,delta_failed:after.failed-before.failed,delta_total:after.total-before.total};
 return {comparison_version:1,baseline_run_id:baseline,current_run_id:current,scope:{project_id:'fixture-project',connection_id:'fixture-connection',provider:'circleci'},
  read_only:true,data_trust:'untrusted_ci_output',response_truncated:false,resolution_verified:false,incomplete:false,compatible:true,diagnostics_incomplete:false,branch_relation:'same',findings:[],
  job_comparison:{attempt_identity_verified:false,execution_equivalence_verified:false,duration_unit:'ms',test_counts_are_observed_records_not_suite_totals:true,incomplete:false,pairs:[
    {workflow_name:'Build',job_name:'Tests',baseline_job_id:oldJob,current_job_id:newJob,baseline_duration_ms:bd,current_duration_ms:ad,
      delta_duration_ms:bd===null||ad===null?null:ad-bd,observed_test_records:observed}]}};
}
function project(d){return decode(d,'fixture-project','fixture-connection',baseline,current);}
function line(before,after){
 return 'Failed / observed test records (not suite totals): Baseline run '+before.failed+' / '+before.total+' · Current run '+after.failed+' / '+after.total+' · Observed records delta: '+(after.total-before.total);
}
test('existing labels, signed deltas, meter values and warnings preserved',()=>{
 const d=report(),result=project(d),v=render(result);
 assert.equal(v.rows[0][0],'Build / Tests');
 assert.equal(v.rows[0][1],'Duration delta (ms): 1000 · Failed observed test records delta: 0');
 assert.deepEqual(v.meters,[[1000,2000]]);
 assert.ok(v.headings.includes('Execution equivalence is not verified.'));
 assert.ok(v.headings.includes('Observed comparison only; resolution is not verified.'));
 assert.equal(result.pairs[0].failed,0);
});
test('same failed delta but dramatically changed observed denominator no longer indistinguishable',()=>{
 const left=counts(100,2),right=counts(2,2),a=report(left,right),b=report(left,left);
 const pa=project(a),pb=project(b),va=render(pa),vb=render(pb);
 assert.equal(va.rows[0][1],vb.rows[0][1]);
 assert.equal(va.rows[0][2],line(left,right));
 assert.equal(vb.rows[0][2],line(left,left));
 assert.notEqual(va.rows[0][2],vb.rows[0][2]);
 assert.deepEqual(pa.pairs[0].observedTests,{baselineTotal:100,baselineFailed:2,currentTotal:2,currentFailed:2,deltaTotal:-98});
});
test('missing record evidence stays unknown, zero failures are explicit only with positive total',()=>{
 const x=project(report(null,null,[null,20])),v=render(x);
 assert.equal(x.pairs[0].failed,null);
 assert.equal(x.pairs[0].observedTests,null);
 assert.equal(v.rows[0][2],'Failed / observed test records (not suite totals): Not available');
 assert.deepEqual(v.meters,[[null,20]]);
 const known=render(project(report(counts(10,0),counts(1,0))));
 assert.equal(known.rows[0][2],line(counts(10,0),counts(1,0)));
});
test('Russian exact labels and distinct observed counts',()=>{
 const v=render(project(report()),'ru');
 assert.equal(v.rows[0][2],'Неуспешные / наблюдаемые записи тестов (не полный набор): Базовый запуск 2 / 100 · Текущий запуск 2 / 2 · Изменение числа наблюдаемых записей: -98');
 assert.equal(render(project(report(null,null)),'ru').rows[0][2],'Неуспешные / наблюдаемые записи тестов (не полный набор): Недоступно');
});
test('admission errors retained for malformed and mismatched existing contracts',()=>{
 for(const corrupt of [
 d=>{d.scope.project_id='wrong';},d=>{d.scope.connection_id='wrong';},d=>{d.read_only=false;},d=>{d.response_truncated=true;},
 d=>{d.resolution_verified=true;},d=>{d.job_comparison.test_counts_are_observed_records_not_suite_totals=false;},
 d=>{d.job_comparison.execution_equivalence_verified=true;},d=>{d.job_comparison.attempt_identity_verified=true;},d=>{d.branch_relation='different';},
 d=>{d.job_comparison.pairs[0].baseline_job_id='invalid';},
 d=>{d.job_comparison.pairs[0].delta_duration_ms=0;},
 d=>{d.job_comparison.pairs[0].observed_test_records.delta_total=0;},
 d=>{d.job_comparison.pairs[0].observed_test_records.delta_failed=1;},
 d=>{d.job_comparison.pairs[0].observed_test_records.current.failed=3;},
 d=>{d.job_comparison.pairs[0].observed_test_records.current.total=0;},
 d=>{d.job_comparison.pairs[0].observed_test_records.current.unknown=-1;},
 d=>{d.job_comparison.pairs[0].observed_test_records=undefined;},
 d=>{d.job_comparison.pairs.push(structuredClone(d.job_comparison.pairs[0]));}
 ]){
   const d=report();corrupt(d);assert.throws(()=>project(d),/Analysis unavailable or invalid/);
 }
});
test('256 independent count/duration cases preserve existing fields and raw input, show exact observations',()=>{
 let checked=0;
 for(const left of [counts(1,0),counts(1,1),counts(8,2),counts(10000,9999)])
 for(const right of [counts(1,0),counts(2,2),counts(99,3),counts(10000,0)])
 for(const bd of [null,0,1000,999999])
 for(const ad of [null,0,5000,999999]){
   const d=report(left,right,[bd,ad]),raw=JSON.stringify(d),result=project(d),pair=result.pairs[0],v=render(result);
   assert.deepEqual({workflow:pair.workflow,job:pair.job,duration:pair.duration,beforeDuration:pair.beforeDuration,afterDuration:pair.afterDuration,failed:pair.failed},
    {workflow:'Build',job:'Tests',duration:bd===null||ad===null?null:ad-bd,beforeDuration:bd,afterDuration:ad,failed:right.failed-left.failed});
   assert.equal(v.rows[0][2],line(left,right));
   assert.deepEqual(v.meters,[[bd,ad]]);
   assert.equal(JSON.stringify(d),raw);
   assert.equal(result.incomplete,false);assert.equal(result.branch,'same');
   checked++;
 }
 assert.equal(checked,256);
});
