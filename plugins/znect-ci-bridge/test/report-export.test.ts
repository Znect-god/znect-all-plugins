import { describe,it,expect,vi } from "vitest";
import { runInNewContext } from "node:vm";
import { REPORT_EXPORT_HELPERS, REVIEWED_JSON_SAVE_HELPER, FULL_RUN_REPORT_HELPER } from "../src/report-export";
const prepare=runInNewContext(REPORT_EXPORT_HELPERS+"\nprepareAssistantExport;",{TextEncoder}) as (read:(path:string)=>Promise<any>,project:string,connection:string,profile:string,current:()=>boolean)=>Promise<{serialized:string;complete:boolean;bytes:number;runs:number;failed:number;diagnostics:number;diagnosticsOmitted:boolean;notRun:number}>;
const id="123e4567-e89b-42d3-a456-426614174001",id2="123e4567-e89b-42d3-a456-426614174002";
const base=()=>({service:"znect-ci-bridge",report_version:1,project:{id:"forge"},connection:{id:"circle"},runs:{items:[{id,projectId:"forge",status:"failed",commitMessage:"private commit"},{id:id2,projectId:"forge",status:"failed"}],requested:10,get returned(){return this.items.length;},get failed_count(){return this.items.filter(r=>["failed","failure"].includes(r.status)).length;},diagnostics:[{run_id:id,endpoint:"https://attacker.example"}]},events:{available:true,items:[{secret:"private event"}],requested:20,returned:1,scanned:1},completeness:{runs_limited:false,events_available:true,events_limited:false}});
const detail=(runId:string)=>({project:{id:"forge"},connection:{id:"circle"},run:{id:runId,projectId:"forge",status:"failed"},diagnostics_summary:{incomplete:false}});
describe("reviewed handoff export",()=>{
  it("summary contains only allowlisted metadata and never fetches diagnostics",async()=>{
    const read=vi.fn(async()=>base());
    const result=await prepare(read,"forge","circle","summary",()=>true);
    expect(read).toHaveBeenCalledTimes(1);expect(result.complete).toBe(false);
    expect(result.serialized).not.toContain("private commit");expect(result.serialized).not.toContain("private event");expect(result.serialized).not.toContain("attacker.example");
    expect(JSON.parse(result.serialized)).toMatchObject({export_profile:"summary",completeness:{diagnostics_omitted:true,events_omitted:true}});
  });
  it("preserves not_run and other allowed provider statuses in summary exports",async()=>{
    const statuses=["not_run","success","failed","running","canceled","on_hold","unknown","unrecognized_status"];
    const report=base();
    report.runs.items=statuses.map((status,index)=>({id:"123e4567-e89b-42d3-a456-42661417400"+(index+1),projectId:"forge",status}));
    const result=await prepare(async()=>report,"forge","circle","summary",()=>true);
    const exported=JSON.parse(result.serialized);
    expect(exported.runs.items.map((run:any)=>run.status)).toEqual([...statuses.slice(0,-1),"unknown"]);
    expect(exported.runs.failed_count).toBe(1);
    expect(exported.runs.returned).toBe(statuses.length);
  });
  it("does not request failure diagnostics for not_run",async()=>{
    const report=base();
    report.runs.items[0].status="not_run";
    const read=vi.fn(async(path:string)=>path.includes("/report?")?report:detail(id2));
    const result=await prepare(read,"forge","circle","diagnostic",()=>true);
    const exported=JSON.parse(result.serialized);
    expect(exported.runs.items[0].status).toBe("not_run");
    expect(read).toHaveBeenCalledTimes(2);
    expect(exported.diagnostics.map((item:any)=>item.run_id)).toEqual([id2]);
  });
  it("fetches fixed scoped diagnostic paths sequentially, refuses wrong connection",async()=>{
    const read=vi.fn(async(path:string)=>path.includes("/report?")?base():path.includes(id)?detail(id):{...detail(id2),connection:{id:"other"}});
    const result=await prepare(read,"forge","circle","diagnostic",()=>true);
    expect(read).toHaveBeenCalledTimes(3);expect(result.complete).toBe(false);
    expect(JSON.parse(result.serialized).diagnostics[1]).toMatchObject({run_id:id2,error:"diagnostic_unavailable"});
    expect(read.mock.calls.every(([path])=>path.startsWith("/api/v1/")&&path.includes("connection_id=circle"))).toBe(true);
    expect(read.mock.calls.slice(1).every(([path])=>path.includes("mode=observed"))).toBe(true);
  });
  it("requests rules only for the explicit intelligent export and reports unavailable analysis",async()=>{
    const read=vi.fn(async(path:string)=>path.includes("/report?")?base():detail(path.includes(id)?id:id2));
    const result=await prepare(read,"forge","circle","intelligent",()=>true);
    expect(read.mock.calls.slice(1).every(([path])=>path.includes("analysis=rules-v1"))).toBe(true);
    expect(result.complete).toBe(false);
    expect(JSON.parse(result.serialized).completeness.diagnostics_partial).toBe(true);
  });
  it("stops further reads after 429 and retains partial metadata",async()=>{
    const read=vi.fn(async(path:string)=>{if(path.includes("/report?"))return base();throw Object.assign(new Error("limited"),{status:429});});
    const result=await prepare(read,"forge","circle","diagnostic",()=>true);
    expect(read).toHaveBeenCalledTimes(2);
    expect(JSON.parse(result.serialized).diagnostics.map((d:any)=>d.error)).toEqual(["rate_limited","skipped_after_rate_limit"]);
  });
  it("stops on a partial provider-rate-limited result and retains the completed portion",async()=>{
    const read=vi.fn(async(path:string)=>path.includes("/report?")?base():{...detail(id),network_budget:{upstream_rate_limited:true}});
    const result=await prepare(read,"forge","circle","diagnostic",()=>true);
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.complete).toBe(false);
    expect(JSON.parse(result.serialized).diagnostics[1].error).toBe("skipped_after_rate_limit");
  });
  it("rejects stale scope, malformed report and duplicate run IDs",async()=>{
    const read=vi.fn(async()=>base());await expect(prepare(read,"forge","circle","diagnostic",()=>false)).rejects.toThrow("cancelled");expect(read).not.toHaveBeenCalled();
    await expect(prepare(async()=>({...base(),connection:{id:"other"}}),"forge","circle","summary",()=>true)).rejects.toThrow("identity");
    const duplicate=base();duplicate.runs.items.push(duplicate.runs.items[0]);
    await expect(prepare(async()=>duplicate,"forge","circle","summary",()=>true)).rejects.toThrow("duplicate");
  });
  it("keeps bounded whole diagnostics and all run identities when the combined export is too large",async()=>{
    const read=vi.fn(async(path:string)=>path.includes("/report?")?base():{...detail(path.includes(id)?id:id2),log:"я".repeat(155000)});
    const result=await prepare(read,"forge","circle","diagnostic",()=>true);
    const exported=JSON.parse(result.serialized);
    expect(new TextEncoder().encode(result.serialized).length).toBeLessThanOrEqual(600000);
    expect(exported.runs.items.map((run:any)=>run.id)).toEqual([id,id2]);
    expect(exported.diagnostics[0].report.run.id).toBe(id);
    expect(exported.diagnostics[1]).toEqual({run_id:id2,error:"omitted_export_size_limit"});
    expect(exported.completeness).toMatchObject({diagnostics_included:false,diagnostics_returned:1,diagnostics_partial:true,diagnostics_size_limited:true,diagnostics_omitted_for_size:1,export_complete:false});
    expect(result.complete).toBe(false);
  });
  it("retains run metadata when even a single diagnostic cannot fit",async()=>{
    const read=vi.fn(async(path:string)=>path.includes("/report?")?base():{...detail(path.includes(id)?id:id2),log:"я".repeat(310000)});
    const result=await prepare(read,"forge","circle","diagnostic",()=>true);
    const exported=JSON.parse(result.serialized);
    expect(exported.runs.items).toHaveLength(2);
    expect(exported.diagnostics.map((item:any)=>item.error)).toEqual(["omitted_export_size_limit","omitted_export_size_limit"]);
    expect(exported.completeness.diagnostics_returned).toBe(0);
    expect(exported.completeness.diagnostics_omitted_for_size).toBe(2);
    expect(result.complete).toBe(false);
  });
  it("marks a fully observed diagnostic set complete but not truncated output",async()=>{
    const read=(partial:boolean)=>async(path:string)=>path.includes("/report?")?base():({...detail(path.includes(id)?id:id2),response_truncated:partial});
    expect((await prepare(read(false),"forge","circle","diagnostic",()=>true)).complete).toBe(true);
    expect((await prepare(read(true),"forge","circle","diagnostic",()=>true)).complete).toBe(false);
  });
});

