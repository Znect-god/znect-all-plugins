import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=name=>readFileSync(new URL("../src/"+name,import.meta.url),"utf8");
const source=read("ui.ts"),prefs=read("ui-preferences.ts"),job=read("job-diagnostics-ui.ts");
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const helper=cut(prefs,"export const PROJECT_CENTER_HELPER=String.raw\x60","\x60;").split("\x60")[1];
const history=new Function(cut(job,"function validJobId(","\n")+"\n"+helper+"\nreturn centerHistory;")();
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
const row={key:"source",project:"fixture-project",connection:"fixture-connection",provider:"circleci",name:"Fixture"};
const id=n=>"ABCDEF00-1234-4000-8A00-"+String(n).padStart(12,"0");
const run=(n,created_at,status="success",phase="ended")=>({run_id:id(n),created_at,status,phase,branch:"fixture"});
const stamp="2026-01-02T01:00:00Z",earlier="2026-01-01T01:00:00Z",sameInstant="2026-01-02T03:00:00+02:00";
const payload=(runs,r=row)=>({history_version:1,source:"circleci_verified_run_window",project_id:r.project,connection_id:r.connection,provider:r.provider,read_only:true,history_complete:false,requested_limit:5,runs,observed_runs:runs.length});
const classify=(runs,r=row)=>history(payload(runs,r),r);
class Node{
 constructor(tag="",cls="",txt=""){Object.assign(this,{tag,className:cls,textContent:String(txt??""),value:"",children:[],events:{},dataset:{},disabled:false,style:{}});}
 appendChild(n){this.children.push(n);return n;}
 replaceChildren(...nodes){this.children=nodes;}
 addEventListener(name,fn){this.events[name]=fn;}
}
const walk=n=>[n,...n.children.flatMap(walk)];
function fixture(entries,src=source,{query="",provider="all",filter="all",sort="name",page=0}={}){
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
 ["search","provider","status-filter","sort"].forEach((k,i)=>get(k).value=[query,provider,filter,sort][i]);
 const records=entries.map(x=>x.row),observations=new Map(entries.filter(x=>x.data).map(x=>[x.row.key,{...x.data,checked:1000}]));
 let lang="en";
 const tr=k=>lang==="ru"?(dict.get(k)??k):k,fmt=new Map(),plain=new Map(),clicks=[];
 const element=(tag,cls,txt)=>new Node(tag,cls,txt),uiElement=(tag,cls,key)=>{const n=element(tag,cls,tr(key));plain.set(n,key);return n;},uiFormat=(n,f)=>{fmt.set(n,f);n.textContent=f(tr);return n;};
 const formatted=(tag,cls,f)=>uiFormat(element(tag,cls),f);
 const view=cut(src,"  function centerView(){","  function openCenterScope("),render=cut(src,"  function renderCenter(){","  async function checkCenter(");
 const api=new Function("centerNode","centerCatalog","centerObservations","centerPage","element","uiElement","formatted","uiFormat","openCenterScope","verifiedAccess","centerBusy",view+render+`
 renderCenter();return {view(){return centerView();},page(){return centerPage;},renderCenter};
 `)(get,records,observations,page,element,uiElement,formatted,uiFormat,(r,id)=>clicks.push([r.key,id??null]),true,false);
 return {...api,get,clicks,observations,records,language(next){lang=next;const all=[...nodes.values(),...walk(get("rows"))];for(const n of all){if(fmt.has(n))n.textContent=fmt.get(n)(tr);else if(plain.has(n))n.textContent=tr(plain.get(n));}},
  history(){return walk(get("rows")).filter(n=>n.tag==="details"&&n.children[0]?.tag==="summary").map(d=>d.children.slice(1));},
  titles(){return walk(get("rows")).filter(n=>n.tag==="p"&&n.textContent.startsWith(tr("Latest dated run in a limited sample")));},
  buttons(){return walk(get("rows")).filter(n=>n.tag==="button"&&n.textContent===tr("Open observed run"));},
  oldProjection(){return {view:api.view(),page:api.page(),pageText:get("page").textContent,prev:get("prev").disabled,next:get("next").disabled,refresh:get("refresh").disabled,observations:[...observations]};}
 };
}
const label=(r,tr=x=>x)=>tr(r.status)+" · "+(r.at===null?tr("Run date unavailable"):new Date(r.at).toLocaleString())+" · "+tr("Run ID")+": "+r.id;
const latest=(r,tr=x=>x)=>tr("Latest dated run in a limited sample")+": "+tr(r.status)+" · "+new Date(r.at).toLocaleString()+" · "+tr("Run ID")+": "+r.id;
const shape=f=>f.history().map(h=>h.map(r=>r.children[0].textContent));
test("same status/date tied records are distinguishable by exact admitted normalized ID and original targets",()=>{
 const data=classify([run(1,stamp),run(2,sameInstant),run(3,stamp)]),f=fixture([{row,data}]);assert.equal(data.group,"tied");assert.equal(data.latest,null);assert.equal(f.titles().length,0);
 assert.deepEqual(shape(f),[data.runs.map(r=>label(r))]);assert.equal(new Set(shape(f)[0]).size,3);
 for(const n of f.buttons())n.events.click();assert.deepEqual(f.clicks,data.runs.map(r=>[row.key,r.id]));
});
test("unique latest and undated histories show exact IDs on existing summary and original navigation",()=>{
 const data=classify([run(1,null,"failed"),run(2,earlier),run(3,stamp,"failed")]),f=fixture([{row,data}]);
 assert.deepEqual(shape(f),[data.runs.map(r=>label(r))]);assert.deepEqual(f.titles().map(n=>n.textContent),[latest(data.latest)]);
 for(const n of f.buttons())n.events.click();assert.deepEqual(f.clicks,[...data.runs.map(r=>[row.key,r.id]),[row.key,data.latest.id]]);
 const undated=classify([run(8,null),run(9,"bad")]),u=fixture([{row,data:undated}]);assert.deepEqual(shape(u),[undated.runs.map(r=>label(r))]);assert.equal(u.titles().length,0);
});
test("RU/EN preserves exact captured IDs, same order and unchanged chooser callbacks",()=>{
 const data=classify([run(1,earlier),run(2,stamp,"failed")]),f=fixture([{row,data}]);
 const prior=f.oldProjection(),tr=k=>dict.get(k)??k;f.language("ru");assert.deepEqual(shape(f),[data.runs.map(r=>label(r,tr))]);assert.deepEqual(f.titles().map(n=>n.textContent),[latest(data.latest,tr)]);
 f.language("en");assert.deepEqual(shape(f),[data.runs.map(r=>label(r))]);assert.deepEqual(f.oldProjection(),prior);
 for(const n of f.buttons())n.events.click();assert.deepEqual(f.clicks,[...data.runs.map(r=>[row.key,r.id]),[row.key,data.latest.id]]);
});
test("unknown/empty observation does not fabricate IDs; duplicate case-insensitive or invalid source remains rejected",()=>{
 for(const data of [undefined,{group:"unavailable"},classify([])]){const f=fixture([{row,data}]);assert.deepEqual(f.history(),[]);assert.equal(f.titles().length,0);assert.equal(f.buttons().length,0);}
 const bad=payload([run(1,stamp),run(1,earlier)]);bad.runs[1].run_id=bad.runs[1].run_id.toLowerCase();assert.throws(()=>history(bad,row),/Invalid run history response/);
 const wrong=payload([run(1,stamp)]);wrong.project_id="foreign";assert.throws(()=>history(wrong,row),/Invalid run history response/);
});
test("page, sort and status filters retain previously observed scope and same per-row targets",()=>{
 const entries=Array.from({length:7},(_,i)=>{const r={...row,key:"fixture-"+i,project:"p"+i,name:"P"+i};return {row:r,data:classify([run(i*10+1,stamp),run(i*10+2,sameInstant)],r)};});
 const f=fixture(entries,source,{page:1,filter:"tied",sort:"status"});assert.deepEqual(f.view().rows.map(r=>r.key),["fixture-5","fixture-6"]);assert.equal(f.page(),1);assert.equal(f.get("prev").disabled,false);assert.equal(f.get("next").disabled,true);
 assert.deepEqual(shape(f),entries.slice(5).map(x=>x.data.runs.map(r=>label(r))));
 for(const n of f.buttons())n.events.click();assert.deepEqual(f.clicks,entries.slice(5).flatMap(x=>x.data.runs.map(r=>[x.row.key,r.id])));
});
export {fixture,classify,history,payload,run,row,id,stamp,earlier,sameInstant,label,latest,shape,walk,dict};
