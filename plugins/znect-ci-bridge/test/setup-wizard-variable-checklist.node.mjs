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
const section=f=>f.ids["registry-variable-review"],summary=f=>f.ids["registry-variable-review-summary"],list=f=>f.ids["registry-variable-review-list"];
const bytes=value=>new TextEncoder().encode(value).length;
const expectedRows=result=>Object.entries(result.variables).map(([name,value])=>name+" · UTF-8 bytes: "+bytes(value));
const rows=f=>list(f).children.map(x=>x.textContent);
const key="ZNECT_PROJECT_REGISTRY";
function fill(f,r){f.fill(f.list()[0],r[0]);for(const x of r.slice(1))f.fill(f.add(),x);}
function exactRaw(f,expected){assert.equal(f.ids.registry.value,expected.json);assert.equal(f.ids.variables.value,JSON.stringify(expected.variables,null,2));assert.equal(f.ids.download.disabled,false);assert.equal(f.ids.status.textContent,"Syntax OK; live access not tested.");}
function expectedSummary(result){
 const count=Object.keys(result.variables).length;
 return (count===1?"Single registry value":"Fragmented registry · Parts: "+(count-1))+" · Required Text variables: "+count+" · Registry JSON UTF-8 bytes: "+bytes(result.json);
}
function fresh(){return fixture();}
test("after real single registry generation shows exact key and UTF-8 count without contents or new validation",()=>{
 const f=fresh(),data=[{...row(1),name:"Локальная проверка 😀"}];fill(f,data);f.gen();const expected=Setup.generate(data);
 exactRaw(f,expected);assert.equal(section(f).hidden,false);assert.equal(summary(f).textContent,expectedSummary(expected));assert.deepEqual(rows(f),expectedRows(expected));
 assert.ok(bytes(expected.json)>expected.json.length);assert.ok(!section(f).textContent.includes(data[0].name));assert.ok(!rows(f).join("\n").includes(data[0].projectSlug));
});
test("real multipart registry checklist lists every exact required part separately and counts multibyte content",()=>{
 const f=fresh(),data=Array.from({length:35},(_,i)=>({...row(i+1),name:"Данные 😀 "+i+" "+("я".repeat(60))}));fill(f,data);f.gen();const expected=Setup.generate(data);
 exactRaw(f,expected);assert.match(expected.variables[key],/^@parts:[2-9]/);assert.equal(section(f).hidden,false);assert.equal(summary(f).textContent,expectedSummary(expected));assert.deepEqual(rows(f),expectedRows(expected));
 const parts=Object.entries(expected.variables).slice(1);assert.equal(parts.map(x=>x[1]).join(""),expected.json);assert.ok(parts.every(x=>bytes(x[1])<=4096));assert.ok(parts.some(x=>bytes(x[1])>x[1].length));
 for(const r of data){assert.ok(!rows(f).join("\n").includes(r.name));assert.ok(!summary(f).textContent.includes(r.id));}
});
test("language switch keeps exact already generated raw and changes only localized checklist",()=>{
 const f=fresh(),data=[row(1)];fill(f,data);f.gen();const expected=Setup.generate(data),before=rows(f);
 f.lang("ru");assert.equal(summary(f).textContent,"Одно значение реестра · Требуемые текстовые переменные: 1 · JSON реестра, байты UTF-8: "+bytes(expected.json));
 assert.deepEqual(rows(f),[key+" · Байты UTF-8: "+bytes(expected.json)]);assert.equal(f.ids.registry.value,expected.json);assert.equal(f.ids.variables.value,JSON.stringify(expected.variables,null,2));
 f.lang("en");exactRaw(f,expected);assert.deepEqual(rows(f),before);
});
test("existing edit/import invalidation hides prior checklist without changing output or accepted next draft",()=>{
 const f=fresh(),r=registry(2,[1]);f.imp(r);f.set(f.list()[1],"name","Renamed");f.gen();
 const expected=Setup.editRegistry(Setup.importRegistry(JSON.stringify(r)),[{...row(2),name:"Renamed"}],[],[]);exactRaw(f,expected);assert.deepEqual(rows(f),expectedRows(expected));
 f.set(f.list()[1],"name","");assert.equal(section(f).hidden,true);assert.equal(summary(f).textContent,"");assert.deepEqual(rows(f),[]);assert.equal(f.ids.registry.value,"");assert.equal(f.ids.download.disabled,true);
 f.gen();assert.equal(section(f).hidden,true);assert.equal(f.ids.status.textContent,"Invalid project fields: 2");
 f.set(f.list()[1],"name","Again");f.gen();assert.equal(section(f).hidden,false);f.imp(registry(1));assert.equal(section(f).hidden,true);assert.equal(summary(f).textContent,"");assert.deepEqual(rows(f),[]);
});
test("ambiguous or malformed projected variable map gets no checklist contents, existing raw/status unchanged",()=>{
 const data=[row(1)],good=Setup.generate(data);
 const bad=[
  {...good,variables:{[key]:"different"}},{...good,variables:{...good.variables,"UNRELATED_FIXTURE":"unrenderable"}},
  {...good,variables:{[key]:"@parts:2",[key+"_PART_01"]:good.json}},
  {...good,variables:{[key]:"@parts:02",[key+"_PART_01"]:"x",[key+"_PART_02"]:"y"}},
  {...good,variables:{[key]:"@parts:2",[key+"_PART_01"]:"x",[key+"_PART_02"]:"y"}},
  {...good,variables:null}
 ];
 for(const result of bad){const f=fixture({generate(){return result;}});fill(f,data);f.gen();exactRaw(f,result);
 assert.equal(section(f).hidden,false);assert.equal(summary(f).textContent,"Variable checklist unavailable or inconsistent; the generated output remains unchanged.");assert.deepEqual(rows(f),[]);assert.doesNotMatch(summary(f).textContent,/UNRELATED_FIXTURE|unrenderable/);}
});
test("a valid draft after previous ambiguous projection replaces the unavailable checklist without modifying raw",()=>{
 const data=[row(1)];let first=true;const good=Setup.generate(data);
 const f=fixture({generate(){if(first){first=false;return {...good,variables:{[key]:"wrong"}};}return good;}});
 fill(f,data);f.gen();assert.deepEqual(rows(f),[]);f.gen();exactRaw(f,good);assert.deepEqual(rows(f),expectedRows(good));
});
test("initial output checklist is hidden, no new action or input, status is separate from validation",()=>{
 const f=fresh();assert.equal(section(f).hidden,true);
 assert.match(html,/<section id="registry-variable-review"[^>]*\bhidden\b/);
 assert.match(html,/<p id="registry-variable-review-summary"[^>]*role="status"[^>]*aria-live="polite"/);
 assert.match(html,/<ul id="registry-variable-review-list"><\/ul>/);
 const block=html.match(/<section id="registry-variable-review"[\s\S]*?<\/section>/)?.[0];assert.ok(block);assert.doesNotMatch(block,/<(?:button|input|select|textarea|form)\b|href=/i);
});
