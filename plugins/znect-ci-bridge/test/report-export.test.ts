import { describe,it,expect,vi } from "vitest";
import { runInNewContext } from "node:vm";
import { REPORT_EXPORT_HELPERS } from "../src/report-export";
const prepare=runInNewContext(REPORT_EXPORT_HELPERS+"\nprepareAssistantExport;",{TextEncoder}) as (read:(path:string)=>Promise<any>,project:string,connection:string,profile:string,current:()=>boolean)=>Promise<{serialized:string;complete:boolean}>;
const id="123e4567-e89b-42d3-a456-426614174001",id2="123e4567-e89b-42d3-a456-426614174002";
const base=()=>({service:"znect-ci-bridge",report_version:1,project:{id:"forge"},connection:{id:"circle"},runs:{items:[{id,projectId:"forge",status:"failed",commitMessage:"private commit"},{id:id2,projectId:"forge",status:"failed"}],diagnostics:[{run_id:id,endpoint:"https://attacker.example"}]},events:{available:true,items:[{secret:"private event"}]},completeness:{runs_limited:false,events_limited:false}});
const detail=(runId:string)=>({project:{id:"forge"},connection:{id:"circle"},run:{id:runId,projectId:"forge"},diagnostics_summary:{incomplete:false}});
describe("reviewed handoff export",()=>{
  it("summary contains only allowlisted metadata and never fetches diagnostics",async()=>{
    const read=vi.fn(async()=>base());
    const result=await prepare(read,"forge","circle","summary",()=>true);
    expect(read).toHaveBeenCalledTimes(1);expect(result.complete).toBe(false);
    expect(result.serialized).not.toContain("private commit");expect(result.serialized).not.toContain("private event");expect(result.serialized).not.toContain("attacker.example");
    expect(JSON.parse(result.serialized)).toMatchObject({export_profile:"summary",completeness:{diagnostics_omitted:true,events_omitted:true}});
  });
  it("fetches fixed scoped diagnostic paths sequentially, refuses wrong connection",async()=>{
    const read=vi.fn(async(path:string)=>path.includes("/report?")?base():path.includes(id)?detail(id):{...detail(id2),connection:{id:"other"}});
    const result=await prepare(read,"forge","circle","diagnostic",()=>true);
    expect(read).toHaveBeenCalledTimes(3);expect(result.complete).toBe(false);
    expect(JSON.parse(result.serialized).diagnostics[1]).toMatchObject({run_id:id2,error:"diagnostic_unavailable"});
    expect(read.mock.calls.every(([path])=>path.startsWith("/api/v1/")&&path.includes("connection_id=circle"))).toBe(true);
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
  it("marks a fully observed diagnostic set complete but not truncated output",async()=>{
    const read=(partial:boolean)=>async(path:string)=>path.includes("/report?")?base():({...detail(path.includes(id)?id:id2),response_truncated:partial});
    expect((await prepare(read(false),"forge","circle","diagnostic",()=>true)).complete).toBe(true);
    expect((await prepare(read(true),"forge","circle","diagnostic",()=>true)).complete).toBe(false);
  });
});
