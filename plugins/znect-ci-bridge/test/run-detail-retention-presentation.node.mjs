import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../src/ui.ts",import.meta.url),"utf8");
const prefs=readFileSync(new URL("../src/ui-preferences.ts",import.meta.url),"utf8");
function section(a,b){let x=source.indexOf(a),y=source.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return source.slice(x,y);}
const helpers=source.includes("  function clearRunDetailRetention()")?section("  function clearRunDetailRetention()","  function setMessage("):"";
const load=section("  function loadDetails(id){","  function fillChoices(");
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
function node(tag="div",cls="",text=""){return {tag,className:cls,textContent:String(text??""),dataset:{},children:[],hidden:false,events:{},scrolls:[],
 appendChild(c){this.children.push(c);return c;},replaceChildren(...c){this.children=c;},scrollIntoView(arg){this.scrolls.push(arg);},addEventListener(k,f){this.events[k]=f;}};}
function fixture(){
 const detailRetention=node("p","meta");detailRetention.hidden=true;
 const detailsPanel=node(),detailsBox=node(),rawBox=node("pre"),calls=[],formats=new Map(),requests=[],messages=[],analyses=[];
 detailsPanel.hidden=true;
 let lang="en",renderError=false;
 const t=k=>lang==="ru"?(dict.get(k)??k):k;
 const element=(tag,cls,txt)=>node(tag,cls,txt);
 const uiElement=(tag,cls,key)=>node(tag,cls,t(key));
 const uiFormat=(n,fn)=>{n.dataset.uiFormat="format";formats.set(n,fn);n.textContent=fn(t);return n;};
 const formatted=(tag,cls,fn)=>uiFormat(node(tag,cls),fn);
 const request=path=>{let resolve,reject;const p=new Promise((a,b)=>{resolve=a;reject=b;});requests.push({path,resolve,reject});return p;};
 const api=new Function("detailRetention","detailsPanel","detailsBox","rawBox","request","setMessage","clearAnalysis","clearJob","pipelineObservation","scopeQuery","startAnalysis","errorKey","element","uiElement","formatted","uiFormat","validJobId","openJob",`
 let sessionVersion=1,detailsRequestId=0,lastDetails=null,currentProject="fixture-project";
 ${helpers}
 ${load}
 return {loadDetails,reset(){sessionVersion++;detailsRequestId++;detailsPanel.hidden=true;lastDetails=null;detailsBox.replaceChildren();rawBox.textContent="";if(typeof clearRunDetailRetention==="function")clearRunDetailRetention();},state(){return {sessionVersion,detailsRequestId,lastDetails};}};
 `)(detailRetention,detailsPanel,detailsBox,rawBox,request,(key,kind)=>messages.push([key,kind]),()=>calls.push("clear-analysis"),()=>calls.push("clear-job"),()=>{if(renderError)throw Error("synthetic render failure");return null;},()=>"project_id=fixture-project&connection_id=fixture-connection",id=>analyses.push(id),()=>"Request failed.",element,uiElement,formatted,uiFormat,()=>false,()=>assert.fail("job action must not run"));
 return {...api,detailRetention,detailsPanel,detailsBox,rawBox,calls,requests,messages,analyses,language(next){lang=next;for(const [n,fn] of formats)if(n.dataset.uiFormat)n.textContent=fn(t);},renderFailure(value){renderError=value;}};
}
const row=(id,partial=false)=>({run:{id,projectId:"fixture-project",status:"success"},workflows:[],diagnostics_summary:{incomplete:partial}});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function shown(f,id="old-run"){f.loadDetails(id);f.requests.at(-1).resolve(row(id));await settle();return f;}
function retention(f){return f.detailRetention.hidden?"":f.detailRetention.textContent;}
test("initial empty view stays hidden, accepted result keeps original data and no retention notice",async()=>{
 const f=fixture();f.loadDetails("first-run");assert.equal(f.detailsPanel.hidden,true);assert.equal(retention(f),"");
 f.requests[0].resolve(row("first-run"));await settle();assert.equal(f.detailsPanel.hidden,false);
 assert.equal(retention(f),"");assert.deepEqual(f.state().lastDetails,row("first-run"));assert.equal(f.rawBox.textContent,JSON.stringify(row("first-run"),null,2));assert.deepEqual(f.analyses,["first-run"]);
});
test("loading a new run identifies the request and retained earlier data explicitly",async()=>{
 const f=await shown(fixture()),prior=f.rawBox.textContent,previous=f.state().lastDetails,children=f.detailsBox.children.slice();
 f.loadDetails("new-run");assert.match(retention(f),/^Requested run: new-run · Loading; retained details are not a completed response to this request\.$/);
 assert.equal(f.rawBox.textContent,prior);assert.equal(f.state().lastDetails,previous);assert.deepEqual(f.detailsBox.children,children);
 assert.equal(f.requests.at(-1).path,"/api/v1/runs/new-run?project_id=fixture-project&connection_id=fixture-connection");
});
test("latest request failure warns that retained details are earlier; existing error/data untouched",async()=>{
 const f=await shown(fixture()),prior=f.rawBox.textContent,previous=f.state().lastDetails;f.loadDetails("new-run");f.requests.at(-1).reject(Error("fixture error"));await settle();
 assert.equal(retention(f),"Requested run: new-run · Request failed; any retained details are from earlier display. Check the displayed run ID.");
 assert.equal(f.rawBox.textContent,prior);assert.equal(f.state().lastDetails,previous);assert.deepEqual(f.messages.at(-1),["Request failed.","error"]);assert.deepEqual(f.analyses,["old-run"]);
});
test("late older success and failure cannot overwrite notice or latest accepted result",async()=>{
 const f=await shown(fixture());f.loadDetails("second-run");const a=f.requests.at(-1);f.loadDetails("third-run");const b=f.requests.at(-1);f.loadDetails("fourth-run");const c=f.requests.at(-1);
 a.resolve(row("second-run"));b.reject(Error("fixture error"));await settle();assert.match(retention(f),/^Requested run: fourth-run · Loading/);assert.equal(f.state().lastDetails.run.id,"old-run");
 c.resolve(row("fourth-run",true));await settle();assert.equal(retention(f),"");assert.equal(f.detailRetention.textContent,"");assert.equal(f.detailRetention.dataset.uiFormat,undefined);assert.equal(f.state().lastDetails.run.id,"fourth-run");assert.equal(f.rawBox.textContent,JSON.stringify(row("fourth-run",true),null,2));assert.deepEqual(f.messages.at(-1),["Run details loaded partially.","error"]);
});
test("render failure cannot suggest old raw/new details form a completed response",async()=>{
 const f=await shown(fixture());f.loadDetails("new-run");f.renderFailure(true);f.requests.at(-1).resolve(row("new-run"));await settle();
 assert.equal(retention(f),"Requested run: new-run · The response could not be fully displayed; visible sections may be incomplete or mixed. Review the displayed run ID.");
 assert.match(f.rawBox.textContent,/old-run/);assert.equal(f.state().lastDetails.run.id,"new-run");assert.deepEqual(f.messages.at(-1),["Request failed.","error"]);
});
test("RU and EN retain exact requested ID, clear on successful refresh or context reset",async()=>{
 const f=await shown(fixture());f.loadDetails("run-ABC-123");f.language("ru");assert.equal(retention(f),"Запрошенная сборка: run-ABC-123 · Загрузка; сохранённые детали не являются завершённым ответом на этот запрос.");
 f.requests.at(-1).reject(Error("fixture error"));await settle();assert.equal(retention(f),"Запрошенная сборка: run-ABC-123 · Запрос не выполнен; оставшиеся детали показаны ранее. Проверьте ID отображаемой сборки.");
 f.language("en");assert.match(retention(f),/^Requested run: run-ABC-123 · Request failed/);
 f.loadDetails("later-run");const pending=f.requests.at(-1);f.reset();pending.resolve(row("later-run"));await settle();f.language("ru");assert.equal(retention(f),"");assert.equal(f.detailRetention.textContent,"");assert.equal(f.state().lastDetails,null);
});
test("first request failure keeps empty panel hidden; first rendering failure identifies incomplete display",async()=>{
 const f=fixture();f.loadDetails("first");f.requests[0].reject(Error("fixture"));await settle();assert.equal(f.detailsPanel.hidden,true);assert.equal(retention(f),"");
 f.loadDetails("second");f.renderFailure(true);f.requests[1].resolve(row("second"));await settle();assert.equal(f.detailsPanel.hidden,false);assert.match(retention(f),/^Requested run: second · The response could not be fully displayed/);assert.equal(f.rawBox.textContent,"");
});
test("notice is ordinary visible local text, cleared by each existing context reset",()=>{
 assert.ok(source.includes('<p id="run-detail-retention" class="meta" role="status" aria-live="polite" hidden></p>'),"retained content needs a local live status");
 for(const [a,b] of [["  function connect(resume){","  function exportAssistantReport()"],["  function refreshSelectedScope(){","  projectSelect.addEventListener"],["  function disconnect(revokeRemembered){",'  document.getElementById("disconnect")']]){
  const reset=section(a,b);assert.match(reset,/clearRunDetailRetention\(\);/);
 }
 assert.match(helpers,/delete detailRetention.dataset.uiFormat/);
});
