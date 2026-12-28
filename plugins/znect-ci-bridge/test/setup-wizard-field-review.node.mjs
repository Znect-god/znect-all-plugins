import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const html=readFileSync(new URL("../documentation/SETUP_WIZARD.html",import.meta.url),"utf8");
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
assert.equal(scripts.length,2);
const Setup=runInNewContext(scripts[0]+"\nSetup",{TextEncoder});

function row(i){return {name:"Fixture "+i,id:"example-"+i,repository:"demo/app-"+i,projectSlug:"gh/demo/app-"+i,connectionId:"conn-"+i};}
function registry(n,complex=[]){
 const r=JSON.parse(Setup.generate(Array.from({length:n},(_,i)=>row(i+1))).json);
 for(const i of complex){
  r.projects[i-1].connections.push({id:"alt-"+i,provider:"circleci",projectSlug:"circleci/demo-org/demo-"+i});
 }
 Setup.importRegistry(JSON.stringify(r));
 return r;
}

function fixture(override={}){
 const doc={activeElement:null,documentElement:{lang:"en"}};
 class Node {
  constructor(tag){this.tag=tag;this.children=[];this.parent=null;this.dataset={};this.attrs={};this.listeners={};this.value="";this._text="";this.disabled=false;this.readOnly=false;this.hidden=false;this.open=false;}
  append(...items){for(const n of items){n.parent=this;this.children.push(n);}}
  replaceChildren(...items){for(const n of this.children)n.parent=null;this.children=[];this.append(...items);}
  set textContent(v){this._text=String(v);this.replaceChildren();}
  get textContent(){return this._text+this.children.map(x=>x.textContent).join("");}
  contains(n){return n===this||this.children.some(x=>x.contains(n));}
  querySelectorAll(s){const matches=n=>s==="[data-l10n]"?Object.hasOwn(n.dataset,"l10n"):s==="[data-l10n-format]"?Object.hasOwn(n.dataset,"l10nFormat"):n.tag===s;return this.children.flatMap(n=>[...(matches(n)?[n]:[]),...n.querySelectorAll(s)]);}
  querySelector(s){return this.querySelectorAll(s)[0]??null;}
  setAttribute(k,v){this.attrs[k]=String(v);}
  removeAttribute(k){delete this.attrs[k];}
  getAttribute(k){return this.attrs[k]??null;}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
  fire(type){for(const fn of this.listeners[type]??[])fn({target:this});}
  focus(){if(!this.disabled)doc.activeElement=this;}
  remove(){if(this.contains(doc.activeElement))doc.activeElement=doc.body;const p=this.parent;if(p)p.children.splice(p.children.indexOf(this),1);this.parent=null;}
 }
 doc.body=new Node("body");doc.activeElement=doc.body;
 const ids=Object.fromEntries(["wizard-language","mode","status","projects","registry","variables","changes","download","instructions","add","import-json","import","backup","generate","field-review","field-review-rows","registry-variable-review","registry-variable-review-summary","registry-variable-review-list","backup-feedback","download-feedback","membership-review","membership-review-rows","draft-capacity","import-feedback"].map(id=>[id,new Node(id)]));
 ids["wizard-language"].value="en";ids.mode.value="standard";ids["field-review"].hidden=true;
 for(const n of Object.values(ids))doc.body.append(n);
 doc.getElementById=id=>{assert.ok(ids[id],"unexpected DOM request "+id);return ids[id];};
 doc.createElement=tag=>new Node(tag);doc.querySelectorAll=s=>doc.body.querySelectorAll(s);
 const noop=()=>{throw Error("unexpected side effect");};
 let confirm=true;
 runInNewContext(scripts[1],{TextEncoder,document:doc,window:{addEventListener(){},confirm(){return confirm;}},
  navigator:{language:"en"},localStorage:{getItem:()=>null,setItem(){}},Setup:{...Setup,...override},
  fetch:noop,XMLHttpRequest:noop,URL:{createObjectURL:noop},Blob:noop,setTimeout:noop});
 const list=()=>ids.projects.children, field=(group,key)=>group.querySelectorAll("input").find(n=>n.dataset.field===key);
 const set=(group,key,value)=>{const input=field(group,key);assert.ok(input);input.value=value;input.fire("input");};
 const fill=(group,r)=>{for(const [k,v] of Object.entries(r))set(group,k,v);};
 const gen=()=>{ids.generate.focus();ids.generate.fire("click");};
 const add=()=>{ids.add.fire("click");return list().at(-1);};
 const remove=group=>{const b=group.querySelector("button");b.focus();b.fire("click");};
 const imp=value=>{ids["import-json"].value=typeof value==="string"?value:JSON.stringify(value);ids.import.focus();ids.import.fire("click");};
 const lang=x=>{ids["wizard-language"].value=x;ids["wizard-language"].fire("change");};
 const marked=()=>list().filter(g=>g.getAttribute("aria-invalid")==="true");
 return {doc,ids,list,field,set,fill,gen,add,remove,imp,lang,marked,setConfirm:x=>confirm=x};
}
const review=f=>f.ids["field-review"],rows=f=>f.ids["field-review-rows"];
const sections=f=>rows(f).children.filter(n=>n.tag==="section");
function observed(f){
 return sections(f).map(s=>[s.querySelector("h3").textContent,s.querySelectorAll("dt").map(n=>n.textContent),s.querySelectorAll("dd").map(n=>n.textContent)]);
}
function checkGenerated(f,original,edits,additions=[],removals=[]){
 const expected=Setup.editRegistry(original,edits,additions,removals),c=expected.changes;
 assert.equal(f.ids.registry.value,expected.json);
 assert.equal(f.ids.variables.value,JSON.stringify(expected.variables,null,2));
 const summary=JSON.stringify({added:c.added,edited:c.edited,removed:c.removed,project_count:JSON.parse(expected.json).projects.length},null,2);
 assert.equal(f.ids.changes.value.split("\n").slice(0,-1).join("\n"),summary);
 assert.equal(f.ids.download.disabled,false);
}
test("new draft has no imported before/after to review",()=>{
 const f=fixture();f.fill(f.list()[0],row(1));f.gen();
 assert.equal(review(f).hidden,true);assert.equal(rows(f).children.length,0);
 assert.equal(f.ids.registry.value,Setup.generate([row(1)]).json);
});
test("exact changed name only, old/new shown before saving, existing result unchanged",()=>{
 const f=fixture(),r=registry(2);f.imp(r);const edited={...row(1),name:"Updated title"};
 f.set(f.list()[0],"name",edited.name);f.gen();
 assert.equal(review(f).hidden,false);
 assert.deepEqual(observed(f),[["Project ID: example-1",["Display name"],["Before: Fixture 1","After: Updated title"]]]);
 checkGenerated(f,r,[edited,row(2)]);
});
test("mixed complex and direct entries retain exact IDs; additions/removals remain only original summary",()=>{
 const f=fixture(),r=registry(5,[1,3]);f.imp(r);
 const e2={...row(2),repository:"demo/changed-2",projectSlug:"gh/demo/changed-2"},e5={...row(5),name:"Changed five"};
 f.set(f.list()[1],"repository",e2.repository);f.set(f.list()[1],"projectSlug",e2.projectSlug);
 f.remove(f.list()[3]);f.set(f.list()[3],"name",e5.name);f.fill(f.add(),row(6));f.gen();
 assert.deepEqual(observed(f),[
  ["Project ID: example-2",["GitHub owner/repository","Exact CircleCI project slug"],["Before: demo/app-2","After: demo/changed-2","Before: gh/demo/app-2","After: gh/demo/changed-2"]],
  ["Project ID: example-5",["Display name"],["Before: Fixture 5","After: Changed five"]]
 ]);
 checkGenerated(f,r,[e2,e5],[row(6)],["example-4"]);
});
test("all three allowed existing fields, values remain literal text including markup-like name",()=>{
 const f=fixture(),r=registry(1);f.imp(r);
 const e={...row(1),name:"<b>Пример 😀</b>",repository:"new-owner/new-repo",projectSlug:"circleci/demo-org/demo-new"};
 for(const k of ["name","repository","projectSlug"])f.set(f.list()[0],k,e[k]);
 f.gen();assert.deepEqual(observed(f),[["Project ID: example-1",["Display name","GitHub owner/repository","Exact CircleCI project slug"],["Before: Fixture 1","After: <b>Пример 😀</b>","Before: demo/app-1","After: new-owner/new-repo","Before: gh/demo/app-1","After: circleci/demo-org/demo-new"]]]);
 assert.equal(rows(f).querySelectorAll("b").length,0);checkGenerated(f,r,[e]);
});
test("no-change and added/removed-only result explicitly report no changed existing fields",()=>{
 const f=fixture(),r=registry(3,[1]);f.imp(r);f.set(f.list()[1],"name","  Fixture 2  ");f.gen();
 assert.equal(review(f).hidden,false);assert.deepEqual(observed(f),[]);assert.equal(rows(f).textContent,"No fields changed in existing edited projects.");checkGenerated(f,r,[row(2),row(3)]);
 f.remove(f.list()[1]);f.fill(f.add(),row(4));f.gen();
 assert.equal(rows(f).textContent,"No fields changed in existing edited projects.");checkGenerated(f,r,[row(3)],[row(4)],["example-2"]);
});
test("local edit and failed generation clear stale before/after and do not reopen",()=>{
 const f=fixture();f.imp(registry(1));f.set(f.list()[0],"name","Changed");f.gen();review(f).open=true;
 f.set(f.list()[0],"name","");assert.equal(review(f).hidden,true);assert.equal(review(f).open,false);assert.equal(rows(f).textContent,"");
 f.gen();assert.equal(review(f).hidden,true);assert.equal(rows(f).children.length,0);assert.equal(f.ids.download.disabled,true);
});
test("RU/EN change exact labels and preserve values, output and collapse; canceled import retains review; actual replacement clears",()=>{
 const f=fixture(),r=registry(1);f.imp(r);const e={...row(1),name:"Имя 😀"};f.set(f.list()[0],"name",e.name);f.gen();review(f).open=true;
 const prior=f.ids.registry.value;f.lang("ru");
 assert.deepEqual(observed(f),[["ID проекта: example-1",["Название проекта"],["До: Fixture 1","После: Имя 😀"]]]);
 assert.equal(review(f).open,true);assert.equal(f.ids.registry.value,prior);
 f.lang("en");assert.deepEqual(observed(f),[["Project ID: example-1",["Display name"],["Before: Fixture 1","After: Имя 😀"]]]);
 f.setConfirm(false);f.imp(registry(2));assert.equal(review(f).hidden,false);assert.equal(f.ids.registry.value,prior);assert.equal(review(f).open,true);
 f.setConfirm(true);f.imp(registry(2));assert.equal(review(f).hidden,true);assert.equal(review(f).open,false);assert.equal(rows(f).children.length,0);
});
test("bounded 80-project mixed input lists only each actual changed field with original order",()=>{
 const f=fixture(),n=80,r=registry(n,[2,9,12,30,47,60]);f.imp(r);const edits=[],expected=[];
 for(let i=1;i<=n;i++){
  if(!Setup.isDirect(r.projects[i-1]))continue;
  const e=row(i);
  if(i%4===0){
   e.name="New "+i;f.set(f.list()[i-1],"name",e.name);
   expected.push(["Project ID: example-"+i,["Display name"],["Before: Fixture "+i,"After: New "+i]]);
  }
  edits.push(e);
 }
 f.gen();assert.deepEqual(observed(f),expected);checkGenerated(f,r,edits);
});
test("ordinary collapsed local details panel present, no new data or script execution",()=>{
 assert.ok(html.includes('<details id="field-review" hidden>'));
 assert.ok(html.includes('<div id="field-review-rows"></div>'));
 assert.ok(html.includes("connect-src 'none'")&&html.includes("form-action 'none'"));
});
