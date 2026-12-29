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
 const jump=source.match(/<button\b[^>]*id="invalid-project-jump"[^>]*>([\s\S]*?)<\/button>/);
 if(jump){const n=ids["invalid-project-jump"]=new Node("invalid-project-jump");n.hidden=/\bhidden\b/.test(jump[0]);n.disabled=/\bdisabled\b/.test(jump[0]);const span=new Node("span");const label=jump[1].match(/data-l10n="([^"]+)"/)?.[1];span.dataset.l10n=label;span.textContent=label;n.append(span);}
 ids["membership-review"].hidden=true;ids["import-feedback"].hidden=true;ids["wizard-language"].value="en";ids.mode.value="standard";
 for(const n of Object.values(ids))doc.body.append(n);
 doc.getElementById=id=>{assert.ok(ids[id],"unexpected DOM request "+id);return ids[id];};
 doc.createElement=tag=>new Node(tag);doc.querySelectorAll=s=>doc.body.querySelectorAll(s);doc.querySelector=q=>q.startsWith("#")?ids[q.slice(1)]??null:null;
 const noop=()=>{calls.network++;throw Error("unexpected external action");};
 runInNewContext(ss[1],{TextEncoder,document:doc,window:{addEventListener(){},confirm(message){confirmations.push(message);return confirm;}},navigator:{language:"en"},localStorage:{getItem:()=>null,setItem(){}},
  Setup:{...core,generate(...args){calls.generate++;return (override.generate??core.generate)(...args);},editRegistry(...args){calls.edit++;return (override.editRegistry??core.editRegistry)(...args);},importRegistry(...args){calls.import++;return (override.importRegistry??core.importRegistry)(...args);}},
  fetch:noop,XMLHttpRequest:noop,URL:{createObjectURL:noop},Blob:noop,setTimeout:noop});
 const list=()=>ids.projects.children,field=(g,key)=>g.querySelectorAll("input").find(n=>n.dataset.field===key);
 const set=(g,k,v)=>{const f=field(g,k);assert.ok(f);f.value=v;f.fire("input");};
 const fill=(g,r)=>{for(const [k,v] of Object.entries(r))set(g,k,v);};
 const add=r=>{ids.add.focus();ids.add.fire("click");const g=list().at(-1);if(r)fill(g,r);return g;};
 const imp=v=>{ids["import-json"].value=typeof v==="string"?v:JSON.stringify(v);ids.import.focus();ids.import.fire("click");};
 const remove=g=>{const b=g.querySelector("button");assert.ok(b);b.focus();b.fire("click");};
 const gen=()=>{ids.generate.focus();ids.generate.fire("click");},lang=x=>{ids["wizard-language"].value=x;ids["wizard-language"].fire("change");};
 return {doc,ids,list,field,set,fill,add,imp,remove,gen,lang,calls,confirmations,setConfirm:v=>confirm=v,
  jump(){const b=ids["invalid-project-jump"];assert.ok(b,"missing explicit error navigation");b.focus();b.fire("click");},
  undo(){const b=ids["undo-removal"];assert.ok(b,"missing local Undo control");b.focus();b.fire("click");},
  snapshot(){return {registry:ids.registry.value,variables:ids.variables.value,changes:ids.changes.value,status:ids.status.textContent,downloadDisabled:ids.download.disabled,backupDisabled:ids.backup.disabled,rows:list().map(g=>({legend:g.querySelector("legend")?.textContent,original:g.dataset.original??null,inputs:g.querySelectorAll("input").map(n=>[n.dataset.field,n.value,n.readOnly])})),focus:doc.activeElement?.tag,capacity:ids["draft-capacity"].textContent};}
 };
}

