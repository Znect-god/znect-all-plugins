// Independent read-only audit of existing public workflow references.
// No Cloudflare credentials, deployments, dispatches or raw provider output.
import {readFileSync} from "node:fs";
import {fileURLToPath,pathToFileURL} from "node:url";
import {client,probe} from "./legacy-update.mjs";
const origin="https://znect-ci-bridge.znect699.workers.dev";
export const receiptRequest="original-receipt-audit-20261203";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const slugRE=/^(?:gh|github|circleci)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const validSlug=v=>typeof v==="string"&&slugRE.test(v)&&!v.split("/").some(x=>x==="."||x==="..");
const normalize=v=>v.toLowerCase().replace(/^github\//,"gh/");
const need=(ok,code)=>{if(!ok)throw Error(code);};
// These two workflow references were already published in hosted-catalog-diagnostics.mjs.
// Never add private Build identifiers to this public file.
export const knownWorkflows=Object.freeze(["ed45228c-d553-4181-b812-164d73e691a0","2da59b0a-46b8-47e8-bbfe-5077f962f01e"]);
const outcome=v=>v==="succeeded"||v==="success"?"success":v==="failed"?"failed":"other";
const safeCode=e=>/^(?:receipt_[a-z0-9_]+|history_[a-z0-9_]+|bridge_http_[0-9]+|artifact_or_log_fixture_unavailable|run_fixture_missing|job_fixture_missing|historical_run_identity_failed|run_parity_failed|run_detail_mismatch|workflow_parity_failed|job_parity_failed|artifact_identity_failed|artifact_parity_failed|artifact_content_failed|log_parity_failed)$/.test(e?.message||"")?e.message:"receipt_read_failed";
export async function inspectExactReceipts({slug,projectId,get,checkRun,workflowIds=knownWorkflows}){
 need(validSlug(slug)&&uuid.test(projectId),"receipt_scope_invalid");
 need(Array.isArray(workflowIds)&&workflowIds.length>0&&workflowIds.length<=6&&new Set(workflowIds).size===workflowIds.length&&workflowIds.every(x=>uuid.test(x)),"receipt_pins_invalid");
 const rows=[],runs=new Map();
 for(const [index,id] of workflowIds.entries()){
  const row={reference:index+1,workflow:"other",run:"other",jobs:{success:0,failed:0,other:0},owned:false,bridge_parity:false,code:null};
  try{
   const w=await get("/api/v2/workflow/"+id);
   need(w?.id===id&&uuid.test(w.pipeline_id||"")&&validSlug(w.project_slug)&&normalize(w.project_slug)===normalize(slug),"receipt_workflow_identity");
   row.workflow=outcome(w.status);
   const p=await get("/api/v2/pipeline/"+w.pipeline_id);
   need(p?.id===w.pipeline_id&&validSlug(p.project_slug)&&normalize(p.project_slug)===normalize(slug),"receipt_pipeline_identity");
   const v=(await get("/api/v3/runs/"+w.pipeline_id,true))?.data;
   need(v?.id===w.pipeline_id&&v.references?.project?.id===projectId,"receipt_run_identity");
   row.owned=true;
   row.run=v.attributes?.phase==="ended"?outcome(v.attributes?.current_outcome):"other";
   let cursor=null;const jobs=new Map(),cursors=new Set();
   for(let page=0;page<4;page++){
    const q=cursor===null?"":"?"+new URLSearchParams({"page-token":cursor});
    const body=await get("/api/v2/workflow/"+id+"/job"+q);
    need(Array.isArray(body?.items)&&body.items.length<=100,"receipt_jobs_invalid");
    for(const j of body.items){
     need(uuid.test(j?.id||"")&&!jobs.has(j.id)&&validSlug(j.project_slug)&&normalize(j.project_slug)===normalize(slug),"receipt_job_identity");
     jobs.set(j.id,outcome(j.status));
    }
    if(!body.next_page_token)break;
    cursor=body.next_page_token;need(typeof cursor==="string"&&cursor.length<=4096&&!cursors.has(cursor)&&page<3,"receipt_job_pagination");cursors.add(cursor);
   }
   for(const status of jobs.values())row.jobs[status]++;
   const evidence=await checkRun(v.id,id,row.run,jobs);
   need(evidence===true,"receipt_bridge_parity");
   row.bridge_parity=true;
   if(row.run!=="other")runs.set(v.id,{id:v.id,status:row.run});
  }catch(e){row.code=safeCode(e);}
  rows.push(row);
 }
 const historyRuns=[...runs.values()];
 return {rows,historyRuns,success_run:historyRuns.some(x=>x.status==="success"),failed_run:historyRuns.some(x=>x.status==="failed"),successful_job:rows.some(x=>x.bridge_parity&&x.jobs.success>0),failed_job:rows.some(x=>x.bridge_parity&&x.jobs.failed>0)};
}
async function provider(token,path,v3,fetcher=fetch){
 need(/^\/api\/v2\/(?:project\/(?:gh|github|circleci)\/[A-Za-z0-9_.%~-]+\/[A-Za-z0-9_.%~-]+|workflow\/[a-f0-9-]{36}(?:\/job(?:\?page-token=[^#&]+)?)?|pipeline\/[a-f0-9-]{36})$/.test(path)||/^\/api\/v3\/runs\/[a-f0-9-]{36}$/.test(path),"receipt_path_denied");
 let response;
 try{response=await fetcher("https://circleci.com"+path,{method:"GET",headers:{...(v3?{Authorization:"Bearer "+token}:{"Circle-Token":token}),Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});}catch{throw Error("receipt_provider_unavailable");}
 if(!response.ok){await response.body?.cancel();throw Error("receipt_http_"+response.status);}
 const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.length;need(size<=1000000,"receipt_response_limit");chunks.push(chunk);}
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("receipt_response_invalid");}
}
async function main(){
 const q=JSON.parse(readFileSync(fileURLToPath(new URL("../../../../.github/znect-cloudflare-request.json",import.meta.url)),"utf8"));
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-dev"&&process.env.GITHUB_EVENT_NAME==="push"&&q.operation==="original_receipts"&&q.request_id===receiptRequest&&Object.keys(q).sort().join(",")==="operation,request_id","receipt_grant_invalid");
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,token=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web||"")&&/^[a-f0-9]{64}$/.test(mcp||"")&&web!==mcp&&typeof token==="string"&&token.length>0&&token!==web&&token!==mcp,"receipt_keys_missing");
 const c=client(origin,web,mcp),w=c.select(await c.call("/api/v1/projects",web)),m=c.select(await c.rpc("list_projects",{}));
 need(w.project_id===m.project_id&&w.connection_id===m.connection_id,"receipt_bridge_scope");
 const slug=(await c.call("/api/v1/event-correlations?"+new URLSearchParams({...w,event_limit:"1",run_limit:"1"}),web))?.connection?.project_slug;
 need(validSlug(slug),"receipt_scope_invalid");
 const get=(path,v3=false)=>provider(token,path,v3);
 const p=await get("/api/v2/project/"+slug.split("/").map(encodeURIComponent).join("/"));
 need(uuid.test(p?.id||"")&&validSlug(p.slug)&&normalize(p.slug)===normalize(slug),"receipt_project_identity");
 const checkRun=async(runId,workflowId,status,jobs)=>{
  const a=await c.call("/api/v1/runs/"+runId+"?"+new URLSearchParams(w),web),b=await c.rpc("get_run_details",{...m,run_id:runId});
  for(const x of [a,b]){
   need(x.run?.id===runId&&x.run.projectId===w.project_id&&(status==="other"||outcome(x.run.status)===status)&&Array.isArray(x.workflows),"receipt_bridge_run");
   const entry=x.workflows.find(y=>y.workflow?.id===workflowId);
   need(Array.isArray(entry?.jobs)&&entry.jobs.length===jobs.size&&new Set(entry.jobs.map(j=>j.id)).size===jobs.size&&entry.jobs.every(j=>jobs.has(j.id)&&outcome(j.status)===jobs.get(j.id)),"receipt_bridge_jobs");
  }
  return true;
 };
 const result=await inspectExactReceipts({slug,projectId:p.id,get,checkRun});
 let fixture=null;
 if(result.success_run&&result.failed_run){
  let counts=null;
  try{const x=await probe(origin,web,mcp,true,undefined,undefined,{expandFixtures:true,historyRuns:result.historyRuns,onEvidence:value=>{counts=value;}});fixture={passed:true,counts:x.report};}
  catch(e){fixture={passed:false,counts,code:safeCode(e)};}
 }
 const {historyRuns,...safe}=result;
 console.log(JSON.stringify({receipt_audit:{...safe,fixture,mutated:false}}));
 if(!fixture?.passed)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("RECEIPT AUDIT FAILED: "+safeCode(e));process.exitCode=1;});
