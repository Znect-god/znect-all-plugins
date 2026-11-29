// Operator-only bounded, read-only status check. Never print provider payloads or credentials.
import {readFileSync} from "node:fs";
const request=JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8"));
if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-dev"||request.operation!=="acceptance"||request.request_id!=="project-status-read-20261129")throw Error("unauthorized");
const origin="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
const uuid=/^[a-f0-9-]{36}$/i;
if(!/^[a-f0-9]{64}$/.test(web||"")||!/^[a-f0-9]{64}$/.test(mcp||""))throw Error("credentials_not_configured");
async function call(path,token,body){
 const res=await fetch(origin+path,{method:body?"POST":"GET",headers:{Accept:"application/json, text/event-stream",...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});
 if(!res.ok){await res.body?.cancel();throw Error("http_"+res.status);}
 const chunks=[];let n=0;for await(const chunk of res.body){n+=chunk.length;if(n>1000000)throw Error("response_limit");chunks.push(chunk);}
 const raw=Buffer.concat(chunks).toString("utf8");
 if(res.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("mcp_response_missing");}
 return JSON.parse(raw);
}
async function rpc(name,args){const d=await call("/mcp",mcp,{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});if(d.error||d.result?.isError||!d.result?.content?.[0]?.text)throw Error("mcp_failed");return JSON.parse(d.result.content[0].text);}
const health=await call("/health");if(health.configured_source_sha!==request.source_sha||health.status!=="ok")throw Error("wrong_runtime");
const q="project_id=znect-build&connection_id=circleci-main";
const args={project_id:"znect-build",connection_id:"circleci-main"};
const statuses=new Set(["success","failed","not_run","running","queued","canceled","cancelled","error","unknown","skipped","pending","blocked","on_hold"]);
const cleanStatus=s=>statuses.has(s)?s:"other";
const category=r=>{const b=(r.branch||"").toLowerCase(),m=(r.commitMessage||"").toLowerCase();if(/openmw|morrowind/.test(b)||/^(feat|fix|ci|docs)\(openmw\)/.test(m))return "OpenMW SE";if(/(?:^|[\/-])pro(?:[\/-]|$)/.test(b)||/\(pro\)/.test(m))return "Znect Pro";if(/clockwork/.test(b)||/\(clockwork\)/.test(m))return "Clockwork";if(/forge/.test(b)||/\(forge\)/.test(m))return "Forge";if(/ci-bridge/.test(b)||/\(ci-bridge\)/.test(m))return "CI Bridge";return "Other";};
const safeDate=d=>typeof d==="string"&&Number.isFinite(Date.parse(d))?new Date(d).toISOString():null;
const summarize=rows=>{const groups={};for(const r of rows){const g=category(r);const s=cleanStatus(r.status);if(!groups[g])groups[g]={count:0,latest:{status:s,created_at:safeDate(r.createdAt)},statuses:{}};groups[g].count++;groups[g].statuses[s]=(groups[g].statuses[s]||0)+1;}return groups;};
try{
 const wr=await call("/api/v1/runs?"+q+"&limit=30",web),mr=await rpc("list_recent_runs",{...args,limit:30});
 if(!Array.isArray(wr.runs)||!Array.isArray(mr.runs))throw Error("invalid_run_list");
 const w=wr.runs,m=mr.runs;
 const report={web_count:w.length,mcp_count:m.length,matching_ids:w.length===m.length&&w.every((r,i)=>r.id===m[i].id&&r.status===m[i].status),groups:summarize(w),mcp_groups:summarize(m),details:[]};
 for(const status of ["not_run","success","failed"]){const run=w.find(r=>r.status===status&&uuid.test(r.id||""));if(!run)continue;const d={status,project:category(run)};try{const v=await call("/api/v1/runs/"+run.id+"?"+q,web);d.web="passed";d.workflow_count=Array.isArray(v.workflows)?v.workflows.length:null;d.workflow_status=v.workflows_status==="partial"?"partial":v.workflows_status==="unavailable"?"unavailable":"not_reported";}catch(e){d.web=/^http_\d+$/.test(e.message)?e.message:"failed";}try{await rpc("get_run_details",{...args,run_id:run.id});d.mcp="passed";}catch(e){d.mcp=/^http_\d+$/.test(e.message)?e.message:"failed";}report.details.push(d);}
 console.log(JSON.stringify({bridge_project_status:report}));
}catch(e){console.log(JSON.stringify({bridge_project_status:{error:/^http_\d+$/.test(e.message)?e.message:"read_failed"}}));process.exitCode=1;}
