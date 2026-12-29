import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = p => fs.readFileSync(new URL('../src/'+p, import.meta.url),'utf8');

function extract(s,start,end){let a=s.indexOf(start),b=s.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return s.slice(a,b);}
const sources={web:source('ui.ts'),mcp:source('mcp-panel.ts'),helpers:source('job-diagnostics-ui.ts'),prefs:source('ui-preferences.ts')};
const suffixKey='Provider step inventory explicitly incomplete; the observed count is not a provider total.';
export {sources,suffixKey,jid,other,action,job};
const jid='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
function node(tag='div'){
 let n={tag,children:[],dataset:{},hidden:false,disabled:false,textContent:'',_value:'',style:{},className:'',replaceChildren(){this.children=[];this._value='';},appendChild(v){this.children.push(v);if(this.tag==='select'&&this.children.length===1)this._value=v.value;return v;},scrollIntoView(){}};
 Object.defineProperty(n,'value',{get(){return this._value;},set(v){let s=String(v);this._value=this.tag==='select'&&!this.children.some(x=>x.value===s)?'':s;}});return n;
}
export function fixture(mode,src=sources){
 const s=src[mode],helpers=src.helpers.split('String.raw`')[1].split('`;')[0],ids=new Map(),calls=[];let selected=jid,nextJob=null,requestError=false,held=null,locale='en';
 const dict=new Map(),formats=new Map();
 for(const line of src.prefs.split('\n')){const m=line.match(/^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*")[,]?\s*$/);if(m)dict.set(JSON.parse(m[1]),JSON.parse(m[2]));}
 const tr=k=>locale==='ru'?(dict.get(k)??k):k;
 const stepId=mode==='web'?'job-step':'mcp-job-step';
 function get(id){if(!ids.has(id))ids.set(id,node(id===stepId?'select':'div'));return ids.get(id);}
 const step=get(stepId),make=(tag)=>node(tag),format=(n,f)=>{formats.set(n,f);n.textContent=f(tr);return n;};
 const c={console,URLSearchParams,TextEncoder,document:{getElementById:get},get,element:make,formatted:(tag,cls,f)=>format(make(tag),f),window:{bridgeTranslate:tr,bridgeSetUiFormat:format},uiFormat:format,artifactFormatText:format,uiSet:(n,k)=>n.textContent=k,status:(id,k)=>get(id).textContent=k,jobSteps:step,jobStepCoverage:node(),jobOutput:node(),jobStatus:node(),jobPanel:node(),stepChoices:[],jobBusy:false,jobTransfer:null,nativePending:null,activeJob:jid,selectedJob:jid,token:'fixture',sessionActive:false,sessionVersion:9,jobEpoch:0,currentProject:'fixture-project',currentConnection:'fixture-connection',artifactReadPreview:false,artifactPage:null,artifactFilter:null,active:null,epoch:0,scope:()=>({project_id:'fixture-project',connection_id:'fixture-connection'}),jobControls:b=>{c.jobBusy=b;},controls:()=>{},resetArtifactFilter:()=>{},resetDownloads:()=>{},jobArtifacts:node('select'),artifactSelect:node('select'),artifactSearch:node(),artifactFormatSelect:node(),downloadPanel:node(),clearNative:()=>{},downloadChoices:[],artifactChoices:[]};
 function response(operation){if(requestError)throw Error('fixture failure');if(operation==='details')return {job_id:selected,project_id:'fixture-project',connection_id:'fixture-connection',read_only:true,data_trust:'untrusted_ci_output',job:nextJob};return {job_id:selected,project_id:'fixture-project',connection_id:'fixture-connection',read_only:true,data_trust:'untrusted_ci_output',output:'synthetic'};}
 c.request=async path=>{calls.push(path);return held?await held:response(path.includes('/logs?')?'logs':'details');};
 c.call=async (name,args)=>{calls.push([name,{...args}]);return held?await held:response(name==='get_job_logs'?'logs':'details');};
 c.perform=async fn=>{let e=c.epoch; c.active={};try{await fn({},()=>e===c.epoch);}catch{}finally{c.active=null;}};
 vm.createContext(c);
 // Actual source helpers plus exact existing methods, not replacement implementation.
 let methods=mode==='web'?extract(s,'  function fillChoices(','  function selectedDownload('):extract(s,'  function fillChoices(','  get("mcp-job-close").addEventListener');
 let clear=extract(s,'  function clearJob(){',mode==='web'?'  var exportPanel=':'  function clearAnalysis(');
 vm.runInContext(helpers+'\n'+clear+'\n'+methods,c);
 return {mode,c,step,calls,
  lang(v){locale=v;for(const [n,f] of formats)if(n===c.jobStepCoverage&&!n.hidden)n.textContent=f(tr);},
  translate:tr,
  coverage(){return {text:c.jobStepCoverage.textContent,hidden:c.jobStepCoverage.hidden};},
  raw(){return mode==='web'?c.jobOutput.textContent:get('mcp-job-output').textContent;},
  status(){return mode==='web'?c.jobStatus.textContent:get('mcp-job-status').textContent;},
  setJob(id){selected=id;c.clearJob();c.activeJob=id;c.selectedJob=id;},
  async details(job){nextJob=job;await c.loadJob('details');},
  async fail(){requestError=true;await c.loadJob('details');requestError=false;},
  async stale(job){nextJob=job;let resolve;held=new Promise(r=>resolve=r);let pending=c.loadJob('details');await Promise.resolve();c.sessionVersion++;c.epoch++;resolve({job_id:selected,project_id:'fixture-project',connection_id:'fixture-connection',read_only:true,data_trust:'untrusted_ci_output',job});await pending;held=null;},
  pair(){let r=c.stepChoices[Number(step.value)];return step.value===''?null:r?[r.step,r.execution]:null;},
  options(){return step.children.map(x=>[x.value,x.textContent]);}
 };
}
const action=(step,execution,failed=false,name='Step '+step)=>({execution,actions:[{stepNumber:step,name,status:failed?'failed':'success'}]});
const job=(id,...steps)=>({id,steps});

const withMarker=(value,...steps)=>({...job(jid,...steps),stepsInventoryIncomplete:value});
const countLine=(shown,observed)=>"Displayed log steps / observed: "+shown+" / "+observed;
for(const mode of ["web","mcp"]){
 test(mode+" accepted explicit incomplete job inventory warns even when all observed choices display",async()=>{
  const f=fixture(mode),data=withMarker(true,action(1,0),action(4,2,true));
  await f.details(data);
  assert.deepEqual(f.coverage(),{text:countLine(2,2)+" · "+suffixKey,hidden:false});
  assert.equal(f.options()[0][1],"⚠ Failed step: Step 4 · 4 / 2");
  assert.deepEqual(f.pair(),[4,2]);assert.equal(f.calls.length,1);
  assert.deepEqual(JSON.parse(f.raw()).job,data);assert.equal(f.status(),"Job data loaded.");
  f.lang("ru");
  assert.equal(f.coverage().text,"Показано шагов журнала / наблюдалось: 2 / 2 · Инвентарь шагов провайдера явно неполный; наблюдаемое число не является общим числом шагов провайдера.");
  f.lang("en");assert.equal(f.coverage().text,countLine(2,2)+" · "+suffixKey);
 });
 test(mode+" explicit incomplete empty and locally capped inventories preserve denominators",async()=>{
  const f=fixture(mode);await f.details(withMarker(true));
  assert.equal(f.coverage().text,countLine(0,0)+" · "+suffixKey);
  assert.deepEqual(f.options(),[]);assert.equal(f.pair(),null);
  const rows=Array.from({length:220},(_,i)=>action(i,0,i===219));
  await f.details(withMarker(true,...rows));
  assert.equal(f.coverage().text,countLine(200,220)+" · Other observed steps not shown: 20 · "+suffixKey);
  assert.equal(f.options().length,200);assert.deepEqual(f.pair(),[219,0]);
 });
 test(mode+" accepted replacement, failed and stale responses retain only their existing current observed coverage",async()=>{
  const f=fixture(mode);await f.details(withMarker(true,action(1,0),action(4,2)));
  f.step.value="1";const before=f.coverage().text;
  assert.equal(before,countLine(2,2)+" · "+suffixKey);
  await f.fail();assert.equal(f.coverage().text,before);assert.deepEqual(f.pair(),[4,2]);
  await f.stale(withMarker(false,action(3,0)));assert.equal(f.coverage().text,before);assert.deepEqual(f.pair(),[4,2]);
  // New fixture reproduces an ordinary current accepted refresh, not a stale epoch.
  const current=fixture(mode);await current.details(withMarker(true,action(1,0),action(4,2)));current.step.value="1";
  await current.details(withMarker(false,action(4,2),action(7,0),action(1,0)));
  assert.equal(current.coverage().text,countLine(3,3));assert.deepEqual(current.pair(),[4,2]);
  current.setJob(other);assert.deepEqual(current.coverage(),{text:"",hidden:true});
 });
 test(mode+" false, absent and malformed markers do not invent a warning or completeness claim",async()=>{
  for(const marker of [false,null,0,1,"true",[],{},undefined]){
   const f=fixture(mode),data=withMarker(marker,action(1,0));await f.details(data);
   assert.equal(f.coverage().text,countLine(1,1));
   assert.deepEqual(f.pair(),[1,0]);assert.equal(f.calls.length,1);
  }
  const f=fixture(mode);await f.details(job(jid));assert.equal(f.coverage().text,countLine(0,0));
 });
}
