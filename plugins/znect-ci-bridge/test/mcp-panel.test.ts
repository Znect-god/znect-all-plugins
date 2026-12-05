import { describe,it,expect,vi } from "vitest";
import { runInNewContext } from "node:vm";
import { MCP_PANEL_SCRIPT, hybridMcpLanding } from "../src/mcp-panel";
import { DASHBOARD_CSS } from "../src/ui-preferences";
import { DASHBOARD_HTML } from "../src/ui";
class Node {
  value="";hidden=false;disabled=false;textContent="";className="";type="";dataset:Record<string,string>={};
  children:Node[]=[];handlers:Record<string,()=>unknown>={};
  scrollCalls:ScrollIntoViewOptions[]=[];
  top=0;ignoreScroll=false;
  getBoundingClientRect(){return {top:this.top};}
  scrollIntoView(options:ScrollIntoViewOptions){if(this.hidden)throw Error("Cannot reveal hidden panel");this.scrollCalls.push(options);if(!this.ignoreScroll)this.top=0;}
  constructor(readonly tag="div"){}
  addEventListener(type:string,fn:()=>unknown){this.handlers[type]=fn;}
  replaceChildren(...items:Node[]){this.children=items;if(this.tag==="select")this.value=items[0]?.value??"";}
  appendChild(node:Node){this.children.push(node);if(this.tag==="select"&&this.children.length===1)this.value=node.value;return node;}
  click(){if(!this.disabled)return this.handlers.click?.();}
}
const settle=()=>new Promise<void>(resolve=>setImmediate(resolve));
describe("browser MCP console",()=>{
  it("uses actual MCP protocol shape, scoped tools, no REST fallback, and clears stale responses",async()=>{
    const nodes:Record<string,Node>={};
    const get=(id:string)=>nodes[id]??=new Node(["mcp-project","mcp-connection","mcp-job-step","mcp-job-artifact","mcp-job-stream"].includes(id)?"select":"div");
    const document={getElementById:get,createElement:(tag:string)=>new Node(tag)};
    const calls:{path:string;headers:Headers;body:any;credentials?:RequestCredentials}[]=[];
    get("private-security").dataset.enabled="true";
    const runId="123e4567-e89b-42d3-a456-426614174001";
    const jobId="123e4567-e89b-42d3-a456-426614174002",workflowId="123e4567-e89b-42d3-a456-426614174003";
    get("mcp-job-stream").value="stderr";
    let hold=false,partial=false,fail=false,wrongJob=false,providerDown=false,release:((response:Response)=>void)|undefined;
    const fetcher=vi.fn(async(path:string,init:RequestInit)=>{
      const body=JSON.parse(String(init.body));calls.push({path,headers:new Headers(init.headers),body,credentials:init.credentials});
      const name=body.params.name;
      if(providerDown&&name==="list_recent_runs")return Response.json({jsonrpc:"2.0",id:body.id,result:{isError:true,content:[{type:"text",text:JSON.stringify({error:"private unexpected text",provider_error:"circleci_upstream_error",upstream_http:500,retryable:true})}]}});
      const job={id:jobId,projectId:"forge",workflowId,runId,name:"unit tests",steps:[{name:"Tests",execution:2,actions:[{stepNumber:7}]}]};
      const jobScope={job_id:wrongJob?runId:jobId,project_id:"forge",connection_id:"circle",read_only:true,data_trust:"untrusted_ci_output"};
      const data=name==="get_bridge_info"?{service:"znect-ci-bridge",active_mode:"mcp",permissions:"read-only",transport:"bearer-https",client_authentication:"verified_for_this_request",provider_connectivity:"not_checked",ai_client_connection:"not_checked"}:
        name==="list_projects"?{projects:[{id:"forge",name:"Forge",connections:[{id:"circle",provider:"circleci"}]}]}:
        name==="list_recent_runs"?{runs:[{id:runId,status:"failed"}]}:
        name==="get_job_details"?{...jobScope,job}:
        name==="get_job_logs"?{...jobScope,step_num:7,execution:2,stream:"stderr",output:"test failure",truncated:false}:
        name==="get_job_test_results"?{...jobScope,results:"test report"}:
        name==="list_job_artifacts"?{...jobScope,artifacts:[{path:"report.txt",execution:2},{path:"secrets.json"},{path:"app.apk"}]}:
        name==="get_job_artifact"?{...jobScope,artifact_path:"report.txt",execution:2,content:"report content"}:
        {run:{id:runId},workflows:partial?[]:[{workflow:{id:workflowId},jobs:[job,{...job,id:runId,projectId:"foreign"}]}],...(partial?{diagnostics_summary:{incomplete:true},workflows_status:"unavailable",pipeline_errors:{status:"config_error_observed",error_count:1}}:{})};
      const payload={jsonrpc:"2.0",id:body.id,result:{content:[{type:"text",text:JSON.stringify(data)}]}};
      const response=name==="list_recent_runs"?new Response("data: "+JSON.stringify(payload)+"\n\n",{headers:{"content-type":"text/event-stream"}}):Response.json(payload);
      if(hold)return new Promise<Response>(resolve=>{release=resolve;});
      if(fail&&name==="get_run_details")return new Response(null,{status:502});
      return response;
    });
    const frames:(()=>void)[]=[];
    const flushFrames=()=>{while(frames.length)frames.shift()!();};
    const scrollTo=vi.fn((options:ScrollToOptions)=>{get("mcp-details-panel").top=0;});
    const window={addEventListener(){},requestAnimationFrame:(fn:()=>void)=>frames.push(fn),scrollY:100,scrollTo};
    runInNewContext(MCP_PANEL_SCRIPT,{document,window,location:{origin:"https://bridge.example"},navigator:{},fetch:fetcher,AbortController,TextDecoder,setTimeout,clearTimeout});
    expect(calls).toHaveLength(0);
    get("mcp-token").value="mcp-test-secret";get("mcp-connect").click();await settle();
    expect(calls.map(c=>c.body.params.name)).toEqual(["list_projects","list_recent_runs"]);
    expect(calls.every(c=>c.path==="/mcp"&&c.headers.get("Authorization")==="Bearer mcp-test-secret"&&c.headers.get("MCP-Protocol-Version")==="2026-07-28")).toBe(true);
    expect(calls[1].body.params.arguments).toEqual({project_id:"forge",connection_id:"circle",limit:20});
    expect(get("mcp-token").value).toBe("");
    expect(get("mcp-message").textContent).toContain("MCP access verified.");
    await get("private-security-check").click();
    expect(calls.at(-1)).toMatchObject({path:"/mcp",credentials:"omit",body:{params:{name:"get_bridge_info",arguments:{}}}});
    expect(calls.at(-1)!.headers.get("Authorization")).toBe("Bearer mcp-test-secret");
    expect(get("private-security-message").textContent).toBe("Bridge authorization verified for this request.");
    expect(get("private-security-result").textContent).toBe("Provider and external AI client not checked.");
    const panel=get("mcp-details-panel");
    expect(panel.scrollCalls).toHaveLength(0);
    get("mcp-runs").children[0].children[1].click();
    expect(panel.hidden).toBe(false);
    expect(panel.scrollCalls).toHaveLength(0);
    await settle();
    expect(panel.scrollCalls).toHaveLength(0);
    flushFrames();
    expect(panel.scrollCalls).toEqual([{behavior:"instant",block:"start"}]);
    expect(calls.at(-1)!.body.params.name).toBe("get_run_details");
    expect(get("mcp-output").textContent).toContain(runId);
    expect(get("mcp-job-list").children).toHaveLength(1);
    get("mcp-job-list").children[0].children[1].click();await settle();
    expect(get("mcp-job-panel").hidden).toBe(false);
    expect(calls.at(-1)!.body.params.name).toBe("get_job_details");
    get("mcp-job-read-log").click();await settle();
    expect(calls.at(-1)!.body.params.arguments).toEqual({project_id:"forge",connection_id:"circle",job_id:jobId,step_num:7,execution:2,stream:"stderr",max_chars:30000});
    expect(get("mcp-job-output").textContent).toBe("test failure");
    get("mcp-job-tests").click();await settle();expect(get("mcp-job-output").textContent).toBe("test report");
    get("mcp-job-artifacts").click();await settle();
    expect(get("mcp-job-artifact").children).toHaveLength(1);
    get("mcp-job-read-artifact").click();await settle();
    expect(calls.at(-1)!.body.params.arguments).toMatchObject({job_id:jobId,artifact_path:"report.txt",execution:2});
    expect(get("mcp-job-output").textContent).toBe("report content");
    wrongJob=true;get("mcp-job-read-log").click();await settle();
    expect(get("mcp-job-output").textContent).toBe("");
    expect(get("mcp-job-status").textContent).toBe("Invalid MCP response.");
    wrongJob=false;get("mcp-job-close").click();expect(get("mcp-job-panel").hidden).toBe(true);
    partial=true;get("mcp-diagnose").click();await settle();expect(calls.at(-1)!.body.params.name).toBe("diagnose_run");expect(calls.at(-1)!.body.params.arguments.mode).toBe("observed");
    expect(get("mcp-details-status").textContent).toBe("Run details loaded partially.");
    expect(get("mcp-copy-json").disabled).toBe(false);
    expect(get("mcp-output").textContent).toContain("workflows_status");
    expect(get("mcp-details-summary").children.map(node=>node.textContent)).toContain("CircleCI reported a configuration error. Exact cause is not available.");
    expect(get("mcp-details-summary").children.at(-1)?.children.map(node=>node.textContent)).toEqual(["Reported pipeline errors",": 1"]);
    expect(panel.scrollCalls).toHaveLength(1);
    // Even when the browser ignores scrollIntoView, the coordinate fallback aligns the panel.
    panel.ignoreScroll=true;panel.top=600;
    get("mcp-runs").children[0].children[1].click();await settle();flushFrames();
    expect(panel.scrollCalls).toHaveLength(2);
    expect(scrollTo).toHaveBeenCalledWith({top:700,behavior:"instant"});
    // Errors are visible in the detail panel too.
    fail=true;panel.ignoreScroll=false;
    get("mcp-runs").children[0].children[1].click();await settle();flushFrames();
    expect(get("mcp-details-status").textContent).toBe("Bridge or provider temporarily unavailable. Retry without changing your keys.");
    expect(panel.scrollCalls).toHaveLength(3);
    fail=false;
    providerDown=true;get("mcp-refresh").click();await settle();
    expect(get("mcp-runs-status").textContent).toBe("CircleCI API unavailable. Retry without changing your keys.");
    expect(get("mcp-runs-panel").hidden).toBe(false);expect(get("mcp-refresh").disabled).toBe(false);
    providerDown=false;get("mcp-refresh").click();await settle();
    expect(get("mcp-runs").children.length).toBeGreaterThan(0);
    expect(calls.at(-1)!.headers.get("Authorization")).toBe("Bearer mcp-test-secret");
    // A pending layout callback must not scroll after refresh/disconnect.
    get("mcp-runs").children[0].children[1].click();await settle();
    expect(frames.length).toBeGreaterThan(0);
    hold=true;get("mcp-refresh").click();await settle();get("mcp-disconnect").click();
    release!(Response.json({jsonrpc:"2.0",id:calls.at(-1)!.body.id,result:{content:[{type:"text",text:JSON.stringify({runs:[{id:runId}]})}]}}));await settle();
    expect(get("mcp-runs-panel").hidden).toBe(true);expect(get("mcp-runs").children).toHaveLength(0);expect(get("mcp-output").textContent).toBe("");
    flushFrames();
    expect(panel.scrollCalls).toHaveLength(3);
    expect(get("mcp-job-panel").hidden).toBe(true);
    expect(get("mcp-job-output").textContent).toBe("");
    expect(calls.every(c=>c.path==="/mcp")).toBe(true);
  });
});

