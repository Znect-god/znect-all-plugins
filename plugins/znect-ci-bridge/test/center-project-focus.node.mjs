import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const web=read("ui.ts"),mcp=read("mcp-panel.ts"),prefs=read("ui-preferences.ts");
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
const webOpen=cut(web,"function openCenterScope(","function renderCenter(");
const selectWeb=cut(web,"function selectProject(","function resetReadControls(");
const refreshWeb=cut(web,"function refreshSelectedScope(","projectSelect.addEventListener");
const mcpOpen=cut(mcp,"function openCatalog(","function catalogView(");
const selectMcp=cut(mcp,"function chooseConnections(","async function readBounded(");
const refreshMcp=cut(mcp,"function refresh(){","project.addEventListener");
const P1="one",P2="two",C1="c1",C2="c2",C3="c3",G="gha";
const catalog=[{key:"one-c1",project:P1,connection:C1,provider:"circleci"},
 {key:"two-c2",project:P2,connection:C2,provider:"circleci"},
 {key:"two-c3",project:P2,connection:C3,provider:"circleci"},
 {key:"two-bad",project:P2,connection:"missing",provider:"circleci"},
 {key:"other-c1",project:"absent",connection:C1,provider:"circleci"},
 {key:"two-gha",project:P2,connection:G,provider:"github-actions"}];
const projects=[{id:P1,connections:[{id:C1,provider:"circleci"}]},
 {id:P2,connections:[{id:C2,provider:"circleci"},{id:C3,provider:"circleci"}]}];
