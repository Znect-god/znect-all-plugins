import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
const a=source.indexOf(" // Local output tools only operate on the bounded, already-rendered text."),b=source.indexOf(" applyLanguage();applyTheme();",a);
assert.ok(a>=0&&b>a);
const block=source.slice(a,b),dictionary=new Map();
for(const line of source.split("\n")){
 const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));
}
const ids=["job-output","mcp-job-output","gha-output"];
function fixture(text="",lang="en",code=block){
 const roots=[],formats=new WeakMap(),pagehide=[],observers=[];
 let language=lang;
 function node(tag){return {tag,id:"",className:"",type:"",value:"",textContent:"",hidden:false,disabled:false,open:false,children:[],parentElement:null,events:{},dataset:{},attributes:{},
  append(...items){for(const item of items)this.appendChild(item);},appendChild(item){item.parentElement=this;this.children.push(item);return item;},replaceChildren(...items){for(const old of this.children)old.parentElement=null;this.children=[];this.value="";for(const item of items)this.appendChild(item);},before(item){roots.push(item);item.parentElement=this.parentElement;},
  setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;},fire(k){this.events[k]?.();},
  closest(q){for(let x=this;x;x=x.parentElement){if(q==="#job-panel"&&x.id==="job-panel")return x;if(q==="[hidden]"&&x.hidden)return x;}return null;}
 };}
 const panels={};
 for(const id of ids){const panel=node("section");panel.id=id==="job-output"?"job-panel":id+"-panel";panels[id]=panel;roots.push(panel);const out=node("pre");out.id=id;out.textContent=text;panel.appendChild(out);}
 const ghaReport=node("section");ghaReport.id="gha-analysis";ghaReport.hidden=true;roots.push(ghaReport);
 const all=()=>roots.flatMap(function flatten(n){return [n,...n.children.flatMap(flatten)];});
 const get=id=>all().find(n=>n.id===id);
 const document={getElementById:get,createElement:node};
 const tr=key=>language==="ru"?dictionary.get(key)??key:key;
 const window={bridgeSetUiText(n,k){delete n.dataset.uiFormat;n.dataset.uiText=k;formats.delete(n);n.textContent=tr(k);},
  bridgeSetUiFormat(n,f){delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,f);n.textContent=f(tr);},
  addEventListener(name,f){if(name==="pagehide")pagehide.push(f);}};
 class MutationObserver{constructor(callback){this.callback=callback;}observe(target,options){observers.push({target,options,callback:this.callback});}}
 new Function("MutationObserver","document","window","formats",code)(MutationObserver,document,window,formats);
 const view=id=>{
  const inp=get(id+"-search"),out=get(id),results=get(id+"-matches"),status=get(id+"-search-status");
  return {inp,out,results,status,prev:get(id+"-search-prev"),next:get(id+"-search-next"),range:get(id+"-search-range"),pager:get(id+"-search-pages"),
   search(q){inp.value=q;inp.fire("input");}};
 };
 return {get,panels,ghaReport,view,hide:()=>pagehide.forEach(f=>f()),mutate(target){for(const o of observers)if(o.target===target)o.callback();},changeLanguage(x){language=x;for(const n of all()){if(n.dataset.uiText)n.textContent=tr(n.dataset.uiText);const f=formats.get(n);if(f)n.textContent=f(tr);}}};
}
const rows=x=>x.results.textContent?x.results.textContent.split("\n"):[];
const expected=Array.from({length:251},(_,i)=>(i*2+1)+": warn "+(i+1));
const sample=Array.from({length:251},(_,i)=>"warn "+(i+1)+"\ninfo "+(i+1)).join("\n");
function pager(v){assert.ok(v.pager&&v.prev&&v.next&&v.range,"local search pager missing");return v;}
function range(v,a,b,count){assert.equal(v.range.textContent,"Matching line range: "+a+"–"+b+" / "+count);}
test("first 100 result text/count unchanged; additional native controls show exact range",()=>{
 const f=fixture(sample),v=pager(f.view("job-output"));assert.equal(v.pager.hidden,true);v.search("WARN");
 assert.deepEqual(rows(v),expected.slice(0,100));assert.equal(v.status.textContent,"Matching lines: 251 · Showing first matches: 100");
 assert.equal(v.prev.type,"button");assert.equal(v.next.type,"button");assert.equal(v.prev.disabled,true);assert.equal(v.next.disabled,false);
 range(v,1,100,251);assert.equal(v.pager.hidden,false);assert.equal(v.range.attributes.role,"status");assert.equal(v.range.attributes["aria-live"],"polite");
});
test("all pages visit exactly each existing matching line without duplication or raw mutation",()=>{
 for(const id of ids){
  const f=fixture(sample),v=pager(f.view(id));v.search("warn");let all=rows(v);
  v.next.fire("click");range(v,101,200,251);assert.equal(v.prev.disabled,false);all=all.concat(rows(v));
  assert.equal(v.status.textContent,"Matching lines: 251 · Showing matches: 101–200");
  v.next.fire("click");range(v,201,251,251);assert.equal(v.next.disabled,true);all=all.concat(rows(v));assert.deepEqual(all,expected);
  v.next.fire("click");assert.deepEqual(rows(v),expected.slice(200));
  v.prev.fire("click");assert.deepEqual(rows(v),expected.slice(100,200));v.prev.fire("click");assert.deepEqual(rows(v),expected.slice(0,100));
  assert.equal(v.out.textContent,sample);assert.equal(f.get(id+"-copy").disabled,false);
 }
});
test("late matches preserve original Unicode match excerpt and literal line coordinates",()=>{
 const long="İ".repeat(500)+"😀"+"needle"+"😀"+"x".repeat(800);
 const s=Array.from({length:100},()=> "needle").join("\n")+"\nnot\n"+long;
 const v=pager(fixture(s).view("job-output"));v.search("needle");v.next.fire("click");
 assert.equal(rows(v).length,1);assert.match(v.results.textContent,/^102: /);assert.ok(v.results.textContent.includes("needle"));
 assert.equal(v.results.textContent.toWellFormed(),v.results.textContent);assert.ok(v.results.textContent.length<800);range(v,101,101,101);
});
test("zero,100,101,too-large cases correctly expose or hide pager",()=>{
 for(const n of [0,1,99,100,101,200]){
  const t=Array.from({length:n},()=> "warn").join("\n")||"info";
  const v=pager(fixture(t).view("job-output"));v.search("warn");
  assert.equal(v.pager.hidden,n<=100);assert.equal(rows(v).length,Math.min(n,100));assert.equal(v.next.disabled,n<=100);
 }
 const v=pager(fixture("x".repeat(600001)).view("job-output"));v.search("x");assert.equal(v.pager.hidden,true);assert.equal(v.status.textContent,"Displayed output is too large for local search.");
});
test("new query, output mutation, pagehide and stale attempts clear derived page state",()=>{
 const f=fixture(sample),v=pager(f.view("job-output"));v.search("warn");v.next.fire("click");range(v,101,200,251);
 v.search("info");range(v,1,100,251);assert.equal(rows(v)[0],"2: info 1");
 v.inp.value="warn";v.next.fire("click");assert.equal(v.pager.hidden,true);assert.equal(v.results.textContent,"");
 v.search("warn");v.next.fire("click");v.out.textContent="new output";f.mutate(v.out);assert.equal(v.pager.hidden,true);assert.equal(v.results.textContent,"");
 v.next.fire("click");assert.equal(v.results.textContent,"");
 v.out.textContent=sample;f.mutate(v.out);v.search("warn");v.next.fire("click");f.hide();
 assert.equal(v.pager.hidden,true);assert.equal(v.results.textContent,"");v.next.fire("click");assert.equal(v.results.textContent,"");assert.equal(v.range.textContent,"");
});
test("hidden output/hidden parent or visible alternate report cannot open new pages",()=>{
 for(const id of ids){
  const f=fixture(sample),v=pager(f.view(id));v.search("warn");f.panels[id].hidden=true;v.next.fire("click");assert.equal(v.pager.hidden,true);assert.equal(v.results.textContent,"");
 }
 const f=fixture(sample),v=pager(f.view("gha-output"));v.search("warn");f.ghaReport.hidden=false;
 v.next.fire("click");assert.equal(v.pager.hidden,true);assert.equal(v.results.textContent,"");
});
test("live RU/EN labels and current range preserve selection",()=>{
 const f=fixture(sample),v=pager(f.view("job-output"));v.search("warn");v.next.fire("click");const old=rows(v);
 f.changeLanguage("ru");assert.deepEqual(rows(v),old);assert.equal(v.range.textContent,"Диапазон совпадающих строк: 101–200 / 251");
 assert.equal(v.prev.textContent,"Предыдущие совпадения");assert.equal(v.next.textContent,"Следующие совпадения");
 f.changeLanguage("en");range(v,101,200,251);assert.deepEqual(rows(v),old);
});
test("independent bounded counts, exact global line coordinates across uneven pages",()=>{
 let pages=0,positions=0;
 for(let n=101;n<=701;n+=20){
  const lines=Array.from({length:n*2},(_,i)=>i%2===0?"match "+i:"skip "+i);
  const v=pager(fixture(lines.join("\n")).view("job-output"));v.search("match");
  const ref=lines.map((s,i)=>[s,i+1]).filter(([s])=>s.startsWith("match")).map(([s,i])=>i+": "+s);
  for(let offset=0;offset<n;offset+=100){
   if(offset)v.next.fire("click");assert.deepEqual(rows(v),ref.slice(offset,offset+100));
   range(v,offset+1,Math.min(offset+100,n),n);pages++;positions+=rows(v).length;
  }
  assert.equal(v.next.disabled,true);
 }
 assert.equal(positions,12431);assert.ok(pages>100);
});
