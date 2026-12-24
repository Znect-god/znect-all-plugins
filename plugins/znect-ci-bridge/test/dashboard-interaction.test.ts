import { describe,it,expect } from "vitest";
import { runInNewContext } from "node:vm";
import { DASHBOARD_HTML } from "../src/ui";
import { PROJECT_CENTER_HELPER, RUN_ANALYSIS_HELPER, UI_TRANSLATIONS } from "../src/ui-preferences";
import { JOB_DIAGNOSTICS_HELPERS } from "../src/job-diagnostics-ui";
// Execute the actual emitted browser scripts using a minimal DOM adapter.
// This covers event/state logic, not browser rendering, accessibility or device acceptance.
class Node {
  children:Node[]=[];handlers:Record<string,()=>unknown>={};dataset:Record<string,string>={};
  textContent="";value="";className="";hidden=false;disabled=false;type="";
  constructor(public tag="div"){}
  appendChild(child:Node){this.children.push(child);if(this.tag==="select"&&this.children.length===1)this.value=child.value;return child;}
  replaceChildren(...items:Node[]){this.children=items;if(this.tag==="select")this.value=items[0]?.value??"";}
  addEventListener(event:string,fn:()=>unknown){this.handlers[event]=fn;}
  click(){if(!this.disabled)return this.handlers.click?.();}
  scrollIntoView(){}
  remove(){}
  setAttribute(key:string,value:string){(this as any)[key]=value;}
  getAttribute(key:string){return (this as any)[key]??null;}
}
const runId="123e4567-e89b-42d3-a456-426614174001",jobId="123e4567-e89b-42d3-a456-426614174002",baselineId="123e4567-e89b-42d3-a456-426614174004";
const settle=()=>new Promise<void>(resolve=>setImmediate(resolve));
describe("emitted dashboard interaction",()=>{
  it("loads a selected job, reads only scoped logs, suppresses duplicate and stale requests",async()=>{
    const nodes:Record<string,Node>={};
    const get=(id:string)=>nodes[id]??=(new Node(["project","connection","job-step","job-stream","job-artifact","job-download-choice","ui-language","ui-theme","analysis-baseline"].includes(id)?"select":"div"));
    get("ui-theme").value="auto";get("job-stream").value="stdout";
    const root={lang:"en",dataset:{}};
    const media={matches:true,addEventListener(){}};
    const saved:number[]=[],pickerNames:string[]=[];let committed=0;
    const win={matchMedia:()=>media,setTimeout:(fn:()=>void)=>{fn();return 0;},showSaveFilePicker:async(options:{suggestedName:string})=>{pickerNames.push(options.suggestedName);return {createWritable:async()=>({write:async(chunk:Uint8Array)=>{saved.push(...chunk);},close:async()=>{committed++;},abort:async()=>{}})};}};
    const calls:{path:string;auth:string|null}[]=[];
    let release:((value:Response)=>void)|undefined;
    let holdLog=false,holdRuns=false,partialRun=false,providerDown=false,centerThrottle=false,centerHold=false,largeJobSteps=false,omitReportCounts=false;
    let releaseCenter:((value:Response)=>void)|undefined;
    let analysisHold=false,releaseAnalysis:((value:Response)=>void)|undefined;
    let analysisSignal:AbortSignal|undefined;
    const history=(project:string,connection:string)=>({history_version:1,source:"circleci_verified_run_window",project_id:project,connection_id:connection,provider:"circleci",read_only:true,history_complete:false,requested_limit:5,observed_runs:1,runs:[{run_id:runId,status:"failed",phase:"ended",created_at:"2026-12-04T10:00:00Z"}]});
    let releaseRuns:((value:Response)=>void)|undefined;
    const scope={job_id:jobId,project_id:"forge",connection_id:"circle",read_only:true,data_trust:"untrusted_ci_output"};
    const fetcher=async(path:string,init:RequestInit)=>{
      const url=new URL(path,"https://bridge.example");
      // An HTTPS browser checks its remembered session once on initialization.
      // It is not a provider request and must not carry a bearer.
      if(url.pathname==="/browser/session"){
        expect(init.method).toBe("GET");
        expect(url.searchParams.get("mode")).toBe("web");
        expect(new Headers(init.headers).get("authorization")).toBeNull();
        return new Response(null,{status:401});
      }
      calls.push({path,auth:new Headers(init.headers).get("authorization")});
      if(url.pathname==="/api/v1/projects")return Response.json({projects:[{id:"forge",name:"Forge",connections:[{id:"circle",provider:"circleci"}]},{id:"other",name:"Other",connections:[{id:"other-ci",provider:"circleci"}]}]});
      if(url.pathname==="/api/v1/bridge")return Response.json({service:"znect-ci-bridge",client_authentication:"verified_for_this_request",full_run_export:{format:"observed-run-export-v1",one_lease_per_report:true},artifact_download:{format:"opaque-binary-v1",method:"GET",route:"/api/v1/jobs/{job_id}/artifact-download",max_bytes:3000000000,requires_explicit_project_connection_and_path:true,credentials_in_url:false}});
      if(url.pathname==="/api/v1/runs/"+runId+"/report-export"){
        expect(url.searchParams.get("project_id")).toBe("forge");expect(url.searchParams.get("connection_id")).toBe("circle");
        // The browser validates scoped transport integrity, not JSON semantics.
        const bytes=new TextEncoder().encode('{"fixture":"private CI log"}'),digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
        return new Response(bytes,{headers:{"content-type":"application/octet-stream","x-znect-report-format":"observed-run-export-v1","x-znect-report-project":"forge","x-znect-report-connection":"circle","x-znect-report-run":runId,"x-znect-report-sha256":digest,"x-znect-report-bytes":String(bytes.length)}});
      }
      if(url.pathname==="/api/v1/jobs/"+jobId+"/artifacts"){
        expect(url.searchParams.get("download_info")).toBe("descriptor-v1");
        return Response.json({...scope,artifacts:[{path:"build/app.apk",execution:0,size:4}],artifact_transfer:{format:"descriptor-v1",method:"GET",route_template:"/api/v1/jobs/{job_id}/artifact-download",requires_separately_verified_web_access:true,availability:"not_checked",raw_binary_in_mcp:false,candidates:[{artifact_path:"build/app.apk",execution:0,size_bytes:4}]}});
      }
      if(url.pathname==="/api/v1/jobs/"+jobId+"/artifact-download"){
        expect(url.searchParams.get("artifact_path")).toBe("build/app.apk");expect(url.searchParams.get("execution")).toBe("0");
        return new Response(new Uint8Array([0,255,1,128]),{headers:{"content-length":"4","x-znect-artifact-size":"4","content-type":"application/octet-stream","content-disposition":'attachment; filename="app.apk"'}});
      }
      if(url.pathname==="/api/v1/diagnostics/"+runId){
        expect(url.searchParams.get("report_format")).toBe("compact-v1");expect(url.searchParams.has("format")).toBe(false);expect(url.searchParams.get("project_id")).toBe("forge");expect(url.searchParams.get("connection_id")).toBe("circle");
        analysisSignal=init.signal??undefined;
        if(analysisHold)return new Promise<Response>(resolve=>{releaseAnalysis=resolve;});
        return Response.json({}, {status:503});
      }
      if(url.pathname==="/api/v1/comparison"){
        expect(url.searchParams.get("baseline_run_id")).toBe(baselineId);expect(url.searchParams.get("current_run_id")).toBe(runId);expect(url.searchParams.get("project_id")).toBe("forge");expect(url.searchParams.get("connection_id")).toBe("circle");expect(url.searchParams.has("report_format")).toBe(false);
        return Response.json({comparison_version:1,baseline_run_id:baselineId,current_run_id:runId,scope:{project_id:"forge",connection_id:"circle",provider:"circleci"},read_only:true,data_trust:"untrusted_ci_output",resolution_verified:false,incomplete:true,compatible:true,diagnostics_incomplete:true,branch_relation:"same",findings:[],job_comparison:{attempt_identity_verified:false,execution_equivalence_verified:false,duration_unit:"ms",test_counts_are_observed_records_not_suite_totals:true,incomplete:true,pairs:[]}});
      }
      if(url.pathname==="/api/v1/history"){
        expect(url.searchParams.get("limit")).toBe("5");
        if(centerThrottle)return Response.json({}, {status:429});
        if(centerHold)return new Promise<Response>(resolve=>{releaseCenter=resolve;});
        return Response.json(history(url.searchParams.get("project_id")!,url.searchParams.get("connection_id")!));
      }
      if(url.pathname==="/api/v1/status")return Response.json({provider_availability:"available",project:{name:url.searchParams.get("project_id")},connection:{id:url.searchParams.get("connection_id")}});
      if(url.pathname==="/api/v1/runs"){
        if(providerDown)return Response.json({provider_error:"circleci_upstream_error",upstream_http:500,retryable:true},{status:503});
        if(holdRuns)return new Promise<Response>(resolve=>{releaseRuns=resolve;});
        return Response.json({runs:url.searchParams.get("project_id")==="forge"?[{id:runId,status:"failed",commitMessage:"test"},{id:baselineId,status:"success",commitMessage:"baseline"}]:[]});
      }
      if(url.pathname==="/api/v1/event-correlations")return Response.json({correlations:[]});
      if(url.pathname==="/api/v1/report")return Response.json({service:"znect-ci-bridge",report_version:1,project:{id:"forge"},connection:{id:"circle"},runs:{...(omitReportCounts?{}:{requested:10,returned:2,failed_count:0}),items:[{id:runId,projectId:"forge",status:"not_run"},{id:baselineId,projectId:"forge",status:"success"}]},events:{available:true,...(omitReportCounts?{}:{requested:20,returned:0,scanned:0}),items:[]},completeness:{runs_limited:false,events_limited:false,events_available:true}});
      if(url.pathname==="/api/v1/runs/"+runId)return Response.json(partialRun?{run:{id:runId,status:"not_run"},workflows:[],workflows_status:"unavailable",workflows_error:{reason:"missing_cursor"},pipeline_errors:{status:"config_error_observed",error_count:1},diagnostics_summary:{incomplete:true}}:{run:{id:runId,status:"failed"},workflows:[{workflow:{name:"build"},jobs:[{id:jobId,name:"unit tests",status:"failed"}]}]});
      if(url.pathname==="/api/v1/jobs/"+jobId)return Response.json({...scope,job:{id:jobId,steps:largeJobSteps?[{name:"Tests",execution:2,actions:Array.from({length:201},(_,i)=>({stepNumber:i,name:i===200?"Late failure":"Step "+i,status:i===200?"failed":"success"}))}]:[{name:"Tests",execution:2,actions:[{stepNumber:3}]}]},...(largeJobSteps?{network_budget:{limit_reached:true}}:{})});
      if(url.pathname==="/api/v1/jobs/"+jobId+"/logs"){
        const body=Response.json({...scope,step_num:3,execution:2,stream:"stdout",output:"<script>untrusted()</script>",truncated:false});
        if(holdLog)return new Promise<Response>(resolve=>{release=resolve;});
        return body;
      }
      throw Error("Unexpected path "+path);
    };
    const document={documentElement:root,getElementById:get,createElement:(tag:string)=>new Node(tag),querySelectorAll:()=>[],body:new Node()};
    const copiedForTextChat:string[]=[];
    const context={window:win,document,navigator:{language:"en",clipboard:{writeText:async(value:string)=>{copiedForTextChat.push(value);}}},fetch:fetcher,URL,URLSearchParams,TextEncoder,TextDecoder,Uint8Array,Blob,AbortController,AbortSignal,setTimeout,clearTimeout,location:{protocol:"https:",origin:"https://bridge.example",pathname:"/"},crypto:globalThis.crypto};
    const scripts=Array.from(DASHBOARD_HTML.matchAll(/<script>([\s\S]*?)<\/script>/g),match=>match[1]);
    expect(scripts.length).toBe(2);
    for(const script of scripts)runInNewContext(script,context);
    get("token").value="web-test-token";
    holdRuns=true;
    get("connect").click();await settle();
    expect(get("runs-panel").hidden).toBe(false);
    expect(get("message").textContent).not.toContain("Read-only access confirmed.");
    expect(get("export-report").disabled).toBe(true);
    get("refresh").click();
    expect(calls.length).toBe(2);
    releaseRuns!(Response.json({runs:[{id:runId,status:"failed",commitMessage:"test"}]}));
    holdRuns=false;await settle();
    expect(calls.map(call=>new URL(call.path,"https://bridge.example").pathname)).toEqual(["/api/v1/projects","/api/v1/runs"]);
    expect(get("runs-panel").hidden).toBe(false);
    expect(get("message").textContent).toContain("Read-only access confirmed.");
    providerDown=true;get("refresh").click();await settle();
    expect(get("message").textContent).toBe("CircleCI API unavailable. Retry without changing your keys.");
    expect(get("runs-panel").hidden).toBe(false);expect(get("refresh").disabled).toBe(false);
    providerDown=false;get("refresh").click();await settle();
    expect(get("message").textContent).toContain("Read-only access confirmed.");
    expect(calls.at(-1)!.auth).toBe("Bearer web-test-token");
    get("refresh-events").click();await settle();
    expect(calls.at(-1)!.path).toContain("/api/v1/event-correlations?");
    const run=get("runs").children[0];
    expect(run).toBeDefined();
    partialRun=true;run.children.find(child=>child.tag==="button")!.click();await settle();
    expect(get("details").children.map(node=>node.textContent)).toContain("CircleCI reported a configuration error. Exact cause is not available.");
    expect(get("details").children.at(-1)?.children.map(node=>node.textContent)).toEqual(["Reported pipeline errors",": 1"]);
    partialRun=false;run.children.find(child=>child.tag==="button")!.click();await settle();
    expect(get("run-analysis").hidden).toBe(false);
    expect(get("full-run-report").hidden).toBe(false);
    const reportStart=calls.length,pendingReport=get("full-run-save").click();get("full-run-save").click();await pendingReport;
    expect(calls.slice(reportStart).map(x=>new URL(x.path,"https://bridge.example").pathname)).toEqual(["/api/v1/bridge","/api/v1/runs/"+runId+"/report-export"]);
    expect(get("full-run-status").textContent).toBe("Report bytes verified. Browser download requested; completion is not confirmed. Review report identity and coverage before sharing.");
    expect(get("raw").textContent).not.toContain("private CI log");
    expect(get("analysis-compare").disabled).toBe(true);
    analysisHold=true;const analysisStart=calls.length;
    get("analysis-diagnose").click();get("analysis-diagnose").click();await settle();
    expect(calls.length).toBe(analysisStart+1);
    expect(get("analysis-cancel").disabled).toBe(false);
    get("analysis-cancel").click();expect(analysisSignal?.aborted).toBe(true);
    releaseAnalysis!(Response.json({}));await settle();
    expect(get("analysis-message").textContent).toBe("Analysis cancelled.");
    expect(get("analysis-results").children).toHaveLength(0);
    analysisHold=false;
    get("analysis-baseline").value=baselineId;get("analysis-baseline").handlers.change();
    expect(get("analysis-compare").disabled).toBe(false);get("analysis-compare").click();await settle();
    expect(new URL(calls.at(-1)!.path,"https://bridge.example").pathname).toBe("/api/v1/comparison");
    expect(get("export-panel").hidden).toBe(false);
    expect(JSON.parse(get("export-preview").textContent)).toMatchObject({comparison_version:1,baseline_run_id:baselineId,current_run_id:runId,resolution_verified:false});
    expect(get("analysis-results").children.map(node=>node.textContent)).toContain("No comparable job pairs were observed.");
    expect(UI_TRANSLATIONS["No comparable job pairs were observed."]).toBe("Сопоставимых пар заданий не наблюдалось.");
    // Ordinary text-only AI needs only the already reviewed JSON; no network, MCP, file upload or credential in clipboard.
    const copyStart=calls.length,reviewedText=get("export-preview").textContent;
    await get("export-copy").click();
    expect(copiedForTextChat).toEqual([reviewedText]);expect(calls.length).toBe(copyStart);
    expect(copiedForTextChat[0]).not.toContain("web-test-token");
    expect(get("export-meta").textContent).toContain("Nothing has been sent to an AI.");
    get("analysis-baseline").value="";get("analysis-baseline").handlers.change();
    expect(get("export-panel").hidden).toBe(true);expect(get("export-preview").textContent).toBe("");expect(get("analysis-compare").disabled).toBe(true);
    await get("export-copy").click();expect(copiedForTextChat).toEqual([reviewedText]);
    const reportReads=calls.length;get("export-profile").value="diagnostic";get("export-report").click();await settle();
    expect(calls.slice(reportReads).map(x=>new URL(x.path,"https://bridge.example").pathname)).toEqual(["/api/v1/report"]);
    expect(get("export-meta").textContent).toContain("Not-run pipelines (diagnostics omitted): 1");
    expect(UI_TRANSLATIONS["Not-run pipelines (diagnostics omitted)"]).toBe("Пайплайны не запустились (диагностика не включена)");
    expect(get("export-meta").textContent).toContain("Complete for the observed report scope.");
    expect(JSON.parse(get("export-preview").textContent).completeness).toMatchObject({not_run_diagnostics_omitted:1,run_counts_consistent:true,event_counts_consistent:true,export_complete:true});
    get("export-cancel").click();expect(get("export-panel").hidden).toBe(true);
    // The same observed runs without authoritative count metadata must remain partial.
    omitReportCounts=true;
    const incompleteReads=calls.length;get("export-profile").value="diagnostic";get("export-report").click();await settle();
    expect(calls.slice(incompleteReads).map(x=>new URL(x.path,"https://bridge.example").pathname)).toEqual(["/api/v1/report"]);
    expect(get("export-meta").textContent).toContain("Coverage is incomplete.");
    expect(get("export-meta").textContent).not.toContain("Complete for the observed report scope.");
    expect(JSON.parse(get("export-preview").textContent).completeness).toMatchObject({not_run_diagnostics_omitted:1,run_counts_consistent:false,event_counts_consistent:false,export_complete:false});
    get("export-cancel").click();expect(get("export-panel").hidden).toBe(true);
    omitReportCounts=false;
    const workflow=get("details").children[1],line=workflow.children[1];
    line.children.find(child=>child.tag==="button")!.click();await settle();
    expect(get("job-panel").hidden).toBe(false);
    expect(get("job-read-log").disabled).toBe(false);
    expect(get("job-step-coverage").hidden).toBe(false);
    expect(get("job-step-coverage").textContent).toBe("Displayed log steps / observed: 1 / 1");
    const detailsCount=calls.length;largeJobSteps=true;get("job-details").click();await settle();
    expect(calls.length).toBe(detailsCount+1);expect(get("job-step").children).toHaveLength(200);
    expect(get("job-step").children[0].textContent).toContain("Late failure");
    expect(get("job-step-coverage").textContent).toBe("Displayed log steps / observed: 200 / 201 · Other observed steps not shown: 1");
    expect(get("job-status").textContent).toBe("Partial response — some data may be missing.");
    largeJobSteps=false;get("job-details").click();await settle();
    expect(calls.length).toBe(detailsCount+2);expect(get("job-step-coverage").textContent).toBe("Displayed log steps / observed: 1 / 1");
    expect(get("job-status").textContent).toBe("Job data loaded.");
    get("job-read-log").click();await settle();
    expect(get("job-output").textContent).toBe("<script>untrusted()</script>");
    const path=calls.at(-1)!.path;
    expect(path).toContain("project_id=forge");expect(path).toContain("connection_id=circle");expect(path).toContain("step_num=3");expect(path).toContain("execution=2");
    expect(calls.every(call=>call.auth==="Bearer web-test-token"&&call.path.startsWith("/api/v1/"))).toBe(true);
    get("job-artifacts").click();await settle();
    expect(get("job-download-panel").hidden).toBe(false);expect(get("job-read-artifact").disabled).toBe(true);
    await get("job-download").click();
    expect(pickerNames).toEqual(["app.apk"]);expect(saved).toEqual([0,255,1,128]);expect(committed).toBe(1);
    expect(get("job-download-status").textContent).toContain("Artifact saved.");
    holdLog=true;const before=calls.length;
    get("job-read-log").click();get("job-read-log").click();
    expect(calls.length).toBe(before+1);expect(get("job-read-log").disabled).toBe(true);
    const scopeStart=calls.length;
    get("project").value="other";get("project").handlers.change();await settle();
    expect(calls.slice(scopeStart).map(call=>new URL(call.path,"https://bridge.example").pathname)).toEqual(["/api/v1/runs"]);
    expect(calls.at(-1)!.path).toContain("connection_id=other-ci");
    expect(get("job-panel").hidden).toBe(true);
    expect(get("job-step-coverage").hidden).toBe(true);expect(get("job-step-coverage").textContent).toBe("");
    expect(get("run-analysis").hidden).toBe(true);
    release!(Response.json({...scope,step_num:3,execution:2,stream:"stdout",output:"stale private log",truncated:false}));await settle();
    expect(get("job-output").textContent).toBe("");expect(get("job-panel").hidden).toBe(true);
    // The catalog is rendered from the already authorized registry and does
    // not poll. Explicit refresh stops at the first 429; no second scope read.
    const centerStart=calls.length;
    expect(get("center-rows").children.length).toBe(2);
    centerThrottle=true;await get("center-refresh").click();
    expect(calls.length).toBe(centerStart+1);
    expect(get("center-message").textContent).toContain("Page check stopped");
    centerThrottle=false;await get("center-refresh").click();
    expect(calls.slice(centerStart+1).length).toBe(2);
    expect(calls.slice(centerStart+1).every(c=>c.path.startsWith("/api/v1/history?"))).toBe(true);
    get("center-search").value="forge";get("center-search").handlers.input();
    expect(get("center-rows").children.length).toBe(1);
    centerHold=true;get("center-refresh").click();await settle();
    get("center-search").value="other";get("center-search").handlers.input();
    releaseCenter!(Response.json(history("forge","circle")));await settle();
    expect(get("center-rows").children.length).toBe(1);
    expect(get("center-rows").children[0].children[0].children[0].textContent).toBe("Other");
    centerHold=false;
    holdRuns=true;get("refresh").click();await settle();
    get("disconnect").click();
    expect(get("center-rows").children.length).toBe(0);
    releaseRuns!(Response.json({runs:[{id:runId,status:"failed"}]}));await settle();
    expect(get("runs-panel").hidden).toBe(true);
    expect(get("runs").children).toHaveLength(0);
    expect(get("export-report").disabled).toBe(true);
  });
});

