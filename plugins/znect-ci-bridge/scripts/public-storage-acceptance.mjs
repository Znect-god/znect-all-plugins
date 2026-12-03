// Narrow cross-version storage acceptance. Never read or modify existing user records.
import {randomBytes} from "node:crypto";
const origin="https://znect-ci-bridge-public-candidate.znect699.workers.dev",worker="znect-ci-bridge-public-candidate";
const hex=/^[a-f0-9]{64}$/,pair=/^[a-f0-9]{64}\.[a-f0-9]{64}$/,sha=/^[a-f0-9]{40}$/,uuid=/^[a-f0-9-]{36}$/i;
const need=(x,code)=>{if(!x)throw Error(code);};
const fresh=()=>randomBytes(32).toString("hex");
export function createStorageAcceptance(q,pat,fetcher=fetch){
 need(sha.test(q.source_sha)&&sha.test(q.baseline_source)&&uuid.test(q.uploaded_version)&&typeof pat==="string"&&/^[!-~]{8,512}$/.test(pat),"invalid_storage_probe");
 const alias=fresh(),oldWeb=fresh(),oldMcp=fresh(),newWeb=fresh(),name="Cibridge storage acceptance "+fresh().slice(0,12);
 const config={circleToken:pat,projects:[{name,repository:"https://github.com/Znect-god/znect-build",circleProject:"gh/Znect-god/znect-build"}]};
 const owned=[],checks={};let temp=null,phase="initial";
 async function call(path,{version,token,method="GET",body,status=200,mcp=false}={}){
  need(path.startsWith("/")&&!path.startsWith("//")&&new URL(path,origin).origin===origin,"invalid_path");
  const headers={Accept:"application/json, text/event-stream",...(mcp?{}:{Origin:origin}),...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{}),...(version?{"Cloudflare-Workers-Version-Overrides":worker+'="'+version+'"'}:{}),...(mcp?{"MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":"list_projects"}:{})};
  let r;try{r=await fetcher(origin+path,{method,headers,...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(30000)});}catch{throw Error("network_failure");}
  if(![status].flat().includes(r.status)){await r.body?.cancel().catch(()=>{});throw Error("http_"+r.status);}
  if([204,401,409].includes(r.status)){await r.body?.cancel().catch(()=>{});return {http:r.status};}
  need(r.body,"response_missing");const chunks=[];let n=0;
  for await(const b of r.body){n+=b.length;need(n<=500000,"response_limit");chunks.push(b);}
  const raw=Buffer.concat(chunks).toString("utf8");
  try{
   if(r.headers.get("content-type")?.includes("text/event-stream")){for(const l of raw.split(/\r?\n/))if(l.startsWith("data:")){const d=JSON.parse(l.slice(5));if(d.id===1)return d;}throw Error("invalid_rpc");}
   return JSON.parse(raw);
  }catch{throw Error("invalid_response");}
 }
 async function health(version){
  const h=await call("/health",{version});
  need(h?.service==="znect-ci-bridge-public"&&h.status==="ok"&&h.mode==="isolated-sessions"&&h.legacy_backend==="available"&&h.configured_source_sha===(version?q.source_sha:q.baseline_source)&&h.product_version===(version?"2.0.0":"1.0.0"),"runtime_identity_mismatch");
 }
 async function create(path,token,body,version){
  const item={path,token,possible:true};owned.push(item);
  const r=await call(path,{version,method:"POST",body,status:[201,409]});
  if(r.http===409){item.possible=false;throw Error("test_key_collision");}
  return r;
 }
 async function saved(mode,token,version){
  const r=await create("/public/connection/"+mode,token,{...config,accessToken:token,retain:true},version);
  need(r?.saved===true&&r.mode===mode&&r.retention==="until_deleted","save_not_confirmed");
 }
 const rpcBody={jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"list_projects",arguments:{},_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}};
 async function projects(mode,token,version,status=200){
  const r=mode==="web"?await call("/api/v1/projects",{token,version,status}):await call("/mcp",{token,version,status,mcp:true,method:"POST",body:rpcBody});
  if(status===401)return;
  let d=r;if(mode==="mcp"){need(r?.id===1&&!r.error&&!r.result?.isError&&r.result?.content?.[0]?.type==="text","invalid_mcp");try{d=JSON.parse(r.result.content[0].text);}catch{throw Error("invalid_mcp");}}
  need(d?.projects?.length===1&&d.projects[0].name===name&&d.projects[0].id==="project-1"&&d.projects[0].connections?.length===1&&d.projects[0].connections[0].provider==="circleci","scope_mismatch");
 }
 async function verifySaved(mode,token,version){
  const r=await call("/public/connection/"+mode+"/verify",{version,token,method:"POST"});
  need(r?.saved===true&&r.mode===mode&&r.retention==="until_deleted"&&r.projects===1,"saved_record_mismatch");
  await projects(mode,token,version);
 }
 async function continuity(version){
  await verifySaved("web",oldWeb,version);await verifySaved("mcp",oldMcp,version);
  await projects("web",temp.webToken,version);await projects("mcp",temp.mcpToken,version);
  await projects("web",oldMcp,version,401);await projects("mcp",oldWeb,version,401);
 }
 return {
  async before(){
   need(phase==="initial","invalid_phase");await health();
   temp=await create("/public/session",alias,{...config,remember:false,manualWebToken:alias});
   need(pair.test(temp?.webToken||"")&&pair.test(temp?.mcpToken||"")&&temp.webToken!==temp.mcpToken&&Date.parse(temp.expiresAt)>Date.now(),"session_not_confirmed");
   await saved("web",oldWeb);await saved("mcp",oldMcp);await continuity();checks.old_records_created=true;phase="baseline";
  },
  async preview(){
   need(phase==="baseline","invalid_phase");const version=q.uploaded_version;await health(version);
   await continuity(version);checks.old_records_read_by_2_0=true;
   await saved("web",newWeb,version);await verifySaved("web",newWeb,version);checks.new_record_created_by_2_0=true;phase="preview";
   return {source_sha:q.source_sha,live_complete:true,checks:{...checks}};
  },
  async after(){
   await health();need(phase==="preview","preview_not_completed");
   await continuity();await verifySaved("web",newWeb);checks.new_record_read_by_1_0=true;checks.old_records_read_after_rollback=true;phase="restored";
  },
  async cleanup(){
   if(!owned.some(x=>x.possible))return {confirmed:true,removed:0,unconfirmed:0,checks:{...checks}};
   // A cleanup failure never justifies sending keys to an unknown runtime.
   try{await health();}catch{return {confirmed:false,removed:0,unconfirmed:owned.filter(x=>x.possible).length,checks:{...checks}};}
   let removed=0,unconfirmed=0;
   for(const item of [...owned].reverse()){
    if(!item.possible)continue;
    try{
     await call(item.path,{token:item.token,method:"DELETE",status:[204,401]});
     if(item.path==="/public/session"){
      await call("/api/v1/projects",{token:item.token,status:401});
      if(pair.test(temp?.webToken||""))await call("/api/v1/projects",{token:temp.webToken,status:401});
      if(pair.test(temp?.mcpToken||""))await call("/mcp",{token:temp.mcpToken,method:"POST",body:rpcBody,mcp:true,status:401});
     }else await call(item.path+"/check",{token:item.token,method:"POST",status:401});
     removed++;item.possible=false;
    }catch{unconfirmed++;}
   }
   return {confirmed:unconfirmed===0,removed,unconfirmed,checks:{...checks}};
  }
 };
}
