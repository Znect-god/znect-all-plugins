import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const ui=read("mcp-panel.ts"),prefs=read("ui-preferences.ts");
function section(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
// ONLY the already-validated rendering loop, not fetchRuns, validation, call(), or any callback.
const renderer=section(ui,"    data.runs.forEach(function(run){","\n  }\n  function connect(resume)");
const formatter=section(ui,"  function formatLine(","\n");
const words=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
class Node{
 constructor(tag="",text=""){this.tag=tag;this.textContent=text;this.className="";this.children=[];this.listeners={};this.style={};}
 appendChild(n){this.children.push(n);return n;}
 addEventListener(k,fn){this.listeners[k]=fn;}
}
const flatten=n=>[n,...n.children.flatMap(flatten)];
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const run=(n,createdAt,status="success",commitMessage="same commit")=>({id:id(n),projectId:"fixture-project",branch:"main",status,commitMessage,createdAt});
const time1="2026-12-01T12:00:00.123Z",time2="2026-12-01T12:05:00.456Z";
const idLabel="Run ID",timeLabel="Observed creation time",unavailable="date unavailable",clippedLabel="Creation time field truncated.";
function freeze(o){if(o&&typeof o==="object"){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
function fixture(data,locale="en",enabled=true,rerender=null){
 const rows=new Node("div"),observedRuns=new Map(),tr=k=>locale==="ru"?(words[k]??k):k;
 const window=enabled?{bridgeSetUiText(n,key){n.textContent=tr(key);n.key=key;},bridgeSetUiFormat(n,fn){n.textContent=fn(tr);n.format=fn;}}:{};
 const forbidden=()=>{throw Error("No click, request or provider action may execute in local fixture");};
 const snapshot=JSON.stringify(data);
 new Function("data","runs","observedRuns","element","window","openRun",formatter+"\n"+renderer)(freeze(data),rows,observedRuns,(tag,text="")=>new Node(tag,text),window,forbidden);
 assert.equal(JSON.stringify(data),snapshot);
 if(rerender){const next=k=>rerender==="ru"?(words[k]??k):k;for(const n of flatten(rows)){if(n.format)n.textContent=n.format(next);else if(n.key)n.textContent=next(n.key);}}
 return {map:[...observedRuns],rows:rows.children.map(row=>{
  const all=flatten(row),button=all.find(n=>n.tag==="button"),context=all.find(n=>n.tag==="p"&&n.className==="meta"),title=all.find(n=>n.className==="run-title");
  assert.ok(button&&typeof button.listeners.click==="function");assert.equal(button.type,"button");
  return {title:title.textContent,button:button.textContent,buttonSource:button.listeners.click.toString(),context:context?.textContent,wrap:context?.style.overflowWrap,text:all.map(n=>n.textContent).filter(Boolean)};
 })};
}
function expectedMap(runs){return runs.map(r=>[r.id,{id:r.id,status:typeof r.status==="string"?r.status.slice(0,40):"unknown",at:typeof r.createdAt==="string"?r.createdAt.slice(0,40):""}]);}
const display=(r,known)=>idLabel+": "+r.id+" · "+timeLabel+": "+(known??unavailable);
test("existing initial picker display, observed map and callback registration unchanged",()=>{
 const rows=[run(1,time1,"failed","commit-a"),run(2,time2,"success","commit-b")],x=fixture({runs:rows});
 assert.deepEqual(x.map,expectedMap(rows));assert.deepEqual(x.rows.map(r=>r.title),["commit-a","commit-b"]);
 assert.deepEqual(x.rows.map(r=>r.button),["Open","Open"]);
 assert.ok(x.rows[0].text.includes("main · ")&&x.rows[0].text.includes("failed"));
 assert.ok(x.rows[1].text.includes("main · ")&&x.rows[1].text.includes("success"));
});
test("repeated same commit/branch/status runs are distinguishable by exact IDs and normalized timestamps",()=>{
 const data=[run(4,time1),run(9,time2),run(12,time2)],r=fixture({runs:data});
 assert.deepEqual(r.rows.map(x=>x.title),Array(3).fill("same commit"));
 assert.deepEqual(r.rows.map(x=>x.context),data.map((x,i)=>display(x,i===0?time1:time2)));
 assert.equal(new Set(r.rows.map(x=>x.context)).size,3);
 assert.ok(r.rows.every(x=>x.wrap==="anywhere"));
 assert.deepEqual(r.map,expectedMap(data));
});
test("missing, empty, malformed or noncanonical date field is honestly unknown, not a guessed timestamp",()=>{
 const malformed=[undefined,null,0,"","  ","not-a-date","2026-12-01","2026-02-31T00:00:00.000Z","2026-12-01T12:00:00+02:00","+010000-01-01T00:00:00.000Z"];
 const data=malformed.map((at,i)=>run(i+1,at)),r=fixture({runs:data});
 assert.deepEqual(r.rows.map(x=>x.context),data.map(x=>display(x,null)));
 assert.deepEqual(r.map,expectedMap(data));
});
test("bounded timestamp field does not masquerade as a complete timestamp when truncated",()=>{
 const long=time1+"x".repeat(50),data=[run(1,long),run(2,time2)],r=fixture({runs:data});
 assert.equal(r.rows[0].context,display(data[0],null)+" · "+clippedLabel);
 assert.equal(r.rows[0].context.includes(long.slice(0,40)),false);
 assert.equal(r.map[0][1].at,long.slice(0,40));assert.deepEqual(r.map,expectedMap(data));
 assert.equal(r.rows[1].context,display(data[1],time2));
});
test("existing order, fallback title, status and exact admitted 20-row map remain intact",()=>{
 const data=Array.from({length:20},(_,i)=>({...run(i+1,i%2?time1:time2,i%3?"success":"failed"),commitMessage:i%2?"":"same commit",branch:i===7?"":"main"}));
 const r=fixture({runs:data});
 assert.deepEqual(r.rows.map(x=>x.title),data.map(x=>x.commitMessage||x.branch||x.id));
 assert.deepEqual(r.map,expectedMap(data));assert.deepEqual(r.rows.map(x=>x.context),data.map(x=>display(x,x.createdAt)));
 assert.ok(r.rows.every(x=>x.button==="Open"));
});
test("new visible context uses RU labels and does not mix row identity on retranslation",()=>{
 const data=[run(1,time1),run(2,undefined)],r=fixture({runs:data},"en",true,"ru");
 assert.ok(words[idLabel]&&words[timeLabel]&&words[clippedLabel]);
 assert.deepEqual(r.rows.map(x=>x.context),[
  words[idLabel]+": "+data[0].id+" · "+words[timeLabel]+": "+time1,
  words[idLabel]+": "+data[1].id+" · "+words[timeLabel]+": "+words[unavailable]
 ]);assert.ok(r.rows.every(x=>x.button===words.Open));
 assert.deepEqual(fixture({runs:data},"ru",false).rows.map(x=>x.context),[display(data[0],time1),display(data[1],null)]);
});
test("independent bounded mixed local picker fixture matrix retains exact map, order and date labels",()=>{
 let samples=0,rows=0;
 for(const n of [0,1,2,5,20])for(const shift of [0,1,2,3])for(const status of ["failed","success","queued"]){
  const dates=[time1,time2,undefined,"invalid"],data=Array.from({length:n},(_,i)=>run(i+1,dates[(i+shift)%4],status));
  const r=fixture({runs:data});assert.deepEqual(r.map,expectedMap(data));
  for(let i=0;i<data.length;i++){const x=data[i],known=x.createdAt===time1||x.createdAt===time2?x.createdAt:null;assert.equal(r.rows[i].context,display(x,known));assert.equal(r.rows[i].title,"same commit");}
  samples++;rows+=n;
 }
 assert.equal(samples,60);assert.equal(rows,336);
});