const compact=runInNewContext(REPORT_EXPORT_HELPERS+"\nprepareCompactPreview;",{TextEncoder}) as (data:any,p:string,c:string,run:string,prior?:any)=>any;
const hash=(ch:string)=>ch.repeat(64);
const compactFixture=()=>({service:"znect-ci-bridge",diagnostic_report_version:1,report_format:"compact-v1",read_only:true,data_trust:"untrusted_ci_output",project:{id:"forge",provider:"circleci"},connection:{id:"circle",provider:"circleci"},run:{id,projectId:"forge",status:"failed"},checkpoint_kind:"client_comparison_hint",checkpoint:"v1."+hash("a")+"."+hash("b")+"."+hash("c"),delivery:"full",unchanged_sections:[],diagnostics_summary:{observed:2},intelligent_diagnostics:{findings:[]},completeness:{checkpoint_supported:true,immutable_log_snapshot:false,raw_details_omitted:true,full_report_requires_new_read:true,incomplete:true}});
describe("reviewed report preview metadata and compact delivery",()=>{
 it("counts actual UTF-8 bytes and bounded diagnostic coverage",async()=>{
   const result=await prepare(async(path:string)=>path.includes("/report?")?base():{...detail(path.includes(id)?id:id2),log:"Пример журнала"}, "forge","circle","diagnostic",()=>true);
   expect(result.bytes).toBe(new TextEncoder().encode(result.serialized).length);
   expect(result.bytes).toBeGreaterThan(result.serialized.length);
   expect(result).toMatchObject({runs:2,failed:2,diagnostics:2,diagnosticsOmitted:false,complete:true});
   const summary=await prepare(async()=>base(),"forge","circle","summary",()=>true);
   expect(summary).toMatchObject({runs:2,failed:2,diagnostics:0,diagnosticsOmitted:true,complete:false});
 });
 it("exports exact delta while atomically reconstructing only unchanged same-scope sections",()=>{
   const full=compactFixture(),snapshot=compact(full,"forge","circle",id);
   expect(snapshot).toMatchObject({profile:"compact",checkpoint:full.checkpoint,baseline:null,unchanged:0,complete:false});
   const {diagnostics_summary,...deltaBase}=full;
   const delta={...deltaBase,delivery:"delta",checkpoint:"v1."+hash("a")+"."+hash("b")+"."+hash("d"),unchanged_sections:["diagnostics_summary"],intelligent_diagnostics:{findings:[{code:"new"}]}};
   const result=compact(delta,"forge","circle",id,snapshot.full);
   expect(JSON.parse(result.serialized)).toEqual(delta);
   expect(result.full).toMatchObject({delivery:"full",unchanged_sections:[],diagnostics_summary:full.diagnostics_summary,intelligent_diagnostics:delta.intelligent_diagnostics});
   expect(result).toMatchObject({profile:"delta",baseline:full.checkpoint,unchanged:1});
   expect(snapshot.full.intelligent_diagnostics.findings).toEqual([]);
 });
 it("does not export an allegedly complete compact receipt with incomplete reconstructed evidence",()=>{
   const base=compactFixture(),valid={...base,diagnostics_summary:{incomplete:false},intelligent_diagnostics:{findings:[],coverage:{incomplete:false}},completeness:{...base.completeness,incomplete:false},network_budget:{limit_reached:false,upstream_rate_limited:false}};
   expect(compact(valid,"forge","circle",id).complete).toBe(true);
   for(const patch of [
     {diagnostics_summary:{incomplete:true}},
     {diagnostics_summary:{}},
     {intelligent_diagnostics:{findings:[],coverage:{incomplete:true}}},
     {intelligent_diagnostics:{findings:[]}},
     {network_budget:{limit_reached:true}},
     {network_budget:{upstream_rate_limited:true}}
   ])expect(()=>compact({...valid,...patch},"forge","circle",id)).toThrow("invalid");
   const partial={...valid,diagnostics_summary:{incomplete:true},completeness:{...valid.completeness,incomplete:true}};
   const prior=compact(partial,"forge","circle",id).full;
   const {diagnostics_summary,...deltaBase}=valid;
   const delta={...deltaBase,delivery:"delta",checkpoint:"v1."+hash("a")+"."+hash("b")+"."+hash("d"),unchanged_sections:["diagnostics_summary"]};
   expect(()=>compact(delta,"forge","circle",id,prior)).toThrow("invalid");
   const goodPrior=compact(valid,"forge","circle",id).full;
   expect(compact(delta,"forge","circle",id,goodPrior).complete).toBe(true);
 });
 it("rejects foreign scopes, missing baseline, contradictory hashes and ambiguous sections",()=>{
   const full=compactFixture(),snapshot=compact(full,"forge","circle",id).full;
   const {diagnostics_summary,...deltaBase}=full;
   const delta={...deltaBase,delivery:"delta",checkpoint:"v1."+hash("a")+"."+hash("b")+"."+hash("d"),unchanged_sections:["diagnostics_summary"]};
   for(const wrong of [
     {...delta,checkpoint:"v1."+hash("e")+"."+hash("b")+"."+hash("d")},
     {...delta,checkpoint:full.checkpoint},
     {...delta,unchanged_sections:["diagnostics_summary","diagnostics_summary"]},
     {...delta,diagnostics_summary},
     {...delta,unchanged_sections:[]},
     {...delta,run:{id:id2,projectId:"forge"}},
     {...delta,response_truncated:true},
     {...delta,project:{id:"foreign",provider:"circleci"}}
   ])expect(()=>compact(wrong,"forge","circle",id,snapshot)).toThrow("invalid");
   expect(()=>compact(delta,"forge","circle",id)).toThrow("invalid");
   expect(()=>compact(full,"forge","other",id)).toThrow("invalid");
   expect(()=>compact({...full,diagnostics_summary:null},"forge","circle",id)).toThrow("invalid");
   expect(()=>compact({...full,completeness:{...full.completeness,immutable_log_snapshot:true}},"forge","circle",id)).toThrow("invalid");
 });
});

