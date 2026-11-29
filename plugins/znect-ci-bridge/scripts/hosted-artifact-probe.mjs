// Operator-only bounded, read-only status check. Never print provider payloads or credentials.
import {readFileSync} from "node:fs";

const request=JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8"));
if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-dev"||request.operation!=="acceptance"||request.request_id!=="hosted-artifact-provider-comparison-20261129")throw Error("unauthorized");
const origin="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
const uuid=/^[a-f0-9-]{36}$/i;
if(!/^[a-f0-9]{64}$/.test(web||"")||!/^[a-f0-9]{64}$/.test(mcp||""))throw Error("credentials_not_configured");
async function call(path,token,body){
 const res=await fetch(origin+path,{method:body?"POST":"GET",headers:{Accept:"application/json, text/event-stream",...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});
 if(!res.ok){await res.body?.cancel();throw Error("http_"+res.status);}
 const chunks=[];let n=0;for await(const chunk of res.body){n+=chunk.length;if(n>1000000)throw Error("response_limit");chunks.push(chunk);}
 const raw=Buffer.concat(chunks).toString("utf8");
 if(res.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("mcp_response_missing");}
 return JSON.parse(raw);
}
async function rpc(name,args){const d=await call("/mcp",mcp,{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});if(d.error||d.result?.isError||!d.result?.content?.[0]?.text)throw Error("mcp_failed");return JSON.parse(d.result.content[0].text);}
const health=await call("/health");if(health.configured_source_sha!==request.source_sha||health.status!=="ok")throw Error("wrong_runtime");
const select=d=>{const p=d.projects?.find(p=>p.name?.toLowerCase().replace(/ /g,"-")==="znect-build"||p.id==="znect-build");const c=p?.connections?.find(c=>c.provider==="circleci");if(!p?.id||!c?.id)throw Error("project_missing");return {project_id:p.id,connection_id:c.id};};


const pat=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
if(typeof pat!=="string"||pat.length<8)throw Error("missing_acceptance_pat");
const scope=select(await call("/api/v1/projects",web));
const query=new URLSearchParams(scope).toString();
const rows=(await call("/api/v1/runs?"+query+"&limit=30",web)).runs;
const report={runs:[],jobs:[]};
async function provider(path,v3=true){
 const r=await fetch("https://circleci.com"+path,{headers:{Accept:"application/json",...(v3?{Authorization:"Bearer "+pat}:{"Circle-Token":pat})},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
 const chunks=[];let n=0;for await(const c of r.body){n+=c.length;if(n>1000000)throw Error("response_limit");chunks.push(c);}
 let data;try{data=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{}
 return {http:r.status,data};
}
function shape(r,key,cursorOwner,cursor){
 const rows=r.data?.[key],p=cursorOwner(r.data);
 return {http:r.http,array:Array.isArray(rows),count:Array.isArray(rows)?rows.length:null,cursor:!p||!Object.hasOwn(p,cursor)?"absent":p[cursor]===null?"null":typeof p[cursor]};
}
const slug="gh/Znect-god/znect-build";
const pj=await provider("/api/v2/project/"+slug,false);
if(pj.http!==200||!uuid.test(pj.data?.id||""))throw Error("project_unverified");
const pid=pj.data.id;
const wfs=new Map();
for(const status of ["failed","success"]){
 const run=rows.find(x=>x.status===status&&uuid.test(x.id||""));if(!run)continue;
 const a=await provider("/api/v3/workflows?"+new URLSearchParams({"filter[run_id]":run.id,"page[limit]":"50"}));
 const b=await provider("/api/v2/pipeline/"+run.id+"/workflow",false);
 report.runs.push({status,v3:shape(a,"data",d=>d?.page,"next"),v2:shape(b,"items",d=>d,"next_page_token")});
 const details=await call("/api/v1/runs/"+run.id+"?"+query,web);
 for(const w of details.workflows||[])if(uuid.test(w.workflow?.id||""))wfs.set(w.workflow.id,w.jobs||[]);
}
for(const [wid,jobs] of wfs){
 const list=await provider("/api/v2/workflow/"+wid+"/job",false);
 for(const job of jobs.slice(0,2)){
  if(report.jobs.length>=4||!uuid.test(job.id||""))continue;
  const entry={status:job.status==="failed"?"failed":job.status==="success"?"success":"other"};
  const a=await provider("/api/v3/jobs/"+job.id+"/artifacts");
  entry.v3=shape(a,"data",d=>d?.page,"next");
  entry.v3_path_count=Array.isArray(a.data?.data)?a.data.data.filter(x=>typeof x.attributes?.path==="string").length:null;
  const items=Array.isArray(list.data?.items)?list.data.items:[];
  const matches=items.filter(x=>x.id===job.id&&x.project_slug?.toLowerCase()===slug.toLowerCase()&&Number.isSafeInteger(x.job_number)&&x.job_number>0);
  entry.v2_job_mapping=matches.length===1;
  if(matches.length===1){
   const num=matches[0].job_number;
   const exact=await provider("/api/v2/jobs/"+job.id,false);
   entry.v2_job_http=exact.http;
   const verified=exact.http===200&&exact.data?.id===job.id&&exact.data?.job_number===num&&exact.data?.project_id===pid;
   entry.v2_exact_verified=verified;
   // Independently verify the scoped classic job record, not just the display name.
   const classic=await provider("/api/v2/project/"+slug+"/job/"+num,false);
   const scoped=classic.http===200&&classic.data?.number===num&&classic.data?.project?.slug?.toLowerCase()===slug.toLowerCase()&&classic.data?.latest_workflow?.id===wid;
   entry.v2_scoped_verified=scoped;
   if(scoped){
    const b=await provider("/api/v2/project/"+slug+"/"+num+"/artifacts",false);
    entry.v2=shape(b,"items",d=>d,"next_page_token");
    entry.v2_path_count=Array.isArray(b.data?.items)?b.data.items.filter(x=>typeof x.path==="string").length:null;
    entry.v2_text_count=Array.isArray(b.data?.items)?b.data.items.filter(x=>typeof x.path==="string"&&/\.(txt|log|json|jsonl|xml)$/i.test(x.path)).length:null;
   }
  }
  try{const x=await call("/api/v1/jobs/"+job.id+"/artifacts?"+query,web);entry.bridge={http:200,count:Array.isArray(x.artifacts)?x.artifacts.length:null};}catch(e){entry.bridge={error:/^http_\d+$/.test(e.message)?e.message:"failed"};}
  report.jobs.push(entry);
 }
}
console.log(JSON.stringify({artifact_provider_comparison:report}));
