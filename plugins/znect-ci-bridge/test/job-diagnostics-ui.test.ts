import { describe,it,expect } from "vitest";
import { runInNewContext } from "node:vm";
import { JOB_DIAGNOSTICS_HELPERS } from "../src/job-diagnostics-ui";
const helpers=runInNewContext(JOB_DIAGNOSTICS_HELPERS+"\n({jobDiagnosticPath,validateJobResponse,jobLogChoices,jobLogChoiceInventory:typeof jobLogChoiceInventory==='function'?jobLogChoiceInventory:undefined,jobLogCoverageText:typeof jobLogCoverageText==='function'?jobLogCoverageText:undefined,jobArtifactChoices,jobArtifactInventory,sameArtifact,artifactFormat,filterArtifactChoices,artifactSelection,renderFilteredArtifacts,jobFailureSummary,jobLogChoiceLabel,hasArtifactDownload,artifactDownloadChoices,artifactDownloadPath,artifactResponseLength,streamArtifactToSink,hasArtifactCatalogV2,artifactCatalogArgs,validateArtifactCatalogPage,artifactCatalogLabel});",{URLSearchParams});
const id="123e4567-e89b-42d3-a456-426614174001";
describe("scoped job diagnostics UI",()=>{
 it("constructs fixed relative reads with validated step and execution",()=>{
  const path=helpers.jobDiagnosticPath(id,"forge","circle","logs",{step:2,execution:3,stream:"stderr"});
  const url=new URL(path,"https://bridge.example");
  expect(url.pathname).toBe("/api/v1/jobs/"+id+"/logs");
  expect(Object.fromEntries(url.searchParams)).toEqual({project_id:"forge",connection_id:"circle",step_num:"2",execution:"3",stream:"stderr",max_chars:"30000"});
  for(const invalid of [{step:-1,execution:0,stream:"stdout"},{step:1,execution:0,stream:"bad"}])expect(()=>helpers.jobDiagnosticPath(id,"forge","circle","logs",invalid)).toThrow();
  expect(()=>helpers.jobDiagnosticPath("https://evil.example","forge","circle","details")).toThrow();
 });
 it("filters duplicates and unsupported artifact paths; never uses provided URLs",()=>{
  const artifacts=helpers.jobArtifactChoices([{path:"reports/junit.xml",execution:1,url:"https://evil.example"},{path:"reports/junit.xml",execution:1},{path:"secrets.txt"},{path:"../file.log"},{path:"file.apk"}]);
  expect(artifacts).toEqual([{path:"reports/junit.xml",execution:1}]);
  expect(helpers.jobDiagnosticPath(id,"forge","circle","artifact",artifacts[0])).toContain("artifact_path=reports%2Fjunit.xml");
  expect(()=>helpers.jobDiagnosticPath(id,"forge","circle","artifact",{path:"../file.log"})).toThrow();
 });
 it("refuses responses from other scopes, steps or artifacts",()=>{
  const base={job_id:id,project_id:"forge",connection_id:"circle",read_only:true,data_trust:"untrusted_ci_output",step_num:1,execution:2,stream:"stdout"};
  const choice={step:1,execution:2,stream:"stdout"};
  expect(helpers.validateJobResponse(base,id,"forge","circle","logs",choice)).toEqual(base);
  for(const patch of [{connection_id:"foreign"},{job_id:"bad"},{execution:3},{stream:"stderr"}])expect(()=>helpers.validateJobResponse({...base,...patch},id,"forge","circle","logs",choice)).toThrow();
 });
 it("selects actual provider steps and parallel executions only",()=>{
  expect(helpers.jobLogChoices({steps:[{name:"test",execution:2,actions:[{stepNumber:1},{stepNumber:1},{stepNumber:-1}]},{name:"build",execution:3,actions:[{stepNumber:1}]}]})).toEqual([{label:"test",step:1,execution:2},{label:"build",step:1,execution:3}]);
 });
 it("uses each action name instead of repeating the execution name and prioritizes significant failures",()=>{
  const choices=helpers.jobLogChoices({steps:[{name:"Spin up environment",execution:0,actions:[
   {stepNumber:0,name:"Spin up environment",status:"success"},
   {stepNumber:99,name:"Checkout source",status:"failed",isInsignificant:true},
   {stepNumber:101,name:"Fetch authorized source",outcome:"failed"},
   {stepNumber:102,name:"Upload report",status:"success"}
  ]}]});
  expect(choices.map((item:any)=>item.label)).toEqual(["Fetch authorized source","Spin up environment","Checkout source","Upload report"]);
  expect(choices[0]).toEqual({step:101,execution:0,label:"Fetch authorized source",failed:true});
  expect(helpers.jobLogChoiceLabel(choices[0],()=> "Ошибка")).toBe("⚠ Ошибка: Fetch authorized source · 101 / 0");
  expect(helpers.jobLogChoiceLabel(choices[1])).toBe("Spin up environment · 0 / 0");
 });
 it("keeps a late failure within the visible step limit and does not infer a missing execution",()=>{
  const actions=Array.from({length:220},(_,stepNumber)=>({stepNumber,name:"Step "+stepNumber,status:stepNumber===219?"failed":"success"}));
  const choices=helpers.jobLogChoices({steps:[{name:"unverified",actions:[{stepNumber:1,name:"Not verified",status:"failed"}]},{execution:0,actions}]});
  expect(choices).toHaveLength(200);
  expect(choices[0]).toMatchObject({step:219,execution:0,failed:true});
  expect(choices.some((item:any)=>item.label==="Not verified")).toBe(false);
 });
 it("reports picker coverage independently of provider completeness and preserves the 200-step cap",()=>{
  const actions=Array.from({length:220},(_,stepNumber)=>({stepNumber,name:"Step "+stepNumber,status:stepNumber===219?"failed":"success"}));
  const inventory=helpers.jobLogChoiceInventory({steps:[{actions:[{stepNumber:3}]},{execution:0,actions:[...actions,{stepNumber:0},{stepNumber:-1}]}]});
  expect(inventory.observed).toBe(220);expect(inventory.omitted).toBe(20);
  expect(inventory.choices).toHaveLength(200);expect(inventory.choices[0]).toMatchObject({step:219,execution:0,failed:true});
  expect(helpers.jobLogCoverageText(inventory,(s:string)=>s)).toBe("Displayed log steps / observed: 200 / 220 · Other observed steps not shown: 20");
  expect(helpers.jobLogCoverageText(helpers.jobLogChoiceInventory({steps:[]}),(s:string)=>s)).toBe("Displayed log steps / observed: 0 / 0");
 });
 it("exposes only fixed job diagnostic error codes and allowlisted shape metadata",()=>{
  const keys=["index","execution","num","number","node_index","execution_index","parallel_execution_index","parallel_run_index","parallel_index","run_index","parallel_run","position","id","steps","actions","parallelism","job_parallelism"];
  const schema=keys.map(key=>key+"="+(key==="steps"?"array":"absent")).join(";");
  expect(helpers.jobFailureSummary({code:"job_execution_index",job_execution_schema:schema,error:"private provider payload"})).toEqual({code:"job_execution_index",job_execution_schema:schema});
  expect(helpers.jobFailureSummary({code:"job_execution_index",job_execution_schema:schema.replace("index=absent","index=secret-token")})).toEqual({code:"job_execution_index"});
  expect(helpers.jobFailureSummary({code:"arbitrary_provider_content"})).toBeNull();
 });

});


