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
const GENERIC="Invalid or unsupported registry.",INTRO="Observed conflicts in this local draft; other validation errors may remain.";
const PREFIX=GENERIC+"\n"+INTRO;
const blocked=f=>{assert.equal(f.ids.registry.value,"");assert.equal(f.ids.variables.value,"");assert.equal(f.ids.changes.value,"");assert.equal(f.ids.download.disabled,true);assert.deepEqual(f.marked(),[]);assert.equal(f.doc.activeElement,f.ids.generate);};
const status=f=>f.ids.status.textContent;
test("existing successful plain draft still produces exactly the validator JSON and variables",()=>{
 const f=fixture(),rows=[row(1),row(2)];f.fill(f.list()[0],rows[0]);f.fill(f.add(),rows[1]);f.gen();
 const expected=Setup.generate(rows);assert.equal(f.ids.registry.value,expected.json);assert.equal(f.ids.variables.value,JSON.stringify(expected.variables,null,2));assert.equal(f.ids.download.disabled,false);assert.equal(status(f),"Syntax OK; live access not tested.");
});
test("generic existing refusal identifies actual repeated ID and slug by visible row number, never values",()=>{
 const f=fixture(),data=[row(1),row(2),{...row(3),id:row(1).id},{...row(4),projectSlug:row(2).projectSlug}];
 f.fill(f.list()[0],data[0]);for(const r of data.slice(1))f.fill(f.add(),r);assert.throws(()=>Setup.generate(data),{message:GENERIC});f.gen();blocked(f);
 assert.equal(status(f),PREFIX+"\nRepeated project ID — groups: 1, 3\nRepeated CircleCI project identifier — groups: 2, 4");
 for(const r of data)for(const value of [r.id,r.projectSlug])assert.ok(!status(f).includes(value));
});
test("separate duplicate values retain separate ordinal sets and no misleading merged group",()=>{
 const f=fixture(),data=[row(1),{...row(2),id:row(1).id},row(3),{...row(4),id:row(3).id}];
 f.fill(f.list()[0],data[0]);for(const r of data.slice(1))f.fill(f.add(),r);f.gen();blocked(f);
 assert.equal(status(f),PREFIX+"\nRepeated project ID — groups: 1, 2\nRepeated project ID — groups: 3, 4");
});
test("locked imported complex row collision is identified only by visible group numbers, never hidden slug or ID",()=>{
 const f=fixture(),r=registry(2,[1]);f.imp(r);assert.equal(f.list()[0].querySelector("input"),null);
 const concealed=r.projects[0].connections[1].projectSlug;f.fill(f.add(),{...row(3),projectSlug:concealed});f.gen();blocked(f);
 assert.equal(status(f),PREFIX+"\nRepeated CircleCI project identifier — groups: 1, 3");
 assert.ok(!status(f).includes(concealed));assert.ok(!status(f).includes(r.projects[0].id));
 f.lang("ru");assert.equal(status(f),"Некорректный или неподдерживаемый реестр.\nОбнаружены совпадения в локальном черновике; возможны и другие ошибки проверки.\nПовторяющийся идентификатор проекта CircleCI — группы: 1, 3");
 f.lang("en");assert.equal(status(f),PREFIX+"\nRepeated CircleCI project identifier — groups: 1, 3");
});
test("a removed imported ID cannot be reused in the same draft, though its row is absent",()=>{
 const f=fixture(),r=registry(2);f.imp(r);f.remove(f.list()[1]);f.fill(f.add(),{...row(3),id:r.projects[1].id});f.gen();blocked(f);
 assert.equal(status(f),PREFIX+"\nNew group reuses an imported project ID — groups: 2");
 assert.ok(!status(f).includes(r.projects[1].id));
});
test("new row that repeats retained imported ID has actual repeated group and reuse hint",()=>{
 const f=fixture(),r=registry(2,[1]);f.imp(r);f.fill(f.add(),{...row(3),id:r.projects[0].id});f.gen();blocked(f);
 assert.equal(status(f),PREFIX+"\nRepeated project ID — groups: 1, 3\nNew group reuses an imported project ID — groups: 3");
});
test("existing field refusal takes precedence and does not claim duplicate cause, unrelated generic remains generic",()=>{
 const f=fixture();f.fill(f.list()[0],row(1));f.fill(f.add(),{...row(2),id:row(1).id,name:""});f.gen();
 assert.equal(status(f),"Invalid project fields: 2");assert.deepEqual(f.marked(),[f.list()[1]]);
 const g=fixture({generate(){throw Error(GENERIC);}});g.fill(g.list()[0],row(3));g.gen();blocked(g);assert.equal(status(g),GENERIC);
});
test("invalidating by edit, removal, reimport or valid generation clears old hint and does not change exports",()=>{
 const f=fixture(),r=registry(2);f.imp(r);const added=f.add();f.fill(added,{...row(3),projectSlug:row(1).projectSlug});f.gen();blocked(f);
 assert.match(status(f),/groups: 1, 3/);f.set(added,"projectSlug",row(3).projectSlug);assert.equal(status(f),"");f.gen();
 const expected=Setup.editRegistry(Setup.importRegistry(JSON.stringify(r)),[row(1),row(2)],[row(3)],[]);
 assert.equal(f.ids.registry.value,expected.json);assert.equal(f.ids.variables.value,JSON.stringify(expected.variables,null,2));assert.equal(status(f),"Syntax OK; live access not tested.");
 f.set(added,"projectSlug",row(2).projectSlug);f.gen();assert.match(status(f),/groups: 2, 3/);f.remove(added);assert.equal(status(f),"");f.gen();assert.equal(status(f),"Syntax OK; live access not tested.");
 f.fill(f.add(),{...row(4),projectSlug:row(1).projectSlug});f.gen();assert.match(status(f),/groups: 1, 3/);f.imp("{}");assert.equal(status(f),GENERIC);f.imp(registry(1));assert.equal(status(f),"Imported projects: 1");
});
test("imported hidden values not shown, no hint when a rejected import never became the current draft",()=>{
 const f=fixture();f.fill(f.list()[0],row(1));const r=registry(2);r.projects[1].id=r.projects[0].id;f.imp(r);
 assert.equal(status(f),GENERIC);assert.equal(f.list().length,1);assert.equal(f.field(f.list()[0],"id").value,row(1).id);
});
test("generic collision hint is bounded to visible groups with no change to existing validation refusal",()=>{
 const f=fixture(),data=Array.from({length:200},(_,i)=>({...row(i+1),id:"shared-id"}));
 f.fill(f.list()[0],data[0]);for(const r of data.slice(1))f.fill(f.add(),r);f.gen();blocked(f);
 const ordinals=Array.from({length:200},(_,i)=>String(i+1)).join(", ");assert.equal(status(f),PREFIX+"\nRepeated project ID — groups: "+ordinals);assert.doesNotMatch(status(f),/shared-id/);
});
