import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const content=n=>readFileSync(new URL("../src/"+n,import.meta.url),"utf8");
const source=process.env.BRIDGE_UI_BASELINE?readFileSync(process.env.BRIDGE_UI_BASELINE,"utf8"):content("ui.ts");
const prefs=content("ui-preferences.ts");
const validSource=content("job-diagnostics-ui.ts").split("\n").find(s=>s.startsWith("function validJobId("));assert.ok(validSource);const isId=new Function(validSource+";return validJobId;")();
const section=(a,b)=>{const x=source.indexOf(a),y=source.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return source.slice(x,y);};
const load=section("  function loadDetails(id){","  function fillChoices(");
const dict=new Map();
for(const line of prefs.split("\n")){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
class Node{
 constructor(tag="div",className="",text=""){Object.assign(this,{tag,className,_text:String(text??""),dataset:{},style:{},attributes:{},children:[],parentNode:null,events:{},hidden:false,value:"",disabled:false});}
 get textContent(){return this._text+this.children.map(n=>n.textContent).join("");}
 set textContent(v){this._text=String(v??"");this.replaceChildren();}
 appendChild(n){n.parentNode=this;this.children.push(n);return n;}
 insertBefore(n,ref){const i=this.children.indexOf(ref);assert.ok(i>=0);n.parentNode=this;this.children.splice(i,0,n);return n;}
 replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];nodes.forEach(n=>this.appendChild(n));}
 addEventListener(k,fn){this.events[k]=fn;}
 setAttribute(k,v){this.attributes[k]=String(v);}
 scrollIntoView(){}
}
const descendants=n=>[n,...n.children.flatMap(descendants)];
const id=(n,key)=>descendants(n).find(x=>x.id===key);
const clone=x=>JSON.parse(JSON.stringify(x));
const job=(id,name,status)=>({id,name,status});
const wf=(name,jobs,extra={})=>({workflow:{name},jobs,jobs_status:"available",jobs_total:jobs.length,jobs_truncated:false,...extra});
const data=(id,workflows)=>({run:{id,projectId:"fixture-project",status:"success"},workflows});
const settle=()=>new Promise(r=>setImmediate(r));
export function fixture(){
 const root=new Node(),panel=new Node(),raw=new Node("pre"),req=[],messages=[],calls=[],opened=[],analysis=[],retention=[],formats=new Map(),plain=new Map();
 const outer=new Node();outer.appendChild(panel);panel.appendChild(root);const rootBefore=outer;
 let language="en";
 const tr=k=>String(language==="ru"?(dict.get(k)??k):k);
 const element=(tag,cls,t)=>new Node(tag,cls,t);
 const uiElement=(tag,cls,key)=>{const node=element(tag,cls,tr(key));plain.set(node,key);return node;};
 const uiFormat=(node,fn)=>{formats.set(node,fn);node.textContent=fn(tr);return node;};
 const formatted=(tag,cls,fn)=>uiFormat(element(tag,cls),fn);
 const request=path=>new Promise((resolve,reject)=>req.push({path,resolve,reject}));
 const api=new Function("detailsPanel","detailsBox","rawBox","request","setMessage","clearAnalysis","clearJob","pipelineObservation","scopeQuery","startAnalysis","errorKey","element","uiElement","formatted","uiFormat","validJobId","openJob","showRunDetailRetention","clearRunDetailRetention",`
 let sessionVersion=1,detailsRequestId=0,lastDetails=null,currentProject="fixture-project";
 ${load}
 return {loadDetails,state(){return {sessionVersion,detailsRequestId,lastDetails};},reset(){sessionVersion++;detailsRequestId++;lastDetails=null;detailsPanel.hidden=true;detailsBox.replaceChildren();rawBox.textContent="";}};
 `)(panel,root,raw,request,(...a)=>messages.push(a),()=>calls.push("clear-analysis"),()=>calls.push("clear-job"),()=>null,()=>"project_id=fixture-project&connection_id=fixture-connection",x=>analysis.push(x),()=>"Request failed.",element,uiElement,formatted,uiFormat,isId,(...a)=>opened.push(a),(...a)=>retention.push(a),()=>retention.push(["cleared"]));
 const sections=()=>root.children.filter(x=>x.tag==="section"),rows=()=>sections().flatMap(s=>s.children.filter(n=>n.className==="job"));
 return {...api,root,panel,raw,req,messages,calls,opened,analysis,retention,sections,rows,
   lang(next){language=next;const live=new Set(descendants(rootBefore));for(const [n,key] of plain)if(live.has(n))n.textContent=tr(key);for(const [n,fn] of formats)if(live.has(n))n.textContent=fn(tr);},
   async show(value){api.loadDetails(value.run.id);req.at(-1).resolve(value);await settle();return this;},
   search(){return id(root,"displayed-job-search");},clear(){return id(root,"displayed-job-clear");},count(){return id(root,"displayed-job-count");},
   query(q){const n=this.search();assert.ok(n,"expected local job search");n.value=q;n.events.input();},
   shown(){return rows().filter(r=>!r.hidden).map(r=>r.children[0]._text);},
   snapshot(){return {sections:sections().map(s=>({header:s.children[0].textContent,notices:s.children.filter(n=>n.tag==="p").map(n=>n.textContent),rows:s.children.filter(n=>n.className==="job").map(n=>n.children.map(c=>c.textContent))})),raw:raw.textContent,state:clone(api.state()),messages:clone(messages),calls:clone(calls),analysis:clone(analysis),retention:clone(retention),requests:req.map(x=>x.path)};}
 };
}