describe("browser opaque artifact transport",()=>{
 const choice={path:"build/app.apk",execution:0,size:4};
 const headers={"content-length":"4","x-znect-artifact-size":"4","content-type":"application/octet-stream","content-disposition":'attachment; filename="app.apk"'};
 it("only enables a verified Web capability, then selects candidates bound to the returned inventory",()=>{
  expect(helpers.hasArtifactDownload({artifact_download:{format:"opaque-binary-v1"}})).toBe(false);
  const info={service:"znect-ci-bridge",client_authentication:"verified_for_this_request",artifact_download:{format:"opaque-binary-v1",method:"GET",route:"/api/v1/jobs/{job_id}/artifact-download",max_bytes:3000000000,requires_explicit_project_connection_and_path:true,credentials_in_url:false}};
  expect(helpers.hasArtifactDownload(info)).toBe(true);
  const descriptor={format:"descriptor-v1",method:"GET",route_template:"/api/v1/jobs/{job_id}/artifact-download",requires_separately_verified_web_access:true,availability:"not_checked",raw_binary_in_mcp:false,
   candidates:[{artifact_path:choice.path,execution:0,size_bytes:4},{artifact_path:"secrets.json",execution:null,size_bytes:null},{artifact_path:"forged.apk",execution:null,size_bytes:null},{artifact_path:choice.path,execution:0,size_bytes:5}]};
  expect(helpers.artifactDownloadChoices({artifact_transfer:descriptor,artifacts:[{path:choice.path,execution:0,size:4},{path:"secrets.json"}]})).toEqual([choice]);
  expect(helpers.artifactDownloadPath(id,"forge","circle",choice)).toBe("/api/v1/jobs/"+id+"/artifact-download?project_id=forge&connection_id=circle&artifact_path=build%2Fapp.apk&execution=0");
 });
 it("commits only exact opaque bytes, rejects wrong length, and bounds the memory fallback",async()=>{
  const body=new Uint8Array([0,255,1,128]),received:number[]=[],progress:number[]=[];
  const sink={write:async(chunk:Uint8Array)=>{received.push(...chunk);},close:async()=>{progress.push(-1);},abort:async()=>{progress.push(-2);}};
  const r=new Response(body,{headers});
  const length=helpers.artifactResponseLength(r,choice,8*1024*1024);
  await helpers.streamArtifactToSink(r,length,new AbortController().signal,sink,(n:number)=>progress.push(n));
  expect(received).toEqual([...body]);expect(progress).toEqual([4,-1]);
  const short=new Response(body.subarray(0,3),{headers});
  await expect(helpers.streamArtifactToSink(short,4,new AbortController().signal,sink,()=>{})).rejects.toThrow("Incomplete artifact");
  expect(progress.at(-1)).toBe(-2);
  expect(()=>helpers.artifactResponseLength(new Response(null,{headers:{...headers,"content-length":"9000000","x-znect-artifact-size":"9000000"}}),{...choice,size:null},8*1024*1024)).toThrow();
  expect(()=>helpers.artifactResponseLength(new Response(body,{status:206,headers}),choice,8*1024*1024)).toThrow();
 });
 it("cancels a stalled transport body promptly, without waiting for a chunk or publishing the sink",async()=>{
  const stop=new AbortController(),state:string[]=[];let pullStarted!:()=>void,releasePull!:()=>void,controller!:ReadableStreamDefaultController<Uint8Array>;
  const ready=new Promise<void>(resolve=>{pullStarted=resolve;}),pending=new Promise<void>(resolve=>{releasePull=resolve;});
  const body=new ReadableStream<Uint8Array>({start(c){controller=c;},pull(){pullStarted();return pending;},cancel(){state.push("cancel");}},{highWaterMark:0});
  const sink={write:async()=>{state.push("write");},close:async()=>{state.push("close");},abort:async()=>{state.push("abort");}};
  const operation=helpers.streamArtifactToSink(new Response(body),4,stop.signal,sink,()=>state.push("progress"));
  const settled=operation.then(()=>"published",(error:Error)=>error.message);
  await ready;stop.abort();
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   const outcome=await Promise.race([settled,new Promise(resolve=>{timer=setTimeout(()=>resolve("stalled"),150);})]);
   expect(outcome).toBe("Artifact download cancelled.");
   expect(state).toEqual(["cancel","abort"]);
  }finally{
   clearTimeout(timer);try{controller.enqueue(new Uint8Array(4));controller.close();}catch{}releasePull();await settled;
  }
 });
 it("cancels the response body and aborts staging even when cancellation preceded reader acquisition",async()=>{
  const stop=new AbortController(),state:string[]=[];stop.abort();
  const body=new ReadableStream<Uint8Array>({pull(){state.push("pull");},cancel(){state.push("cancel");}},{highWaterMark:0});
  const sink={write:async()=>state.push("write"),close:async()=>state.push("close"),abort:async()=>state.push("abort")};
  await expect(helpers.streamArtifactToSink(new Response(body),4,stop.signal,sink,()=>state.push("progress"))).rejects.toThrow("Artifact download cancelled.");
  expect(state).toEqual(["cancel","abort"]);
 });
 it("does not report progress after cancellation during a staged write",async()=>{
  const stop=new AbortController(),state:string[]=[];
  const sink={write:async()=>{state.push("write");stop.abort();},close:async()=>{state.push("close");},abort:async()=>{state.push("abort");}};
  await expect(helpers.streamArtifactToSink(new Response(new Uint8Array(4)),4,stop.signal,sink,()=>state.push("progress"))).rejects.toThrow("Artifact download cancelled.");
  expect(state).toEqual(["write","abort"]);
 });
 it("aborts the destination instead of committing on cancellation or excess bytes",async()=>{
  const state:string[]=[],ac=new AbortController();
  const sink={write:async()=>{ac.abort();},close:async()=>{state.push("close");},abort:async()=>{state.push("abort");}};
  await expect(helpers.streamArtifactToSink(new Response(new Uint8Array(4)),4,ac.signal,sink,()=>{})).rejects.toThrow();
  expect(state).toEqual(["abort"]);
  await expect(helpers.streamArtifactToSink(new Response(new Uint8Array(5)),4,new AbortController().signal,sink,()=>{})).rejects.toThrow();
  expect(state).toEqual(["abort","abort"]);
 });
});

