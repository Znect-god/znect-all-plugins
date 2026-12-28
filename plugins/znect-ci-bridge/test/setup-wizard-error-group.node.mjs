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
  constructor(tag){this.tag=tag;this.children=[];this.parent=null;this.dataset={};this.attrs={};this.listeners={};this.value="";this._text="";this.disabled=false;this.readOnly=false;}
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
 ids["wizard-language"].value="en";ids.mode.value="standard";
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
function error(f,index,language="en"){
 const expected=(language==="ru"?"Ошибка в полях проекта: ":"Invalid project fields: ")+index;
 assert.equal(f.ids.status.textContent,expected);
 assert.deepEqual(f.marked(),[f.list()[index-1]]);
 assert.equal(f.list()[index-1].getAttribute("aria-describedby"),"status");
 assert.equal(f.doc.activeElement,f.ids.generate,"validation should not steal focus");
 assert.equal(f.ids.registry.value,"");assert.equal(f.ids.variables.value,"");assert.equal(f.ids.download.disabled,true);
}
test("new ordinary draft points to exact numbered row, not a guessed field",()=>{
 const f=fixture();f.fill(f.list()[0],row(1));f.fill(f.add(),row(2));f.set(f.list()[1],"name","");f.gen();error(f,2);
});
test("actual real local validator edit ordinal excludes complex entries: show correct visible group",()=>{
 const f=fixture(),r=registry(4,[1,3]);f.imp(r);assert.equal(f.list()[0].querySelector("input"),null);assert.equal(f.list()[2].querySelector("input"),null);
 f.set(f.list()[3],"name","");f.gen();error(f,4);
});
test("after removal and locale changes, true direct error maps to visible renumbered group",()=>{
 const f=fixture();f.imp(registry(4,[1,3]));f.remove(f.list()[1]);f.set(f.list()[2],"projectSlug","invalid");f.gen();error(f,3);
 const marked=f.list()[2];f.lang("ru");error(f,3,"ru");assert.equal(f.marked()[0],marked);f.lang("en");error(f,3);
});
test("additions use count of retained originals including complex; no ordinal collision",()=>{
 const f=fixture();f.imp(registry(4,[1,3]));f.remove(f.list()[1]);f.fill(f.add(),row(5));f.fill(f.add(),row(6));f.set(f.list()[4],"repository","invalid");
 f.gen();error(f,5);
});
test("draft edit, removal, reimport and valid generation clear old mark without changing core output",()=>{
 const f=fixture(),r=registry(3,[1]);f.imp(r);f.set(f.list()[1],"name","");f.gen();error(f,2);const mark=f.list()[1];
 f.set(mark,"name","Renamed");assert.deepEqual(f.marked(),[]);assert.equal(mark.getAttribute("aria-describedby"),null);
 f.gen();assert.deepEqual(f.marked(),[]);assert.equal(f.ids.status.textContent,"Syntax OK; live access not tested.");
 const expected=Setup.editRegistry(Setup.importRegistry(JSON.stringify(r)),[{...row(2),name:"Renamed"},row(3)],[],[]);
 assert.equal(f.ids.registry.value,expected.json);assert.equal(f.ids.variables.value,JSON.stringify(expected.variables,null,2));
 f.set(f.list()[1],"name","");f.gen();error(f,2);f.remove(f.list()[1]);assert.deepEqual(f.marked(),[]);assert.equal(mark.getAttribute("aria-describedby"),null);
 f.set(f.list()[1],"name","");f.gen();error(f,2);f.imp(registry(2,[1]));assert.deepEqual(f.marked(),[]);assert.equal(f.ids.status.textContent,"Imported projects: 2");
});
test("non-row errors and import failure do not invent a row or retain a false mark",()=>{
 const f=fixture();f.imp(registry(2));f.set(f.list()[1],"name","");f.gen();error(f,2);f.imp("{}");assert.deepEqual(f.marked(),[]);
 f.set(f.list()[1],"name","Fixture 2");f.set(f.list()[1],"projectSlug",row(1).projectSlug);f.gen();
 assert.deepEqual(f.marked(),[]);assert.equal(f.ids.registry.value,"");assert.equal(f.ids.download.disabled,true);
 assert.ok(!/^Invalid project fields: \d+$/.test(f.ids.status.textContent));
});
test("unexpected invalid-project index cannot select an unrelated row",()=>{
 const f=fixture({editRegistry(){throw Error("Invalid project fields: 2");}});f.imp(registry(3,[1,2]));
 // At most one edited direct row; index two cannot be an addition (three retained).
 f.gen();assert.deepEqual(f.marked(),[]);assert.equal(f.ids.status.textContent,"Invalid project fields. Check the local draft.");
 f.lang("ru");assert.equal(f.ids.status.textContent,"Ошибка в полях проекта. Проверьте локальный черновик.");
});
