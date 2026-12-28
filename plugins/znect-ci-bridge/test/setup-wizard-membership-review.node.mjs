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
const review=f=>f.ids["membership-review"],box=f=>f.ids["membership-review-rows"];
const headings=f=>box(f).querySelectorAll("h3").map(n=>n.textContent);
const entries=f=>box(f).querySelectorAll("li").map(n=>n.textContent);
const expectedEntry=r=>"Display name: "+r.name+" · Project ID: "+r.id;
const added=n=>"Added to local draft: "+n,removed=n=>"Removed from local draft: "+n;
const unavailable="Membership review unavailable or inconsistent; generated output remains unchanged.";
function check(f,a,b){assert.equal(review(f).hidden,false);assert.deepEqual(headings(f),[added(a.length),removed(b.length)]);assert.deepEqual(entries(f),[...a,...b].map(expectedEntry));}
function hidden(f){assert.equal(review(f).hidden,true);assert.equal(review(f).open,false);assert.equal(box(f).textContent,"");}
function exactRaw(f,g){assert.equal(f.ids.registry.value,g.json);assert.equal(f.ids.variables.value,JSON.stringify(g.variables,null,2));assert.equal(f.ids.download.disabled,false);assert.equal(f.ids.status.textContent,"Syntax OK; live access not tested.");const c=g.changes;if(c){const raw=f.ids.changes.value.split("\nReview all IDs")[0];assert.equal(raw,JSON.stringify({added:c.added,edited:c.edited,removed:c.removed,project_count:JSON.parse(g.json).projects.length},null,2));}}
test("accepted mixed edit shows only exact added/removed visible names and IDs, raw review stays intact",()=>{
 const input=[row(1,"Original удаляемый <tag>"),row(2,"Locked fixture"),row(3,"Keep")],r=registry(input,[1]),newRow=row(4,"Добавленный 😀");
 const f=fixture();f.imp(r);f.set(f.list()[2],"name","Edited");f.remove(f.list()[0]);f.add(newRow);f.gen();
 const g=Setup.editRegistry(Setup.importRegistry(JSON.stringify(r)),[{...input[2],name:"Edited"}],[newRow],[input[0].id]);exactRaw(f,g);check(f,[newRow],[input[0]]);
 assert.equal(review(f).open,false);assert.match(f.ids["field-review-rows"].textContent,/Edited/);assert.doesNotMatch(box(f).textContent,/Locked fixture|locked-1|demo\/app|gh\/demo|conn-/);assert.equal(f.confirmations.at(-1),"Remove project from local draft? "+input[0].id);
});
test("add-only and remove-only membership show exact zero in opposite category",()=>{
 const r=registry([row(1),row(2)]);
 const a=fixture();a.imp(r);a.add(row(3));a.gen();check(a,[row(3)],[]);assert.equal(a.ids["field-review-rows"].textContent,"No fields changed in existing edited projects.");
 const b=fixture();b.imp(r);b.remove(b.list()[1]);b.gen();check(b,[],[row(2)]);
});
test("removed name is the original visible display name, not an abandoned unsaved edit",()=>{
 const r=registry([row(1,"Original"),row(2)]),f=fixture();f.imp(r);f.set(f.list()[0],"name","Abandoned rename");f.remove(f.list()[0]);f.gen();check(f,[],[row(1,"Original")]);assert.doesNotMatch(box(f).textContent,/Abandoned/);
});
test("no actual membership change, cancelled removal, or abandoned new row does not invent membership review",()=>{
 const r=registry([row(1),row(2)]),f=fixture();f.imp(r);f.setConfirm(false);f.remove(f.list()[0]);f.setConfirm(true);const temp=f.add(row(3));f.remove(temp);f.set(f.list()[0],"name","Edited only");f.gen();hidden(f);assert.match(f.ids["field-review-rows"].textContent,/Edited only/);
 const plain=fixture();plain.fill(plain.list()[0],row(1));plain.gen();hidden(plain);
});
test("existing locale and invalidation preserve raw output and clear stale review",()=>{
 const r=registry([row(1,"Original я"),row(2)]),f=fixture();f.imp(r);f.remove(f.list()[0]);f.add(row(3,"New <tag>"));f.gen();check(f,[row(3,"New <tag>")],[row(1,"Original я")]);const prior=f.snapshot();review(f).open=true;
 f.lang("ru");assert.deepEqual(headings(f),["Добавлено в локальный черновик: 1","Удалено из локального черновика: 1"]);assert.deepEqual(entries(f),["Название проекта: New <tag> · ID проекта: example-3","Название проекта: Original я · ID проекта: example-1"]);assert.equal(review(f).open,true);
 f.lang("en");assert.deepEqual(f.snapshot(),prior);assert.equal(review(f).open,true);f.set(f.list().at(-1),"name","");hidden(f);assert.equal(f.ids.registry.value,"");f.gen();hidden(f);assert.match(f.ids.status.textContent,/Invalid project fields/);
 f.set(f.list().at(-1),"name","Again");f.gen();check(f,[row(3,"Again")],[row(1,"Original я")]);f.imp(registry([row(7)]));hidden(f);
});
test("malformed or ambiguous change projection hides all identity details without changing old generated raw",()=>{
 const r=registry([row(1),row(2,"Locked"),row(3)],[1]);
 for(const tweak of [
  g=>({...g,changes:{...g.changes,added:["phantom"]}}),
  g=>({...g,changes:{...g.changes,removed:[row(2).id]}}),
  g=>({...g,changes:{...g.changes,added:[row(4).id,row(4).id]}}),
  g=>({...g,changes:{...g.changes,added:[],removed:[]}}),
  g=>({...g,changes:{...g.changes,removed:[row(1).id,row(4).id]}})
 ]){let returned;const f=fixture(html,{editRegistry(...args){returned=tweak(Setup.editRegistry(...args));return returned;}});f.imp(r);f.remove(f.list()[0]);f.add(row(4));f.gen();exactRaw(f,returned);assert.equal(review(f).hidden,false);assert.equal(box(f).textContent,unavailable);assert.deepEqual(entries(f),[]);}
});
test("unseen forged added name in accepted projection is not newly exposed",()=>{
 const r=registry([row(1),row(2)]);let returned;
 const f=fixture(html,{editRegistry(original,edits,additions,removals){returned=Setup.editRegistry(original,edits,[{...additions[0],name:"unseen synthetic name"}],removals);return returned;}});
 f.imp(r);f.add(row(3,"Actually visible"));f.gen();exactRaw(f,returned);assert.equal(box(f).textContent,unavailable);assert.doesNotMatch(box(f).textContent,/unseen synthetic name|Actually visible/);
});
test("malformed added identity with a missing name cannot use an undefined visible-field match",()=>{
 const r=registry([row(1),row(2)]);let returned;
 const f=fixture(html,{editRegistry(...args){const g=Setup.editRegistry(...args),j=JSON.parse(g.json),p=j.projects.at(-1);p.id="unseen-fixture-id";delete p.name;returned={...g,json:JSON.stringify(j),changes:{...g.changes,added:[p.id]}};return returned;}});
 f.imp(r);f.add(row(3,"Visible"));f.gen();exactRaw(f,returned);assert.equal(box(f).textContent,unavailable);assert.doesNotMatch(box(f).textContent,/unseen-fixture-id|undefined/);
});
test("independent details is initially hidden read-only and not a new mutation action",()=>{
 const f=fixture();hidden(f);const block=html.match(/<details id="membership-review"[^>]*>[\s\S]*?<\/details>/)?.[0];assert.ok(block);assert.match(block,/\bhidden\b/);assert.match(block,/<summary>/);assert.doesNotMatch(block,/<(?:button|input|select|textarea|form)\b|href=/i);assert.equal(html.split('id="membership-review"').length-1,1);
});
export {fixture,row,registry,Setup,review,box,headings,entries,expectedEntry,added,removed,unavailable,check,hidden,exactRaw};