it("filters authorized artifact paths by format without changing their original selection identity",()=>{
 const choices=[{path:"reports/junit.xml",execution:0},{path:"dist/build.apk",execution:2},{path:"dist/build.zip",execution:1},{path:"reports/junit.xml",execution:1},{path:"other.bin"},{path:"secrets.json"},{path:"../unsafe.txt"}];
 expect(helpers.filterArtifactChoices(choices,"REPORTS","text").map((x:any)=>x.index)).toEqual([0,3]);
 expect(helpers.filterArtifactChoices(choices,"build","android").map((x:any)=>x.index)).toEqual([1]);
 expect(helpers.filterArtifactChoices(choices,"","archive").map((x:any)=>x.index)).toEqual([2]);
 expect(helpers.filterArtifactChoices(choices,"","other").map((x:any)=>x.index)).toEqual([4]);
 expect(helpers.filterArtifactChoices(choices,"","invalid")).toEqual([]);
 expect(helpers.filterArtifactChoices(choices,"missing","all")).toEqual([]);
 expect(helpers.artifactSelection(choices,"3")).toEqual(choices[3]);
 for(const value of ["","-1","01","1e0","99",null])expect(helpers.artifactSelection(choices,value)).toBeUndefined();
 const select={value:"3",children:[] as any[],replaceChildren(){this.children=[];},appendChild(o:any){this.children.push(o);}};
 const create=()=>({value:"",textContent:""});
 expect(helpers.renderFilteredArtifacts(select,choices,"reports","text",(x:any)=>x.path,create)).toBe(2);
 expect(select.value).toBe("3");expect(select.children.map(x=>x.value)).toEqual(["0","3"]);
 expect(helpers.renderFilteredArtifacts(select,choices,"missing","all",(x:any)=>x.path,create)).toBe(0);
 expect(select.value).toBe("");expect(helpers.artifactSelection(choices,select.value)).toBeUndefined();
});