describe("explicit bounded reviewed JSON download",()=>{
 function fixture(fail=false){
   const link={href:"",download:"",click:vi.fn(()=>{if(fail)throw Error("browser blocked");}),remove:vi.fn()};
   const append=vi.fn(),create=vi.fn((_blob:Blob)=>"blob:fixture"),revoke=vi.fn(),timers:(()=>void)[]=[];
   const save=runInNewContext(REVIEWED_JSON_SAVE_HELPER+"\nrequestReviewedJsonDownload;",{Blob,URL:{createObjectURL:create,revokeObjectURL:revoke},document:{createElement:()=>link,body:{appendChild:append}},window:{setTimeout:(fn:()=>void)=>timers.push(fn)}}) as (serialized:string,project:string)=>string;
   return {save,link,append,create,revoke,timers};
 }
 it("hands off exact UTF-8 bytes and a safe local filename only after an explicit action",async()=>{
   const f=fixture(),preview=JSON.stringify({result:"проверка"},null,2);
   expect(f.save(preview,"../project name")).toContain("completion is not confirmed");
   expect(f.create).toHaveBeenCalledTimes(1);
   const blob=f.create.mock.calls[0][0];
   expect(blob.type).toBe("application/json");expect(await blob.text()).toBe(preview);
   expect(f.link.download).toMatch(/^znect-ci-report-[A-Za-z0-9_-]+\.json$/);
   expect(f.link.href).toBe("blob:fixture");expect(f.append).toHaveBeenCalledWith(f.link);expect(f.link.click).toHaveBeenCalledOnce();expect(f.link.remove).toHaveBeenCalledOnce();
   expect(f.revoke).not.toHaveBeenCalled();f.timers[0]();expect(f.revoke).toHaveBeenCalledWith("blob:fixture");
 });
 it("rejects oversized UTF-8 bytes, missing preview and blocked downloads",()=>{
   const f=fixture();
   expect(f.save("я".repeat(300001),"forge")).toBe("Export exceeds the size limit.");
   expect(f.save("","forge")).toBe("Browser download could not be started.");
   expect(f.create).not.toHaveBeenCalled();
   const blocked=fixture(true);expect(blocked.save("{}","forge")).toBe("Browser download could not be started.");
   expect(blocked.revoke).toHaveBeenCalledWith("blob:fixture");expect(blocked.link.remove).toHaveBeenCalledOnce();
   expect(blocked.timers).toHaveLength(0);
 });
});


