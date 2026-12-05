// E8: bounded external-client timing. No Worker logging, persistence, new service or raw response output.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import {pathToFileURL} from "node:url";
export const GRANT=Object.freeze({operation:"staging_route_delivery",request_id:"e8-route-delivery-20261205"});
const ORIGIN="https://znect-ci-bridge-public-e6-oauth-staging.znect699.workers.dev";
const SOURCE="b14efbe0be81ef5883b0a50a089ad774ca724e5f";
const NAME="Znect Build",KEY=/^[a-f0-9]{64}$/,SESSION=/^[a-f0-9]{64}\.[a-f0-9]{64}$/,ID=/^[a-zA-Z0-9_-]{1,128}$/;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(v,c)=>{if(!v)throw Error(c);};
const safeCode=e=>/^(?:http_[1-5][0-9]{2}|grant_denied|context_denied|missing_pat|wrong_runtime|scope_mismatch|session_invalid|no_terminal_run|identity_mismatch|response_limit|invalid_response|network_failure|budget_exhausted|invalid_timing|cleanup_failed)$/.test(e?.message||"")?e.message:"probe_failed";
const ROUTES=Object.freeze({health:"/health",session_create:"/public/session",projects:"/api/v1/projects",runs:"/api/v1/runs",session_revoke:"/public/session",session_denied:"/api/v1/projects",issued_denied:"/api/v1/projects"});
const ms=n=>Math.round(n*100)/100;
export function parseGrant(q){need(q&&typeof q==="object"&&!Array.isArray(q)&&Object.keys(q).sort().join(",")==="operation,request_id"&&Object.entries(GRANT).every(([k,v])=>q[k]===v),"grant_denied");return q;}
export function createClient(fetcher=fetch,clock=()=>performance.now()){
 const rows=[];let calls=0;
 const call=async(label,{token,method="GET",body,scope,run,expected=200}={})=>{
  // Only this controller defines labels, paths, methods, and allowed query parameters.
  let path=Object.hasOwn(ROUTES,label)?ROUTES[label]:null;
  if(label==="diagnostics"){need(UUID.test(run||""),"identity_mismatch");path="/api/v1/diagnostics/"+run;}
  need(path,"scope_mismatch");
  if(label==="runs"||label==="diagnostics"){
   need(ID.test(scope?.project_id||"")&&ID.test(scope?.connection_id||""),"scope_mismatch");
   path+="?"+new URLSearchParams({project_id:scope.project_id,connection_id:scope.connection_id,...(label==="runs"?{limit:"3"}:{mode:"observed"})});
  }
  need(method===(label==="session_create"?"POST":label==="session_revoke"?"DELETE":"GET"),"scope_mismatch");
  need(++calls<=9,"budget_exhausted");
  const t=clock();let res;
  try{res=await fetcher(ORIGIN+path,{method,headers:{Origin:ORIGIN,Accept:"application/json",...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(60000)});}catch{throw Error("network_failure");}
  const head=clock()-t;need(Number.isFinite(head)&&head>=0,"invalid_timing");
  const status=res.status;
  const accepted=Array.isArray(expected)?expected.includes(status):status===expected;
  if(!accepted||status===204||status===401){
   await res.body?.cancel().catch(()=>{});
   rows.push({route:label,status,headers_ms:ms(head),first_chunk_ms:null,body_complete_ms:null,body_bytes:null,body_read:false});
   if(!accepted)throw Error("http_"+status);return {status};
  }
  need(res.body&&res.headers.get("content-type")?.includes("application/json"),"invalid_response");
  const max=1000000,chunks=[];let n=0,first=null,end;
  const reader=res.body.getReader();
  try{while(true){const {done,value}=await reader.read();if(done){end=clock()-t;break;}if(!value.byteLength)continue;if(first===null)first=clock()-t;n+=value.byteLength;if(n>max){await reader.cancel();throw Error("response_limit");}chunks.push(value);}}
  finally{reader.releaseLock();}
  need(Number.isFinite(end)&&end>=head&&(first===null||Number.isFinite(first)&&first>=head&&end>=first),"invalid_timing");
  rows.push({route:label,status,headers_ms:ms(head),first_chunk_ms:first===null?null:ms(first),body_complete_ms:ms(end),body_bytes:n,body_read:true});
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw Error("invalid_response");}
 };
 return {call,receipt:()=>rows.map(r=>({...r}))};
}
export async function probe({pat,alias=randomBytes(32).toString("hex"),client=createClient()}){
 const {call,receipt}=client;let stage="health",possible=false,web=null,cleanup="not_needed",failure=null;
 try{
  const health=await call("health");need(health?.status==="ok"&&health.product_version==="2.0.0"&&health.configured_source_sha===SOURCE&&health.legacy_backend==="not_configured","wrong_runtime");
  need(typeof pat==="string"&&/^[!-~]{8,512}$/.test(pat)&&KEY.test(alias),"missing_pat");
  stage="session_create";possible=true;let session;
  try{session=await call(stage,{method:"POST",expected:201,body:{circleToken:pat,projects:[{name:NAME,repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}],remember:false,manualWebToken:alias}});}catch(e){if(e.message==="http_409")possible=false;throw e;}
  web=SESSION.test(session?.webToken||"")?session.webToken:null;
  need(web&&SESSION.test(session?.mcpToken||"")&&web!==session.mcpToken&&Date.parse(session.expiresAt)>Date.now(),"session_invalid");
  stage="projects";const p=await call(stage,{token:web}),project=p?.projects?.[0],conn=project?.connections?.[0];
  need(p?.projects?.length===1&&project.name===NAME&&project.connections?.length===1&&conn.provider==="circleci"&&ID.test(project.id||"")&&ID.test(conn.id||""),"scope_mismatch");
  const scope={project_id:project.id,connection_id:conn.id};
  stage="runs";const list=await call(stage,{scope,token:web});need(Array.isArray(list?.runs)&&list.runs.length<=3,"scope_mismatch");
  const r=list.runs.find(x=>UUID.test(x?.id||"")&&["failed","success","succeeded"].includes(x.status));need(r,"no_terminal_run");
  stage="diagnostics";const diag=await call(stage,{scope,run:r.id,token:web});need(diag?.run?.id===r.id,"identity_mismatch");
 }catch(e){failure={stage,code:safeCode(e)};}
 finally{
  if(possible){try{await call("session_revoke",{method:"DELETE",token:alias,expected:[204,401]});await call("session_denied",{token:alias,expected:401});if(web)await call("issued_denied",{token:web,expected:401});cleanup="confirmed";}catch{cleanup="unconfirmed";if(!failure)failure={stage:"session_revoke",code:"cleanup_failed"};}}
 }
 return {source_sha:SOURCE,measurement:"external_client_headers_first_delivered_chunk_and_body_completion",not_cpu_or_isolate_memory:true,scope:"one_scoped_existing_terminal_run",complete:failure===null&&cleanup==="confirmed",cleanup,failure,rows:receipt()};
}
export async function selfTest(){
 const pat="fixture-secret-token",alias="1".repeat(64),web="2".repeat(64)+"."+"3".repeat(64),mcp="2".repeat(64)+"."+"4".repeat(64),run="123e4567-e89b-42d3-a456-426614174000";
 function fixture(mode="ok"){
  let active=false,now=0;const calls=[];return {calls,client:createClient(async(url,o)=>{
   const u=new URL(url),p=u.pathname;calls.push({p,method:o.method});assert.equal(u.origin,ORIGIN);assert.equal(o.redirect,"error");assert.equal(o.credentials,"omit");now+=5;
   let status=200,value;
   if(p==="/health"){value={status:"ok",product_version:"2.0.0",configured_source_sha:mode==="wrong_source"?"wrong":SOURCE,legacy_backend:"not_configured"};}
   else if(p==="/public/session"&&o.method==="POST"){if(mode==="collision")return new Response(null,{status:409});const b=JSON.parse(o.body);assert.equal(b.circleToken,pat);assert.equal(b.manualWebToken,alias);assert.equal(b.remember,false);active=true;status=201;value={webToken:web,mcpToken:mcp,expiresAt:new Date(Date.now()+3600000).toISOString()};}
   else if(p==="/public/session"&&o.method==="DELETE"){assert.equal(o.headers.Authorization,"Bearer "+alias);if(mode==="cleanup")return new Response(null,{status:503});active=false;return new Response(null,{status:204});}
   else if(!active)return new Response(null,{status:401});
   else if(p==="/api/v1/projects"){assert.equal(o.headers.Authorization,"Bearer "+web);value={projects:[{id:"fixture-project",name:NAME,connections:[{id:"fixture-connection",provider:"circleci"}]}]};}
   else if(p==="/api/v1/runs"){assert.equal(u.searchParams.get("limit"),"3");value={runs:[{id:run,status:mode==="pending"?"running":"success"}]};}
   else if(p==="/api/v1/diagnostics/"+run){assert.equal(u.searchParams.get("mode"),"observed");assert.equal(u.searchParams.get("project_id"),"fixture-project");if(mode==="rate")return new Response("private",{status:429});if(mode==="oversize")return new Response("x".repeat(1000001),{headers:{"content-type":"application/json"}});value={run:{id:mode==="wrong_run"?"different":run},secret:"private-fixture-content"};}
   else throw Error("unexpected");
   const buf=Buffer.from(JSON.stringify(value));let pos=0;
   return new Response(new ReadableStream({pull(c){now+=2;if(pos===buf.length)c.close();else{const end=Math.min(pos+8,buf.length);c.enqueue(buf.subarray(pos,end));pos=end;}}},{highWaterMark:0}),{status,headers:{"content-type":"application/json"}});
  },()=>now)};
 }
 assert.deepEqual(parseGrant(GRANT),GRANT);assert.throws(()=>parseGrant({...GRANT,extra:true}));assert.throws(()=>parseGrant({...GRANT,request_id:"old"}));
 for(const [mode,complete,code,cleanup] of [["ok",true,null,"confirmed"],["wrong_source",false,"wrong_runtime","not_needed"],["collision",false,"http_409","not_needed"],["pending",false,"no_terminal_run","confirmed"],["rate",false,"http_429","confirmed"],["oversize",false,"response_limit","confirmed"],["wrong_run",false,"identity_mismatch","confirmed"],["cleanup",false,"cleanup_failed","unconfirmed"]]){
  const f=fixture(mode),r=await probe({pat,alias,client:f.client});assert.equal(r.complete,complete,mode);assert.equal(r.failure?.code??null,code,mode);assert.equal(r.cleanup,cleanup,mode);
  const raw=JSON.stringify(r);for(const s of [pat,alias,web,mcp,run,"fixture-project","fixture-connection","private-fixture-content",ORIGIN])assert(!raw.includes(s),mode);
  for(const row of r.rows){assert(row.headers_ms>=0);if(row.body_read)assert(row.body_complete_ms>=row.headers_ms&&row.first_chunk_ms>=row.headers_ms&&row.body_complete_ms>=row.first_chunk_ms);else assert.equal(row.body_complete_ms,null);}
  if(mode==="ok"){assert.equal(f.calls.length,8);assert.equal(r.rows.length,8);}
  if(mode==="collision")assert.equal(f.calls.length,2);
 }
 const f=fixture();await assert.rejects(f.client.call("__proto__"),/scope_mismatch/);await assert.rejects(f.client.call("diagnostics",{run:"../../secret"}),/identity_mismatch/);
 console.log("E8 route-delivery fixtures PASS (8 scenarios, scope/shape/timing/privacy guards)");
}
async function main(){
 if(process.argv[2]==="--self-test"){await selfTest();return;}
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1","context_denied");
 parseGrant(JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8")));
 const r=await probe({pat:process.env.CIRCLECI_ACCEPTANCE_TOKEN});console.log(JSON.stringify({e8_route_delivery:r}));if(!r.complete)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(JSON.stringify({e8_route_delivery:{complete:false,reason:safeCode(e)}}));process.exitCode=1;});
