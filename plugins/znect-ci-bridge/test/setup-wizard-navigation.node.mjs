import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
const html=readFileSync(new URL("../documentation/SETUP_WIZARD.html",import.meta.url),"utf8");
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
assert.equal(scripts.length,2);
const script=scripts[1];

function fixture(){
  const doc={activeElement:null,documentElement:{lang:"en"}};
  class Node {
    constructor(tag){this.tag=tag;this.children=[];this.parent=null;this.dataset={};this.attrs={};this.listeners={};this.value="";this._text="";this.disabled=false;this.readOnly=false;}
    append(...items){for(const n of items){n.parent=this;this.children.push(n);}}
    replaceChildren(...items){for(const n of this.children)n.parent=null;this.children=[];this.append(...items);}
    set textContent(v){this._text=String(v);this.replaceChildren();}
    get textContent(){return this._text+this.children.map(x=>x.textContent).join("");}
    contains(n){return n===this||this.children.some(x=>x.contains(n));}
    querySelectorAll(s){const matches=n=>s==="[data-l10n]"?Object.hasOwn(n.dataset,"l10n"):s==="[data-l10n-format]"?Object.hasOwn(n.dataset,"l10nFormat"):n.tag===s;
      return this.children.flatMap(n=>[...(matches(n)?[n]:[]),...n.querySelectorAll(s)]);}
    querySelector(s){return this.querySelectorAll(s)[0]??null;}
    setAttribute(k,v){this.attrs[k]=String(v);}
    addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
    fire(type){for(const fn of this.listeners[type]??[])fn({target:this});}
    focus(){if(!this.disabled)doc.activeElement=this;}
    remove(){if(this.contains(doc.activeElement))doc.activeElement=doc.body;const p=this.parent;if(p)p.children.splice(p.children.indexOf(this),1);this.parent=null;}
  }
  doc.body=new Node("body");doc.activeElement=doc.body;
  const ids=Object.fromEntries(["wizard-language","mode","status","projects","registry","variables","changes","download","instructions","add","import-json","import","backup","generate","field-review","field-review-rows","registry-variable-review","registry-variable-review-summary","registry-variable-review-list","backup-feedback","download-feedback","membership-review","membership-review-rows","draft-capacity","import-feedback"].map(id=>[id,new Node(id)]));
  ids["wizard-language"].value="en";ids.mode.value="standard";
  for(const n of Object.values(ids))doc.body.append(n);
  doc.getElementById=id=>{assert.ok(ids[id],"unexpected DOM request "+id);return ids[id]};
  doc.createElement=tag=>new Node(tag);
  doc.querySelectorAll=s=>doc.body.querySelectorAll(s);
  const imported=[];
  const calls={import:0,confirm:0};
  let confirm=true;
  const win={addEventListener(){},confirm(){calls.confirm++;return confirm;}};
  const setup={isDirect:p=>p.direct!==false,importRegistry(){calls.import++;return {projects:imported.slice()}},
    generate(){throw Error("generation outside local navigation test");},editRegistry(){throw Error("editing outside local navigation test");}};
  const noop=()=>{throw Error("unexpected side effect");};
  runInNewContext(script,{TextEncoder,document:doc,window:win,navigator:{language:"en"},localStorage:{getItem:()=>null,setItem(){}},
    Setup:setup,fetch:noop,XMLHttpRequest:noop,URL:{createObjectURL:noop},Blob:noop,setTimeout:noop});
  const list=()=>ids.projects.children;
  const legend=g=>g.querySelector("legend").textContent;
  const remove=g=>{const btn=g.querySelector("button");btn.focus();btn.fire("click");};
  const add=()=>{ids.add.focus();ids.add.fire("click");};
  const lang=x=>{ids["wizard-language"].value=x;ids["wizard-language"].fire("change")};
  const importedProject=(i, direct=true)=>({direct,id:"example-"+i,name:"Name "+i,repositories:[{fullName:"demo/example-"+i}],connections:[{id:"conn-"+i,projectSlug:"gh/demo/example-"+i}]});
  const importRows=rows=>{imported.splice(0,imported.length,...rows);ids.import.focus();ids["import-json"].value="fictional";ids.import.fire("click");};
  return {doc,ids,list,legend,remove,add,lang,importRows,importedProject,calls,setConfirm:v=>confirm=v};
}