describe("verified exact-run browser file handoff",()=>{
 const receive=runInNewContext(FULL_RUN_REPORT_HELPER+"\nverifiedFullRunBlob;",{crypto,Uint8Array,Blob}) as (r:Response,s:{project:string;connection:string;run:string},current:()=>boolean,signal:AbortSignal)=>Promise<Blob>;
 const scope={project:"forge",connection:"circle",run:id};
 async function fixture(mode="ok"){
  const bytes=new TextEncoder().encode(JSON.stringify({scope,text:"fixture 😀"})),digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
  const headers={"content-type":"application/octet-stream","x-znect-report-format":"observed-run-export-v1","x-znect-report-project":scope.project,"x-znect-report-connection":mode==="foreign"?"another":scope.connection,"x-znect-report-run":scope.run,"x-znect-report-sha256":mode==="digest"?"0".repeat(64):digest,"x-znect-report-bytes":String(mode==="overflow"?64*1024*1024+1:bytes.length)};
  const response=new Response(mode==="short"?bytes.slice(0,-1):bytes,{headers});
  return {bytes,response};
 }
 it("returns exact verified bytes as a local blob; rejects foreign, truncated, oversized or altered files",async()=>{
  const f=await fixture(),blob=await receive(f.response,scope,()=>true,new AbortController().signal);
  expect(blob.size).toBe(f.bytes.length);expect(new Uint8Array(await blob.arrayBuffer())).toEqual(f.bytes);
  for(const mode of ["foreign","digest","short","overflow"]){const x=await fixture(mode);await expect(receive(x.response,scope,()=>true,new AbortController().signal)).rejects.toThrow("verification failed");}
 });
 it("requires any supplied HTTP Content-Length to agree with the exact report receipt before allocation/read",async()=>{
  for(const mode of ["smaller","larger","duplicate","leading-zero"]){
   const f=await fixture(),headers=new Headers(f.response.headers);let pulls=0,cancels=0;
   const size=f.bytes.length;headers.set("content-length",mode==="smaller"?String(size-1):mode==="larger"?String(size+1):mode==="duplicate"?size+", "+size:"0"+size);
   const response=new Response(new ReadableStream({pull(c){pulls++;c.enqueue(f.bytes);c.close();},cancel(){cancels++;}},{highWaterMark:0}),{headers});
   await expect(receive(response,scope,()=>true,new AbortController().signal)).rejects.toThrow("verification failed");
   expect(pulls).toBe(0);expect(cancels).toBe(1);
  }
  const f=await fixture(),headers=new Headers(f.response.headers);headers.set("content-length",String(f.bytes.length));
  const blob=await receive(new Response(f.bytes,{headers}),scope,()=>true,new AbortController().signal);
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(f.bytes);
 });
 it("cancels a stalled report body even when its transport never observes the signal",async()=>{
  const f=await fixture();let pulls=0,cancels=0,readStarted:()=>void=()=>{};
  const ready=new Promise<void>(resolve=>{readStarted=resolve;});
  const response=new Response(new ReadableStream({pull(){pulls++;readStarted();return new Promise<void>(()=>{});},cancel(){cancels++;}},{highWaterMark:0}),{headers:f.response.headers});
  const stop=new AbortController(),operation=receive(response,scope,()=>true,stop.signal);
  await ready;stop.abort();
  let timer:ReturnType<typeof setTimeout>;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("stalled report read did not cancel")),40);});
  try{await expect(Promise.race([operation,deadline])).rejects.toThrow("Full report cancelled.");}
  finally{clearTimeout(timer!);}
  expect(pulls).toBe(1);expect(cancels).toBe(1);expect(response.body?.locked).toBe(false);
 });
 it("refuses stale scope and cancelled session",async()=>{
  const f=await fixture();await expect(receive(f.response,scope,()=>false,new AbortController().signal)).rejects.toThrow("cancelled");
  const x=await fixture(),stop=new AbortController();stop.abort();await expect(receive(x.response,scope,()=>true,stop.signal)).rejects.toThrow("cancelled");
 });
});

