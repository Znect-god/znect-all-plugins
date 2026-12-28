import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const html=readFileSync(new URL("../documentation/SETUP_WIZARD.html",import.meta.url),"utf8");
const scripts=source=>[...source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const Setup=runInNewContext(scripts(html)[0]+"\nSetup",{TextEncoder});
function row(i,name="Fixture "+i){return {name,id:"example-"+i,repository:"demo/app-"+i,projectSlug:"gh/demo/app-"+i,connectionId:"conn-"+i};}
function fixture(source=html){
 const ss=scripts(source);assert.equal(ss.length,2);
 const core=runInNewContext(ss[0]+"\nSetup",{TextEncoder});
 const doc={activeElement:null,documentElement:{lang:"en"}},events=[],timers=[],confirmations=[],owned=new Set(),revoked=[];
 let confirm=true,failure="",sequence=0;
 function fail(point){if(failure===point)throw Error("synthetic "+point);}
 class Node{
  constructor(tag){this.tag=tag;this.children=[];this.parent=null;this.dataset={};this.attrs={};this.listeners={};this.value="";this._text="";this.disabled=false;this.readOnly=false;this.hidden=false;}
  append(...items){for(const n of items){n.parent=this;this.children.push(n);}}
  replaceChildren(...items){for(const n of this.children)n.parent=null;this.children=[];this.append(...items);}
  set textContent(v){this._text=String(v);this.replaceChildren();}
  get textContent(){return this._text+this.children.map(x=>x.textContent).join("");}
  contains(n){return n===this||this.children.some(x=>x.contains(n));}
  querySelectorAll(s){const matches=n=>s==="[data-l10n]"?Object.hasOwn(n.dataset,"l10n"):s==="[data-l10n-format]"?Object.hasOwn(n.dataset,"l10nFormat"):n.tag===s;return this.children.flatMap(n=>[...(matches(n)?[n]:[]),...n.querySelectorAll(s)]);}
  querySelector(s){return this.querySelectorAll(s)[0]??null;}
  setAttribute(k,v){this.attrs[k]=String(v);} removeAttribute(k){delete this.attrs[k];} getAttribute(k){return this.attrs[k]??null;}
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}
  fire(type){for(const fn of this.listeners[type]??[])fn({target:this});}
  focus(){if(!this.disabled)doc.activeElement=this;}
  remove(){if(this.contains(doc.activeElement))doc.activeElement=doc.body;const p=this.parent;if(p)p.children.splice(p.children.indexOf(this),1);this.parent=null;}
  click(){assert.equal(this.tag,"a");events.push(["click",this.href,this.download]);fail("click");}
 }
 doc.body=new Node("body");doc.activeElement=doc.body;
 const ids=Object.fromEntries(["wizard-language","mode","status","projects","registry","variables","changes","download","instructions","add","import-json","import","backup","generate","field-review","field-review-rows","registry-variable-review","registry-variable-review-summary","registry-variable-review-list","backup-feedback","download-feedback","membership-review","membership-review-rows","draft-capacity","import-feedback"].map(id=>[id,new Node(id)]));
 for(const id of ["backup-feedback","download-feedback"])ids[id].hidden=true;
 ids["wizard-language"].value="en";ids.mode.value="standard";
 for(const n of Object.values(ids))doc.body.append(n);
 doc.getElementById=id=>{assert.ok(ids[id],"unexpected DOM request "+id);return ids[id];};
 doc.createElement=tag=>{if(tag==="a"){events.push(["anchor"]);fail("anchor");}return new Node(tag);};doc.querySelectorAll=s=>doc.body.querySelectorAll(s);
 const noop=()=>{throw Error("unexpected external action");};
 class BlobMock{constructor(parts,options){events.push(["blob",Array.from(parts),options.type]);fail("blob");this.parts=Array.from(parts);}}
 const url={
  createObjectURL(blob){assert.ok(blob instanceof BlobMock);events.push(["create"]);fail("create");const u="blob:fixture-"+(++sequence);owned.add(u);return u;},
  revokeObjectURL(u){assert.ok(owned.has(u),"must revoke only owned temporary URL");assert.ok(!revoked.includes(u));revoked.push(u);events.push(["revoke",u]);}
 };
 runInNewContext(ss[1],{TextEncoder,document:doc,window:{addEventListener(){},confirm(message){confirmations.push(message);return confirm;}},navigator:{language:"en"},localStorage:{getItem:()=>null,setItem(){}},Setup:core,fetch:noop,XMLHttpRequest:noop,URL:url,Blob:BlobMock,setTimeout(fn,delay){events.push(["timer",delay]);fail("timer");timers.push(fn);}});
 const list=()=>ids.projects.children;
 const set=(group,key,value)=>{const input=group.querySelectorAll("input").find(n=>n.dataset.field===key);assert.ok(input);input.value=value;input.fire("input");};
 const fill=(group,r)=>{for(const [k,v] of Object.entries(r))set(group,k,v);};
 const gen=()=>ids.generate.fire("click"),imp=value=>{ids["import-json"].value=value;ids.import.fire("click");};
 const lang=x=>{ids["wizard-language"].value=x;ids["wizard-language"].fire("change");};
 return {doc,ids,events,timers,confirmations,owned,revoked,core,list,set,fill,gen,imp,lang,exportJson:()=>ids.download.fire("click"),backup:()=>ids.backup.fire("click"),setConfirm:x=>confirm=x,setFailure:x=>failure=x,flush(){while(timers.length)timers.shift()();},snapshot(){return {registry:ids.registry.value,variables:ids.variables.value,changes:ids.changes.value,status:ids.status.textContent,downloadDisabled:ids.download.disabled,backupDisabled:ids.backup.disabled,rows:list().length,focus:doc.activeElement?.tag,groupInputs:list().map(g=>g.querySelectorAll("input").map(n=>[n.dataset.field,n.value]))};}};
}
const generated=f=>{f.fill(f.list()[0],row(1,"Локальный пример 😀"));f.gen();return f.ids.registry.value;};
const d=f=>f.ids["download-feedback"],b=f=>f.ids["backup-feedback"];
const ok=name=>"Last local browser download requested: "+name+" · File saving is not confirmed.";
const bad=name=>"Last local browser download could not be started: "+name;
const EXPORT="project-registry.json",BACKUP="original-registry.json";
test("existing generated export requests the exact same Blob and filename with honest separate caption",()=>{
 const f=fixture(),json=generated(f),prior=f.snapshot();f.exportJson();
 assert.deepEqual(f.events,[["blob",[json+"\n"],"application/json"],["create"],["anchor"],["click","blob:fixture-1",EXPORT],["timer",1000]]);
 assert.deepEqual(f.snapshot(),prior);assert.deepEqual(f.confirmations,[]);assert.equal(d(f).hidden,false);assert.equal(d(f).textContent,ok(EXPORT));assert.equal(b(f).hidden,true);
 f.flush();assert.deepEqual(f.revoked,["blob:fixture-1"]);assert.equal(d(f).textContent,ok(EXPORT));
});
test("original backup preserves whitespace and its own exact filename; edited export confirmation remains exact",()=>{
 const f=fixture(),raw=JSON.stringify(JSON.parse(Setup.generate([row(1)]).json),null,4)+"\n  ";f.imp(raw);f.set(f.list()[0],"name","Changed");f.gen();const prior=f.snapshot(),json=prior.registry;
 f.backup();assert.deepEqual(f.events[0],["blob",[raw+"\n"],"application/json"]);assert.equal(b(f).textContent,ok(BACKUP));assert.equal(d(f).hidden,true);
 f.exportJson();assert.deepEqual(f.events[5],["blob",[json+"\n"],"application/json"]);assert.deepEqual(f.confirmations,["Replace current LOCAL draft with imported registry?","Export modified registry only? No Worker changes."]);assert.deepEqual(f.snapshot(),prior);assert.equal(d(f).textContent,ok(EXPORT));assert.equal(b(f).textContent,ok(BACKUP));f.flush();assert.deepEqual(f.revoked,["blob:fixture-1","blob:fixture-2"]);
});
test("cancelled existing confirmation and unavailable controls do not perform or label new download",()=>{
 const f=fixture();f.backup();f.exportJson();assert.deepEqual(f.events,[]);assert.equal(b(f).hidden,true);assert.equal(d(f).hidden,true);
 f.imp(Setup.generate([row(1)]).json);f.gen();f.setConfirm(false);f.exportJson();assert.deepEqual(f.events,[]);assert.equal(d(f).hidden,true);assert.equal(f.confirmations.at(-1),"Export modified registry only? No Worker changes.");
 f.setConfirm(true);f.exportJson();const before=f.events.length;assert.equal(d(f).textContent,ok(EXPORT));f.setConfirm(false);f.exportJson();assert.equal(f.events.length,before);assert.equal(d(f).textContent,ok(EXPORT));
});
test("synchronous Blob/create/anchor/click failures show exact filename and clean only allocated URL",()=>{
 for(const failure of ["blob","create","anchor","click"]){const f=fixture();generated(f);const prior=f.snapshot();f.setFailure(failure);assert.doesNotThrow(()=>f.exportJson());assert.deepEqual(f.snapshot(),prior);
 assert.equal(d(f).hidden,false);assert.equal(d(f).textContent,bad(EXPORT));assert.deepEqual(f.revoked,["anchor","click"].includes(failure)?["blob:fixture-1"]:[]);assert.equal(f.timers.length,0);}
 const f=fixture();f.imp(Setup.generate([row(1)]).json);const prior=f.snapshot();f.setFailure("click");assert.doesNotThrow(()=>f.backup());assert.equal(b(f).textContent,bad(BACKUP));assert.equal(d(f).hidden,true);assert.deepEqual(f.snapshot(),prior);assert.deepEqual(f.revoked,["blob:fixture-1"]);
});
test("cleanup scheduling failure after existing click keeps no false claim and revokes owned URL",()=>{
 const f=fixture();generated(f);const prior=f.snapshot();f.setFailure("timer");assert.doesNotThrow(()=>f.exportJson());assert.deepEqual(f.snapshot(),prior);assert.equal(d(f).textContent,ok(EXPORT));assert.deepEqual(f.revoked,["blob:fixture-1"]);assert.equal(f.timers.length,0);
});
test("language updates captions and existing invalidation clears both without cancelling owned timer cleanup",()=>{
 const f=fixture();f.imp(Setup.generate([row(1)]).json);f.gen();f.backup();f.exportJson();const prior=f.snapshot();
 f.lang("ru");assert.equal(b(f).textContent,"Последняя передача браузеру запрошена: "+BACKUP+" · Сохранение файла не подтверждено.");assert.equal(d(f).textContent,"Последняя передача браузеру запрошена: "+EXPORT+" · Сохранение файла не подтверждено.");
 f.lang("en");assert.deepEqual(f.snapshot(),prior);assert.equal(d(f).textContent,ok(EXPORT));f.set(f.list()[0],"name","Changed again");assert.equal(b(f).hidden,true);assert.equal(d(f).hidden,true);assert.equal(b(f).textContent,"");assert.equal(d(f).textContent,"");f.flush();f.lang("ru");assert.equal(b(f).textContent,"");assert.equal(d(f).textContent,"");assert.deepEqual(f.revoked,["blob:fixture-1","blob:fixture-2"]);f.exportJson();assert.equal(d(f).hidden,true);
});
test("subsequent attempts remain independent; earlier timer never writes later local feedback",()=>{
 const f=fixture();generated(f);f.exportJson();f.setFailure("click");assert.doesNotThrow(()=>f.exportJson());assert.equal(d(f).textContent,bad(EXPORT));assert.deepEqual(f.revoked,["blob:fixture-2"]);f.flush();assert.equal(d(f).textContent,bad(EXPORT));assert.deepEqual(f.revoked,["blob:fixture-2","blob:fixture-1"]);f.setFailure("");f.exportJson();assert.equal(d(f).textContent,ok(EXPORT));f.flush();assert.deepEqual(f.revoked,["blob:fixture-2","blob:fixture-1","blob:fixture-3"]);
});
test("two statuses are initially hidden and accessible, no new action for local feedback",()=>{
 const f=fixture();assert.equal(b(f).hidden,true);assert.equal(d(f).hidden,true);
 for(const id of ["backup-feedback","download-feedback"]){const tag=html.match(new RegExp('<p[^>]*id="'+id+'"[^>]*>'))?.[0];assert.ok(tag);assert.match(tag,/role="status"/);assert.match(tag,/aria-live="polite"/);assert.match(tag,/\bhidden\b/);assert.equal(html.split('id="'+id+'"').length-1,1);}
});
export {fixture,generated,row,Setup,b,d,ok,bad,EXPORT,BACKUP};
