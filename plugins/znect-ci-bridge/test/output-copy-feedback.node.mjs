import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
function extract(s){const a=s.indexOf(" // Local output tools only operate on the bounded, already-rendered text."),b=s.indexOf(" applyLanguage();applyTheme();",a);assert.ok(a>=0&&b>a);return s.slice(a,b);}
const dictionary=new Map();
for(const line of source.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const names=["job-output","mcp-job-output","gha-output"],success="Displayed output copied. Nothing has been sent to an AI.",failure="Clipboard access is unavailable in this browser.";
function fixture(text="",src=source,mode="async"){
 const roots=[],formats=new WeakMap(),pagehide=[],observers=[],copies=[];
 let language="en";
 function node(tag){return {tag,id:"",className:"",type:"",value:"",textContent:"",hidden:false,disabled:false,open:false,children:[],parentElement:null,events:{},dataset:{},attributes:{},
  append(...items){for(const item of items)this.appendChild(item);},appendChild(item){item.parentElement=this;this.children.push(item);return item;},replaceChildren(...items){for(const old of this.children)old.parentElement=null;this.children=[];this.value="";for(const item of items)this.appendChild(item);},before(item){roots.push(item);item.parentElement=this.parentElement;},
  setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;},fire(k){return this.events[k]?.();},
  closest(q){for(let x=this;x;x=x.parentElement){if(q==="#job-panel"&&x.id==="job-panel")return x;if(q==="[hidden]"&&x.hidden)return x;}return null;}
 };}
 const panels={};for(const id of names){const panel=node("section");panel.id=id==="job-output"?"job-panel":id+"-panel";panels[id]=panel;roots.push(panel);const out=node("pre");out.id=id;out.textContent=text;panel.appendChild(out);}
 const ghaReport=node("section");ghaReport.id="gha-analysis";ghaReport.hidden=true;roots.push(ghaReport);
 function all(){return roots.flatMap(function walk(n){return [n,...n.children.flatMap(walk)];});}
 const get=id=>all().find(n=>n.id===id),document={getElementById:get,createElement:node},tr=k=>language==="ru"?(dictionary.get(k)??k):k;
 const window={bridgeSetUiText(n,k){delete n.dataset.uiFormat;n.dataset.uiText=k;formats.delete(n);n.textContent=tr(k);},bridgeSetUiFormat(n,f){delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,f);n.textContent=f(tr);},addEventListener(k,f){if(k==="pagehide")pagehide.push(f);}};
 // Inert controllable promises; no actual browser clipboard, runtime or network.
 const navigator=mode==="absent"?{}:{clipboard:{writeText(value){if(mode==="throw"){copies.push({value});throw Error("fixture failure");}return new Promise((resolve,reject)=>copies.push({value,resolve,reject}));}}};
 class MutationObserver{constructor(callback){this.callback=callback;}observe(target,options){observers.push({target,options,callback:this.callback});}}
 new Function("MutationObserver","document","window","formats","navigator",extract(src))(MutationObserver,document,window,formats,navigator);
 function view(id="job-output"){
  const n=s=>get(id+"-"+s),out=get(id);
  return {out,inp:n("search"),status:n("search-status"),results:n("matches"),prev:n("search-prev"),next:n("search-next"),range:n("search-range"),pager:n("search-pages"),copy:n("copy"),copyStatus:n("copy-status"),lineInput:n("line-number"),lineShow:n("line-show"),linePanel:n("line-navigation"),lineStatus:n("line-status"),lineWindow:n("line-window"),matchPanel:n("matching-line-controls"),matchSelect:n("matching-line-select"),matchShow:n("matching-line-show"),
   query(q){n("search").value=q;n("search").fire("input");},
   copyClick(){return n("copy").fire("click");},
   select(value){n("matching-line-select").value=String(value);n("matching-line-select").fire("change");},
   snapshot(){return {out:out.textContent,query:n("search").value,results:n("matches").textContent,resultsHidden:n("matches").hidden,status:n("search-status").textContent,pager:n("search-pages").hidden,range:n("search-range").textContent,prev:n("search-prev").disabled,next:n("search-next").disabled,copy:n("copy").disabled,copyHidden:n("copy").hidden,lineInput:n("line-number")?.value,lineWindow:n("line-window")?.textContent,lineHidden:n("line-window")?.hidden,lineStatus:n("line-status")?.textContent,linePanel:n("line-navigation")?.open,matchValue:n("matching-line-select")?.value,matchHidden:n("matching-line-controls")?.hidden,matchDisabled:n("matching-line-show")?.disabled};}
  };
 }
 return {get,view,panels,ghaReport,copies,hide:()=>pagehide.forEach(f=>f()),mutate(target){observers.filter(o=>o.target===target).forEach(o=>o.callback());},language(next){language=next;for(const n of all()){if(n.dataset.uiText)n.textContent=tr(n.dataset.uiText);const f=formats.get(n);if(f)n.textContent=f(tr);}}};
}
const sample=Array.from({length:151},(_,i)=>"warn "+(i+1)+"\ninfo "+(i+1)).join("\n");
async function complete(f,task,i=0,ok=true){if(ok)f.copies[i].resolve();else f.copies[i].reject(Error("fixture clipboard rejection"));await task;}
test("existing clipboard action copies exactly the displayed output, not search results",async()=>{
 const f=fixture(sample),v=f.view();v.query("warn");v.next.fire("click");const task=v.copyClick();assert.equal(f.copies.length,1);assert.equal(f.copies[0].value,sample);await complete(f,task);
 assert.equal(v.out.textContent,sample);assert.ok(v.results.textContent.startsWith("201: warn 101"));
});
test("actual delayed copy result cannot replace newer search count or matching page",async()=>{
 for(const id of names)for(const ok of [true,false]){
  const f=fixture(sample),v=f.view(id);v.query("warn");const task=v.copyClick();v.query("info");v.next.fire("click");const prior=v.snapshot();assert.match(prior.status,/Matching lines: 151 · Showing matches: 101–151/);
  await complete(f,task,0,ok);
  assert.deepEqual(v.snapshot(),prior,"copy result overwrote current search projection");
  assert.ok(v.copyStatus&&!v.copyStatus.hidden);assert.equal(v.copyStatus.textContent,ok?success:failure);assert.equal(v.copyStatus.attributes.role,"status");assert.equal(v.copyStatus.attributes["aria-live"],"polite");
 }
});
test("latest accepted local copy wins even if earlier promise settles later",async()=>{
 for(const id of names)for(const newestOk of [true,false]){
  const f=fixture(sample),v=f.view(id);v.query("warn");const first=v.copyClick(),second=v.copyClick(),prior=v.snapshot();
  assert.deepEqual(f.copies.map(c=>c.value),[sample,sample]);await complete(f,second,1,newestOk);
  assert.deepEqual(v.snapshot(),prior);assert.equal(v.copyStatus.textContent,newestOk?success:failure);
  await complete(f,first,0,!newestOk);assert.deepEqual(v.snapshot(),prior);assert.equal(v.copyStatus.textContent,newestOk?success:failure);
  const third=v.copyClick();assert.ok(v.copyStatus.hidden);assert.equal(v.copyStatus.textContent,"");await complete(f,third,2,newestOk);
 }
});
test("output replacement including identical text and pagehide reject late copy feedback",async()=>{
 for(const id of names)for(const same of [true,false]){
  const f=fixture(sample),v=f.view(id);v.query("warn");const task=v.copyClick();
  v.out.textContent=same?sample:"new output";f.mutate(v.out);v.query("new");const before=v.snapshot();await complete(f,task,0,false);
  assert.deepEqual(v.snapshot(),before);assert.ok(v.copyStatus&&v.copyStatus.hidden);assert.equal(v.copyStatus.textContent,"");
  const next=v.copyClick();f.hide();await complete(f,next,1,true);assert.ok(v.copyStatus.hidden);assert.equal(v.copyStatus.textContent,"");
 }
});
test("hidden output or alternate reviewed report never adds a completion message or new copy call",async()=>{
 for(const id of names){
  const f=fixture(sample),v=f.view(id);v.query("warn");const task=v.copyClick();f.panels[id].hidden=true;await complete(f,task);
  assert.ok(v.copyStatus&&v.copyStatus.hidden);assert.equal(v.copyStatus.textContent,"");
  await v.copyClick();assert.equal(f.copies.length,1);
 }
 const f=fixture(sample),v=f.view("gha-output");v.query("warn");const task=v.copyClick();f.ghaReport.hidden=false;await complete(f,task);assert.ok(v.copyStatus.hidden);await v.copyClick();assert.equal(f.copies.length,1);
});
test("synchronous clipboard failure and missing clipboard give local feedback without disturbing search",async()=>{
 for(const mode of ["throw","absent"]){
  const f=fixture(sample,source,mode),v=f.view();v.query("info");const before=v.snapshot();await v.copyClick();assert.deepEqual(v.snapshot(),before);
  assert.ok(v.copyStatus&&!v.copyStatus.hidden);assert.equal(v.copyStatus.textContent,failure);assert.equal(f.copies.length,mode==="throw"?1:0);
 }
});
test("RU/EN feedback retranslation, local selection, and previous context remain independent",async()=>{
 const f=fixture(sample),v=f.view();v.query("warn");v.select(15);v.matchShow.fire("click");const prior=v.snapshot();f.language("ru");
 const localized=v.snapshot();assert.ok(localized.lineWindow.includes("> 15: warn 8"));const task=v.copyClick();await complete(f,task);
 assert.deepEqual(v.snapshot(),localized);assert.equal(v.copyStatus.textContent,dictionary.get(success));
 f.language("en");assert.deepEqual(v.snapshot(),prior);assert.equal(v.copyStatus.textContent,success);
 v.out.textContent="new";f.mutate(v.out);assert.ok(v.copyStatus.hidden);assert.equal(v.copyStatus.textContent,"");
});
export {fixture,extract,dictionary,names,success,failure,sample,complete};