describe("explicit not-run scope disclosure in reviewed reports",()=>{
 const mixed=(status:string)=>{
   const report=base();
   report.runs.items[0].status="not_run";
   report.runs.items[1].status=status;
   return report;
 };
 it.each(["diagnostic","intelligent"])("discloses not_run omission while preserving complete failed-only %s scope",async(profile)=>{
   const read=vi.fn(async()=>mixed("success"));
   const result=await prepare(read,"forge","circle",profile,()=>true),report=JSON.parse(result.serialized);
   expect(read).toHaveBeenCalledTimes(1);expect(result.diagnostics).toBe(0);
   expect(result.complete).toBe(true);expect(result.notRun).toBe(1);
   expect(report.runs.not_run_count).toBe(1);
   expect(report.completeness).toMatchObject({
     diagnostics_scope:"failed_runs_only",not_run_diagnostics_omitted:1,diagnostics_partial:false,export_complete:true
   });
 });
 it("keeps failed count and read cost distinct from not_run",async()=>{
   const read=vi.fn(async(path:string)=>path.includes("/report?")?mixed("failed"):detail(id2));
   const result=await prepare(read,"forge","circle","diagnostic",()=>true),report=JSON.parse(result.serialized);
   expect(read).toHaveBeenCalledTimes(2);expect(read.mock.calls[1][0]).toContain(id2);
   expect(result).toMatchObject({failed:1,notRun:1,diagnostics:1,complete:true});
   expect(report.runs.not_run_count).toBe(1);
   expect(report.completeness).toMatchObject({diagnostics_scope:"failed_runs_only",not_run_diagnostics_omitted:1});
 });
 it("summary explicitly omits diagnostics and safely counts not_run",async()=>{
   const read=vi.fn(async()=>mixed("failed"));
   const result=await prepare(read,"forge","circle","summary",()=>true),report=JSON.parse(result.serialized);
   expect(read).toHaveBeenCalledTimes(1);expect(result.complete).toBe(false);expect(result.notRun).toBe(1);
   expect(report.runs).toMatchObject({failed_count:1,not_run_count:1});
   expect(report.completeness).toMatchObject({diagnostics_scope:"none",not_run_diagnostics_omitted:1,diagnostics_omitted:true});
 });
});

