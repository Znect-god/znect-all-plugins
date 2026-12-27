import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const ui=read("ui.ts"), prefs=read("ui-preferences.ts");
function section(s,a,b){const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return s.slice(x,y);}
const web=section(ui,"  function analysisValue(","  async function runAnalysis(");
const dictionary=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
const statuses=["newly_observed","repeated","not_observed","baseline_unknown","current_unknown","unknown"];
const choices=[["all","All returned findings"],["newly_observed","Newly observed"],["repeated","Repeated observation"],["not_observed","Not observed (resolution not verified)"],["baseline_unknown","Baseline unknown"],["current_unknown","Current unknown"],["unknown","Unknown comparison"]];
const countLabel="Showing returned comparison findings (view only)";
const emptyLabel="No returned findings with this status.";
const noData="No comparison findings were returned.";
function node(tag,cls,text=""){
 return {tag,cls,textContent:String(text??""),value:"",id:"",hidden:false,open:false,parentNode:null,children:[],events:{},attrs:{},
 appendChild(child){if(child.parentNode){const former=child.parentNode.children;const i=former.indexOf(child);assert.ok(i>=0);former.splice(i,1);}child.parentNode=this;this.children.push(child);return child;},
 replaceChildren(...items){for(const c of this.children)c.parentNode=null;this.children=[];for(const c of items)this.appendChild(c);},
 addEventListener(name,fn){this.events[name]=fn;},
 setAttribute(key,value){this.attrs[key]=String(value);},
 change(value){this.value=value;this.events.change?.();}
 };
}
const walk=n=>[n,...n.children.flatMap(walk)];
function view(lang="en",code=web){
 const box=node("root",""),meters=[],localization=new Map();
 let language=lang;const tr=k=>language==="ru"?dictionary[k]??k:k;
 const element=(tag,cls,text="")=>node(tag,cls,text);
 const uiFormat=(n,f)=>{localization.set(n,f);n.textContent=f(tr);return n;};
 const uiElement=(tag,cls,key)=>uiFormat(node(tag,cls),t=>t(key));
 const formatted=(tag,cls,f)=>uiFormat(node(tag,cls),f);
 const render=new Function("analysisNode","element","uiElement","formatted","uiFormat","window",code+";return renderComparison;")(
   id=>{assert.equal(id,"results");return box;},element,uiElement,formatted,uiFormat,{bridgeAppendDurationPair:(line,before,after)=>meters.push([line,before,after])});
 const find=id=>walk(box).find(n=>n.id===id),rows=()=>box.children.filter(n=>n.tag==="section"&&n.cls==="workflow");
 return {box,meters,render,rows,visible:()=>rows().filter(n=>!n.hidden),find,tr,all:()=>walk(box),changeLanguage(x){language=x;for(const [n,f] of localization)if(walk(box).includes(n))n.textContent=f(tr);}};
}
function finding(i,status){
 const b=status==="newly_observed"?0:status==="baseline_unknown"||status==="unknown"?null:1;
 const c=status==="not_observed"?0:status==="current_unknown"||status==="unknown"?null:1;
 const coords=(n,run)=>n===1?[{run_id:run,job_id:"job-"+i,step_num:0,execution:0,stream:"stderr",line_start:i+1,line_end:i+2}]:[];
 return {fingerprint:"fixture-"+i,status,before:b,after:c,baselineEvidence:coords(b,"fixture-baseline"),currentEvidence:coords(c,"fixture-current")};
}
function pair(i,b,c){return {workflow:"fixture",job:"job-"+i,duration:c-b,beforeDuration:b,afterDuration:c,failed:null,observedTests:null};}
function result(list,pairs=[]){return {findings:list,pairs,incomplete:true,branch:"different"};}
const examples=()=>statuses.map((s,i)=>finding(i,s)).concat(finding(8,"repeated"),finding(9,"baseline_unknown"));
function frozen(o){if(o&&typeof o==="object"){Object.values(o).forEach(frozen);Object.freeze(o);}return o;}
const filterId="comparison-findings-filter",countId="comparison-findings-filter-count";
test("empty returned observation is explicit; one finding has no redundant filter",()=>{
 const v=view();v.render(result([]));assert.ok(v.all().some(n=>n.textContent===noData));assert.equal(v.find(filterId),undefined);
 v.render(result([finding(0,"not_observed")]));assert.equal(v.find(filterId),undefined);assert.equal(v.rows().length,1);assert.equal(v.visible().length,1);
});
test("native accessible local status filter has exact admitted status values; initial all shown",()=>{
 const v=view();v.render(result(examples()));
 const s=v.find(filterId),c=v.find(countId);assert.ok(s);assert.ok(c);assert.equal(s.tag,"select");assert.equal(s.value,"all");
 assert.ok(s.parentNode.children.some(n=>n.tag==="label"&&n.htmlFor===s.id&&n.textContent==="Filter returned findings by status"));
 assert.deepEqual(s.children.map(n=>[n.value,n.textContent]),choices);
 assert.equal(v.visible().length,8);assert.equal(c.textContent,countLabel+": 8 / 8");assert.equal(c.attrs.role,"status");assert.equal(c.attrs["aria-live"],"polite");
 assert.ok(v.all().some(n=>n.textContent==="Filtering affects this view only, not report export."));
});
test("exact independent states filter without mutating cards, coordinates, pairs or source object",()=>{
 const v=view(),r=frozen(result(examples(),[pair(1,2,3),pair(2,8,5)])),raw=JSON.stringify(r);v.render(r);
 const s=v.find(filterId);assert.ok(s);const initial=v.rows();const original=initial.map(n=>walk(n).map(x=>x.textContent));const pairRows=v.box.children.filter(n=>n.tag==="div"&&n.cls==="workflow");
 initial[2].children[1].open=true;
 for(const status of statuses){
  s.change(status);const want=initial.filter((_,i)=>r.findings[i].status===status);
  assert.deepEqual(v.visible(),want);assert.equal(v.find(countId).textContent,countLabel+": "+want.length+" / 8");
  assert.deepEqual(v.box.children.filter(n=>n.tag==="div"&&n.cls==="workflow"),pairRows);assert.equal(JSON.stringify(r),raw);
 }
 s.change("all");assert.deepEqual(v.visible(),initial);assert.deepEqual(initial.map(n=>walk(n).map(x=>x.textContent)),original);assert.equal(initial[2].children[1].open,true);
 const sort=v.find("comparison-pair-sort");assert.ok(sort);sort.change("current-duration");assert.deepEqual(v.rows(),initial);
 assert.equal(v.meters.length,2);assert.equal(JSON.stringify(r),raw);
});
test("zero filtered results are distinct from absent report; unknown and not observed stay separate",()=>{
 const v=view(),r=result([finding(1,"not_observed"),finding(2,"unknown")]);v.render(r);const s=v.find(filterId);assert.ok(s);
 s.change("baseline_unknown");assert.equal(v.visible().length,0);assert.equal(v.find(countId).textContent,countLabel+": 0 / 2 · "+emptyLabel);
 s.change("unknown");assert.deepEqual(v.visible(),[v.rows()[1]]);s.change("not_observed");assert.deepEqual(v.visible(),[v.rows()[0]]);
 assert.ok(v.all().some(n=>n.textContent==="Observed comparison only; resolution is not verified."));
 s.change("not-a-real-status");assert.equal(s.value,"all");assert.equal(v.visible().length,2);
});
test("changing language preserves filter, counts and exact untranslated source fingerprint",()=>{
 const v=view();v.render(result(examples()));const s=v.find(filterId);assert.ok(s);s.change("repeated");const before=v.visible();
 v.changeLanguage("ru");assert.equal(s.value,"repeated");assert.deepEqual(v.visible(),before);
 assert.equal(v.find(countId).textContent,"Показано возвращённых результатов сравнения (только вид): 2 / 8");
 assert.deepEqual(s.children.map(n=>[n.value,n.textContent]),choices.map(([k,label])=>[k,v.tr(label)]));
 assert.equal(s.children[3].textContent,"Не наблюдалось (исправление не подтверждено)");
 assert.ok(v.visible()[0].children[0].textContent.startsWith("fixture-1"));
 v.changeLanguage("en");assert.equal(v.find(countId).textContent,countLabel+": 2 / 8");
});
test("detached old view callbacks cannot hide new results; new report resets all",()=>{
 const v=view();v.render(result(examples()));const s=v.find(filterId);assert.ok(s);s.change("unknown");const earlier=v.rows();v.render(result([finding(1,"repeated"),finding(2,"not_observed")]));
 const current=v.rows();assert.equal(v.find(filterId).value,"all");s.change("repeated");assert.deepEqual(v.visible(),current);
 assert.ok(earlier.every(n=>n.parentNode===null));assert.equal(v.find(countId).textContent,countLabel+": 2 / 2");
});
test("bounded 64-record comparison fixture matrix preserves exact row selections independent of pair presentation",()=>{
 let checked=0,positions=0;
 for(let size=2;size<=64;size++){
  const r=frozen(result(Array.from({length:size},(_,i)=>finding(i,statuses[(i*7+size)%statuses.length]))));
  const v=view(size%2?"en":"ru");v.render(r);const s=v.find(filterId),rows=v.rows();assert.ok(s);
  for(const key of ["all",...statuses]){
   s.change(key);const expected=rows.filter((_,i)=>key==="all"||r.findings[i].status===key);
   assert.deepEqual(v.visible(),expected);assert.match(v.find(countId).textContent,new RegExp(": "+expected.length+" / "+size+"(?:$| · )"));checked++;positions+=size;
  }
 }
 assert.equal(checked,441);assert.equal(positions,14553);
});
