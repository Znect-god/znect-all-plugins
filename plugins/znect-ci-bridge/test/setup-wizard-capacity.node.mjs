import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const html=readFileSync(new URL("../documentation/SETUP_WIZARD.html",import.meta.url),"utf8");
const scripts=source=>[...source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const Setup=runInNewContext(scripts(html)[0]+"\nSetup",{TextEncoder});
const row=(i,name="Fixture "+i)=>({name,id:"example-"+i,repository:"demo/app-"+i,projectSlug:"gh/demo/app-"+i,connectionId:"conn-"+i});
function registry(rows,locked=[]){
 const r=JSON.parse(Setup.generate(rows).json);
 for(const i of locked)r.projects[i].connections.push({id:"locked-"+i,provider:"circleci",projectSlug:"circleci/demo-org/locked-"+i});
 Setup.importRegistry(JSON.stringify(r));return r;
}
function fixture(source=html,override={}){
 const ss=scripts(source);assert.equal(ss.length,2);const core=runInNewContext(ss[0]+"\nSetup",{TextEncoder});
 const doc={activeElement:null,documentElement:{lang:"en"}},confirmations=[];
 let confirm=true;
 class Node{
  constructor(tag){this.tag=tag;this.children=[];this.parent=null;this.dataset={};this.attrs={};this.listeners={};this.value="";this._text="";this.disabled=false;this.readOnly=false;this.hidden=false;this.open=false;}
  append(...items){for(const n of items){n.parent=this;this.children.push(n);}}
  replaceChildren(...items){for(const n of this.children)n.parent=null;this.children=[];this.append(...items);}
  set textContent(v){this._text=String(v);this.replaceChildren();}
  get textContent(){return this._text+this.children.map(x=>x.textContent).join("");}
  contains(n){return n===this||this.children.some(x=>x.contains(n));}
  querySelectorAll(s){const matches=n=>s==="[data-l10n]"?Object.hasOwn(n.dataset,"l10n"):s==="[data-l10n-format]"?Object.hasOwn(n.dataset,"l10nFormat"):n.tag===s;return this.children.flatMap(n=>[...(matches(n)?[n]:[]),...n.querySelectorAll(s)]);}
  querySelector(s){return this.querySelectorAll(s)[0]??null;}
  setAttribute(k,v){this.attrs[k]=String(v);}removeAttribute(k){delete this.attrs[k];}getAttribute(k){return this.attrs[k]??null;}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
  fire(type){for(const fn of this.listeners[type]??[])fn({target:this});}
  focus(){if(!this.disabled)doc.activeElement=this;}
  remove(){if(this.contains(doc.activeElement))doc.activeElement=doc.body;const p=this.parent;if(p)p.children.splice(p.children.indexOf(this),1);this.parent=null;}
 }
 doc.body=new Node("body");doc.activeElement=doc.body;
 const ids=Object.fromEntries(["wizard-language","mode","status","projects","registry","variables","changes","download","instructions","add","import-json","import","backup","generate","field-review","field-review-rows","registry-variable-review","registry-variable-review-summary","registry-variable-review-list","backup-feedback","download-feedback","membership-review","membership-review-rows","draft-capacity","import-feedback"].map(id=>[id,new Node(id)]));
 ids["membership-review"].hidden=true;ids["wizard-language"].value="en";ids.mode.value="standard";
 for(const n of Object.values(ids))doc.body.append(n);
 doc.getElementById=id=>{assert.ok(ids[id],"unexpected DOM request "+id);return ids[id];};doc.createElement=tag=>new Node(tag);doc.querySelectorAll=s=>doc.body.querySelectorAll(s);
 const noop=()=>{throw Error("unexpected external action");};
 runInNewContext(ss[1],{TextEncoder,document:doc,window:{addEventListener(){},confirm(message){confirmations.push(message);return confirm;}},navigator:{language:"en"},localStorage:{getItem:()=>null,setItem(){}},Setup:{...core,...override},fetch:noop,XMLHttpRequest:noop,URL:{createObjectURL:noop},Blob:noop,setTimeout:noop});
 const list=()=>ids.projects.children;
 const field=(g,key)=>g.querySelectorAll("input").find(n=>n.dataset.field===key);
 const set=(g,k,v)=>{const f=field(g,k);assert.ok(f);f.value=v;f.fire("input");};
 const fill=(g,r)=>{for(const [k,v] of Object.entries(r))set(g,k,v);};
 const add=r=>{ids.add.fire("click");const g=list().at(-1);if(r)fill(g,r);return g;};
 const imp=v=>{ids["import-json"].value=typeof v==="string"?v:JSON.stringify(v);ids.import.focus();ids.import.fire("click");};
 const remove=g=>{const button=g.querySelector("button");assert.ok(button);button.focus();button.fire("click");};
 const gen=()=>{ids.generate.focus();ids.generate.fire("click");},lang=x=>{ids["wizard-language"].value=x;ids["wizard-language"].fire("change");};
 return {doc,ids,confirmations,list,field,set,fill,add,imp,remove,gen,lang,setConfirm:x=>confirm=x,snapshot(){return {registry:ids.registry.value,variables:ids.variables.value,changes:ids.changes.value,status:ids.status.textContent,downloadDisabled:ids.download.disabled,backupDisabled:ids.backup.disabled,focus:doc.activeElement?.tag,rows:list().map(g=>({legend:g.querySelector("legend")?.textContent,original:g.dataset.original??null,inputs:g.querySelectorAll("input").map(n=>[n.dataset.field,n.value])})),fieldReview:{hidden:ids["field-review"].hidden,open:ids["field-review"].open,text:ids["field-review-rows"].textContent},variableReview:{hidden:ids["registry-variable-review"].hidden,text:ids["registry-variable-review-summary"].textContent,rows:ids["registry-variable-review-list"].children.map(n=>n.textContent)}};}};
}

const CAP=200,limit="Local draft project limit reached. Remove an editable project or import a smaller registry to add another.";
const capacity=f=>f.ids["draft-capacity"];
const assertCapacity=(f,n,locale="en")=>{
 assert.equal(f.ids.add.getAttribute("aria-disabled"),n===CAP?"true":"false");
 assert.equal(capacity(f).textContent,(locale==="ru"?"Проектов в локальном черновике: ":"Projects in local draft: ")+n+" / 200"+(n===CAP?" · "+(locale==="ru"?"Достигнут предел проектов локального черновика. Удалите редактируемый проект или импортируйте реестр с меньшим числом проектов, чтобы добавить другой.":limit):""));
 assert.equal(f.list().length,n);
};
const makeRows=n=>Array.from({length:n},(_,i)=>row(i+1,"Project "+(i+1)));
test("initial local draft announces actual bounded capacity",()=>{const f=fixture();assertCapacity(f,1);const markup=html.match(/<p id="draft-capacity"[^>]*>/)?.[0];assert.ok(markup);assert.match(markup,/role="status"/);assert.match(markup,/aria-live="polite"/);assert.match(html,/<button[^>]*id="add"[^>]*aria-describedby="draft-capacity"/);});
test("manual 199 to 200 transition announces full, refusal retains focus/data and no extra row",()=>{const f=fixture();for(let i=1;i<199;i++)f.add();assertCapacity(f,199);const last=f.add(row(200));assertCapacity(f,200);assert.equal(f.doc.activeElement,last.querySelector("input"));let prior=f.snapshot();f.ids.add.focus();f.ids.add.fire("click");assertCapacity(f,200);assert.equal(f.doc.activeElement,f.ids.add);assert.equal(f.snapshot().rows.at(-1).inputs[0][1],prior.rows.at(-1).inputs[0][1]);assert.equal(f.list()[199],last);});
test("mixed accepted import counts preserved locked groups and ordinary remove reopens capacity",()=>{const f=fixture(),r=registry(makeRows(200),[1,11,31]);f.imp(r);assertCapacity(f,200);assert.equal(f.list()[1].querySelector("input"),null);f.remove(f.list()[0]);assertCapacity(f,199);f.add(row(202));assertCapacity(f,200);});
test("empty accepted imported registry and replacement below cap clear old limit",()=>{const f=fixture();f.imp(registry(makeRows(200)));assertCapacity(f,200);f.imp({version:1,projects:[]});assertCapacity(f,0);f.add(row(1000));assertCapacity(f,1);f.imp(registry(makeRows(2)));assertCapacity(f,2);});
test("cancelled removal, invalid or cancelled import does not alter full state",()=>{const f=fixture(),r=registry(makeRows(200));f.imp(r);f.setConfirm(false);f.remove(f.list()[0]);assertCapacity(f,200);f.imp(registry(makeRows(1)));assertCapacity(f,200);f.setConfirm(true);f.imp("not json");assertCapacity(f,200);});
test("locale changes actual caption, not registry or existing review results",()=>{const f=fixture();f.imp(registry(makeRows(200),[10]));f.gen();assertCapacity(f,200);const prior=f.snapshot();f.lang("ru");assertCapacity(f,200,"ru");assert.equal(f.ids.registry.value,prior.registry);assert.equal(f.ids.variables.value,prior.variables);f.lang("en");assertCapacity(f,200);assert.deepEqual(f.snapshot(),prior);});
test("existing generated JSON and local variable map remain exact at cap and after editable removal",()=>{const f=fixture(),rows=makeRows(200),r=registry(rows);f.imp(r);f.gen();assertCapacity(f,200);let g=Setup.editRegistry(Setup.importRegistry(JSON.stringify(r)),rows,[],[]);assert.equal(f.ids.registry.value,g.json);assert.equal(f.ids.variables.value,JSON.stringify(g.variables,null,2));f.remove(f.list()[0]);assertCapacity(f,199);f.gen();g=Setup.editRegistry(Setup.importRegistry(JSON.stringify(r)),rows.slice(1),[],[rows[0].id]);assert.equal(f.ids.registry.value,g.json);assert.equal(f.ids.variables.value,JSON.stringify(g.variables,null,2));});
test("only the existing admission cap: invalid unsaved fields do not fake counts; fallback focus remains Add",()=>{const f=fixture();f.fill(f.list()[0],row(1));f.add(row(2));assertCapacity(f,2);f.set(f.list()[0],"name","");f.gen();assertCapacity(f,2);assert.match(f.ids.status.textContent,/Invalid project fields/);f.remove(f.list()[0]);f.remove(f.list()[0]);assertCapacity(f,0);assert.equal(f.doc.activeElement,f.ids.add);});

test("full locked draft remains locked; actual existing replacement import is an explicit alternative",()=>{const f=fixture(),rows=makeRows(200);f.imp(registry(rows,rows.map((_,i)=>i)));assert.equal(f.list().length,200);assert.equal(f.list().every(g=>g.querySelector("input")===null),true);assert.match(capacity(f).textContent,/or import a smaller registry/);f.imp(registry(makeRows(2)));assertCapacity(f,2);});