describe("explicit observed report incompleteness wins over contradictory aggregate flags",()=>{
 it("marks a diagnostic with an exhausted budget partial despite summary completeness",async()=>{
  const read=vi.fn(async(path:string)=>path.includes("/report?")?base():{...detail(path.includes(id)?id:id2),network_budget:{limit_reached:true}});
  const result=await prepare(read,"forge","circle","diagnostic",()=>true);
  expect(read).toHaveBeenCalledTimes(3);
  expect(result.complete).toBe(false);
  expect(JSON.parse(result.serialized).completeness).toMatchObject({diagnostics_included:true,diagnostics_partial:true,export_complete:false});
 });
 it.each([
  {completeness:{...base().completeness,events_available:false}},
  {network_budget:{limit_reached:true}},
  {network_budget:{upstream_rate_limited:true}}
 ])("does not imply a complete scope when explicit base observations disagree: %j",async(patch)=>{
  const report={...base(),...patch};
  const read=vi.fn(async(path:string)=>path.includes("/report?")?report:detail(path.includes(id)?id:id2));
  const result=await prepare(read,"forge","circle","diagnostic",()=>true);
  expect(read).toHaveBeenCalledTimes(3);
  expect(result.complete).toBe(false);expect(JSON.parse(result.serialized).completeness.export_complete).toBe(false);
 });
});