describe("project center history boundaries",()=>{
  it("only accepts exact bounded scoped samples and distinguishes tied or absent dates",()=>{
    const ctx:Record<string,unknown>={};
    runInNewContext(JOB_DIAGNOSTICS_HELPERS+"\n"+PROJECT_CENTER_HELPER+"\nthis.center={centerRows,centerHistory};",ctx);
    const {centerRows,centerHistory}=ctx.center as {centerRows:(v:unknown)=>any[];centerHistory:(d:unknown,r:unknown)=>any};
    const rows=centerRows([{id:"forge",name:"Forge",connections:[{id:"circle",provider:"circleci"},{id:"circle",provider:"circleci"},{id:"foreign",provider:"github"}]}]);
    expect(rows).toHaveLength(1);
    const make=(runs:unknown[])=>({history_version:1,source:"circleci_verified_run_window",project_id:"forge",connection_id:"circle",provider:"circleci",read_only:true,history_complete:false,requested_limit:5,observed_runs:runs.length,runs});
    const a={run_id:runId,status:"success",phase:"ended",created_at:"2026-12-04T10:00:00Z"};
    const b={run_id:jobId,status:"failed",phase:"ended",created_at:"2026-12-03T10:00:00Z"};
    expect(centerHistory(make([b,a]),rows[0]).group).toBe("success");
    expect(centerHistory(make([{...a,phase:"started"}]),rows[0]).group).toBe("other");
    expect(centerHistory(make([{...a,created_at:null}]),rows[0]).latest).toBeNull();
    expect(centerHistory(make([a,{...b,created_at:a.created_at}]),rows[0]).latest).toBeNull();
    expect(centerHistory(make([]),rows[0]).observed).toBe(0);
    for(const bad of [{...make([]),connection_id:"other"},{...make([]),observed_runs:1},{...make([]),history_complete:true},make([a,{...a,run_id:a.run_id.toUpperCase()}])])expect(()=>centerHistory(bad,rows[0])).toThrow("Invalid run history response.");
  });
});