test("initial local row has number but does not steal focus",()=>{
  const f=fixture();assert.equal(f.list().length,1);assert.equal(f.doc.activeElement,f.doc.body);assert.equal(f.legend(f.list()[0]),"Project 1");
});
test("explicit add focuses first new field and preserves earlier typed data",()=>{
  const f=fixture(), earlier=f.list()[0].querySelector("input");earlier.value="Keep me";f.add();f.add();
  assert.equal(f.doc.activeElement,f.list()[2].querySelector("input"));
  assert.equal(earlier.value,"Keep me");assert.deepEqual(f.list().map(f.legend),["Project 1","Project 2","Project 3"]);
});
test("middle removal focuses next remove and renumbers; last removal focuses prev; empty focuses Add",()=>{
  const f=fixture();for(let i=0;i<3;i++)f.add();const saved=f.list()[3];saved.querySelector("input").value="Keep after removal";
  const next=f.list()[2];f.remove(f.list()[1]);assert.equal(f.doc.activeElement,next.querySelector("button"));
  assert.deepEqual(f.list().map(f.legend),["Project 1","Project 2","Project 3"]);
  f.remove(saved);assert.equal(f.doc.activeElement,next.querySelector("button"));
  f.remove(next);assert.equal(f.doc.activeElement,f.list()[0].querySelector("button"));
  f.remove(f.list()[0]);assert.equal(f.list().length,0);assert.equal(f.doc.activeElement,f.ids.add);
});
test("import remains no navigation focus steal, labels keep original names and locked identifiers",()=>{
  const f=fixture();const rows=[f.importedProject(1),f.importedProject(2,false),f.importedProject(3)];
  f.importRows(rows);assert.equal(f.doc.activeElement,f.ids.import);assert.equal(f.calls.import,1);
  assert.deepEqual(f.list().map(f.legend),["Project 1 — Name 1 (example-1)","Project 2 — Name 2 (example-2)","Project 3 — Name 3 (example-3)"]);
  assert.equal(f.list()[1].querySelector("input"),null);assert.equal(f.list()[1].querySelector("button"),null);
  assert.equal(f.list()[0].querySelectorAll("input")[1].readOnly,true);assert.equal(f.list()[0].querySelectorAll("input")[4].readOnly,true);
});
test("confirmed removal skips locked complex entries and preserves identity; cancel leaves draft/focus untouched",()=>{
  const f=fixture();f.importRows([f.importedProject(1),f.importedProject(2,false),f.importedProject(3),f.importedProject(4,false)]);
  const first=f.list()[0],third=f.list()[2];f.setConfirm(false);f.remove(first);assert.equal(f.list()[0],first);assert.equal(f.doc.activeElement,first.querySelector("button"));
  f.setConfirm(true);f.remove(first);assert.equal(f.doc.activeElement,third.querySelector("button"));assert.equal(f.legend(f.list()[0]),"Project 1 — Name 2 (example-2)");
  f.remove(third);assert.equal(f.doc.activeElement,f.ids.add);assert.deepEqual(f.list().map(f.legend),["Project 1 — Name 2 (example-2)","Project 2 — Name 4 (example-4)"]);
});
test("independent locale switch and renumber preserve imported names and user-entered values",()=>{
  const f=fixture();f.importRows([f.importedProject(1,false),f.importedProject(2)]);f.add();const input=f.list()[2].querySelector("input");input.value="Пользователь 😀";
  const focus=f.doc.activeElement;f.lang("ru");assert.deepEqual(f.list().map(f.legend),["Проект 1 — Name 1 (example-1)","Проект 2 — Name 2 (example-2)","Проект 3"]);
  assert.equal(f.doc.activeElement,focus);assert.equal(input.value,"Пользователь 😀");
  f.remove(f.list()[1]);assert.deepEqual(f.list().map(f.legend),["Проект 1 — Name 1 (example-1)","Проект 2"]);
  f.lang("en");assert.deepEqual(f.list().map(f.legend),["Project 1 — Name 1 (example-1)","Project 2"]);assert.equal(input.value,"Пользователь 😀");
});
test("cap remains 200 and refused Add leaves focus and draft unchanged",()=>{
  const f=fixture();for(let i=1;i<200;i++)f.add();const last=f.list()[199];last.querySelector("input").value="Last";
  f.add();assert.equal(f.list().length,200);assert.equal(f.doc.activeElement,f.ids.add);assert.equal(f.list()[199],last);assert.equal(last.querySelector("input").value,"Last");assert.equal(f.legend(last),"Project 200");
});
