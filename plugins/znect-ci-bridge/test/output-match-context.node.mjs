import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
function extract(s){const a=s.indexOf(" // Local output tools only operate on the bounded, already-rendered text."),b=s.indexOf(" applyLanguage();applyTheme();",a);assert.ok(a>=0&&b>a);return s.slice(a,b);}
const dictionary=new Map();
for(const line of source.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dictionary.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const names=["job-output","mcp-job-output","gha-output"];
function fixture(text="",src=source){
 const roots=[],formats=new WeakMap(),pagehide=[],observers=[];
 let language="en";
 function node(tag){return {tag,id:"",className:"",type:"",value:"",textContent:"",hidden:false,disabled:false,open:false,children:[],parentElement:null,events:{},dataset:{},attributes:{},
  append(...items){for(const item of items)this.appendChild(item);},appendChild(item){item.parentElement=this;this.children.push(item);return item;},replaceChildren(...items){for(const old of this.children)old.parentElement=null;this.children=[];this.value="";for(const item of items)this.appendChild(item);},before(item){roots.push(item);item.parentElement=this.parentElement;},
  setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;},fire(k){this.events[k]?.();},
  closest(q){for(let x=this;x;x=x.parentElement){if(q==="#job-panel"&&x.id==="job-panel")return x;if(q==="[hidden]"&&x.hidden)return x;}return null;}
 };}
 const panels={};for(const id of names){const panel=node("section");panel.id=id==="job-output"?"job-panel":id+"-panel";panels[id]=panel;roots.push(panel);const out=node("pre");out.id=id;out.textContent=text;panel.appendChild(out);}
 const ghaReport=node("section");ghaReport.id="gha-analysis";ghaReport.hidden=true;roots.push(ghaReport);
 function all(){return roots.flatMap(function walk(n){return [n,...n.children.flatMap(walk)];});}
 const get=id=>all().find(n=>n.id===id),document={getElementById:get,createElement:node},tr=k=>language==="ru"?(dictionary.get(k)??k):k;
 const window={bridgeSetUiText(n,k){delete n.dataset.uiFormat;n.dataset.uiText=k;formats.delete(n);n.textContent=tr(k);},bridgeSetUiFormat(n,f){delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,f);n.textContent=f(tr);},addEventListener(k,f){if(k==="pagehide")pagehide.push(f);}};
 class MutationObserver{constructor(callback){this.callback=callback;}observe(target,options){observers.push({target,options,callback:this.callback});}}
 new Function("MutationObserver","document","window","formats",extract(src))(MutationObserver,document,window,formats);
 function view(id="job-output"){
  const n=s=>get(id+"-"+s),out=get(id);
  return {out,inp:n("search"),status:n("search-status"),results:n("matches"),prev:n("search-prev"),next:n("search-next"),range:n("search-range"),pager:n("search-pages"),copy:n("copy"),lineInput:n("line-number"),lineShow:n("line-show"),linePanel:n("line-navigation"),lineStatus:n("line-status"),lineWindow:n("line-window"),matchPanel:n("matching-line-controls"),matchSelect:n("matching-line-select"),matchShow:n("matching-line-show"),
   query(q){n("search").value=q;n("search").fire("input");},
   manual(value){n("line-number").value=value;n("line-number").fire("input");n("line-show").fire("click");},
   select(value){assert.ok(n("matching-line-select"),"missing matching-line selector");n("matching-line-select").value=String(value);n("matching-line-select").fire("change");},
   options(){return n("matching-line-select")?.children.map(x=>x.value);},
   snapshot(){return {out:out.textContent,query:n("search").value,results:n("matches").textContent,resultsHidden:n("matches").hidden,status:n("search-status").textContent,pager:n("search-pages").hidden,range:n("search-range").textContent,prev:n("search-prev").disabled,next:n("search-next").disabled,copy:n("copy").disabled,copyHidden:n("copy").hidden,lineInput:n("line-number")?.value,lineWindow:n("line-window")?.textContent,lineHidden:n("line-window")?.hidden,lineStatus:n("line-status")?.textContent,linePanel:n("line-navigation")?.open};}
  };
 }
 return {get,view,panels,ghaReport,hide:()=>pagehide.forEach(f=>f()),mutate(target){observers.filter(o=>o.target===target).forEach(o=>o.callback());},language(next){language=next;for(const n of all()){if(n.dataset.uiText)n.textContent=tr(n.dataset.uiText);const f=formats.get(n);if(f)n.textContent=f(tr);}}};
}
const sample=Array.from({length:251},(_,i)=>"warn "+(i+1)+"\ninfo "+(i+1)).join("\n");
const expected=(first,n)=>["",...Array.from({length:n},(_,i)=>String(first+2*i))];
const shown=n=>"> "+n+": ";
test("ordinary manual context still works; other views do not gain any matching-line context controls",()=>{
 const f=fixture(sample),v=f.view();
 v.manual("10");assert.equal(v.lineStatus.textContent,"Displayed lines: 5–15 / 502 · Selected displayed line: 10");assert.equal(v.lineWindow.textContent.split("\n")[5],"> 10: info 5");
 assert.equal(f.view("mcp-job-output").matchPanel,undefined);assert.equal(f.view("gha-output").matchPanel,undefined);
});
test("current page offers only exact displayed match lines; explicit context uses existing local window",()=>{
 const f=fixture(sample),v=f.view();assert.ok(v.matchPanel&&v.matchSelect&&v.matchShow,"missing local matching-line controls");assert.ok(v.matchPanel.hidden&&v.matchShow.disabled);v.query("WARN");
 assert.equal(v.matchPanel.hidden,false);assert.deepEqual(v.options(),expected(1,100));assert.equal(v.matchSelect.value,"");assert.equal(v.matchShow.disabled,true);
 const prior=v.snapshot();v.select(199);assert.equal(v.matchShow.disabled,false);assert.equal(v.lineWindow.hidden,true);v.matchShow.fire("click");
 assert.equal(v.linePanel.open,true);assert.equal(v.lineInput.value,"199");assert.equal(v.lineStatus.textContent,"Displayed lines: 194–204 / 502 · Selected displayed line: 199");assert.ok(v.lineWindow.textContent.split("\n").some(x=>x==="> 199: warn 100"));
 const now=v.snapshot();for(const key of ["out","query","results","resultsHidden","status","pager","range","prev","next","copy","copyHidden"])assert.equal(now[key],prior[key],key);
});
test("next and previous search pages reset selection; out-of-page and fabricated lines never open context",()=>{
 const f=fixture(sample),v=f.view();v.query("warn");assert.ok(v.matchPanel,"missing selector");v.select(199);v.next.fire("click");
 assert.deepEqual(v.options(),expected(201,100));assert.equal(v.matchSelect.value,"");assert.ok(v.matchShow.disabled);
 v.select(199);v.matchShow.fire("click");assert.ok(v.lineWindow.hidden);
 v.query("warn");v.next.fire("click");v.select(203);v.matchShow.fire("click");assert.ok(v.lineWindow.textContent.includes(shown(203)));
 v.next.fire("click");assert.deepEqual(v.options(),expected(401,51));assert.equal(v.matchSelect.value,"");assert.ok(v.matchShow.disabled);v.select(501);v.matchShow.fire("click");assert.ok(v.lineWindow.textContent.includes(shown(501)));
 v.prev.fire("click");assert.deepEqual(v.options(),expected(201,100));assert.equal(v.matchSelect.value,"");v.manual("2");assert.ok(v.lineWindow.textContent.includes(shown(2)));
});
test("zero/one/oversize contexts and Unicode match retain old bounded local behavior",()=>{
 const f=fixture("first\n"+"İ".repeat(700)+"😀needle"+"x".repeat(400)+"\nlast"),v=f.view();v.query("needle");assert.ok(v.matchPanel,"missing selector");assert.deepEqual(v.options(),["","2"]);assert.equal(v.pager.hidden,true);v.select(2);v.matchShow.fire("click");assert.match(v.lineStatus.textContent,/Selected displayed line: 2$/);assert.ok(v.lineWindow.textContent.includes(shown(2)));assert.ok(v.lineWindow.textContent.split("\n")[1].endsWith("…"));
 v.query("absent");assert.ok(v.matchPanel.hidden&&v.matchShow.disabled);assert.deepEqual(v.options(),[]);v.query("");assert.ok(v.matchPanel.hidden);
 v.out.textContent="x".repeat(600001);f.mutate(v.out);v.query("x");assert.ok(v.matchPanel.hidden);assert.equal(v.status.textContent,"Displayed output is too large for local search.");
});
test("stale query, changed return before observer, hidden ancestor, output and pagehide cannot show stale context",()=>{
 const f=fixture(sample),v=f.view();v.query("warn");assert.ok(v.matchPanel,"missing selector");v.select(1);v.inp.value="info";v.matchShow.fire("click");assert.ok(v.matchPanel.hidden&&v.lineWindow.hidden);
 v.query("warn");v.select(1);v.out.textContent="no match\nwarn changed";v.matchShow.fire("click");assert.ok(v.matchPanel.hidden&&v.lineWindow.hidden);
 v.out.textContent=sample;f.mutate(v.out);v.query("warn");v.select(1);f.panels["job-output"].hidden=true;f.mutate(f.panels["job-output"]);v.matchShow.fire("click");assert.ok(v.matchPanel.hidden&&v.lineWindow.hidden);
 f.panels["job-output"].hidden=false;v.query("warn");v.select(1);v.out.textContent="new";f.mutate(v.out);v.matchShow.fire("click");assert.ok(v.matchPanel.hidden&&v.lineWindow.hidden);
 v.out.textContent=sample;f.mutate(v.out);v.query("warn");v.select(1);f.hide();v.matchShow.fire("click");assert.ok(v.matchPanel.hidden&&v.lineWindow.hidden);
});
test("same-count change in matching coordinates or excerpts, tampered text and hidden parent fail closed before observer",()=>{
 for(const changed of ["x\nwarn A\nwarn B","warn C\nx\nwarn B"]){
  const f=fixture("warn A\nx\nwarn B"),v=f.view();v.query("warn");assert.ok(v.matchPanel);v.select(1);v.out.textContent=changed;v.matchShow.fire("click");assert.ok(v.matchPanel.hidden&&v.lineWindow.hidden);
 }
 const f=fixture("warn A\nx\nwarn B"),v=f.view();v.query("warn");v.select(1);v.results.textContent="1: altered";v.matchShow.fire("click");assert.ok(v.matchPanel.hidden&&v.lineWindow.hidden);
 v.query("warn");v.select(1);f.panels["job-output"].hidden=true;v.matchShow.fire("click");assert.ok(v.matchPanel.hidden&&v.lineWindow.hidden);
});
test("RU/EN retains explicit selection and exact coordinates, no automatic context activation",()=>{
 const f=fixture(sample),v=f.view();v.query("warn");assert.ok(v.matchPanel,"missing selector");v.select(31);f.language("ru");assert.equal(v.matchSelect.value,"31");assert.equal(v.matchShow.textContent,"Показать контекст строки");assert.equal(v.matchSelect.children[0].textContent,"Выберите совпадающую строку");assert.equal(v.lineWindow.hidden,true);
 f.language("en");assert.equal(v.matchSelect.value,"31");assert.equal(v.matchSelect.children[0].textContent,"Choose a matching line");v.matchShow.fire("click");assert.ok(v.lineWindow.textContent.includes("> 31: warn 16"));
});
export {fixture,extract,dictionary,names,sample,expected};