describe("reviewed export inventory count consistency",()=>{
 const counts=()=>{const r=base();for(const run of r.runs.items)run.status="success";return r;};
 const tenRuns=()=>Array.from({length:10},(_,i)=>({id:"123e4567-e89b-42d3-a456-"+String(i+1).padStart(12,"0"),projectId:"forge",status:"success"}));
 const countCases: [string,(r:ReturnType<typeof counts>)=>any,"run"|"event"][]=[
  ["run returned mismatch",r=>({...r,runs:{...r.runs,returned:3}}),"run"],
  ["failed count mismatch",r=>({...r,runs:{...r.runs,failed_count:1}}),"run"],
  ["wrong requested run limit",r=>({...r,runs:{...r.runs,requested:9}}),"run"],
  ["missing run count",r=>({...r,runs:{...r.runs,returned:undefined}}),"run"],
  ["false complete run limit",r=>({...r,runs:{...r.runs,items:tenRuns(),returned:10}}),"run"],
  ["event returned mismatch",r=>({...r,events:{...r.events,returned:2}}),"event"],
  ["event scans below returned",r=>({...r,events:{...r.events,scanned:0}}),"event"],
  ["event scans above requested",r=>({...r,events:{...r.events,scanned:21}}),"event"],
  ["wrong requested event limit",r=>({...r,events:{...r.events,requested:19}}),"event"],
  ["false complete event limit",r=>({...r,events:{...r.events,scanned:20}}),"event"],
  ["missing event rows",r=>({...r,events:{...r.events,items:undefined}}),"event"],
  ["missing event availability claim",r=>({...r,completeness:{...r.completeness,events_available:undefined}}),"event"]
 ];
 for(const [name,mutate,group] of countCases)it("keeps contradictory observed counts but marks export incomplete: "+name,async()=>{
  const report=mutate(counts()),result=await prepare(async()=>report,"forge","circle","diagnostic",()=>true),data=JSON.parse(result.serialized);
  expect(result.complete).toBe(false);expect(data.completeness.export_complete).toBe(false);
  expect(data.completeness.run_counts_consistent).toBe(group!=="run");expect(data.completeness.event_counts_consistent).toBe(group!=="event");
  expect(data.runs.items).toHaveLength(report.runs.items.length);
 });
 it("accepts filtered provider events when returned is less than scanned",async()=>{
  const r=counts(),result=await prepare(async()=>({...r,events:{...r.events,scanned:19}}),"forge","circle","diagnostic",()=>true),data=JSON.parse(result.serialized);
  expect(result.complete).toBe(true);expect(data.completeness.run_counts_consistent).toBe(true);expect(data.completeness.event_counts_consistent).toBe(true);
 });
 it("retains consistent bounded observations as partial at exact requested limits",async()=>{
  const r=counts(),result=await prepare(async()=>({...r,runs:{...r.runs,items:tenRuns(),returned:10},events:{...r.events,scanned:20},completeness:{...r.completeness,runs_limited:true,events_limited:true}}),"forge","circle","intelligent",()=>true),data=JSON.parse(result.serialized);
  expect(result.complete).toBe(false);expect(data.completeness.run_counts_consistent).toBe(true);expect(data.completeness.event_counts_consistent).toBe(true);
 });
 it("summary recomputes visible counts and discloses inconsistent source counts",async()=>{
  const r=counts(),result=await prepare(async()=>({...r,runs:{...r.runs,returned:999}}),"forge","circle","summary",()=>true),data=JSON.parse(result.serialized);
  expect(data.runs.returned).toBe(2);expect(data.completeness.run_counts_consistent).toBe(false);expect(result.complete).toBe(false);
 });
});

