import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../src/ui.ts',import.meta.url),'utf8');
const translations=readFileSync(new URL('../src/ui-preferences.ts',import.meta.url),'utf8');
const loop=source.indexOf('      (data.workflows||[]).forEach(function(entry){');
const end=source.indexOf('      if(run.id===id',loop);
const helper=source.indexOf('      // Display only the already-returned workflow/job coverage metadata.');
assert.ok(loop>=0&&end>loop);
const code=source.slice(helper>=0?helper:loop,end);
// Run only the local rendering block. No app, network, credentials, CI, or provider is loaded.
const render=new Function('data','detailsBox','element','uiElement','formatted','validJobId','openJob','uiFormat',code);
const dictionary=new Map();
for(const line of translations.split('\n')){
  const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);
  if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));
}
const tr=x=>dictionary.get(x)??x;
function node(tag,cls,text=''){
  return {tag,cls,textContent:String(text??''),children:[],events:{},style:{},value:'',parentNode:null,attributes:{},appendChild(child){child.parentNode=this;this.children.push(child);return child;},insertBefore(child,ref){child.parentNode=this;const index=this.children.indexOf(ref);assert.ok(index>=0);this.children.splice(index,0,child);return child;},setAttribute(name,value){this.attributes[name]=value;},addEventListener(name,fn){this.events[name]=fn;}};
}
function view(entries,summary,language='en'){
  const details=node('root',''),t=language==='ru'?tr:x=>x;
  const element=(tag,cls,text='')=>node(tag,cls,text);
  const uiElement=(tag,cls,key)=>node(tag,cls,t(key));
  const formatted=(tag,cls,f)=>node(tag,cls,f(t));
  const validJobId=id=>typeof id==='string'&&id.startsWith('fixture-');
  const noSideEffect=()=>assert.fail('operator control may not be executed in fixture');
  render({workflows:entries,diagnostics_summary:summary},details,element,uiElement,formatted,validJobId,noSideEffect,(node,fn)=>{node.textContent=fn(t);return node;});
  const sections=details.children.filter(x=>x.tag==='section');
  const notices=sections.map(s=>s.children.filter(n=>n.tag==='p').map(n=>n.textContent));
  const jobs=sections.map(s=>s.children.filter(n=>n.cls==='job').map(n=>n.children.map(c=>c.textContent)));
  return {sections,notices,jobs,global:details.children.filter(n=>n.tag==='p').map(n=>n.textContent)};
}
const fixtureJob=(n,status='success')=>({name:'Job '+n,id:'fixture-'+n,status});
const entry=(name,jobs,extra={})=>({workflow:{name},jobs,...extra});
const available=(jobs)=>({jobs_status:'available',jobs_total:jobs.length,jobs_truncated:false});
test('ordinary nonempty complete workflow preserves job labels/buttons without extra clutter',()=>{
  const jobs=[fixtureJob(1),fixtureJob(2,'failed')];
  const x=view([entry('Workflow A',jobs,available(jobs))],{workflows_truncated:false});
  assert.deepEqual(x.notices,[[]]);
  assert.deepEqual(x.jobs,[[['Job 1','success','Job details'],['Job 2','failed','Job details']]]);
  assert.equal(x.sections[0].children[0].textContent,'Workflow A');
  assert.equal(typeof x.sections[0].children[1].children[2].events.click,'function');
});
test('unavailable and truly empty workflows are visibly different',()=>{
  const x=view([entry('Unavailable',[],{jobs_status:'unavailable',jobs_total:null,jobs_truncated:null}),
    entry('Empty',[],available([]))]);
  assert.match(x.notices[0][0]??'',/Job list unavailable; total unknown\./);
  assert.match(x.notices[0][0]??'',/Displayed jobs: 0/);
  assert.deepEqual(x.notices[1],['No jobs returned by the complete workflow list.']);
  assert.deepEqual(x.jobs,[[],[]]);
});
test('partial workflow distinguishes shown, observed and unknown total without denying rows',()=>{
  const jobs=[fixtureJob(1),fixtureJob(2)];
  const x=view([entry('Partial',jobs,{jobs_status:'partial',jobs_total:null,jobs_observed:5,jobs_truncated:null})]);
  assert.deepEqual(x.notices,[['Job list is partial; total unknown. · Displayed jobs: 2 · Observed jobs: 5']]);
  assert.equal(x.jobs[0].length,2);
});
test('truncated available workflow shows exact shown/known total and workflow truncation',()=>{
  const jobs=Array.from({length:40},(_,i)=>fixtureJob(i));
  const entries=[entry('Truncated',jobs,{jobs_status:'available',jobs_total:57,jobs_truncated:true})];
  const x=view(entries,{workflows_total:13,workflows_truncated:true});
  assert.deepEqual(x.global,['Workflow list is truncated. · Displayed workflows: 1 / 13']);
  assert.deepEqual(x.notices,[['Job list is truncated. · Displayed jobs: 40 / 57']]);
  assert.equal(x.jobs[0].length,40);
});
test('missing, invalid or contradictory totals are never stated as complete or zero total',()=>{
  for(const extra of [{},{jobs_status:'available',jobs_total:null,jobs_truncated:false},
    {jobs_status:'available',jobs_total:9,jobs_truncated:false},{jobs_status:'available',jobs_total:-1,jobs_truncated:true},
    {jobs_status:'available',jobs_total:0,jobs_truncated:true},{jobs_status:'available',jobs_total:'0',jobs_truncated:false}]){
    const x=view([entry('Unknown',[],extra)]);
    assert.deepEqual(x.notices,[['Job list coverage unknown. · Displayed jobs: 0']]);
  }
  const x=view([entry('Partial',[fixtureJob(0)],{jobs_status:'partial',jobs_observed:0})],{workflows_truncated:true,workflows_total:0});
  assert.deepEqual(x.global,['Workflow list is truncated. · Displayed workflows: 1']);
  assert.deepEqual(x.notices,[['Job list is partial; total unknown. · Displayed jobs: 1']]);
});
test('all new text has real Russian dictionary translations',()=>{
  const jobs=[fixtureJob(0)];
  const x=view([entry('Unavailable',[],{jobs_status:'unavailable'}),
    entry('Partial',jobs,{jobs_status:'partial',jobs_observed:2}),
    entry('Truncated',jobs,{jobs_status:'available',jobs_truncated:true,jobs_total:3}),
    entry('Empty',[],available([])),entry('Unknown',[],{})],{workflows_total:6,workflows_truncated:true},'ru');
  assert.deepEqual(x.global,['Список процессов усечён. · Показано процессов: 5 / 6']);
  assert.deepEqual(x.notices,[
    ['Список заданий недоступен; общее количество неизвестно. · Показано заданий: 0'],
    ['Список заданий неполный; общее количество неизвестно. · Показано заданий: 1 · Наблюдаемые задания: 2'],
    ['Список заданий усечён. · Показано заданий: 1 / 3'],
    ['Полный список заданий процесса пуст.'],
    ['Полнота списка заданий неизвестна. · Показано заданий: 0']]);
});
test('96 ordinary available UI rows and 216 bounded status/count permutations preserve existing rows',()=>{
  let complete=0, states=0;
  for(const n of [1,2,5,10,20,40]){
    const jobs=Array.from({length:n},(_,i)=>fixtureJob(i,i%2?'failed':'success'));
    for(const name of ['A','Б','C😀','D'])
      for(const summary of [{},null,{workflows_truncated:false},{workflows_total:1,workflows_truncated:false}]){
        const x=view([entry(name,jobs,available(jobs))],summary);
        assert.deepEqual(x.notices,[[]]);
        assert.equal(x.jobs[0].length,n);
        assert.deepEqual(x.jobs[0],jobs.map(j=>[j.name,j.status,'Job details']));
        complete++;
      }
    for(const status of ['available','partial','unavailable'])
      for(const total of [null,0,n,n+1,-1,'5'])
        for(const truncated of [true,false]){
          const x=view([entry('Mixed',jobs,{jobs_status:status,jobs_total:total,jobs_observed:total,jobs_truncated:truncated})]);
          assert.deepEqual(x.jobs[0],jobs.map(j=>[j.name,j.status,'Job details']));
          if(status!=='available'||truncated||total!==n)assert.equal(x.notices[0].length,1);
          else assert.deepEqual(x.notices,[[]]);
          if(status!=='available')assert.ok(!x.notices[0][0].includes(' / '));
          states++;
        }
  }
  assert.equal(complete,96);assert.equal(states,216);
});
