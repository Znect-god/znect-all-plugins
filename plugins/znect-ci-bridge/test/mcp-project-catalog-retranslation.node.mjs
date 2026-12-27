import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const ui=read("mcp-panel.ts"),prefs=read("ui-preferences.ts");
function section(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const renderer=section(ui,"  function catalogView(){","  function checkCatalog(){");
const translationSource=section(prefs," function translate(key){"," // Native meter pairs");
const formatSource=section(prefs," var formats=new WeakMap();"," // Native fieldset names");
const languageSource=section(prefs," function applyLanguage(){"," function applyTheme(){");
const words=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
class Node{
 constructor(tag="",text=""){this.tag=tag;this.textContent=text;this.className="";this.children=[];this.listeners={};this.dataset={};this.value="";this.attrs={};}
 appendChild(n){this.children.push(n);return n;}
 replaceChildren(...items){this.children=items;}
 addEventListener(k,f){this.listeners[k]=f;}
 setAttribute(k,v){this.attrs[k]=String(v);}
 getAttribute(k){return this.attrs[k]??null;}
}
const flatten=n=>[n,...n.children.flatMap(flatten)];
const knownLabels={success:"Observed success",failed:"Observed failure",other:"Observed other status",tied:"Multiple runs share the latest observed date; no single latest run is confirmed.",undated:"No dated run in sample",unavailable:"History unavailable",unchecked:"Not checked"};
const ghaLabel="Open GitHub Actions connection to inspect its history.";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
function row(n,kind){
 const name=String.fromCharCode(65+n)+" project";
 const value={key:"key-"+n,name,project:"project-"+n,connection:"connection-"+n,provider:kind==="gha"?"github-actions":"circleci"};
 if(kind==="unchecked"||kind==="gha")return {row:value,kind};
 const checked=Date.UTC(2026,0,n+1,3,0);
 if(kind==="unavailable")return {row:value,kind,data:{group:kind,checked}};
 const run={id:id(n+1),status:kind==="success"?"success":kind==="failed"?"failed":"queued",at:Date.UTC(2026,0,n+1,2,0)};
 const data={group:kind,checked,latest:["tied","undated"].includes(kind)?null:run,observed:n+1,runs:[run]};
 return {row:value,kind,data};
}
function freeze(o){if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
function session(entries,locale="en",opts={}){
 const nodes=new Map(),get=k=>{if(!nodes.has(k))nodes.set(k,new Node());return nodes.get(k);};
 const root={lang:locale},language={value:locale},window={};
 const doc={querySelectorAll(selector){
   const key=selector==="[data-ui-text]"?"uiText":selector==="[data-ui-format]"?"uiFormat":null;
   if(!key)return [];
   return [...new Set([...nodes.values()].flatMap(flatten))].filter(n=>Object.hasOwn(n.dataset,key));
 }};
 const evaluateLanguage=new Function("window","root","language","document","words",translationSource+formatSource+languageSource+"\nreturn applyLanguage;")(window,root,language,doc,words);
 const map=new Map(entries.filter(x=>x.data).map(x=>[x.row.key,freeze(x.data)])),catalog=entries.map(x=>freeze(x.row));
 for(const [key,value] of [["search",opts.query??""],["provider",opts.provider??"all"],["status-filter",opts.filter??"all"],["sort",opts.sort??"name"]])get("mcp-center-"+key).value=value;
 const forbidden=()=>{throw Error("No job, project or provider action may execute in local fixture");};
 const fn=new Function("get","catalog","catalogObservations","catalogPage","element","window","openCatalog","verifiedAccess","active",renderer+"\nreturn {renderCatalog,catalogView};")(get,catalog,map,opts.page??0,(tag,txt="")=>new Node(tag,txt),window,forbidden,true,false);
 const before=JSON.stringify(entries);fn.renderCatalog();
 const snapshot=()=>{
  const cards=get("mcp-center-rows").children.filter(n=>n.className==="run").map(n=>{
   const all=flatten(n),button=all.find(x=>x.tag==="button");
   assert.equal(typeof button.listeners.click,"function");return {text:all.map(x=>x.textContent).filter(Boolean),buttonSource:button.listeners.click.toString()};
  });
  assert.equal(JSON.stringify(entries),before,"input observations unchanged");
  return {cards,page:get("mcp-center-page").textContent,prev:get("mcp-center-prev").disabled,next:get("mcp-center-next").disabled};
 };
 return {snapshot,switchTo(l){language.value=l;evaluateLanguage();return snapshot();}};
}
function expectCard(card,entry,locale){
 const tr=k=>locale==="ru"?(words[k]??k):k;
 const {row:r,data}=entry,txt=card.text;
 assert.ok(txt.includes(r.name));assert.ok(txt.includes(r.provider+" · "+r.connection));
 assert.ok(txt.includes(tr(r.provider==="github-actions"?ghaLabel:knownLabels[data?.group??"unchecked"])),r.name);
 assert.equal(txt.at(-1),tr("Open project"));
 if(data){
  assert.ok(txt.includes(tr("Checked at")+": "+new Date(data.checked).toLocaleString()),r.name);
  if(data.observed!==undefined)assert.ok(txt.includes(tr("Observed sample")+": "+data.observed+"/5"),r.name);
  if(data.latest)assert.ok(txt.includes(tr("Latest dated run in a limited sample")+": "+tr(data.latest.status)+" · "+new Date(data.latest.at).toLocaleString()),r.name);
  if(data.runs?.length)for(const item of data.runs)assert.ok(txt.includes(tr(item.status)+" · "+(item.at===null?tr("Run date unavailable"):new Date(item.at).toLocaleString())+" · "+item.id),r.name);
 }else assert.ok(!txt.some(s=>s.startsWith(tr("Checked at")+":")||s.startsWith(tr("Observed sample")+":")),r.name);
}
function expectPage(snapshot,entries,locale){assert.equal(snapshot.cards.length,entries.length);entries.forEach((e,i)=>expectCard(snapshot.cards[i],e,locale));}
test("initial human catalog rendering retains row data, labels and controls",()=>{
 const entries=[row(0,"success"),row(1,"failed"),row(2,"tied")],s=session(entries),initial=s.snapshot();
 expectPage(initial,entries,"en");assert.equal(initial.page,"Page 1/1 · Connections: 3");assert.ok(initial.prev&&initial.next);
});
test("EN→RU→EN preserves per-card success, failure, timestamps, samples and latest/status history",()=>{
 const entries=[row(0,"success"),row(1,"failed"),row(2,"other")],s=session(entries),initial=s.snapshot();
 expectPage(s.switchTo("ru"),entries,"ru");
 const roundtrip=s.switchTo("en");expectPage(roundtrip,entries,"en");assert.deepEqual(roundtrip,initial);
});
test("last unchecked card cannot crash retranslation or erase preceding observations",()=>{
 const entries=[row(0,"success"),row(1,"failed"),row(2,"unchecked")],s=session(entries);
 assert.doesNotThrow(()=>{expectPage(s.switchTo("ru"),entries,"ru");expectPage(s.switchTo("en"),entries,"en");});
});
test("last unavailable card cannot turn earlier latest/sample callbacks into missing-data exceptions",()=>{
 const entries=[row(0,"failed"),row(1,"tied"),row(2,"unavailable")],s=session(entries,"ru"),original=s.snapshot();
 assert.doesNotThrow(()=>expectPage(s.switchTo("en"),entries,"en"));
 assert.deepEqual(s.switchTo("ru"),original);
});
test("mixed Github informational row, unknown and nonlatest states remain independently labeled",()=>{
 const entries=[row(0,"tied"),row(1,"unchecked"),row(2,"undated"),row(3,"gha")],s=session(entries);
 expectPage(s.switchTo("ru"),entries,"ru");expectPage(s.switchTo("en"),entries,"en");
});
test("existing page slicing and status filtering stay local and correct after language changes",()=>{
 const entries=[row(0,"success"),row(1,"failed"),row(2,"success"),row(3,"failed"),row(4,"unavailable"),row(5,"unchecked"),row(6,"success")];
 const s=session(entries,"en",{page:1}),en=s.snapshot();
 expectPage(en,entries.slice(5),"en");assert.equal(en.page,"Page 2/2 · Connections: 7");assert.ok(!en.prev&&en.next);
 expectPage(s.switchTo("ru"),entries.slice(5),"ru");assert.deepEqual(s.switchTo("en"),en);
 const filtered=session(entries,"en",{filter:"success"}),chosen=entries.filter(x=>x.kind==="success");
 expectPage(filtered.switchTo("ru"),chosen,"ru");expectPage(filtered.switchTo("en"),chosen,"en");
});
test("independent row-state matrix survives actual local just-in-place localization function reruns",()=>{
 const types=["success","failed","tied","unavailable","unchecked","gha"];let cases=0,positions=0;
 for(const a of types)for(const b of types)for(const c of types){
  const rows=[row(0,a),row(1,b),row(2,c)],s=session(rows),baseline=s.snapshot();
  expectPage(s.switchTo("ru"),rows,"ru");expectPage(s.switchTo("en"),rows,"en");assert.deepEqual(s.snapshot(),baseline);
  cases++;positions+=rows.length;
 }
 assert.equal(cases,216);assert.equal(positions,648);
});