describe("reviewed diagnostic run status observations",()=>{
 it.each(["success","running","not_run","cancelled","unknown",undefined])(
 "preserves both run observations but does not mark a changed or unverified failure snapshot complete: %s",async(status)=>{
  const read=vi.fn(async(path:string)=>{
   if(path.includes("/report?"))return base();
   const item=detail(path.includes(id)?id:id2);
   if(item.run.id===id)return {...item,run:{...item.run,status}};
   return item;
  });
  const result=await prepare(read,"forge","circle","diagnostic",()=>true),report=JSON.parse(result.serialized);
  expect(read).toHaveBeenCalledTimes(3);
  expect(report.runs.items[0].status).toBe("failed");
  expect(report.diagnostics[0]).toMatchObject({
   run_id:id,run_status_relation:status===undefined||status==="unknown"?"unverified":"changed",
   report:{run:{id,projectId:"forge",...(status===undefined?{}:{status})}}
  });
  expect(report.diagnostics[1]).toMatchObject({run_id:id2,report:{run:{status:"failed"}}});
  expect(result.complete).toBe(false);
  expect(report.completeness).toMatchObject({diagnostics_included:true,diagnostics_partial:true,export_complete:false});
 });
 it("treats equivalent failed/failure provider outcomes as consistent",async()=>{
  const read=vi.fn(async(path:string)=>{
   if(path.includes("/report?"))return base();
   const item=detail(path.includes(id)?id:id2);
   return {...item,run:{...item.run,status:"failure"}};
  });
  const result=await prepare(read,"forge","circle","diagnostic",()=>true);
  expect(result.complete).toBe(true);
  expect(read).toHaveBeenCalledTimes(3);
 });
});

describe("reviewed exports with unclassified run outcomes",()=>{
 it.each(["unknown","ended",undefined,"provider_new_outcome"])(
  "does not claim complete failed-run diagnostics when a list outcome is unclassified: %s",async(status)=>{
   const initial=base();
   const rawRun={...initial.runs.items[0],status};
   const read=vi.fn(async(path:string)=>path.includes("/report?")?
    {...initial,runs:{...initial.runs,items:[rawRun,initial.runs.items[1]]}}:detail(id2));
   const result=await prepare(read,"forge","circle","diagnostic",()=>true),report=JSON.parse(result.serialized);
   expect(read).toHaveBeenCalledTimes(2);
   expect(read.mock.calls[1][0]).toContain(id2);
   expect(report.diagnostics.map((item:any)=>item.run_id)).toEqual([id2]);
   expect(result.complete).toBe(false);
   expect(report.runs.unclassified_status_count).toBe(1);
   expect(report.completeness).toMatchObject({
    unclassified_status_count:1,diagnostics_included:false,diagnostics_returned:1,
    diagnostics_partial:true,export_complete:false
   });
  });
 it("does not fetch an arbitrary diagnostic for unknown outcomes even under an intelligent profile",async()=>{
  const initial=base();initial.runs.items[0].status="ended";initial.runs.items[1].status="unknown";
  const read=vi.fn(async()=>initial);
  const result=await prepare(read,"forge","circle","intelligent",()=>true),report=JSON.parse(result.serialized);
  expect(read).toHaveBeenCalledTimes(1);expect(result.diagnostics).toBe(0);
  expect(result.complete).toBe(false);
  expect(report.completeness).toMatchObject({unclassified_status_count:2,diagnostics_included:false,diagnostics_partial:true,export_complete:false});
 });
 it("preserves recognized active states without reclassifying them as unknown or failed",async()=>{
  const initial=base();initial.runs.items[0].status="queued";initial.runs.items[1].status="started";
  const read=vi.fn(async()=>initial);
  const summary=await prepare(read,"forge","circle","summary",()=>true);
  expect(JSON.parse(summary.serialized).runs.items.map((run:any)=>run.status)).toEqual(["queued","started"]);
  expect(JSON.parse(summary.serialized).runs).toMatchObject({
   unclassified_status_count:0,failed_count:0,items:[{status:"queued"},{status:"started"}]
  });
  const result=await prepare(read,"forge","circle","diagnostic",()=>true);
  expect(result.complete).toBe(true);
  expect(read).toHaveBeenCalledTimes(2);
  expect(JSON.parse(result.serialized).completeness).toMatchObject({unclassified_status_count:0,diagnostics_included:true,diagnostics_partial:false});
 });
 it("summary represents unknown outcomes as unknown and discloses their count",async()=>{
  const initial=base();initial.runs.items[0].status="ended";initial.runs.items[1].status="not_run";
  const result=await prepare(async()=>initial,"forge","circle","summary",()=>true),report=JSON.parse(result.serialized);
  expect(report.runs).toMatchObject({unclassified_status_count:1,not_run_count:1,failed_count:0,items:[{status:"unknown"},{status:"not_run"}]});
  expect(report.completeness).toMatchObject({unclassified_status_count:1,diagnostics_omitted:true,export_complete:false});
 });
});
