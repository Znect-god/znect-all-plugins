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
 ids["membership-review"].hidden=true;ids["import-feedback"].hidden=true;ids["wizard-language"].value="en";ids.mode.value="standard";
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

const rejected="Registry was not imported. The existing local draft remains unchanged.",cancelled="Replacement cancelled. The existing local draft remains unchanged.",oldJson="The visible generated JSON still belongs to the previous local draft.";
const feedback=f=>f.ids["import-feedback"];
const notice=(f,text,generated=false)=>{assert.equal(feedback(f).hidden,false);assert.equal(feedback(f).textContent,text+(generated?" · "+oldJson:""));};
const absent=f=>{assert.equal(feedback(f).hidden,true);assert.equal(feedback(f).textContent,"");};
const raw=f=>[f.ids.registry.value,f.ids.variables.value,f.ids.changes.value,f.ids.download.disabled,f.ids.backup.disabled,f.snapshot().rows];
function generated(){const f=fixture();f.imp(registry([row(1,"Prior"),row(2)]));f.gen();assert.equal(f.ids.download.disabled,false);assert.notEqual(f.ids.registry.value,"");return f;}
test("invalid import rejects before mutation and identifies visible prior generated JSON",()=>{const f=generated(),p=raw(f);f.imp("{invalid");assert.deepEqual(raw(f),p);assert.match(f.ids.status.textContent,/Invalid or unsupported registry/);notice(f,rejected,true);});
test("cancelled replacement never mislabels unchanged valid generated JSON as new import",()=>{const f=generated(),p=raw(f),status=f.ids.status.textContent;f.setConfirm(false);f.imp(registry([row(3,"New")]));assert.deepEqual(raw(f),p);assert.equal(f.ids.status.textContent,status);notice(f,cancelled,true);});
test("failed or cancelled before any generation never claims prior generated output",()=>{const f=fixture();f.fill(f.list()[0],row(1));const p=raw(f);f.imp("invalid");assert.deepEqual(raw(f),p);notice(f,rejected);f.setConfirm(false);f.imp(registry([row(2)]));assert.deepEqual(raw(f),p);notice(f,cancelled);});
test("accepted replacement including empty import clears retention notice and existing old result",()=>{const f=generated();f.imp("invalid");notice(f,rejected,true);f.imp(registry([row(4)]));absent(f);assert.equal(f.ids.registry.value,"");assert.equal(f.ids.download.disabled,true);assert.equal(f.list().length,1);f.gen();f.imp("invalid");notice(f,rejected,true);f.imp({version:1,projects:[]});absent(f);assert.equal(f.list().length,0);assert.equal(f.ids.registry.value,"");});
test("editing import text dismisses notice but preserves exact prior generated bytes; draft edit clears old outputs as before",()=>{const f=generated(),p=raw(f);f.imp("invalid");notice(f,rejected,true);f.ids["import-json"].value="still editing";f.ids["import-json"].fire("input");absent(f);assert.deepEqual(raw(f),p);f.imp("still invalid");notice(f,rejected,true);f.set(f.list()[0],"name","New local edit");absent(f);assert.equal(f.ids.registry.value,"");assert.equal(f.ids.download.disabled,true);});
test("locale updates notice but not old accepted data or ordinary status semantics",()=>{const f=generated(),p=raw(f);f.setConfirm(false);f.imp(registry([row(3)]));notice(f,cancelled,true);f.lang("ru");assert.equal(feedback(f).textContent,"Замена отменена. Существующий локальный черновик не изменён. · Показанный созданный JSON по-прежнему относится к предыдущему локальному черновику.");assert.equal(f.ids.registry.value,p[0]);assert.equal(f.ids.variables.value,p[1]);f.lang("en");notice(f,cancelled,true);assert.deepEqual(raw(f),p);});
test("never promise unchanged draft after unexpected post-replacement error",()=>{const f=fixture(html,{importRegistry(raw){if(raw==="fixture post replacement")return {get projects(){throw Error("unexpected fixture error");}};return Setup.importRegistry(raw);}});f.imp(registry([row(1)]));f.gen();f.imp("invalid");notice(f,rejected,true);f.imp("fixture post replacement");absent(f);assert.equal(f.ids.registry.value,"");assert.equal(f.ids.download.disabled,true);assert.match(f.ids.status.textContent,/Invalid input/);});
test("new Generate still invalidates retention and uses existing local output",()=>{const f=generated(),p=raw(f);f.imp("invalid");notice(f,rejected,true);f.gen();absent(f);assert.deepEqual(raw(f),p);});
test("feedback is a hidden plain live region before action and introduces no action",()=>{const f=fixture();absent(f);const m=html.match(/<p id="import-feedback"[^>]*><\/p>/)?.[0];assert.ok(m);assert.match(m,/role="status"/);assert.match(m,/aria-live="polite"/);assert.match(m,/\bhidden\b/);});
