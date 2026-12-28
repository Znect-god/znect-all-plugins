import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=n=>readFileSync(new URL("../src/"+n,import.meta.url),"utf8"),source=read("ui.ts"),prefs=read("ui-preferences.ts"),job=read("job-diagnostics-ui.ts");
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const h=cut(prefs,"export const PROJECT_CENTER_HELPER=String.raw\x60","\x60;").split("\x60")[1];
const history=new Function(cut(job,"function validJobId(","\n")+"\n"+h+"\nreturn centerHistory;")();
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
function row(i,name="P"+i){return {key:JSON.stringify(["project-"+i,"connection-"+i,"circleci"]),project:"project-"+i,connection:"connection-"+i,provider:"circleci",name};}
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const observation=(r,values)=>({...history({history_version:1,source:"circleci_verified_run_window",project_id:r.project,connection_id:r.connection,provider:r.provider,read_only:true,history_complete:false,requested_limit:5,observed_runs:values.length,runs:values.map(([n,at,status])=>({run_id:id(n),created_at:at,status,phase:"ended",branch:"fixture"}))},r),checked:1000});
const date="2026-01-01T00:00:00Z";
function entry(i,name="P"+i,status="success",size=2){const r=row(i,name);return {row:r,data:observation(r,Array.from({length:size},(_,k)=>[i*10+k+1,date,status]))};}
class Node{
 constructor(tag="",cls="",txt=""){Object.assign(this,{tag,className:cls,textContent:String(txt??""),value:"",children:[],events:{},dataset:{},hidden:false,open:false,disabled:false,parentNode:null});}
 appendChild(n){n.parentNode=this;this.children.push(n);return n;}
 replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];nodes.forEach(n=>this.appendChild(n));}
 addEventListener(k,fn){this.events[k]=fn;}
}
const walk=n=>[n,...n.children.flatMap(walk)];
function fixture(entries,src=source){
 const nodes=new Map(),get=k=>{if(!nodes.has(k))nodes.set(k,new Node());return nodes.get(k);};
 const init=entries.map(x=>x.row),observations=new Map(entries.filter(x=>x.data).map(x=>[x.row.key,x.data]));
 let lang="en";const formats=new Map(),plain=new Map(),clicks=[],calls=[];
 const tr=k=>lang==="ru"?(dict.get(k)??k):k,element=(tag,cls,txt)=>new Node(tag,cls,txt),uiElement=(tag,cls,key)=>{const n=element(tag,cls,tr(key));plain.set(n,key);return n;},uiFormat=(n,f)=>{formats.set(n,f);n.textContent=f(tr);return n;},formatted=(tag,cls,f)=>uiFormat(element(tag,cls),f);
 const view=cut(src,"  function centerView(){","  function openCenterScope("),render=cut(src,"  function renderCenter(){","  async function checkCenter("),reset=cut(src,"  function resetCenter(){","  function centerView(){"),refresh=cut(src,"  function refreshSelectedScope(){","  projectSelect.addEventListener");
 const api=new Function("centerNode","initialCatalog","centerObservations","element","uiElement","formatted","uiFormat","uiSet","openCenterScope","record","document",`
 var centerCatalog=initialCatalog,centerPage=0,centerBusy=false,verifiedAccess=true,sessionVersion=0,runsRequestId=0,detailsRequestId=0,eventsRequestId=0,exportRequestId=0,observedRuns=[],lastDetails=null;
 var runsBox=centerNode("fake-runs"),detailsBox=centerNode("fake-details"),eventsBox=centerNode("fake-events"),rawBox=centerNode("fake-raw"),detailsPanel=centerNode("fake-details-panel");
 function cancelCenter(){record("cancel-center");}
 const repairReview={reset(){record("reset-repair-review");}};
 function clearAnalysis(){record("clear-analysis");}function discardExport(){record("discard-export");}function clearJob(){record("clear-job");}
 function resetReadControls(){record("reset-read-controls");}function clearRunDetailRetention(){record("clear-detail-retention");}
 function setMessage(){record("message");}function loadRuns(){record("load-runs-stub");}
 ${reset}${view}${render}${refresh}
 renderCenter();return {renderCenter,view:centerView,page(){return centerPage;},setPage(p){centerPage=p;renderCenter();},setCatalog(rows){centerCatalog=rows;renderCenter();},resetCenter,refreshSelectedScope};
 `)(get,init,observations,element,uiElement,formatted,uiFormat,(n,k)=>{n.textContent=tr(k);},(r,id)=>clicks.push([r.key,id??null]),v=>calls.push(v),{getElementById:get});
 function cards(){return get("rows").children.filter(n=>n.className==="run");}
 function disclosure(k){const idx=api.view().rows.findIndex(x=>x.key===k);return idx<0?undefined:walk(cards()[idx]).find(n=>n.tag==="details");}
 function snapshot(){const norm=n=>({tag:n.tag,cls:n.className,text:n.textContent,hidden:n.hidden,disabled:n.disabled,children:n.children.map(norm)});return {page:api.page(),rows:api.view().rows.map(x=>x.key),cards:norm(get("rows")),pageText:get("page").textContent,prev:get("prev").disabled,next:get("next").disabled,refresh:get("refresh").disabled,observations:[...observations]};}
 return {...api,get,calls,clicks,observations,disclosure,cards,snapshot,filter(q,sort="name"){get("search").value=q;get("sort").value=sort;api.renderCenter();},language(next){lang=next;for(const n of walk(get("rows"))){if(formats.has(n))n.textContent=formats.get(n)(tr);else if(plain.has(n))n.textContent=tr(plain.get(n));}},openButtons(k){const idx=api.view().rows.findIndex(r=>r.key===k);return idx<0?[]:walk(cards()[idx]).filter(n=>n.tag==="button"&&n.textContent===tr("Open observed run"));}};
}
const disclose=(f,e)=>{const n=f.disclosure(e.row.key);assert.ok(n,"expected existing history disclosure");return n;};
test("initial existing history is closed and empty/unavailable row has no fabricated disclosure",()=>{
 const a=entry(1),b=entry(2,"B","success",0),c={row:row(3),data:{group:"unavailable",checked:1}},f=fixture([a,b,c]);
 assert.equal(disclose(f,a).open,false);assert.equal(f.disclosure(b.row.key),undefined);assert.equal(f.disclosure(c.row.key),undefined);
 assert.equal(f.calls.length,0);assert.equal(f.clicks.length,0);
});
test("same still-visible accepted observation retains intentional expanded state, closed neighbor and exact rows",()=>{
 const a=entry(1,"A"),b=entry(2,"B"),f=fixture([a,b]);const initial=f.snapshot(),first=disclose(f,a),second=disclose(f,b);assert.equal(first.open,false);assert.equal(second.open,false);
 first.open=true;f.renderCenter();assert.notEqual(disclose(f,a),first);assert.equal(disclose(f,a).open,true,"rerender lost user's open history");assert.equal(disclose(f,b).open,false);
 assert.deepEqual(f.snapshot(),initial);assert.equal(f.calls.length,0);for(const btn of f.openButtons(a.row.key))btn.events.click();assert.deepEqual(f.clicks,a.data.runs.map(r=>[a.row.key,r.id]));
});
test("local sort/filter follows same scope rather than row index, disappearing row returns closed",()=>{
 const a=entry(1,"AA","success"),b=entry(2,"BB","failed"),c=entry(3,"CC"),f=fixture([a,b,c]);disclose(f,c).open=true;f.filter("","status");
 assert.equal(disclose(f,c).open,true);assert.equal(disclose(f,b).open,false);assert.equal(disclose(f,a).open,false);
 f.filter("CC","status");assert.equal(disclose(f,c).open,true);f.filter("AA","name");assert.equal(f.disclosure(c.row.key),undefined);
 f.filter("","name");assert.equal(disclose(f,c).open,false);assert.equal(f.calls.length,0);
});
test("new accepted observation object and empty history reset, unchanged neighbor retains open state",()=>{
 const a=entry(1),b=entry(2),f=fixture([a,b]);disclose(f,a).open=true;disclose(f,b).open=true;f.observations.set(a.row.key,structuredClone(a.data));f.renderCenter();
 assert.equal(disclose(f,a).open,false);assert.equal(disclose(f,b).open,true);
 f.observations.set(b.row.key,{group:"unavailable",checked:1});f.renderCenter();assert.equal(f.disclosure(b.row.key),undefined);
 f.observations.set(b.row.key,b.data);f.renderCenter();assert.equal(disclose(f,b).open,false);
});
test("intentional closure and detached prior disclosure cannot reopen current row",()=>{
 const a=entry(1),f=fixture([a]);const original=disclose(f,a);original.open=true;f.renderCenter();const current=disclose(f,a);assert.equal(current.open,true);
 current.open=false;original.open=true;f.renderCenter();assert.equal(disclose(f,a).open,false);
 disclose(f,a).open=true;f.language("ru");assert.equal(disclose(f,a).open,true);f.language("en");assert.equal(disclose(f,a).open,true);
});
test("actual connection scope refresh and full center reset clear disclosure state with old request stubs unchanged",()=>{
 const a=entry(1),f=fixture([a]);disclose(f,a).open=true;f.renderCenter();assert.equal(disclose(f,a).open,true);f.refreshSelectedScope();assert.equal(disclose(f,a).open,false);
 assert.deepEqual(f.calls,["reset-repair-review","clear-analysis","cancel-center","discard-export","clear-job","reset-read-controls","clear-detail-retention","message","load-runs-stub"]);
 disclose(f,a).open=true;f.resetCenter();assert.equal(f.disclosure(a.row.key),undefined);f.observations.set(a.row.key,a.data);f.setCatalog([a.row]);assert.equal(disclose(f,a).open,false);
});
test("existing pagination does not retain unseen rows and the same visible unchanged row retains state",()=>{
 const entries=Array.from({length:7},(_,i)=>entry(i+1,"P"+(i+1))),f=fixture(entries);disclose(f,entries[0]).open=true;disclose(f,entries[4]).open=true;f.setPage(0);assert.equal(disclose(f,entries[4]).open,true);
 f.setPage(1);assert.equal(f.disclosure(entries[0].row.key),undefined);f.setPage(0);assert.equal(disclose(f,entries[0]).open,false);assert.equal(disclose(f,entries[4]).open,false);
});
export {fixture,entry,row,observation,disclose,dict};
