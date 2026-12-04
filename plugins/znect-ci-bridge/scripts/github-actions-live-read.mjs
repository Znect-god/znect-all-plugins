// Deliberate E5 live read-only acceptance, exact previously completed run.
// Run only on an explicit protected engineering marker. No deploy, write,
// user PAT, fixture redirect, or provider response contents in output.
import {createHash,randomBytes} from "node:crypto";
import {resolve,dirname} from "node:path";
import miniflare from "miniflare";
import {isGithubActionsToken} from "../src/github-actions-config.mjs";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const repository="Znect-god/znect-all-plugins",repositoryId=1454349357;
const runId=47418652483,attempt=1,jobId=145341019989,artifactId=15885159879;
const token=process.env.ZNECT_LIVE_GITHUB_READ_TOKEN;
const bundle=process.argv[2];
let stage="preflight",http=null,mf,key;
function requireValue(value){if(!value)throw Error("live verification condition failed");}
try{
 requireValue(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repository&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_RUN_ATTEMPT==="1");
 stage="preflight_credential";requireValue(bundle&&isGithubActionsToken(token)&&token.startsWith("ghs_"));
 stage="runtime_setup";
 const options={modules:[{type:"ESModule",path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat","enable_request_signal"],cf:false,
  bindings:{PUBLIC_SESSION_KEY:randomBytes(32).toString("hex"),PUBLIC_GITHUB_ACTIONS_ENABLED:"true",PUBLIC_ARTIFACT_DOWNLOADS:"true",PUBLIC_GITHUB_ACTIONS_BINARY_DOWNLOADS:"true"},
  durableObjects:{PUBLIC_SESSION_STORE:{className:"PublicSessionStore",useSQLite:true},PUBLIC_QUOTA_STORE:{className:"PublicQuotaStore",useSQLite:true}},
  ratelimits:{PUBLIC_ADMISSION_LIMITER:{namespace_id:"1234567",simple:{limit:60,period:60}},PUBLIC_READ_LIMITER:{namespace_id:"1234568",simple:{limit:60,period:60}}}};
 mf=new Miniflare(convertV4MiniflareOptions(options));
 const origin="https://e5-live-probe.invalid",scope={project_id:"project-1",connection_id:"github-actions"};
 const call=(path,method="GET",body,auth=key,form=false)=>mf.dispatchFetch(origin+path,{method,headers:{origin,"sec-fetch-site":"same-origin","cf-connecting-ip":"192.0.2.71",...(auth?{authorization:"Bearer "+auth}:{}),...(body===undefined?{}:{"content-type":form?"application/x-www-form-urlencoded":"application/json"})},...(body===undefined?{}:{body:form?body:JSON.stringify(body)})});
 const json=async(response,status)=>{http=response.status;requireValue(response.status===status);return response.json();};
 const result=async(response)=>{const d=await json(response,200);requireValue(d.provider==="github-actions"&&d.project_id===scope.project_id&&d.connection_id===scope.connection_id&&d.read_only===true&&d.data_trust==="untrusted_ci_output");return d.result;};
 const q="?"+new URLSearchParams(scope),run="gha-run:"+runId+":"+attempt,job="gha-job:"+runId+":"+attempt+":"+jobId,artifact="gha-artifact:"+runId+":"+artifactId,api="/api/v1/github-actions/";
 stage="session";const created=await json(await call("/public/github-actions/session","POST",{repository,repositoryId,token}),201);
 requireValue(typeof created.webToken==="string"&&created.webToken.startsWith("gha-web:"));key=created.webToken;
 stage="run";const metadata=await result(await call(api+"runs/"+run+q));
 requireValue(metadata.id===run&&metadata.native.repositoryId===repositoryId&&metadata.native.runId===runId&&metadata.native.attempt===attempt);
 stage="jobs";const jobs=await result(await call(api+"runs/"+run+"/jobs"+q+"&limit=10"));
 requireValue(jobs.items.some(j=>j.id===job&&j.native.jobId===jobId&&j.nativeSteps.length>0));
 stage="log";const log=await result(await call(api+"jobs/"+job+"/logs"+q+"&log_version=2&view=tail&max_chars=256"));
 requireValue(log.job_id===job&&log.run_id===run&&log.log_scope==="job_combined_log"&&log.step_logs_verified===false&&log.source_bytes_read>0&&typeof log.output==="string"&&!log.output.includes(token));
 stage="artifact_inventory";const inventory=await result(await call(api+"runs/"+run+"/artifacts"+q+"&limit=20"));
 requireValue(inventory.items.some(a=>a.id===artifact&&a.attempt===null&&a.jobId===null));
 stage="descriptor";const descriptor=await result(await call(api+"artifacts/"+artifact+"/descriptor"+q));
 requireValue(descriptor.artifact_id===artifact&&descriptor.size>=22&&descriptor.size<=1024*1024&&/^[a-f0-9]{64}$/.test(descriptor.sha256));
 stage="ticket";const grant=await json(await call("/artifact-transfer/ticket","POST",{...scope,provider:"github-actions",artifact_id:artifact}),201);
 requireValue(grant.format==="native-post-v1"&&typeof grant.ticket==="string");
 stage="redeem";const download=await call("/artifact-transfer/redeem","POST","ticket="+grant.ticket,"",true);http=download.status;
 requireValue(download.status===200&&download.headers.get("content-type")==="application/octet-stream"&&!download.headers.has("etag"));
 const bytes=new Uint8Array(await download.arrayBuffer());requireValue(bytes.length===descriptor.size&&createHash("sha256").update(bytes).digest("hex")===descriptor.sha256);
 stage="replay";const replay=await call("/artifact-transfer/redeem","POST","ticket="+grant.ticket,"",true);http=replay.status;requireValue(replay.status===409);await replay.body?.cancel();
 stage="revoke";const revoked=await call("/public/github-actions/session","DELETE");http=revoked.status;requireValue(revoked.status===204);const denied=await call(api+"runs/"+run+q);http=denied.status;requireValue(denied.status===401);await denied.body?.cancel();
 console.log(JSON.stringify({e5_live_github_actions:true,repository,repository_id:repositoryId,run_id:runId,attempt,job_id:jobId,artifact_id:artifactId,verified_jobs:jobs.items.length,observed_log_bytes:log.source_bytes_read,artifact_bytes:bytes.length,sha256_match:true,native_one_use:true,revocation:true,actual_provider:true,local_workerd:true,cloud_deployment:false,credential_output:false}));
}catch{
 console.error(JSON.stringify({e5_live_github_actions:false,stage,http_status:http}));process.exitCode=1;
}finally{if(mf)await mf.dispose();}
