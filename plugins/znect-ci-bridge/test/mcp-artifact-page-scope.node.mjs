import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
const source=read("mcp-panel.ts"),helpers=read("job-diagnostics-ui.ts").split("String.raw\x60")[1].split("\x60;")[0],prefs=read("ui-preferences.ts");
const section=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return s.slice(x,y);};
const artifact=section(source,"  var artifactFilter=","  function controls("),loader=section(source,"  function mcpJobTextReceipt(","  get(\"mcp-job-close\")");
const dict=new Function("return ("+prefs.split("export const UI_TRANSLATIONS:Readonly<Record<string,string>>=")[1].split("\n};")[0]+"\n})")();
const id="00000000-0000-4000-8000-000000000001",scope={project_id:"fixture-project",connection_id:"fixture-connection"};
const info={service:"znect-ci-bridge",client_authentication:"verified_for_this_request",diagnostic_protocol:{artifact_catalog_versions:[2],artifact_catalog_v2:{max_observed_rows:1000,max_page_rows:40,stateless_refetch:true,snapshot_required_for_continuation:true}}};
const envelope={job_id:id,...scope,read_only:true,data_trust:"untrusted_ci_output"};
function page(offset,total=41){
 const n=Math.min(40,total-offset),rows=Array.from({length:n},(_,i)=>({id:"row-"+(offset+i),execution:0,path:offset===40?"hidden-report.xml":"report-"+(offset+i)+".txt",size:5}));
 return {...envelope,artifacts:rows,artifact_catalog:{format:"artifact-catalog-v2",snapshot:"a".repeat(64),offset,page_limit:40,observed_total:total,source_observed_rows:total,excluded_rows:0,end_offset:offset+n,next_offset:offset+n<total?offset+n:null,stateless_refetch:true,selection_authority:false,provider_catalog_complete:false,provider_pagination_verified:true,coverage:"provider_pagination_end_observed"}};
}
function node(){return {textContent:"",value:"",children:[],dataset:{},events:{},hidden:false,disabled:false,appendChild(n){this.children.push(n);return n;},replaceChildren(...c){this.children=c;this.value="";},addEventListener(k,f){this.events[k]=f;}};}
function fixture({legacy=null,lang="en"}={}){
 const nodes=new Map(),formats=new Map(),calls=[];let language=lang,rawResponses=[];
 const get=k=>{if(!nodes.has(k))nodes.set(k,node());return nodes.get(k);};
 const tr=k=>language==="ru"?(dict[k]??k):k;
 const window={bridgeSetUiFormat(n,f){delete n.dataset.uiText;n.dataset.uiFormat="1";formats.set(n,f);n.textContent=f(tr);},bridgeSetUiText(n,k){delete n.dataset.uiFormat;n.dataset.uiText=k;n.textContent=tr(k);}};
 const status=(k,v)=>window.bridgeSetUiText(get(k),v);
 const call=async(name,args)=>{calls.push([name,structuredClone(args)]);let data;
  if(name==="get_bridge_info")data=legacy===null?info:{service:"znect-ci-bridge"};
  else if(name==="list_job_artifacts")data=legacy===null?page(args.catalog_offset):{...envelope,artifacts:legacy};
  else if(name==="get_job_artifact")data={...envelope,artifact_path:args.artifact_path,execution:args.execution,content:"fixture text"};
  else assert.fail(name);
  rawResponses.push(JSON.stringify(data));return data;
 };
 const f=new Function("get","window","status","call","scope","id",`
 let selectedJob=id,token="fixture",sessionActive=false,active=null,stepChoices=[],artifactChoices=[];
 const element=()=>({textContent:"",value:""});
 function controls(b){updateArtifactPager(b)}
 async function perform(fn){active={};controls(true);try{await fn(null,()=>true)}finally{active=null;controls(false)}}
 ${helpers}
 ${artifact}
 ${loader}
 return {loadJob,resetArtifactFilter,selectedArtifact,state:()=>({artifactPage,artifactChoices,active,artifactReadPreview})};
 `)(get,window,status,call,()=>scope,id);
 const search=get("mcp-artifact-search"),format=get("mcp-artifact-format"),count=get("mcp-artifact-count"),list=get("mcp-job-artifact"),output=get("mcp-job-output"),meta=get("mcp-artifact-meta"),pager=get("mcp-artifact-pagination"),prev=get("mcp-artifact-prev"),next=get("mcp-artifact-next");
 format.value="all";
 return {...f,calls,rawResponses,get,search,format,count,list,output,meta,pager,prev,next,language(next){language=next;for(const n of nodes.values()){if(n.dataset.uiText)n.textContent=tr(n.dataset.uiText);if(n.dataset.uiFormat&&formats.has(n))n.textContent=formats.get(n)(tr);}},query(q){search.value=q;search.events.input();},kind(k){format.value=k;format.events.change();}};
}
test("zero match on first accepted page is not absence from catalog; next explicit page finds it",async()=>{
 const f=fixture();await f.loadJob("artifacts");assert.equal(f.count.textContent,"Matching artifacts on this page: 40/40");assert.equal(f.next.disabled,false);assert.equal(f.prev.disabled,true);
 const oldRaw=f.output.textContent;f.query("hidden-report");assert.equal(f.count.textContent,"No matching artifacts on this page: 0/40");assert.equal(f.list.value,"");assert.equal(f.list.children.length,0);assert.equal(f.meta.textContent,"");assert.equal(f.output.textContent,oldRaw);assert.equal(f.calls.length,2);
 await f.loadJob("artifacts",{page:true,offset:40});assert.equal(f.search.value,"hidden-report");assert.equal(f.count.textContent,"Matching artifacts on this page: 1/1");assert.equal(f.selectedArtifact().path,"hidden-report.xml");assert.equal(f.next.disabled,true);assert.equal(f.prev.disabled,false);
 assert.deepEqual(f.calls,[["get_bridge_info",{}],["list_job_artifacts",{...scope,job_id:id,catalog_version:2,catalog_limit:40,catalog_offset:0}],["get_bridge_info",{}],["list_job_artifacts",{...scope,job_id:id,catalog_version:2,catalog_limit:40,catalog_offset:40,catalog_snapshot:"a".repeat(64)}]]);
});
test("zero and positive captions retranslate without another request or selector change",async()=>{
 const f=fixture({lang:"ru"});await f.loadJob("artifacts");f.query("missing");assert.equal(f.count.textContent,"На этой странице нет подходящих артефактов: 0/40");f.language("en");assert.equal(f.count.textContent,"No matching artifacts on this page: 0/40");
 f.query("report-21");assert.equal(f.count.textContent,"Matching artifacts on this page: 1/40");assert.equal(f.list.value,"21");f.language("ru");assert.equal(f.count.textContent,"Подходящие артефакты на странице: 1/40");assert.equal(f.list.value,"21");assert.equal(f.calls.length,2);
});
test("empty catalog differs from nonempty filtered legacy page and counts only admitted paths",async()=>{
 const a=fixture({legacy:[]});await a.loadJob("artifacts");assert.equal(a.count.textContent,"No matching artifacts on this page: 0/0");assert.equal(a.pager.hidden,true);
 const rows=[{path:"a.txt",execution:0},{path:"a.txt",execution:0},{path:"/unsafe"},{path:"b.zip",execution:1},{path:"c.apk",execution:1}];
 const b=fixture({legacy:rows});await b.loadJob("artifacts");assert.equal(b.count.textContent,"Matching artifacts on this page: 3/3");b.kind("other");assert.equal(b.count.textContent,"No matching artifacts on this page: 0/3");assert.equal(b.pager.hidden,true);assert.equal(b.calls.length,2);
});
test("existing preview clearing and original selected indices remain exact",async()=>{
 const f=fixture();await f.loadJob("artifacts");f.query("report-25");assert.equal(f.list.value,"25");
 await f.loadJob("artifact",f.selectedArtifact());assert.equal(f.output.textContent,"fixture text");assert.equal(f.state().artifactReadPreview,true);
 f.query("nope");assert.equal(f.count.textContent,"No matching artifacts on this page: 0/40");assert.equal(f.output.textContent,"");assert.equal(f.state().artifactReadPreview,false);assert.equal(f.calls.length,3);
 f.query("report-25");assert.equal(f.list.value,"25");assert.equal(f.selectedArtifact().path,"report-25.txt");assert.equal(f.calls.length,3);
});
test("scope clear removes current captions and stale retranslation does not revive them",async()=>{
 const f=fixture();await f.loadJob("artifacts");f.query("nope");assert.equal(f.count.textContent,"No matching artifacts on this page: 0/40");f.resetArtifactFilter();assert.equal(f.count.textContent,"");assert.equal(f.count.dataset.uiFormat,undefined);assert.equal(f.pager.hidden,true);
 f.language("ru");assert.equal(f.count.textContent,"");assert.equal(f.meta.textContent,"");assert.equal(f.calls.length,2);
});
test("pager directly explains the loaded-page limit, using existing bilingual label",()=>{
 const pager=section(source,'<div id="mcp-artifact-pagination"','<p class="small">Only validated paths');
 const label="Search applies to the loaded page only. Use Next or Previous to view other pages.";
 assert.ok(pager.includes(label));assert.equal(dict[label],"Поиск только по загруженной странице. Используйте Далее или Назад для остальных страниц.");
});
