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


const jid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),start="2026-12-29T04:00:00.000Z";
const timed=(n,name,status,from,to)=>({...job(jid(n),name,status),...(from===undefined?{}:{startedAt:from}),...(to===undefined?{}:{completedAt:to})});
const label=r=>r.children[0].children.find(n=>n.className==="meta job-observed-interval"),summary=f=>id(f.root,"displayed-job-timing");
const text=(r,expected)=>{const n=label(r);assert.ok(n,"missing observed job interval");assert.equal(n.textContent,"Observed job start–end interval (ms): "+expected);};
function count(f,known,total,unknown){const s=summary(f);assert.ok(s,"missing current-sample timing overview");assert.match(s.textContent,new RegExp("Known observed intervals in loaded job rows: "+known+" / "+total+" · Unknown intervals: "+unknown));assert.match(s.textContent,/Loaded rows before local filter; not complete provider timing or resource usage\./);return s.textContent;}
const sample=()=>data(jid(500),[wf("Observed",[timed(1,"Build","success",start,"2026-12-29T04:00:01.250Z"),timed(2,"Zero","success",start,start),timed(3,"Missing","running",start),timed(4,"Reverse","failed",start,"2026-12-29T03:59:59.999Z"),timed(5,"Malformed","failed","2026-02-31T04:00:00.000Z","2026-03-03T04:00:01.250Z"),{...job("bad-id","Invalid","failed"),startedAt:start,completedAt:start}],{jobs_status:"partial",jobs_observed:10})]);
test("existing admitted canonical timestamps give exact observed elapsed interval, true zero and explicit unknown",async()=>{const f=await fixture().show(sample()),r=f.rows();for(const [i,x] of [[0,"1250"],[1,"0"],[2,"Not available"],[3,"Not available"],[4,"Not available"]])text(r[i],x);assert.equal(label(r[5]),undefined);const s=count(f,2,6,4);assert.match(s,/Longest observed interval \(ms\): 1250/);assert.match(s,new RegExp(jid(1)));assert.doesNotMatch(s,new RegExp(jid(2)));assert.match(f.sections()[0].children[1].textContent,/Job list is partial/);assert.equal(f.req.length,1);});
test("all unavailable or malformed times cannot become zero or a false maximum",async()=>{const f=await fixture().show(data(jid(500),[wf("W",[timed(1,"Offset","success","2026-12-29T04:00:00+00:00",start),timed(2,"Local","success","2026-12-29T04:00:00.000",start),timed(3,"Missing","running")])]));for(const r of f.rows())text(r,"Not available");const s=count(f,0,3,3);assert.match(s,/Longest observed interval \(ms\): Not available/);assert.doesNotMatch(s,/Rows at longest interval/);});
test("known longest ties include exact loaded IDs, no uniqueness claim; extra tied rows bounded honestly",async()=>{const jobs=Array.from({length:8},(_,i)=>timed(i+1,"Same","failed",start,"2026-12-29T04:00:02.500Z"));jobs.push(timed(9,"shorter","success",start,"2026-12-29T04:00:00.001Z"));const f=await fixture().show(data(jid(500),[wf("W",jobs)]));const s=count(f,9,9,0);assert.match(s,/Longest observed interval \(ms\): 2500 · Rows at longest interval: 8/);for(let n=1;n<=5;n++)assert.match(s,new RegExp(jid(n)));assert.doesNotMatch(s,new RegExp(jid(6)));assert.match(s,/Additional rows at longest interval not listed here: 3/);assert.equal(f.req.length,1);});
test("current single job shows elapsed, empty displayed list adds no misleading totals",async()=>{const f=await fixture().show(data(jid(500),[wf("One",[timed(1,"Single","success",start,start)])]));text(f.rows()[0],"0");assert.match(count(f,1,1,0),/Longest observed interval \(ms\): 0/);assert.equal(f.search(),undefined);const empty=await fixture().show(data(jid(501),[wf("Unavailable",[],{jobs_status:"unavailable"})]));assert.equal(summary(empty),undefined);assert.match(empty.sections()[0].children[1].textContent,/unavailable/);});
test("existing search fields, exact raw and prior manual job action remain unchanged; overview covers loaded sample",async()=>{const d=sample(),f=await fixture().show(d),raw=f.raw.textContent;const initial=count(f,2,6,4);f.query("Build");assert.deepEqual(f.shown(),["Build"]);assert.equal(summary(f).textContent,initial);f.query("1250");assert.deepEqual(f.shown(),[]);f.query(jid(2));assert.deepEqual(f.shown(),["Zero"]);f.rows()[1].children[2].events.click();assert.deepEqual(f.opened,[[jid(2),"Zero"]]);assert.equal(f.req.length,1);assert.equal(f.raw.textContent,raw);});
test("RU/EN updates interval and sample overview without changing admitted raw IDs/counts",async()=>{const f=await fixture().show(sample()),raw=f.raw.textContent;f.lang("ru");assert.equal(label(f.rows()[0]).textContent,"Наблюдаемый интервал начала–окончания задания (мс): 1250");assert.match(summary(f).textContent,/Известные наблюдаемые интервалы загруженных строк заданий: 2 \/ 6/);assert.match(summary(f).textContent,new RegExp(jid(1)));f.lang("en");text(f.rows()[0],"1250");count(f,2,6,4);assert.equal(f.raw.textContent,raw);});
test("stale or failed refresh cannot relabel retained previous sample; accepted next replaces summary",async()=>{const f=await fixture().show(sample());const prior=summary(f);f.loadDetails(jid(501));f.req.at(-1).reject(Error("fixture"));await settle();assert.equal(summary(f),prior);f.loadDetails(jid(502));let late=f.req.at(-1);f.loadDetails(jid(503));let good=f.req.at(-1);late.resolve(sample());await settle();assert.equal(summary(f),prior);good.resolve(data(jid(503),[wf("New",[timed(7,"New","success",start,"2026-12-29T04:00:09.000Z")])]));await settle();assert.notEqual(summary(f),prior);const s=count(f,1,1,0);assert.match(s,/9000/);assert.doesNotMatch(s,new RegExp(jid(1)));});
test("canonical valid leap interval and boundaries do not use wall clock, duration never negative",async()=>{const jobs=[timed(1,"Leap","success","2024-02-29T23:59:59.999Z","2024-03-01T00:00:00.000Z"),timed(2,"Bad leap","success","2023-02-29T00:00:00.000Z","2023-03-01T00:00:00.001Z"),timed(3,"Bad hour","failed","2026-12-29T24:00:00.000Z","2026-12-30T00:00:00.001Z"),timed(4,"Canonical year","success","0000-01-01T00:00:00.000Z","0000-01-01T00:00:00.001Z")];const f=await fixture().show(data(jid(500),[wf("W",jobs)]));for(const [i,x] of [[0,"1"],[1,"Not available"],[2,"Not available"],[3,"1"]])text(f.rows()[i],x);const s=count(f,2,4,2);assert.match(s,/Rows at longest interval: 2/);});