it("renders the combined Worker MCP console without a web token field",()=>{
    const mcp=hybridMcpLanding();
    expect(mcp).toContain('href="/connect/mcp" rel="noreferrer" aria-current="page"');
    expect(mcp).toContain('id="mcp-endpoint">/mcp</code>');
    expect(mcp).toContain('id="mcp-token" type="password"');
    expect(mcp).not.toContain('id="token"');
    expect(mcp).toContain('fetch(browserRoute?"/browser/mcp":"/mcp"');
    expect(mcp).toContain('var remembered=explicit?explicit.session:sessionActive,credential=explicit?explicit.key:token;');
    expect(mcp).toContain('credentials:remembered?"same-origin":"omit"');
    expect(mcp).toContain('...(!remembered?{Authorization:"Bearer "+credential}:{})');
    expect(mcp).toContain(DASHBOARD_CSS);
    expect(DASHBOARD_HTML).toContain(DASHBOARD_CSS);
});

it("keeps the independent MCP dashboard theme selector and semantic palette",()=>{
 const page=hybridMcpLanding(false);
 for(const name of ["angelus","daimon","necromantis"])expect(page).toContain('<option value="'+name+'">');
 expect(page).toContain('--author-primary:#a3da79');
 expect(page).toContain('--author-secondary:#d5cdb0');
});

it("links only existing MCP sections and never advertises an absent comparison panel",()=>{
 const page=hybridMcpLanding(false),nav=page.match(/<nav class="workspace-nav"[^>]*>[\s\S]*?<\/nav>/)?.[0];
 expect(nav).toBeTruthy();
 for(const id of ["mcp-access-title","mcp-project-center","mcp-details-panel","mcp-job-panel"]){expect(nav).toContain('href="#'+id+'"');expect(page).toContain('id="'+id+'"');}
 expect(nav).not.toContain('href="#run-analysis"');
});