it("shares safe metadata inventory without granting unverified downloads or exposing URLs",()=>{
 const artifacts=[{path:"build/app.apk",execution:0,size:2048,url:"https://private.example/signature"},{path:"reports/test.log",execution:1},{path:"build/app.apk",execution:1,size:4096},{path:"bad.bin",execution:-1},{path:"secrets.json"},{path:"../unsafe.log"},{path:"archive.zip",size:-1}];
 const transfer={format:"descriptor-v1",method:"GET",route_template:"/api/v1/jobs/{job_id}/artifact-download",requires_separately_verified_web_access:true,availability:"not_checked",raw_binary_in_mcp:false,candidates:[{artifact_path:"build/app.apk",execution:0,size_bytes:2048},{artifact_path:"build/app.apk",execution:1,size_bytes:123}]};
 const data={artifacts,artifact_transfer:transfer};
 const choices=helpers.jobArtifactInventory(data);
 expect(choices).toEqual([{path:"build/app.apk",execution:0,size:2048,download:true},{path:"reports/test.log",execution:1,size:null,download:false},{path:"build/app.apk",execution:1,size:4096,download:false},{path:"archive.zip",execution:undefined,size:null,download:false}]);
 expect(helpers.jobArtifactInventory(data,[]).every((x:any)=>!x.download)).toBe(true);
 expect(helpers.sameArtifact(choices[0],choices[2])).toBe(false);
 expect(helpers.sameArtifact(choices[0],{path:"build/app.apk",execution:0,size:999})).toBe(true);
 expect(helpers.sameArtifact(choices[3],{path:"archive.zip",execution:null})).toBe(true);
 expect(helpers.sameArtifact(choices[0],null)).toBe(false);
 expect(helpers.jobArtifactInventory({artifacts:Array.from({length:110},(_,i)=>({path:"safe/"+i+".bin"}))})).toHaveLength(100);
});

