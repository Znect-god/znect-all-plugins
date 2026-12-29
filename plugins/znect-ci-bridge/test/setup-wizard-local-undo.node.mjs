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
function fixture(source=html){
 const ss=scripts(source);assert.equal(ss.length,2);const core=runInNewContext(ss[0]+"\nSetup",{TextEncoder});
 const doc={activeElement:null,documentElement:{lang:"en"}},confirmations=[],calls={generate:0,edit:0,import:0,network:0};
 let confirm=true;
 class Node{
  constructor(tag){this.tag=tag;this.children=[];this.parent=null;this.dataset={};this.attrs={};this.listeners={};this.value="";this._text="";this.disabled=false;this.readOnly=false;this.hidden=false;this.open=false;}
  get parentNode(){return this.parent;}
  append(...items){for(const n of items){assert.ok(!n.parent||n.parent===this);n.parent=this;this.children.push(n);}}
  insertBefore(n,ref){assert.equal(n.parent,null);const i=ref===null?this.children.length:this.children.indexOf(ref);assert.ok(i>=0);n.parent=this;this.children.splice(i,0,n);return n;}
  replaceChildren(...items){for(const n of this.children)n.parent=null;this.children=[];this.append(...items);}
  set textContent(v){this._text=String(v);this.replaceChildren();}
  get textContent(){return this._text+this.children.map(x=>x.textContent).join("");}
  contains(n){return n===this||this.children.some(x=>x.contains(n));}
  querySelectorAll(s){const matches=n=>s==="[data-l10n]"?Object.hasOwn(n.dataset,"l10n"):s==="[data-l10n-format]"?Object.hasOwn(n.dataset,"l10nFormat"):n.tag===s;return this.children.flatMap(n=>[...(matches(n)?[n]:[]),...n.querySelectorAll(s)]);}
  querySelector(s){return this.querySelectorAll(s)[0]??null;}
  setAttribute(k,v){this.attrs[k]=String(v);}removeAttribute(k){delete this.attrs[k];}getAttribute(k){return this.attrs[k]??null;}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
  fire(type){for(const fn of this.listeners[type]??[])fn({target:this});}
  focus(){if(!this.disabled&&!this.hidden)doc.activeElement=this;}
  remove(){if(this.contains(doc.activeElement))doc.activeElement=doc.body;const p=this.parent;if(p)p.children.splice(p.children.indexOf(this),1);this.parent=null;}
 }
 doc.body=new Node("body");doc.activeElement=doc.body;
 const ids=Object.fromEntries(["wizard-language","mode","status","projects","registry","variables","changes","download","instructions","add","import-json","import","backup","generate","field-review","field-review-rows","registry-variable-review","registry-variable-review-summary","registry-variable-review-list","backup-feedback","download-feedback","membership-review","membership-review-rows","draft-capacity","import-feedback"].map(id=>[id,new Node(id)]));
 const match=source.match(/<button\b[^>]*id="undo-removal"[^>]*>([\s\S]*?)<\/button>/);
 if(match){const n=ids["undo-removal"]=new Node("undo-removal");n.hidden=/\bhidden\b/.test(match[0]);n.disabled=/\bdisabled\b/.test(match[0]);const span=new Node("span");const label=match[1].match(/data-l10n="([^"]+)"/)?.[1];span.dataset.l10n=label;span.textContent=label;n.append(span);}
 ids["membership-review"].hidden=true;ids["import-feedback"].hidden=true;ids["wizard-language"].value="en";ids.mode.value="standard";
 for(const n of Object.values(ids))doc.body.append(n);
 doc.getElementById=id=>{assert.ok(ids[id],"unexpected DOM request "+id);return ids[id];};
 doc.createElement=tag=>new Node(tag);doc.querySelectorAll=s=>doc.body.querySelectorAll(s);doc.querySelector=q=>q.startsWith("#")?ids[q.slice(1)]??null:null;
 const noop=()=>{calls.network++;throw Error("unexpected external action");};
 runInNewContext(ss[1],{TextEncoder,document:doc,window:{addEventListener(){},confirm(message){confirmations.push(message);return confirm;}},navigator:{language:"en"},localStorage:{getItem:()=>null,setItem(){}},
  Setup:{...core,generate(...args){calls.generate++;return core.generate(...args);},editRegistry(...args){calls.edit++;return core.editRegistry(...args);},importRegistry(...args){calls.import++;return core.importRegistry(...args);}},
  fetch:noop,XMLHttpRequest:noop,URL:{createObjectURL:noop},Blob:noop,setTimeout:noop});
 const list=()=>ids.projects.children,field=(g,key)=>g.querySelectorAll("input").find(n=>n.dataset.field===key);
 const set=(g,k,v)=>{const f=field(g,k);assert.ok(f);f.value=v;f.fire("input");};
 const fill=(g,r)=>{for(const [k,v] of Object.entries(r))set(g,k,v);};
 const add=r=>{ids.add.focus();ids.add.fire("click");const g=list().at(-1);if(r)fill(g,r);return g;};
 const imp=v=>{ids["import-json"].value=typeof v==="string"?v:JSON.stringify(v);ids.import.focus();ids.import.fire("click");};
 const remove=g=>{const b=g.querySelector("button");assert.ok(b);b.focus();b.fire("click");};
 const gen=()=>{ids.generate.focus();ids.generate.fire("click");},lang=x=>{ids["wizard-language"].value=x;ids["wizard-language"].fire("change");};
 return {doc,ids,list,field,set,fill,add,imp,remove,gen,lang,calls,confirmations,setConfirm:v=>confirm=v,
  undo(){const b=ids["undo-removal"];assert.ok(b,"missing local Undo control");b.focus();b.fire("click");},
  snapshot(){return {registry:ids.registry.value,variables:ids.variables.value,changes:ids.changes.value,status:ids.status.textContent,downloadDisabled:ids.download.disabled,backupDisabled:ids.backup.disabled,rows:list().map(g=>({legend:g.querySelector("legend")?.textContent,original:g.dataset.original??null,inputs:g.querySelectorAll("input").map(n=>[n.dataset.field,n.value,n.readOnly])})),focus:doc.activeElement?.tag,capacity:ids["draft-capacity"].textContent};}
 };
}
function shown(f){const b=f.ids["undo-removal"];assert.ok(b,"missing local Undo control");assert.equal(b.hidden,false);assert.equal(b.disabled,false);return b;}
function absent(f){const b=f.ids["undo-removal"];assert.ok(b,"missing local Undo control");assert.equal(b.hidden,true);assert.equal(b.disabled,true);}
test("local new draft removal can restore exact edited row, ordinal and focus without changing neighbors",()=>{
 const f=fixture();absent(f);f.fill(f.list()[0],row(1,"Keep one"));const edited=f.add(row(2,"Удалённый 😀"));const last=f.add(row(3,"Keep three"));const first=f.list()[0];
 const before=f.snapshot().rows;
 f.remove(edited);assert.deepEqual(f.list(),[first,last]);shown(f);assert.equal(f.confirmations.length,0);
 f.undo();assert.deepEqual(f.list(),[first,edited,last]);assert.deepEqual(f.snapshot().rows,before);absent(f);
 assert.equal(f.doc.activeElement,f.field(edited,"name"));assert.equal(f.ids.registry.value,"");assert.ok(f.ids.download.disabled);assert.equal(f.calls.network,0);
});
test("imported direct row undo preserves edited values, read-only IDs and exact generated registry, with confirmation only on remove",()=>{
 const d=registry([row(1),row(2),row(3)],[1]),f=fixture(),control=fixture();f.imp(d);control.imp(d);
 assert.ok(!f.list()[1].querySelector("button"));
 for(const v of [f,control]){v.set(v.list()[0],"name","Edited retained");v.set(v.list()[2],"name","Edited removed");v.set(v.list()[2],"repository","demo/changed");}
 const item=f.list()[2],before=f.snapshot().rows;f.remove(item);shown(f);const count=f.confirmations.length;f.undo();absent(f);
 assert.equal(f.confirmations.length,count);assert.equal(f.list()[2],item);assert.deepEqual(f.snapshot().rows,before);assert.ok(f.field(item,"id").readOnly&&f.field(item,"connectionId").readOnly);
 f.gen();control.gen();assert.equal(f.ids.registry.value,control.ids.registry.value);assert.equal(f.ids.variables.value,control.ids.variables.value);assert.equal(f.ids.changes.value,control.ids.changes.value);assert.equal(f.calls.edit,1);assert.equal(f.calls.network,0);
});
test("only the latest removed imported group is restorable; earlier removal remains in ordinary generated changes",()=>{
 const d=registry([row(1),row(2),row(3),row(4)]),f=fixture();f.imp(d);const first=f.list()[0],third=f.list()[2];f.remove(first);shown(f);f.remove(third);shown(f);f.undo();
 assert.deepEqual(f.list().map(g=>g.dataset.original),["example-2","example-3","example-4"]);assert.equal(f.list()[1],third);absent(f);f.undo();assert.equal(f.list().length,3);f.gen();
 const result=JSON.parse(f.ids.registry.value);assert.deepEqual(result.projects.map(p=>p.id),["example-2","example-3","example-4"]);assert.match(f.ids.changes.value,/"removed": \[\s*"example-1"\s*\]/);assert.ok(!f.ids.changes.value.includes('"example-3"'));
});
test("any next actual draft edit, Add, Generate, or accepted import clears stale Undo while rejected/cancelled imports do not",()=>{
 for(const action of ["edit","add","generate","import"]){
  const f=fixture();f.fill(f.list()[0],row(1));const item=f.add(row(2));f.remove(item);shown(f);
  if(action==="edit")f.set(f.list()[0],"name","New edit");
  if(action==="add")f.add(row(3));
  if(action==="generate")f.gen();
  if(action==="import")f.imp(registry([row(4)]));
  absent(f);const before=f.snapshot().rows;f.undo();assert.deepEqual(f.snapshot().rows,before);
 }
 const f=fixture();f.imp(registry([row(1),row(2)]));const saved=f.list()[1];f.remove(saved);shown(f);
 f.setConfirm(false);f.imp(registry([row(3)]));shown(f);f.remove(f.list()[0]);shown(f);f.imp("{invalid");shown(f);
 f.undo();assert.equal(f.list()[1],saved);absent(f);
});
test("Undo at existing 200 project cap restores exactly 200, no extra addition or confirmation",()=>{
 const f=fixture();for(let i=1;i<200;i++)f.add();const prior=f.list().slice(),last=f.list()[199];f.remove(last);shown(f);assert.equal(f.list().length,199);
 f.undo();absent(f);assert.deepEqual(f.list(),prior);assert.equal(f.list().length,200);assert.equal(f.ids.add.getAttribute("aria-disabled"),"true");
 f.add();assert.equal(f.list().length,200);assert.equal(f.list()[199],last);assert.equal(f.confirmations.length,0);
});
test("detached row is translated on restoration, other values and existing focus rules stay exact",()=>{
 const f=fixture();f.fill(f.list()[0],row(1,"Keep"));const saved=f.add(row(2,"Проверка 😀"));f.remove(saved);shown(f);assert.equal(f.doc.activeElement,f.list()[0].querySelector("button"));f.lang("ru");
 assert.equal(f.ids["undo-removal"].textContent,"Отменить последнее удаление из черновика");f.undo();assert.equal(saved.querySelector("legend").textContent,"Проект 2");
 assert.match(saved.textContent,/Название проекта/);assert.match(saved.textContent,/Удалить/);assert.equal(f.field(saved,"name").value,"Проверка 😀");
 assert.equal(f.doc.activeElement,f.field(saved,"name"));f.lang("en");assert.match(saved.textContent,/Display name/);absent(f);assert.equal(f.calls.network,0);
});
test("stale Undo with a changed group inventory cannot restore a detached old row",()=>{
 const f=fixture();f.fill(f.list()[0],row(1));const item=f.add(row(2));f.remove(item);shown(f);
 // Simulate an unexpected local DOM inventory change before the retained action.
 const spare=f.doc.createElement("fieldset");f.ids.projects.append(spare);const old=f.list().slice();f.undo();assert.deepEqual(f.list(),old);assert.equal(item.parentNode,null);absent(f);
});
export {fixture,registry,row,html};
