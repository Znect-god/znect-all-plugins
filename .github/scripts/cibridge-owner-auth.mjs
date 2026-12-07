// Owner acceptance regression: fixed isolated 2.0 origin; only fresh test keys.
import {randomBytes} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
const G=Object.freeze({"operation":"web_staging_saved_key_regression","request_id":"owner-auth-20261207-02","source_sha":"ca177a7364f77eb0977f0ebf5e22650b4ee77c87"});
const origin="https://znect-ci-bridge-public-e6-oauth-staging.znect699.workers.dev";
const req=".github/znect-cloudflare-request.json",approval=".github/cibridge-owner-auth-approval.json";
const need=(v,c)=>{if(!v)throw Error(c);};
const git=a=>execFileSync("git",a,{encoding:"utf8",timeout:15000,stdio:["ignore","pipe","pipe"]}).trim();
function guard(){
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head,"context");
 need(git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0"&&git(["diff","--name-only",head+"^",head])===req&&git(["status","--porcelain","--untracked-files=no"])==="","stale");
 const s=readFileSync(req,"utf8");need(s===readFileSync(approval,"utf8")&&s.trim()===git(["show","HEAD^:"+approval]),"approval");
 const q=JSON.parse(s);need(Object.keys(q).length===Object.keys(G).length&&Object.entries(G).every(([k,v])=>q[k]===v),"grant");
}
const report={request_id:G.request_id,source_sha:G.source_sha,checks:[],cleanup:{},failure:null};
const pass=name=>report.checks.push(name);
const code=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed";
async function call(path,method="GET",token,body,expected=200){
 need(/^\/(?:health|public\/connection\/(?:web|mcp)(?:\/(?:check|verify))?|public\/session|api\/v1\/projects|mcp)$/.test(path),"path_denied");
 const headers={Origin:origin,Accept:path==="/mcp"?"application/json, text/event-stream":"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{}),...(path==="/mcp"?{"MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":"list_projects"}:{})};
 const r=await fetch(origin+path,{method,headers,body:body?JSON.stringify(body):undefined,redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(25000)});
 if(!(Array.isArray(expected)?expected:[expected]).includes(r.status)){await r.body?.cancel();throw Error("http_"+r.status);}
 if(r.status===204||r.status===401){await r.body?.cancel();return {status:r.status};}
 const chunks=[];let n=0;for await(const c of r.body){n+=c.length;need(n<=262144,"body_limit");chunks.push(c);}
 const raw=Buffer.concat(chunks).toString("utf8");let data;
 if(r.headers.get("content-type")?.includes("text/event-stream")){for(const l of raw.split(/\r?\n/))if(l.startsWith("data:")){const x=JSON.parse(l.slice(5));if(x.id===1){data=x;break;}}}else data=JSON.parse(raw);
 need(data&&typeof data==="object","response");return {status:r.status,data};
}
const rpc={jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"list_projects",arguments:{},_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}};
function project(data){need(data?.projects?.length===1&&data.projects[0].name==="Owner auth regression"&&data.projects[0].connections?.length===1&&data.projects[0].connections[0].provider==="circleci","scope");return [data.projects[0].id,data.projects[0].connections[0].id].join(":");}
async function webRead(k){return project((await call("/api/v1/projects","GET",k)).data);}
async function mcpRead(k){const d=(await call("/mcp","POST",k,rpc)).data;need(d.id===1&&!d.error&&!d.result?.isError&&typeof d.result?.content?.[0]?.text==="string","rpc");return project(JSON.parse(d.result.content[0].text));}
async function main(){
 guard();if(process.argv[2]==="--validate-request"){console.log("OWNER_AUTH_REQUEST_VALIDATED");return;}
 need(process.argv.length===2,"args");
 const pat=process.env.CIRCLECI_ACCEPTANCE_TOKEN;need(/^[!-~]{8,512}$/.test(pat||""),"missing_token");
 const keys={web:randomBytes(32).toString("hex"),mcp:randomBytes(32).toString("hex")};const attempted=new Set();let alias=null,temporary=false,stage="health";
 try{
  const h=(await call("/health")).data;need(h.status==="ok"&&h.product_version==="2.0.0"&&h.configured_source_sha===G.source_sha&&h.legacy_backend==="not_configured","wrong_runtime");pass(stage);
  for(const mode of ["web","mcp"]){stage="unregistered_"+mode;await call("/public/connection/"+mode+"/check","POST",keys[mode],undefined,401);pass(stage);}
  const projects=[{name:"Owner auth regression",repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}];
  // Register exact existing 64-hex values, explicit encrypted permanent retention.
  for(const mode of ["web","mcp"]){stage="save_"+mode;attempted.add(mode);const r=(await call("/public/connection/"+mode,"POST",undefined,{circleToken:pat,projects,accessToken:keys[mode],retain:true},201)).data;need(r.saved===true&&r.mode===mode&&r.retention==="until_deleted","save");pass(stage);
    stage="verify_"+mode;const c=(await call("/public/connection/"+mode+"/verify","POST",keys[mode])).data;need(c.saved===true&&c.mode===mode&&c.retention==="until_deleted"&&c.projects===1,"verify");pass(stage);}
  stage="independent_web";const w=await webRead(keys.web);pass(stage);
  stage="independent_mcp";need(await mcpRead(keys.mcp)===w,"scope_mismatch");pass(stage);
  stage="wrong_modes";await call("/api/v1/projects","GET",keys.mcp,undefined,401);await call("/mcp","POST",keys.web,rpc,401);pass(stage);
  // A separate temporary session is created and revoked; saved keys must survive.
  stage="temporary_session";alias=randomBytes(32).toString("hex");temporary=true;const t=(await call("/public/session","POST",undefined,{circleToken:pat,projects,remember:false,manualWebToken:alias},201)).data;need(/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(t.webToken||"")&&/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(t.mcpToken||""),"temporary");pass(stage);
  stage="revoke_temporary";await call("/public/session","DELETE",alias,undefined,204);temporary=false;await call("/api/v1/projects","GET",t.webToken,undefined,401);await call("/mcp","POST",t.mcpToken,rpc,401);pass(stage);
  stage="saved_survive";need(await webRead(keys.web)===w&&await mcpRead(keys.mcp)===w,"scope_mismatch");pass(stage);
  stage="delete_web";await call("/public/connection/web","DELETE",keys.web,undefined,204);await call("/api/v1/projects","GET",keys.web,undefined,401);attempted.delete("web");report.cleanup.web=true;need(await mcpRead(keys.mcp)===w,"scope_mismatch");pass(stage);
  stage="delete_mcp";await call("/public/connection/mcp","DELETE",keys.mcp,undefined,204);await call("/mcp","POST",keys.mcp,rpc,401);attempted.delete("mcp");report.cleanup.mcp=true;pass(stage);
 }catch(e){report.failure={stage,code:code(e)};}
 finally{
  if(temporary){try{await call("/public/session","DELETE",alias,undefined,[204,401]);await call("/api/v1/projects","GET",alias,undefined,401);report.cleanup.temporary=true;}catch{report.cleanup.temporary=false;}}
  for(const mode of attempted){try{await call("/public/connection/"+mode,"DELETE",keys[mode],undefined,[204,401]);await call("/public/connection/"+mode+"/check","POST",keys[mode],undefined,401);report.cleanup[mode]=true;}catch{report.cleanup[mode]=false;}}
 }
 report.complete=!report.failure&&report.cleanup.web===true&&report.cleanup.mcp===true&&report.cleanup.temporary!==false;
 console.log("OWNER_AUTH_RECEIPT "+JSON.stringify(report));if(!report.complete)process.exitCode=1;
}
main().catch(e=>{console.error("OWNER_AUTH_FAILED "+code(e));process.exitCode=1;});