describe("run analysis transport projection",()=>{
  it("rejects foreign identities, dangling evidence, truncated and misleading comparison data",()=>{
    const ctx:Record<string,unknown>={};
    runInNewContext(JOB_DIAGNOSTICS_HELPERS+"\n"+RUN_ANALYSIS_HELPER+"\nthis.analysis={decodeRunAnalysis,decodeRunComparison};",ctx);
    const {decodeRunAnalysis,decodeRunComparison}=ctx.analysis as {decodeRunAnalysis:(...args:any[])=>any;decodeRunComparison:(...args:any[])=>any};
    const d={"service":"znect-ci-bridge","diagnostic_report_version":1,"report_format":"compact-v1","delivery":"full","read_only":true,"data_trust":"untrusted_ci_output","project":{"id":"forge","provider":"circleci"},"connection":{"id":"circle","provider":"circleci"},"run":{"id":"123e4567-e89b-42d3-a456-426614174001","projectId":"forge"},"completeness":{"incomplete":false},"intelligent_diagnostics":{"status":"available","analysis_version":1,"scope":"observed_failed_step_log_excerpts_only","fingerprint_scope":"normalized_rule_signature","evidence_reference_scope":"this_report_only","root_cause_status":"unconfirmed","coverage":{"incomplete":false},"evidence":[{"run_id":"123e4567-e89b-42d3-a456-426614174001","job_id":"123e4567-e89b-42d3-a456-426614174002","step_num":0,"stream":"stdout","line_start":1,"line_end":1}],"findings":[{"fingerprint":"cibridge-rules-v1:compiler-error:ts1234","occurrences":1,"confidence":"moderate","hypothesis":"possible_cause","observation":"pattern_match","recommendation":"Review compiler output.","evidence_ids":[0]}]}};
    const c={"comparison_version":1,"baseline_run_id":"123e4567-e89b-42d3-a456-426614174002","current_run_id":"123e4567-e89b-42d3-a456-426614174001","scope":{"project_id":"forge","connection_id":"circle","provider":"circleci"},"read_only":true,"data_trust":"untrusted_ci_output","resolution_verified":false,"incomplete":true,"compatible":true,"diagnostics_incomplete":true,"branch_relation":"same","findings":[{"fingerprint":"cibridge-rules-v1:compiler-error:ts1234","status":"current_unknown","baseline_occurrences":1,"current_occurrences":null,"baseline_evidence":[{"run_id":"123e4567-e89b-42d3-a456-426614174002","job_id":"123e4567-e89b-42d3-a456-426614174003","step_num":2,"stream":"stderr","line_start":1,"line_end":2}],"current_evidence":[]}],"job_comparison":{"attempt_identity_verified":false,"execution_equivalence_verified":false,"duration_unit":"ms","test_counts_are_observed_records_not_suite_totals":true,"pairs":[],"incomplete":true}};
    const decode=(x:unknown)=>decodeRunAnalysis(x,"forge","circle",runId);
    const compare=(x:unknown)=>decodeRunComparison(x,"forge","circle",jobId,runId);
    expect(decode(d).findings).toHaveLength(1);
    expect(decode(d).incomplete).toBe(false);
    expect(()=>decode({...d,delivery:"delta"})).toThrow();
    expect(()=>decode({...d,connection:{id:"foreign",provider:"circleci"}})).toThrow();
    expect(()=>decode({...d,intelligent_diagnostics:{...d.intelligent_diagnostics,evidence:[{...d.intelligent_diagnostics.evidence[0],run_id:jobId}]}})).toThrow();
    expect(()=>decode({...d,intelligent_diagnostics:{...d.intelligent_diagnostics,findings:[{...d.intelligent_diagnostics.findings[0],evidence_ids:[99]}]}})).toThrow();
    const pair={workflow_name:"Build",job_name:"Test",baseline_job_id:jobId,current_job_id:runId,baseline_duration_ms:1000,current_duration_ms:2000,delta_duration_ms:1000,observed_test_records:null};
    const withPair=(p:object)=>({...c,job_comparison:{...c.job_comparison,pairs:[p]}});
    expect(compare(withPair(pair)).pairs[0]).toMatchObject({beforeDuration:1000,afterDuration:2000,duration:1000});
    expect(compare(withPair({...pair,baseline_duration_ms:null,delta_duration_ms:null})).pairs[0]).toMatchObject({beforeDuration:null,afterDuration:2000,duration:null});
    for(const bad of [{...pair,baseline_duration_ms:-1},{...pair,current_duration_ms:2.5},{...pair,delta_duration_ms:999},{...pair,baseline_duration_ms:null}])expect(()=>compare(withPair(bad))).toThrow();
    const oldCounts={total:6,passed:4,failed:2,skipped:0,unknown:0},newCounts={total:7,passed:6,failed:1,skipped:0,unknown:0};
    const observed={baseline:oldCounts,current:newCounts,delta_failed:-1,delta_total:1};
    expect(compare(withPair({...pair,observed_test_records:observed})).pairs[0].failed).toBe(-1);
    for(const bad of [
      {...observed,delta_failed:99},
      {...observed,delta_total:99},
      {...observed,current:{...newCounts,total:999}},
      {...observed,baseline:{...oldCounts,passed:-1,failed:7}},
      {...observed,current:{total:0,passed:0,failed:0,skipped:0,unknown:0},delta_failed:-2,delta_total:-6},
      {...observed,baseline:{...oldCounts,unknown:0.5}}
    ])expect(()=>compare(withPair({...pair,observed_test_records:bad}))).toThrow("invalid");
    expect(()=>compare({...c,job_comparison:{...c.job_comparison,pairs:[pair,{...pair,job_name:"Different display name"}]}})).toThrow("invalid");
    expect(compare(c).findings[0].status).toBe("current_unknown");
    expect(compare(c).incomplete).toBe(true);
    expect(compare(c).findings[0].baselineEvidence[0]).toMatchObject({run_id:jobId,step_num:2,stream:"stderr"});
    expect(compare(c).findings[0].currentEvidence).toEqual([]);
    const entry=c.findings[0],evidence=entry.baseline_evidence[0];
    for(const bad of [{...entry,baseline_evidence:[{...evidence,run_id:runId}]},{...entry,baseline_evidence:[]},{...entry,baseline_occurrences:2,baseline_evidence:[evidence,evidence]},{...entry,current_evidence:[{...evidence,run_id:runId}]}])expect(()=>compare({...c,findings:[bad]})).toThrow();

    for(const bad of [{...c,resolution_verified:true},{...c,baseline_run_id:runId},{...c,compatible:false},{...c,response_truncated:true}])expect(()=>compare(bad)).toThrow();
  });
});