const jid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const identity=r=>r.children[0].children.find(n=>n.className==="meta");
const labeled=(r,id)=>{const n=identity(r);assert.ok(n,"exact displayed job identity unavailable");assert.equal(n.textContent,"Job ID: "+id);return n;};
const mixed=id=>data(id,[wf("Duplicate workflow",[job(jid(1),"Build", "failed"),job(jid(2),"Build","failed")]),wf("Duplicate workflow",[job(jid(3),"Build","failed"),job("not-a-valid-id","Invalid","failed")],{jobs_status:"partial",jobs_observed:8})]);
test("exact existing evidence coordinate selects matching displayed row among same names/workflows",async()=>{const f=await fixture().show(mixed(jid(100)));const [a,b,c,d]=f.rows();labeled(a,jid(1));labeled(b,jid(2));labeled(c,jid(3));assert.equal(identity(d),undefined);assert.ok(f.search());f.query(jid(2));assert.deepEqual(f.rows().filter(r=>!r.hidden),[b]);assert.equal(f.req.length,1);b.children[2].events.click();assert.deepEqual(f.opened,[[jid(2),"Build"]]);assert.equal(f.req.length,1);});
test("all old source names, controls and provider warnings remain; invalid IDs gain no label or action",async()=>{const f=await fixture().show(mixed(jid(100)));assert.deepEqual(f.rows().map(r=>r.children[0]._text),["Build","Build","Build","Invalid"]);assert.deepEqual(f.rows().map(r=>r.children[1].textContent),["failed","failed","failed","failed"]);assert.equal(f.rows()[3].children.length,2);assert.equal(identity(f.rows()[3]),undefined);f.query("not-a-valid-id");assert.equal(f.shown().length,0);f.query("Build");assert.equal(f.shown().length,3);f.query("BuildJob ID");assert.equal(f.shown().length,0);assert.equal(f.sections()[1].children[1].textContent,"Job list is partial; total unknown. · Displayed jobs: 2 · Observed jobs: 8");});
test("single returned valid job shows exact identity without adding a filter or a new action",async()=>{const f=await fixture().show(data(jid(100),[wf("One",[job(jid(8),"Only","success")])]));assert.equal(f.search(),undefined);labeled(f.rows()[0],jid(8));f.rows()[0].children[2].events.click();assert.deepEqual(f.opened,[[jid(8),"Only"]]);assert.equal(f.req.length,1);});
test("duplicate returned IDs remain distinct visible rows, never assert unique selection",async()=>{const f=await fixture().show(data(jid(100),[wf("A",[job(jid(5),"One","success"),job(jid(5),"Two","failed"),job(jid(7),"Three","failed")])]));for(const a of f.rows().slice(0,2))labeled(a,jid(5));f.query(jid(5));assert.deepEqual(f.shown(),["One","Two"]);assert.equal(f.req.length,1);});
test("locale preserves exact ID and re-evaluates only visible search, no raw mutation",async()=>{const f=await fixture().show(mixed(jid(100))),raw=f.raw.textContent;f.query(jid(3));assert.equal(f.rows().filter(r=>!r.hidden).length,1);f.lang("ru");assert.ok(descendants(f.root).some(n=>n.tag==="label"&&n.textContent==="Поиск в показанных заданиях по названию, процессу, ID задания или видимому статусу"));assert.equal(identity(f.rows()[2]).textContent,"ID задания: "+jid(3));assert.equal(f.rows().filter(r=>!r.hidden).length,1);f.lang("en");labeled(f.rows()[2],jid(3));assert.equal(f.raw.textContent,raw);});
test("new accepted run resets existing filter, stale/detached controls do not show old ID",async()=>{const f=await fixture().show(mixed(jid(100)));f.query(jid(1));assert.equal(f.shown().length,1);const oldInput=f.search();f.loadDetails(jid(101));let late=f.req.at(-1);f.loadDetails(jid(102));let next=f.req.at(-1);late.resolve(mixed(jid(101)));await settle();assert.equal(f.search(),oldInput);next.resolve(data(jid(102),[wf("New",[job(jid(4),"New A","success"),job(jid(5),"New B","failed")])]));await settle();assert.notEqual(f.search(),oldInput);labeled(f.rows()[0],jid(4));assert.equal(f.search().value,"");oldInput.value=jid(1);oldInput.events.input();assert.equal(f.shown().length,2);f.query(jid(1));assert.equal(f.shown().length,0);});
