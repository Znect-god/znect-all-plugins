// Operator-only bounded, read-only status check. Never print provider payloads or credentials.
import {readFileSync} from "node:fs";

const request=JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8"));
if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-2.0"||request.operation!=="acceptance"||request.request_id!=="hosted-artifact-redirect-auth-20261130")throw Error("unauthorized");
const origin="https://znect-ci-bridge-public-candidate.znect699.workers.dev";
const pat=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
const web="circleci-web:"+pat,mcp="circleci-mcp:"+pat;
const uuid=/^[a-f0-9-]{36}$/i;
if(typeof pat!=="string"||pat.length<8)throw Error("credentials_not_configured");
async function call(path,token,body){
 const res=await fetch(origin+path,{method:body?"POST":"GET",headers:{Accept:"application/json, text/event-stream",...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":body.params.name}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(60000)});
 if(!res.ok){let d;try{const t=await res.text();if(t.length<20000)d=JSON.parse(t);}catch{}const msg=typeof d?.error==="string"?d.error:"";const known=["CircleCI artifact does not include a download URL.","CircleCI artifact URL is not on an allowed HTTPS host.","Artifact redirect target is not allowed.","Artifact redirect did not include a Location header.","Artifact redirect limit exceeded.","The requested artifact path was not found for this job and execution.","The requested artifact path is ambiguous; specify its parallel execution index.","Invalid CircleCI artifact path."];const http=/^CircleCI artifact download failed \(HTTP (\d{3})\)\.$/.exec(msg);throw Error("http_"+res.status+(known.includes(msg)?":"+known.indexOf(msg):http?":download_"+http[1]:""));}
 const chunks=[];let n=0;for await(const chunk of res.body){n+=chunk.length;if(n>1000000)throw Error("response_limit");chunks.push(chunk);}
 const raw=Buffer.concat(chunks).toString("utf8");
 if(res.headers.get("content-type")?.includes("text/event-stream")){for(const line of raw.split(/\r?\n/)){if(line.startsWith("data:")){const d=JSON.parse(line.slice(5));if(d.id===1)return d;}}throw Error("mcp_response_missing");}
 return JSON.parse(raw);
}
async function rpc(name,args){const d=await call("/mcp",mcp,{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}});if(d.error||d.result?.isError||!d.result?.content?.[0]?.text)throw Error("mcp_failed");return JSON.parse(d.result.content[0].text);}
const health=await call("/health");if(health.configured_source_sha!==request.source_sha||health.status!=="ok")throw Error("wrong_runtime");
const select=d=>{const p=d.projects?.find(p=>p.name?.toLowerCase().replace(/ /g,"-")==="znect-build"||p.id==="znect-build");const c=p?.connections?.find(c=>c.provider==="circleci");if(!p?.id||!c?.id)throw Error("project_missing");return {project_id:p.id,connection_id:c.id};};


const wscope=select(await call("/api/v1/projects",web)),mscope=select(await rpc("list_projects",{}));
const read=(path,params={})=>call(path+"?"+new URLSearchParams({...wscope,...params}),web);
const mrpc=(name,args)=>rpc(name,{...mscope,...args});
const secretFree=v=>!JSON.stringify(v).includes(pat);
const rows=(await read("/api/v1/runs",{limit:30})).runs;
const result={empty:0,nonempty:0,downloaded:0,checks:[],workflows_api:[]};
const seen=new Set();
for(const status of ["failed","success"]){
 const run=rows.find(x=>x.status===status&&uuid.test(x.id||""));if(!run)continue;
 const detail=await read("/api/v1/runs/"+run.id);
 for(const wf of detail.workflows||[]){
  for(const job of wf.jobs||[]){
   if(!uuid.test(job.id||"")||seen.has(job.id)||seen.size>=4)continue;seen.add(job.id);
   const item={status:job.status==="failed"?"failed":job.status==="success"?"success":"other"};
   try{
    const route="/api/v1/jobs/"+job.id;
    const a=await read(route+"/artifacts"),b=await mrpc("list_job_artifacts",{job_id:job.id});
    if(!Array.isArray(a.artifacts)||!Array.isArray(b.artifacts)||a.job_id!==job.id||b.job_id!==job.id||!secretFree(a)||!secretFree(b))throw Error("invalid_response");
    item.web_count=a.artifacts.length;item.mcp_count=b.artifacts.length;
    item.match=a.artifacts.map(x=>x.path).sort().join("\n")===b.artifacts.map(x=>x.path).sort().join("\n");
    item.raw_url_exposed=[...a.artifacts,...b.artifacts].some(x=>x.url||x.download_url);
    if(!item.match||item.raw_url_exposed)throw Error("metadata_mismatch");
    if(a.artifacts.length===0)result.empty++;else result.nonempty++;
    const artifact=a.artifacts.find(x=>typeof x.path==="string"&&/\.(xml|json|jsonl|txt|log)$/i.test(x.path)&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(x.path));
    if(artifact&&!result.downloaded){
     const p={artifact_path:artifact.path,...(Number.isSafeInteger(artifact.execution)?{execution:artifact.execution}:{}),max_chars:4000};
     const provider=await fetch("https://circleci.com/api/v3/jobs/"+job.id+"/artifacts",{headers:{Authorization:"Bearer "+pat,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
     if(provider.ok){const d=await provider.json();const matches=(d.data||[]).filter(r=>r.attributes?.path===artifact.path);item.provider_matches=matches.length;item.provider_urls=matches.map(r=>{const a=r.attributes||{};let u;try{u=new URL(a.url);}catch{}return {url_kind:typeof a.url,host_family:u?.hostname.endsWith(".circle-artifacts.com")?"circle-artifacts":u?.hostname.endsWith(".amazonaws.com")?"aws":u?.hostname==="circleci.com"?"circleci":u?"other":"invalid",host:u&&/^[a-z0-9.-]+$/.test(u.hostname)&&["circleci.com","output.circle-artifacts.com","artifacts.circleci.com","storage.googleapis.com","circle-artifacts.com"].includes(u.hostname)?u.hostname:undefined,query_present:!!u?.search,execution_kind:typeof a.execution,node_kind:typeof a.node_index};});}else await provider.body?.cancel();
     const aResp=await fetch("https://circleci.com/api/v3/jobs/"+job.id+"/artifacts",{headers:{Authorization:"Bearer "+pat,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
     if(aResp.ok){
      const data=await aResp.json();const selected=(data.data||[]).filter(r=>r.attributes?.path===artifact.path&&r.attributes?.execution===artifact.execution);
      if(selected.length===1){
       let u;try{u=new URL(selected[0].attributes.url);}catch{}
       if(u?.protocol==="https:"&&u.hostname==="output.circle-artifacts.com"&&!u.username&&!u.password&&(!u.port||u.port==="443")){
        item.redirect_probe=[];
        for(const auth of [false,true]){
         const r=await fetch(u,{method:"GET",headers:auth?{"Circle-Token":pat}:{},redirect:"manual",signal:AbortSignal.timeout(15000)});
         let dest;try{dest=new URL(r.headers.get("location")||"",u);}catch{}
         const loc=r.headers.has("location");const family=!loc?"none":dest?.hostname.endsWith(".amazonaws.com")?"aws":dest?.hostname==="circleci.com"||dest?.hostname.endsWith(".circleci.com")?"circleci":dest?.hostname.endsWith(".circle-artifacts.com")?"artifact":dest?.hostname==="storage.googleapis.com"?"gcs":"other";
         item.redirect_probe.push({auth,http:r.status,family,host:loc&&["app.circleci.com","circleci.com","output.circle-artifacts.com","storage.googleapis.com","login.circleci.com"].includes(dest?.hostname)?dest.hostname:undefined});
         await r.body?.cancel();
        }
       }
      }
     }else await aResp.body?.cancel();
     const x=await read(route+"/artifact",p),y=await mrpc("get_job_artifact",{job_id:job.id,...p});
     item.content_chars=typeof x.content==="string"?x.content.length:null;
     item.content_match=typeof x.content==="string"&&x.content===y.content&&x.artifact_path===artifact.path&&y.artifact_path===artifact.path&&secretFree(x)&&secretFree(y);
     if(!item.content_match)throw Error("content_mismatch");
     if(x.content.length>0)result.downloaded++;
    }
    item.result="passed";
   }catch(e){item.result="failed";item.code=/^http_\d+(?::(?:\d+|download_\d+))?$/.test(e.message)?e.message:"probe_failed";}
   result.checks.push(item);
  }
 }
 for(const limit of [null,20]){
  const q=new URLSearchParams({"filter[run_id]":run.id,...(limit?{"page[limit]":String(limit)}:{})});
  const response=await fetch("https://circleci.com/api/v3/workflows?"+q,{headers:{Authorization:"Bearer "+pat,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
  const shape={run_status:status,limit,http:response.status};if(response.ok){const d=await response.json();shape.count=Array.isArray(d.data)?d.data.length:null;shape.next=d.page&&Object.hasOwn(d.page,"next")?(d.page.next===null?"null":typeof d.page.next):"absent";}else await response.body?.cancel();
  result.workflows_api.push(shape);
 }
}
console.log(JSON.stringify({artifact_fallback_acceptance:result}));
if(!result.empty||!result.nonempty||!result.downloaded||result.checks.some(x=>x.result!=="passed"))process.exitCode=1;