describe("snapshot-bound browser artifact pages",()=>{
 const cap={service:"znect-ci-bridge",client_authentication:"verified_for_this_request",diagnostic_protocol:{artifact_catalog_versions:[1,2],artifact_catalog_v2:{max_observed_rows:1000,max_page_rows:40,stateless_refetch:true,snapshot_required_for_continuation:true}}};
 const page=(offset=0,total=121,snapshot="a".repeat(64),verified=true)=>{
  const rows=Array.from({length:Math.min(40,total-offset)},(_,i)=>({id:"row-"+(offset+i),path:"build/"+(offset+i)+".zip",execution:0,size:10}));
  const end=offset+rows.length;return {artifacts:rows,artifact_catalog:{format:"artifact-catalog-v2",snapshot,offset,end_offset:end,next_offset:end<total?end:null,page_limit:40,observed_total:total,source_observed_rows:total+1,excluded_rows:1,coverage:verified?"provider_pagination_end_observed":"provider_response_observed",provider_pagination_verified:verified,provider_catalog_complete:false,stateless_refetch:true,selection_authority:false}};
 };
 it("negotiates only authenticated exact capability, without downgrade on malformed v2",()=>{
  expect(helpers.hasArtifactCatalogV2(cap)).toBe(true);
  expect(helpers.hasArtifactCatalogV2({})).toBe(false);
  expect(()=>helpers.hasArtifactCatalogV2({...cap,client_authentication:"not_checked"})).toThrow();
  expect(()=>helpers.hasArtifactCatalogV2({...cap,diagnostic_protocol:{...cap.diagnostic_protocol,artifact_catalog_v2:{max_page_rows:100}}})).toThrow();
 });
 it("validates forward and reverse pages, labels coverage and exclusions",()=>{
  const a=helpers.artifactCatalogArgs(null,0),first=helpers.validateArtifactCatalogPage(page(),a,null);
  expect(a).toEqual({catalog_version:2,catalog_limit:40,catalog_offset:0});
  expect(helpers.artifactCatalogLabel(first,(x:string)=>x)).toContain("1/4");
  expect(helpers.artifactCatalogLabel(first,(x:string)=>x)).toContain("Excluded entries: 1");
  const b=helpers.artifactCatalogArgs(first,120);expect(b.catalog_snapshot).toBe(first.snapshot);
  const end=helpers.validateArtifactCatalogPage(page(120),b,first);
  expect(end.next_offset).toBeNull();
  expect(helpers.validateArtifactCatalogPage(page(),helpers.artifactCatalogArgs(end,0),end)).toEqual(first);
  expect(helpers.artifactCatalogLabel(helpers.validateArtifactCatalogPage(page(0,121,"a".repeat(64),false),a,null),(x:string)=>x)).toContain("Provider catalog coverage unknown");
 });
 it("rejects snapshot drift, duplicate IDs, unsafe metadata, invalid coverage and hidden truncation",()=>{
  const first=page().artifact_catalog,args=helpers.artifactCatalogArgs(first,40);
  for(const bad of [
   page(40,122),page(40,121,"b".repeat(64)),page(40,121,"a".repeat(64),false),
   {...page(40),response_truncated:true},
   {...page(40),artifacts:[...page(40).artifacts.slice(0,39),page(40).artifacts[0]]},
   {...page(40),artifacts:[{id:"bad",path:"../unsafe.zip"},...page(40).artifacts.slice(1)]},
   {...page(40),artifact_catalog:{...page(40).artifact_catalog,next_offset:40}},
  ])expect(()=>helpers.validateArtifactCatalogPage(bad,args,first)).toThrow();
  const unknown=page(0,121,"a".repeat(64),false);
  expect(()=>helpers.validateArtifactCatalogPage({...unknown,artifact_transfer:{candidates:[{artifact_path:"build/0.zip"}]}},helpers.artifactCatalogArgs(null,0),null)).toThrow();
 });
});