function button(f){const b=f.ids["invalid-project-jump"];assert.ok(b,"missing explicit error navigation");return b;}
function shown(f,group,index){const b=button(f);assert.equal(b.hidden,false);assert.equal(b.disabled,false);assert.equal(f.ids.status.textContent,"Invalid project fields: "+index);assert.equal(group.getAttribute("aria-invalid"),"true");assert.equal(group.getAttribute("aria-describedby"),"status");assert.equal(f.doc.activeElement,f.ids.generate,"no automatic focus");return b;}
function absent(f){const b=button(f);assert.equal(b.hidden,true);assert.equal(b.disabled,true);}
test("explicit navigation from Validate through a 200-group local draft targets the marked group only",()=>{
 const f=fixture();f.fill(f.list()[0],row(1));for(let i=2;i<=200;i++)f.add(row(i));
 const target=f.list()[182];f.set(target,"name","");f.gen();shown(f,target,183);
 const before=f.snapshot(),calls={...f.calls},conf=f.confirmations.slice();f.jump();
 assert.equal(f.doc.activeElement,f.field(target,"name"));assert.deepEqual({...f.snapshot(),focus:before.focus},before);
 assert.deepEqual(f.calls,calls);assert.deepEqual(f.confirmations,conf);assert.equal(f.ids.registry.value,"");
 assert.equal(f.ids.download.disabled,true);assert.equal(f.calls.network,0);
});
test("imported locked entries, prior removals and additions use only the existing mapped displayed error",()=>{
 const f=fixture();f.imp(registry([row(1),row(2),row(3),row(4)],[0,2]));
 const target=f.list()[3];f.set(target,"projectSlug","invalid");f.gen();shown(f,target,4);f.jump();assert.equal(f.doc.activeElement,f.field(target,"name"));
 f.set(target,"projectSlug",row(4).projectSlug);f.remove(f.list()[1]);const next=f.add(row(5));const added=f.add(row(6));
 f.set(added,"repository","invalid");f.gen();shown(f,added,5);const before=f.snapshot();f.jump();
 assert.equal(f.doc.activeElement,f.field(added,"name"));assert.ok(!f.list()[0].querySelector("input"));assert.equal(f.list()[3],next);
 assert.deepEqual({...f.snapshot(),focus:before.focus},before);assert.equal(f.calls.network,0);
});
test("button translates but does not steal focus or claim a precise invalid field",()=>{
 const f=fixture();f.imp(registry([row(1),row(2)]));const g=f.list()[1];f.set(g,"repository","invalid");f.gen();const b=shown(f,g,2);
 assert.equal(b.textContent,"Go to marked project");f.lang("ru");assert.equal(b.textContent,"Перейти к отмеченному проекту");assert.equal(f.doc.activeElement,f.ids.generate);
 // No simulated known-field inference: focus first currently editable only.
 f.field(g,"name").readOnly=true;assert.ok(f.field(g,"id").readOnly);
 f.jump();assert.equal(f.doc.activeElement,f.field(g,"repository"));f.lang("en");assert.equal(b.textContent,"Go to marked project");assert.equal(f.doc.activeElement,f.field(g,"repository"));
});
test("normal draft edits, additions, removal, accepted import and valid Generate invalidate old jump",()=>{
 for(const kind of ["edit","add","remove","import","valid"]){
  const f=fixture();f.fill(f.list()[0],row(1));const g=f.add(row(2));f.set(g,"name","");f.gen();shown(f,g,2);
  if(kind==="edit")f.set(g,"name","Renamed");
  if(kind==="add")f.add(row(3));
  if(kind==="remove")f.remove(g);
  if(kind==="import")f.imp(registry([row(3)]));
  if(kind==="valid"){f.set(g,"name",row(2).name);f.gen();assert.equal(f.ids.registry.value,Setup.generate([row(1),row(2)]).json);}
  absent(f);const active=f.doc.activeElement,before=f.snapshot();f.jump();assert.equal(f.doc.activeElement,active);assert.deepEqual(f.snapshot(),before);assert.equal(f.calls.network,0);
 }
});
test("stale detached group and no editable target never guess or change another group's focus",()=>{
 for(const kind of ["detached","no target"]){
  const f=fixture();f.fill(f.list()[0],row(1));const g=f.add(row(2));f.set(g,"name","");f.gen();shown(f,g,2);
  if(kind==="detached")g.remove();else for(const item of g.querySelectorAll("input"))item.disabled=true;
  const before=f.snapshot(),calls={...f.calls};f.ids.generate.focus();button(f).fire("click");absent(f);
  assert.equal(f.doc.activeElement,f.ids.generate);assert.deepEqual(f.snapshot(),before);assert.deepEqual(f.calls,calls);
 }
});
test("generic duplicate and unexpectedly unmapped row errors never expose a jump",()=>{
 const f=fixture();absent(f);f.fill(f.list()[0],row(1));f.fill(f.add(),row(1));f.gen();absent(f);assert.notEqual(f.ids.status.textContent,"");
 const g=fixture(html,{editRegistry(){throw Error("Invalid project fields: 2");}});g.imp(registry([row(1),row(2),row(3)],[0,1]));g.gen();absent(g);
 assert.equal(g.ids.status.textContent,"Invalid project fields. Check the local draft.");assert.equal(g.doc.activeElement,g.ids.generate);
});
test("cancelled import preserves the exact still-marked old draft; failed import clears its prior error mark",()=>{
 const f=fixture();f.fill(f.list()[0],row(1));const g=f.add(row(2));f.set(g,"name","");f.gen();shown(f,g,2);
 f.setConfirm(false);f.imp(registry([row(4)]));assert.equal(button(f).hidden,false);assert.equal(f.list()[1],g);
 f.jump();assert.equal(f.doc.activeElement,f.field(g,"name"));f.imp("{}");absent(f);assert.equal(g.getAttribute("aria-invalid"),null);
});
export {fixture,registry,row,html,button};