const RUN="8ba10ae1-0381-4e18-b883-99d788e22df3";
function fixture(mode,options={}){
 const trace=[],nodes=new Map(),doc={body:{kind:"body"}},origin={kind:"center button",disabled:false},outside={kind:"other control"};doc.activeElement=options.focus==="outside"?outside:options.focus==="body"?doc.body:origin;
 function node(id){if(!nodes.has(id))nodes.set(id,{id,hidden:false,value:"",children:[],dataset:{},replaceChildren(...items){this.children=items;},appendChild(item){this.children.push(item);},contains(item){return this.children.includes(item);},scrollIntoView(o){trace.push(["scroll",id,o]);},focus(o){trace.push(["focus",id,o]);doc.activeElement=this;}});return nodes.get(id);}
 doc.getElementById=node;
 const rowId=mode==="web"?"center-rows":"mcp-center-rows",headerId=mode==="web"?"recent-runs-title":"mcp-recent-runs-title",panelId=mode==="web"?"runs-panel":"mcp-runs-panel";
 const rows=node(rowId),panel=node(panelId);panel.hidden=!!options.hidden;rows.children=[origin];
 const heading=node(headerId);if(options.missing)doc.getElementById=id=>id===headerId?null:node(id);
 const project=node(mode==="web"?"project":"mcp-project"),connection=node(mode==="web"?"connection":"mcp-connection");project.value=P1;connection.value=C1;connection.children=[{value:C1}];
 const window={bridgeOpenGithubScope(p,c){trace.push(["github",p,c]);}};
 const actualRefreshEffect=()=>{
  if(mode==="web"){rows.replaceChildren();if(doc.activeElement===origin)doc.activeElement=options.redirectFocus?outside:doc.body;}
  else{origin.disabled=true;if(doc.activeElement===origin)doc.activeElement=options.redirectFocus?outside:doc.body;}
 };
 const common=`
 const verifiedAccess=!options.unverified;
 const element=(tag,cls,text)=>({tag,cls,text, value:""});
 `;
 const api=mode==="web"?
 new Function("document","window","get","trace","projectSelect","connectionSelect","runsPanel","catalog","projects","options","actualRefreshEffect","RUN",common+`
 let currentProject="one",currentConnection="c1",centerCatalog=catalog,registeredProjects=projects;
 let sessionVersion=1,runsRequestId=0,detailsRequestId=0,eventsRequestId=0,exportRequestId=0,observedRuns=[],lastDetails=null;
 const runsBox=get("runs"),detailsPanel=get("details-panel"),rawBox=get("raw"),detailsBox=get("details"),eventsBox=get("events");
 const repairReview={reset(){}};
 function centerNode(id){return get("center-"+id);}function clearAnalysis(){}function cancelCenter(){}
 function renderCenter(){actualRefreshEffect();}
 function discardExport(){}function clearJob(){}function resetReadControls(){}function clearRunDetailRetention(){}
 function uiElement(){return {};}function setMessage(){}
 function loadRuns(){trace.push(["loadRuns",currentProject,currentConnection]);}
 function loadDetails(id){trace.push(["loadDetails",id,currentProject,currentConnection]);}
 function validJobId(id){return id===RUN;}
 `+selectWeb+refreshWeb+webOpen+`
 return {open(row,run){openCenterScope(row,run);},scope(){return [currentProject,currentConnection];}};
 `)(doc,window,node,trace,project,connection,panel,catalog,projects,options,actualRefreshEffect,RUN):
 new Function("document","window","get","trace","project","connection","catalog","projects","options","actualRefreshEffect",common+`
 let active=!!options.busy;const token="fixture",sessionActive=false,fetchRuns=function(){};
 function perform(fn,statusId){trace.push(["refresh",project.value,connection.value,statusId]);actualRefreshEffect();}
 `+selectMcp+refreshMcp+mcpOpen+`
 return {open(row){openCatalog(row);},scope(){return [project.value,connection.value];}};
 `)(doc,window,doc.getElementById,trace,project,connection,catalog,projects,options,actualRefreshEffect);
 return {...api,doc,trace,origin,outside,heading,headerId,rows,panel};
}
const focusEvents=f=>f.trace.filter(x=>x[0]==="focus");
const oldTrace=f=>f.trace.filter(x=>x[0]!=="focus");
const jump=catalog[1],same=catalog[0],missing=catalog[3],absent=catalog[4],github=catalog[5];
test("existing recent-run heading is named, uniquely programmatic-focusable and not an extra tab stop",()=>{
 for(const [s,id] of [[web,"recent-runs-title"],[mcp,"mcp-recent-runs-title"]]){
  const h=s.match(new RegExp('<h2[^>]*id="'+id+'"[^>]*>Recent runs</h2>'))?.[0];
  assert.ok(h,id);assert.match(h,/tabindex="-1"/);assert.equal(s.split('id="'+id+'"').length-1,1);
 }assert.ok(prefs.includes('[tabindex="-1"]:focus-visible'));
});
test("explicit Web cross-project navigation restores focus after actual scope refresh removes old focused row",()=>{
 const f=fixture("web");f.open(jump);assert.equal(f.rows.children.length,0);
 assert.deepEqual(f.scope(),[P2,C2]);assert.deepEqual(oldTrace(f),[["loadRuns",P2,C2],["scroll","runs",{block:"start"}]]);
 assert.equal(f.doc.activeElement,f.heading);assert.deepEqual(focusEvents(f),[["focus",f.headerId,{preventScroll:true}]]);
});
test("explicit MCP cross-project navigation restores focus when its original center button is disabled",()=>{
 const f=fixture("mcp");f.open(jump);assert.equal(f.origin.disabled,true);
 assert.deepEqual(f.scope(),[P2,C2]);assert.deepEqual(oldTrace(f),[["refresh",P2,C2,"mcp-runs-status"],["scroll","mcp-runs-panel",{block:"start"}]]);
 assert.equal(f.doc.activeElement,f.heading);assert.deepEqual(focusEvents(f),[["focus",f.headerId,{preventScroll:true}]]);
});
test("same-scope explicit project navigation uses stable destination without extra requests",()=>{
 const f=fixture("web");f.open(same);assert.deepEqual(oldTrace(f),[["scroll","runs",{block:"start"}]]);assert.equal(f.doc.activeElement,f.heading);
 const g=fixture("mcp");g.open(same);assert.deepEqual(oldTrace(g),[["refresh",P1,C1,"mcp-runs-status"],["scroll","mcp-runs-panel",{block:"start"}]]);assert.equal(g.doc.activeElement,g.heading);
});
test("cross-scope observed run restores lost focus but keeps exactly the existing run selection; same-scope run keeps its focus",()=>{
 const f=fixture("web");f.open(jump,RUN);assert.deepEqual(oldTrace(f),[["loadRuns",P2,C2],["loadDetails",RUN,P2,C2]]);assert.equal(f.doc.activeElement,f.heading);
 const s=fixture("web");s.open(same,RUN);assert.deepEqual(oldTrace(s),[["loadDetails",RUN,P1,C1]]);assert.equal(s.doc.activeElement,s.origin);assert.equal(focusEvents(s).length,0);
});
test("never seize unrelated focus, pre-existing body focus or focus that moves elsewhere during refresh",()=>{
 for(const mode of ["web","mcp"])for(const options of [{focus:"outside"},{focus:"body"},{redirectFocus:true}]){
  const f=fixture(mode,options);f.open(jump);assert.equal(focusEvents(f).length,0);assert.equal(f.doc.activeElement,options.focus==="body"?f.doc.body:f.outside);
 }
});
test("hidden or absent destination does not gain focus; previously selected scope stays unchanged by focus logic",()=>{
 for(const mode of ["web","mcp"])for(const options of [{hidden:true},{missing:true}]){
  const f=fixture(mode,options);f.open(jump);assert.equal(focusEvents(f).length,0);assert.deepEqual(f.scope(),[P2,C2]);}
});
test("no focus/requests on unverified or unknown rows; native GHA branch and MCP busy behavior unchanged",()=>{
 for(const mode of ["web","mcp"]){
  for(const [options,row] of [[{unverified:true},jump],[{}, {...jump,key:"unknown"}],[{},missing],[{},absent]]){
   const f=fixture(mode,options);f.open(row);assert.deepEqual(f.trace,[]);assert.equal(f.doc.activeElement,f.origin);
  }
  const g=fixture(mode);g.open(github);assert.deepEqual(g.trace,[["github",P2,G]]);assert.equal(g.doc.activeElement,g.origin);
 }
 const b=fixture("mcp",{busy:true});b.open(jump);assert.deepEqual(b.trace,[]);assert.equal(b.doc.activeElement,b.origin);
});
