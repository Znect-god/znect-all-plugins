import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = p => fs.readFileSync(new URL('../src/'+p, import.meta.url),'utf8');
const helpers = source('job-diagnostics-ui.ts').split('String.raw`')[1].split('`;')[0];
function extract(s,start,end){let a=s.indexOf(start),b=s.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return s.slice(a,b);}
const web=source('ui.ts'),mcp=source('mcp-panel.ts');
const jid='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
function node(tag='div'){
 let n={tag,children:[],dataset:{},hidden:false,disabled:false,textContent:'',_value:'',style:{},className:'',replaceChildren(){this.children=[];this._value='';},appendChild(v){this.children.push(v);if(this.tag==='select'&&this.children.length===1)this._value=v.value;return v;},scrollIntoView(){}};
 Object.defineProperty(n,'value',{get(){return this._value;},set(v){let s=String(v);this._value=this.tag==='select'&&!this.children.some(x=>x.value===s)?'':s;}});return n;
}
function fixture(mode){
 const s=mode==='web'?web:mcp,ids=new Map(),calls=[];let selected=jid,nextJob=null,requestError=false,held=null;
 const stepId=mode==='web'?'job-step':'mcp-job-step';
 function get(id){if(!ids.has(id))ids.set(id,node(id===stepId?'select':'div'));return ids.get(id);}
 const step=get(stepId),make=(tag)=>node(tag),format=(n,f)=>{n.textContent=f(x=>x);return n;};
 const c={console,URLSearchParams,TextEncoder,document:{getElementById:get},get,element:make,formatted:(tag,cls,f)=>format(make(tag),f),window:{bridgeTranslate:x=>x,bridgeSetUiFormat:format},uiFormat:format,artifactFormatText:format,uiSet:(n,k)=>n.textContent=k,status:(id,k)=>get(id).textContent=k,jobSteps:step,jobStepCoverage:node(),jobOutput:node(),jobStatus:node(),jobPanel:node(),stepChoices:[],jobBusy:false,jobTransfer:null,nativePending:null,activeJob:jid,selectedJob:jid,token:'fixture',sessionActive:false,sessionVersion:9,jobEpoch:0,currentProject:'fixture-project',currentConnection:'fixture-connection',artifactReadPreview:false,artifactPage:null,artifactFilter:null,active:null,epoch:0,scope:()=>({project_id:'fixture-project',connection_id:'fixture-connection'}),jobControls:b=>{c.jobBusy=b;},controls:()=>{},resetArtifactFilter:()=>{},resetDownloads:()=>{},jobArtifacts:node('select'),artifactSelect:node('select'),artifactSearch:node(),artifactFormatSelect:node(),downloadPanel:node(),clearNative:()=>{},downloadChoices:[],artifactChoices:[]};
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
for(const mode of ['web','mcp']){
 test(mode+' retains exact previously selected pair across reordered accepted details',async()=>{
  const f=fixture(mode);await f.details(job(jid,action(1,0),action(7,2),action(9,1)));f.step.value='1';assert.deepEqual(f.pair(),[7,2]);
  const before=f.calls.length;await f.details(job(jid,action(9,1,true),action(7,3),action(1,0),action(7,2,false,'Renamed')));
  assert.deepEqual(f.pair(),[7,2]);assert.equal(f.step.value,'3');assert.equal(f.calls.length,before+1);assert.match(f.options()[3][1],/Renamed · 7 \/ 2/);
 });
 test(mode+' distinguishes executions and never retains a missing pair',async()=>{
  const f=fixture(mode);await f.details(job(jid,action(2,0),action(7,2)));f.step.value='1';await f.details(job(jid,action(4,0,true),action(7,3)));assert.deepEqual(f.pair(),[4,0]);
  await f.details(job(jid));assert.equal(f.step.value,'');assert.equal(f.pair(),null);await f.details(job(jid,action(8,0),action(7,2)));assert.deepEqual(f.pair(),[8,0]);
 });
 test(mode+' clearJob resets old selection for a different job',async()=>{
  const f=fixture(mode);await f.details(job(jid,action(1,0),action(7,2)));f.step.value='1';f.setJob(other);await f.details(job(other,action(3,0),action(7,2)));assert.deepEqual(f.pair(),[3,0]);
 });
 test(mode+' a failed or stale response preserves previous options and choice',async()=>{
  const f=fixture(mode);await f.details(job(jid,action(1,0),action(7,2)));f.step.value='1';let prior=f.options();await f.fail();assert.deepEqual(f.options(),prior);assert.deepEqual(f.pair(),[7,2]);await f.stale(job(jid,action(4,0)));assert.deepEqual(f.options(),prior);assert.deepEqual(f.pair(),[7,2]);
 });
 test(mode+' default selection only new initial first and capped omission uses old fallback',async()=>{
  const f=fixture(mode);await f.details(job(jid,action(1,0),action(7,2)));assert.deepEqual(f.pair(),[1,0]);f.step.value='1';let many=Array.from({length:200},(_,i)=>action(100+i,0,true));await f.details(job(jid,...many,action(7,2)));assert.equal(f.options().length,200);assert.deepEqual(f.pair(),[100,0]);
 });
}
