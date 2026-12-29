import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
const dict=new Map();
for(const line of source.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
function extract(s){const a=s.indexOf(" // Local output tools only operate on the bounded, already-rendered text."),b=s.indexOf(" applyLanguage();applyTheme();",a);assert.ok(a>=0&&b>a);return s.slice(a,b);}
const owners={"job-output":"job-panel","mcp-job-output":"mcp-job-panel","gha-output":"gha-browser","export-preview":"export-panel","mcp-output":"mcp-details-panel"};
const oldIds=["job-output","mcp-job-output","gha-output"],reviewIds=["export-preview","mcp-output"];
function fixture(json="",src=source,initialHidden=false){
 const roots=[],formats=new WeakMap(),pagehide=[],observers=[],plain=new WeakMap(),originalActions=[];
 let language="en",clipboardCalls=0,existingActions=0;
 function node(tag){return {tag,id:"",className:"",type:"",value:"",textContent:"",hidden:false,disabled:false,open:false,children:[],parentElement:null,events:{},dataset:{},attributes:{},
  append(...items){items.forEach(v=>this.appendChild(v));},appendChild(item){item.parentElement=this;this.children.push(item);return item;},replaceChildren(...items){for(const old of this.children)old.parentElement=null;this.children=[];this.value="";items.forEach(item=>this.appendChild(item));},
  before(item){const p=this.parentElement,i=p.children.indexOf(this);assert.ok(i>=0);item.parentElement=p;p.children.splice(i,0,item);},
  setAttribute(k,v){this.attributes[k]=String(v);},addEventListener(k,f){this.events[k]=f;},removeEventListener(k,f){if(this.events[k]===f)delete this.events[k];},fire(k){return this.events[k]?.();},
  closest(q){for(let x=this;x;x=x.parentElement){if(q==="[hidden]"&&x.hidden)return x;if(q==="#"+x.id)return x;}return null;}
 };}
 const panels={},output={};
 for(const [id,owner] of Object.entries(owners)){
  const p=node("section");p.id=owner;p.hidden=initialHidden&&reviewIds.includes(id);roots.push(p);panels[id]=p;
  const n=node("pre");n.id=id;n.textContent=json;p.appendChild(n);output[id]=n;
  if(reviewIds.includes(id))for(const action of id==="export-preview"?["export-copy","export-save","export-cancel"]:["mcp-copy-json","mcp-save-json"]){
    const button=node("button");button.id=action;button.addEventListener("click",()=>existingActions++);p.appendChild(button);originalActions.push(button);
  }
 }
 const gha=node("section");gha.id="gha-analysis";gha.hidden=true;roots.push(gha);
 function all(){return roots.flatMap(function walk(n){return [n,...n.children.flatMap(walk)];});}
 const get=id=>all().find(n=>n.id===id),document={getElementById:get,createElement:node},tr=k=>language==="ru"?(dict.get(k)??k):k;
 const window={bridgeSetUiText(n,k){delete n.dataset.uiFormat;n.dataset.uiText=k;plain.set(n,k);formats.delete(n);n.textContent=tr(k);},bridgeSetUiFormat(n,f){delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,f);plain.delete(n);n.textContent=f(tr);},addEventListener(k,f){if(k==="pagehide")pagehide.push(f);}};
 const navigator={clipboard:{writeText(){clipboardCalls++;return Promise.resolve();}}};
 class MutationObserver{constructor(fn){this.fn=fn;this.records=[];this.targets=[];observers.push(this);}observe(target,options){this.targets.push({target,options});}takeRecords(){return this.records.splice(0);}}
 // Exact observed elements and pending records, dispatched only in the fixture.
 const queue=target=>{for(const observer of observers)if(observer.targets.some(t=>t.target===target))observer.records.push({target});};
 const flush=()=>{for(const observer of observers){const records=observer.takeRecords();if(records.length)observer.fn(records);}};
 new Function("MutationObserver","document","window","formats","navigator",extract(src))(MutationObserver,document,window,formats,navigator);
 function view(id){
  const n=s=>get(id+"-"+s);
  return {out:output[id],box:n("tools"),input:n("search"),status:n("search-status"),results:n("matches"),prev:n("search-prev"),next:n("search-next"),range:n("search-range"),pager:n("search-pages"),copy:n("copy"),copyStatus:n("copy-status"),linePanel:n("line-navigation"),
   query(q){assert.ok(n("search"),"missing local reviewed JSON search");n("search").value=q;n("search").fire("input");},
   snapshot(){return {raw:output[id].textContent,box:n("tools")?.hidden,q:n("search")?.value,status:n("search-status")?.textContent,results:n("matches")?.textContent,resultsHidden:n("matches")?.hidden,range:n("search-range")?.textContent,pager:n("search-pages")?.hidden,prev:n("search-prev")?.disabled,next:n("search-next")?.disabled,copy:!!n("copy"),copyStatus:!!n("copy-status"),line:!!n("line-navigation")};}
  };
 }
 return {get,view,panels,output,observers,originalActions,queue,flush,hide:()=>pagehide.forEach(f=>f()),counts:()=>({clipboardCalls,existingActions}),replace(id,text,pending=false){output[id].textContent=text;queue(output[id]);if(!pending)flush();},visibility(id,hidden,pending=false){panels[id].hidden=hidden;queue(panels[id]);if(!pending)flush();},lang(v){language=v;for(const n of all()){if(n.dataset.uiText!==undefined)n.textContent=tr(plain.get(n)??n.dataset.uiText);const f=formats.get(n);if(f&&n.dataset.uiFormat)n.textContent=f(tr);}}};
}
const json='{"unchanged":true,\n  "result": "FAIL exact observed line",\n  "item": "OK"\n}';
function reviewOnly(v){
 assert.ok(v.box,"missing reviewed local search panel");assert.ok(v.input&&v.results&&v.pager);
 assert.equal(v.copy,undefined);assert.equal(v.copyStatus,undefined);assert.equal(v.linePanel,undefined);
 assert.equal(v.input.maxLength,160);
}
function cleared(v){
 assert.equal(v.input.value,"");assert.equal(v.status.textContent,"");assert.equal(v.results.textContent,"");assert.ok(v.results.hidden);assert.ok(v.pager.hidden&&v.prev.disabled&&v.next.disabled);assert.equal(v.range.textContent,"");
}
test("Web reviewed JSON gets only a human-controlled local search, not an extra export/copy or line control",()=>{
 const f=fixture(json),v=f.view("export-preview");reviewOnly(v);assert.equal(v.box.hidden,false);cleared(v);
 const original=f.originalActions.slice();v.query("FAIL");
 assert.equal(v.status.textContent,"Matching lines: 1");assert.equal(v.results.textContent,'2:   "result": "FAIL exact observed line",');
 assert.equal(v.out.textContent,json);assert.deepEqual(f.originalActions,original);assert.deepEqual(f.counts(),{clipboardCalls:0,existingActions:0});
});
test("human MCP reviewed exact JSON supports the same local-only review without new MCP calls or copy",()=>{
 const f=fixture(json),v=f.view("mcp-output");reviewOnly(v);v.query("item");
 assert.equal(v.results.textContent,'3:   "item": "OK"');assert.equal(v.status.textContent,"Matching lines: 1");
 assert.equal(v.out.textContent,json);assert.deepEqual(f.counts(),{clipboardCalls:0,existingActions:0});
});
test("reviewed JSON search navigates all returned matching lines in exact bounded pages",()=>{
 const text=Array.from({length:251},(_,i)=>'  "error": "case '+String(i+1).padStart(3,"0")+'",').join("\n");
 for(const id of reviewIds){const v=fixture(text).view(id);reviewOnly(v);v.query("error");assert.equal(v.range.textContent,"Matching line range: 1–100 / 251");assert.equal(v.results.textContent.split("\n").length,100);
 v.next.fire("click");assert.equal(v.range.textContent,"Matching line range: 101–200 / 251");assert.ok(v.results.textContent.startsWith('101:   "error": "case 101",'));
 v.next.fire("click");assert.equal(v.range.textContent,"Matching line range: 201–251 / 251");assert.ok(v.results.textContent.endsWith('251:   "error": "case 251",'));assert.equal(v.next.disabled,true);assert.equal(v.out.textContent,text);}
});
test("empty, absent and oversized output never pretends that the whole report was searched",()=>{
 const f=fixture(""),v=f.view("export-preview");reviewOnly(v);assert.equal(v.box.hidden,true);
 f.replace("export-preview",json);assert.equal(v.box.hidden,false);v.query("never");assert.equal(v.status.textContent,"Matching lines: 0");assert.ok(v.results.hidden);
 f.replace("export-preview","x".repeat(600001));v.query("x");assert.equal(v.status.textContent,"Displayed output is too large for local search.");assert.ok(v.results.hidden&&v.pager.hidden);
 f.replace("export-preview","");assert.equal(v.box.hidden,true);cleared(v);
});
test("hiding, re-showing, replacing even identical JSON, and pagehide clear old local review projections",()=>{
 for(const id of reviewIds){
  const f=fixture(json),v=f.view(id);reviewOnly(v);v.query("FAIL");assert.ok(!v.results.hidden);
  f.visibility(id,true);cleared(v);assert.equal(v.box.hidden,true);
  f.visibility(id,false);cleared(v);assert.equal(v.box.hidden,false);
  v.query("FAIL");f.replace(id,json);cleared(v);assert.equal(v.out.textContent,json);
  v.query("FAIL");f.hide();cleared(v);assert.equal(v.box.hidden,true);
 }
});
test("pending same-count replacement or hidden owner invalidates the old page even before observer delivery",()=>{
 const text=Array.from({length:110},(_,i)=>"match old "+i).join("\n"),replaced=Array.from({length:110},(_,i)=>"match new "+i).join("\n");
 for(const id of reviewIds){
  const f=fixture(text),v=f.view(id);reviewOnly(v);v.query("match");assert.ok(!v.pager.hidden);
  f.replace(id,replaced,true);v.next.fire("click");cleared(v);assert.equal(v.out.textContent,replaced);f.flush();
  v.query("match");assert.ok(v.results.textContent.includes("match new 0"));f.visibility(id,true,true);v.next.fire("click");cleared(v);assert.equal(v.box.hidden,true);f.flush();
  f.visibility(id,false);cleared(v);assert.equal(v.box.hidden,false);
 }
});
test("review scope RU/EN and prior three output modes remain separate",()=>{
 const f=fixture(json),v=f.view("mcp-output");reviewOnly(v);v.query("FAIL");
 f.lang("ru");assert.equal(v.status.textContent,"Совпадающие строки: 1");assert.equal(v.results.textContent,'2:   "result": "FAIL exact observed line",');
 assert.ok(v.box.children.some(n=>n.textContent==="Поиск только по показанному JSON для проверки, не по полному отчёту провайдера."));
 f.lang("en");assert.equal(v.status.textContent,"Matching lines: 1");
 for(const id of oldIds){const old=f.view(id);assert.ok(old.copy&&old.copyStatus);old.query("FAIL");assert.equal(old.results.textContent,v.results.textContent);assert.equal(old.out.textContent,json);}
 assert.ok(f.view("job-output").linePanel);assert.equal(f.view("mcp-job-output").linePanel,undefined);assert.equal(f.view("gha-output").linePanel,undefined);
});
export {fixture,extract,reviewIds,oldIds,json};
