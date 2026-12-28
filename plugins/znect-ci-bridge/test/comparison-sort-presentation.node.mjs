import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('../src/ui.ts',import.meta.url),'utf8');
const preferences=readFileSync(new URL('../src/ui-preferences.ts',import.meta.url),'utf8');
const start=ui.indexOf('  function analysisValue('),end=ui.indexOf('  async function runAnalysis(',start);
assert.ok(start>=0&&end>start);
const dictionary=new Map();
for(const line of preferences.split('\n')){
  const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);
  if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));
}
// Inert, minimal DOM-like fixtures preserve appendChild's move semantics.
// Only the local comparison presentation block runs; no network, real app or data.
function node(tag,cls,text=''){
 return {tag,cls,textContent:String(text??''),value:'',id:'',parentNode:null,children:[],events:{},
   appendChild(child){if(child.parentNode){const former=child.parentNode.children;const i=former.indexOf(child);assert.ok(i>=0);former.splice(i,1);}child.parentNode=this;this.children.push(child);return child;},
   replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];for(const child of nodes)this.appendChild(child);},
   addEventListener(name,fn){this.events[name]=fn;},
   change(value){this.value=value;this.events.change?.();}
 };
}
function createView(language='en'){
 const box=node('root',''),meters=[],t=language==='ru'?s=>dictionary.get(s)??s:s=>s;
 const element=(tag,cls,text='')=>node(tag,cls,text);
 const uiElement=(tag,cls,key)=>node(tag,cls,t(key));
 const formatted=(tag,cls,f)=>node(tag,cls,f(t));
 const render=new Function('analysisNode','element','uiElement','formatted','window',ui.slice(start,end)+';return renderComparison;')(
   id=>{assert.equal(id,'results');return box;},element,uiElement,formatted,{bridgeAppendDurationPair:(line,before,after)=>meters.push({line,before,after})});
 const rows=()=>box.children.filter(n=>n.tag==='div'&&n.cls==='workflow');
 const names=()=>rows().map(r=>r.children[0].textContent);
 const controls=()=>box.children.flatMap(n=>n.children).filter(n=>n.tag==='select');
 return {box,meters,render,rows,names,controls};
}
function pair(name,before,after){
 return {workflow:'Fixture',job:name,beforeDuration:before,afterDuration:after,duration:before===null||after===null?null:after-before,failed:0,observedTests:null};
}
function result(pairs){return {findings:[],pairs,incomplete:false,branch:'same'};}
const examples=()=>[pair('A',100,500),pair('B',0,1000),pair('C',1000,500),pair('D',null,1200),pair('E',100,null),pair('F',100,500),pair('G',300,100)];
const names=letters=>letters.map(k=>'Fixture / '+k);
test('zero or one matched job keeps ordinary UI without an extra sorting control',()=>{
 const v=createView();v.render(result([]));assert.equal(v.controls().length,0);assert.equal(v.rows().length,0);
 v.render(result([pair('A',100,200)]));assert.equal(v.controls().length,0);
 assert.deepEqual(v.names(),names(['A']));assert.deepEqual(v.meters.map(x=>[x.before,x.after]),[[100,200]]);
});
test('multi-job comparison has one accessible local sort control and original default',()=>{
 const v=createView(),r=result(examples());v.render(r);
 const [sort]=v.controls();assert.ok(sort,'local comparison sort control missing');assert.equal(v.controls().length,1);
 assert.ok(sort.id);assert.ok(sort.parentNode.children.some(n=>n.tag==='label'&&n.htmlFor===sort.id&&n.textContent==='Sort matched job observations'));
 assert.equal(sort.value,'original');
 assert.deepEqual(sort.children.map(n=>[n.value,n.textContent]),[
   ['original','Original order'],['current-duration','Current observed duration (longest first)'],['duration-increase','Observed duration increase (largest first)'],['failed-test-delta','Failed observed test records delta (highest first)']]);
 assert.deepEqual(v.names(),names(['A','B','C','D','E','F','G']));
});
test('current duration and signed increase sort unknown last, ties stable, original exact restoration',()=>{
 const v=createView(),r=result(examples());const before=JSON.stringify(r);v.render(r);
 const [sort]=v.controls();assert.ok(sort);const initial=v.rows(),initialContent=initial.map(row=>row.children.map(c=>c.textContent));
 sort.change('current-duration');assert.deepEqual(v.names(),names(['D','B','A','C','F','G','E']));
 sort.change('duration-increase');assert.deepEqual(v.names(),names(['B','A','F','G','C','D','E']));
 sort.change('original');assert.deepEqual(v.rows(),initial);
 sort.change('unknown-mode');assert.deepEqual(v.rows(),initial);
 assert.deepEqual(v.rows().map(row=>row.children.map(c=>c.textContent)),initialContent);
 assert.equal(v.meters.length,initial.length);assert.equal(JSON.stringify(r),before);
});
test('a detached prior control cannot reinsert previous comparison rows',()=>{
 const v=createView();v.render(result(examples()));const oldControl=v.controls()[0];assert.ok(oldControl);
 const oldRows=v.rows();v.render(result([pair('New A',30,40),pair('New B',50,20)]));
 const currentRows=v.rows(),currentOrder=v.names();
 oldControl.change('current-duration');assert.deepEqual(v.rows(),currentRows);assert.deepEqual(v.names(),currentOrder);
 assert.ok(oldRows.every(r=>r.parentNode===null));
});
test('Russian labels and localization-independent sort value',()=>{
 const v=createView('ru');v.render(result(examples()));const sort=v.controls()[0];assert.ok(sort);
 assert.ok(sort.parentNode.children.some(n=>n.tag==='label'&&n.textContent==='Сортировка сопоставленных заданий'));
 assert.deepEqual(sort.children.map(n=>[n.value,n.textContent]),[
 ['original','Исходный порядок'],
 ['current-duration','Наблюдаемая длительность сейчас (сначала наибольшая)'],
 ['duration-increase','Наблюдаемый прирост длительности (сначала наибольший)'],['failed-test-delta','Изменение числа неуспешных наблюдаемых записей тестов (сначала наибольшее)']]);
 sort.change('duration-increase');assert.deepEqual(v.names(),names(['B','A','F','G','C','D','E']));
});
test('bounded 50 fixture arrays, 5100 rows, independent descending orders, unknown and equal stable',()=>{
 let checked=0,rows=0,seed=0x20261227;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/0x100000000*n);};
 const durations=[null,0,0,1,100,100,999,Number.MAX_SAFE_INTEGER];
 for(let sample=0;sample<50;sample++){
   const size=4+4*sample,pairs=Array.from({length:size},(_,i)=>pair('J'+i,durations[rnd(durations.length)],durations[(rnd(durations.length)+sample+i)%durations.length]));
   const v=createView(),r=result(pairs),raw=JSON.stringify(r);v.render(r);
   const sort=v.controls()[0];assert.ok(sort);const original=v.rows();
   const independent=key=>{const known=pairs.map((x,i)=>({x,i})).filter(row=>row.x[key]!==null);
     const unknown=pairs.map((x,i)=>({x,i})).filter(row=>row.x[key]===null);
     known.sort((a,b)=>a.x[key]===b.x[key]?a.i-b.i:(a.x[key]>b.x[key]?-1:1));
     return known.concat(unknown).map(row=>original[row.i]);};
   sort.change('current-duration');assert.deepEqual(v.rows(),independent('afterDuration'));
   sort.change('duration-increase');assert.deepEqual(v.rows(),independent('duration'));
   sort.change('original');assert.deepEqual(v.rows(),original);
   assert.equal(v.meters.length,size);assert.equal(JSON.stringify(r),raw);
   checked++;rows+=size;
 }
 assert.equal(checked,50);assert.equal(rows,5100);
});
