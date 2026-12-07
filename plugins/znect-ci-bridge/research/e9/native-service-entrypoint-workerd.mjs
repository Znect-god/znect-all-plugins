// Isolated routing proof only. Exact current compiled public and Combined runtime,
// temporary adapters, synthetic credentials/provider. No deployment or old runtime.
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,copyFileSync,rmSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import miniflare from "miniflare";
const {Miniflare,convertV4MiniflareOptions}=miniflare,R=miniflare.Response??Response;
const [publicBundle,combinedBundle]=process.argv.slice(2);
assert.ok(publicBundle&&combinedBundle,"Specify exact public and combined bundles");
const dir=mkdtempSync(join(tmpdir(),"znect-native-entrypoint-"));
const origin="https://public.test",web="7".repeat(64),mcp="8".repeat(64),savedWeb="9".repeat(64),savedMcp="0".repeat(64);
const pat="fixture-native-pat",otherPat="fixture-independent-pat",secret="a".repeat(64);
const uuid=n=>"123e4567-e89b-42d3-a456-"+String(n).padStart(12,"0");
const projects=[{name:"Original",slug:"gh/Example/Original",id:uuid(1),run:uuid(11),token:pat},{name:"Independent",slug:"gh/Example/Independent",id:uuid(2),run:uuid(12),token:otherPat}];
const registry=JSON.stringify({version:1,projects:[{id:"original-project",name:"Original",repositories:[{fullName:"Example/Original"}],components:[],connections:[{id:"circleci",provider:"circleci",projectSlug:projects[0].slug}]}]});
const calls=[],unexpected=[],rows=[];
function out(x,status=200){return new R(JSON.stringify(x),{status,headers:{"content-type":"application/json"}});}
async function outboundService(request){
 const u=new URL(request.url),owner=projects.find(p=>request.headers.get("authorization")==="Bearer "+p.token);
 if(u.origin!=="https://circleci.com"||request.method!=="GET"||!owner){unexpected.push("unexpected network");return out({},403);}
 calls.push(owner.name);
 if(u.pathname==="/api/v3/orgs")return out({data:[{id:uuid(100),attributes:{name:"Example",slug:"gh/Example"}}],page:{next:null}});
 if(u.pathname==="/api/v3/projects"&&(u.searchParams.get("filter[slug]")===owner.slug||u.searchParams.get("filter[org_id]")===uuid(100)))return out({data:[{id:owner.id,attributes:{slug:owner.slug,name:owner.name}}],page:{next:null}});
 if(u.pathname==="/api/v3/runs"&&u.searchParams.get("filter[project_id]")===owner.id)return out({data:[{id:owner.run,references:{project:{id:owner.id},event:{attributes:{vcs:{branch:"main",revision:"a".repeat(40)}}}},attributes:{phase:"ended",current_outcome:"success",created_at:"2026-11-27T12:00:00Z"}}],page:{next:null}});
 unexpected.push("unexpected provider path");return out({},403);
}
const nativeSource=[
 'import {WorkerEntrypoint} from "cloudflare:workers";',
 'import combined from "./combined.js";',
 'export * from "./combined.js";',
 'export default combined;',
 'export class ZnectNativeReadV2 extends WorkerEntrypoint {',
 ' async readNativeV2(request) {',
 '  const u=new URL(request.url);',
 '  const web=/^\\/api\\/v1\\/(?:projects|runs|bridge)$/.test(u.pathname)&&request.method==="GET";',
 '  const mcp=u.pathname==="/mcp"&&!u.search&&["GET","POST","DELETE"].includes(request.method);',
 '  if(u.origin!=="https://legacy-bridge.internal")return new Response(null,{status:404});',
 '  if(u.pathname==="/health"&&!u.search&&request.method==="GET")return Response.json({service:"znect-ci-bridge",status:"ok",product_version:"2.0.0",native_protocol:"native-read-v2"});',
 '  if(!web&&!mcp)return new Response(null,{status:404});',
 '  const h=new Headers();',
 '  for(const name of ["authorization","accept","content-type","mcp-protocol-version","mcp-session-id","mcp-method","mcp-name","last-event-id"]){const v=request.headers.get(name);if(v)h.set(name,v);}',
 '  const result=await combined.fetch(new Request(request,{headers:h,redirect:"manual"}),this.env,this.ctx);',
 '  const headers=new Headers(result.headers);headers.set("x-znect-native-protocol","native-read-v2");',
 '  return new Response(result.body,{status:result.status,headers});',
 ' }',
 ' async fetch(){return new Response(null,{status:404});}',
 '}'
].join("\n");
// Only the test adapter maps the existing service slot to a unique RPC method.
// This is not a production binding change and exposes no public RPC entrypoint.
const publicSource=[
 'import app from "./public.js";',
 'export * from "./public.js";',
 'export default {async fetch(request,env,ctx){',
 ' const binding=env.NATIVE_BRIDGE;',
 ' const legacy={async fetch(req){',
 '  try{const r=await binding.readNativeV2(req);',
 '   if(new URL(req.url).pathname==="/health"){if(!r.ok)return new Response(null,{status:503});const v=await r.json();return v.product_version==="2.0.0"&&v.native_protocol==="native-read-v2"?Response.json(v):new Response(null,{status:503});}',
 '   if(r.headers.get("x-znect-native-protocol")!=="native-read-v2"){await r.body?.cancel();return new Response(null,{status:503});}',
 '   return r;',
 '  }catch{return new Response(null,{status:503});}',
 ' }};',
 ' return app.fetch(request,{...env,LEGACY_BRIDGE:legacy},ctx);',
 '}};'
].join("\n");
const oldSource='export default {async fetch(request){return fetch("https://old-runtime-trap.invalid/",{method:"POST"});}};';
const rate=namespace_id=>({namespace_id,simple:{limit:60,period:60}});
const base={modulesRoot:dir,compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat","enable_request_signal"],outboundService,cf:false};
const modules=(...names)=>names.map(name=>({type:"ESModule",path:join(dir,name)}));
function start(target,named){
 const native=target==="native";
 return new Miniflare(convertV4MiniflareOptions({workers:[
 {...base,name:"public",modules:modules("public-wrapper.js","public.js"),serviceBindings:{NATIVE_BRIDGE:named?{name:"original",entrypoint:"ZnectNativeReadV2"}:"original"},bindings:{PUBLIC_SESSION_KEY:secret,ZNECT_PUBLIC_SOURCE_SHA:"b".repeat(40)},durableObjects:{PUBLIC_SESSION_STORE:{className:"PublicSessionStore",useSQLite:true},PUBLIC_QUOTA_STORE:{className:"PublicQuotaStore",useSQLite:true}},ratelimits:{PUBLIC_ADMISSION_LIMITER:rate("1234511"),PUBLIC_READ_LIMITER:rate("1234512")}},
 {...base,name:"original",modules:native?modules("native-wrapper.js","combined.js"):modules("old-trap.js"),bindings:native?{CIRCLECI_TOKEN:pat,WEB_ACCESS_TOKEN:web,MCP_ACCESS_TOKEN:mcp,ZNECT_PROJECT_REGISTRY:registry}:{},...(native?{ratelimits:{MCP_RATE_LIMITER:rate("1234513")}}:{})}
 ]}));
}
function rpc(name,args={}){return {jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}};}
const call=(mf,path,token,method="GET",payload)=>mf.dispatchFetch(origin+path,{method,headers:{...(path==="/mcp"?{}:{origin}),...(token?{authorization:"Bearer "+token}:{}),...(payload?{"content-type":"application/json"}:{}),...(path==="/mcp"?{accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":payload.params.name}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
async function json(r,status=200){
 assert.equal(r.status,status);
 if(status!==200){await r.body?.cancel();return null;}
 const raw=await r.text();assert.ok(!raw.includes(pat)&&!raw.includes(otherPat)&&!raw.includes(web)&&!raw.includes(mcp));
 let x;if(r.headers.get("content-type")?.includes("text/event-stream"))x=raw.split(/\r?\n/).filter(l=>l.startsWith("data:")).map(l=>JSON.parse(l.slice(5))).find(v=>v.id===1);else x=JSON.parse(raw);
 if(x.jsonrpc){assert.equal(x.id,1);assert.ok(!x.error&&!x.result?.isError);return JSON.parse(x.result.content[0].text);}return x;
}
const list=async(mf,mode,token,status=200)=>json(mode==="web"?await call(mf,"/api/v1/projects",token):await call(mf,"/mcp",token,"POST",rpc("list_projects")),status);
const scope=(x,name)=>assert.deepEqual(x.projects.map(p=>p.name),[name]);
const check=async(name,fn)=>{await fn();rows.push(name);};
try{
 copyFileSync(resolve(publicBundle),join(dir,"public.js"));copyFileSync(resolve(combinedBundle),join(dir,"combined.js"));
 writeFileSync(join(dir,"native-wrapper.js"),nativeSource);writeFileSync(join(dir,"public-wrapper.js"),publicSource);writeFileSync(join(dir,"old-trap.js"),oldSource);
 let mf=start("native",true);
 try{
  await check("named_native_health",async()=>assert.equal((await json(await call(mf,"/health"))).legacy_backend,"available"));
  await check("static_web_and_mcp_without_provider_input",async()=>{scope(await list(mf,"web",web),"Original");scope(await list(mf,"mcp",mcp),"Original");const v=await json(await call(mf,"/mcp",mcp,"POST",rpc("get_bridge_info")));assert.equal(v.product_version,"2.0.0");assert.equal(v.client_authentication,"verified_for_this_request");});
  await check("wrong_mode_and_anonymous_denied",async()=>{await list(mf,"web",mcp,401);await list(mf,"mcp",web,401);await list(mf,"web",undefined,401);});
  await check("actual_scoped_native_run",async()=>{const n=calls.length;const x=await json(await call(mf,"/api/v1/runs?project_id=original-project&connection_id=circleci&limit=1",web));assert.equal(x.runs[0].id,projects[0].run);assert.ok(calls.length>n&&calls.slice(n).every(v=>v==="Original"));});
  await check("private_routes_not_delegated",async()=>{const n=calls.length;await json(await call(mf,"/api/v1/setup",web),401);await json(await call(mf,"/public/connection/web/check",web,"POST"),401);assert.equal(calls.length,n);});
  await check("saved_and_direct_modes_coexist_with_native_static_keys",async()=>{
   const p=projects[1],config={circleToken:p.token,projects:[{name:p.name,repository:"https://github.com/Example/Independent",circleProject:p.slug}]};
   for(const [mode,key] of [["web",savedWeb],["mcp",savedMcp]]){await json(await call(mf,"/public/connection/"+mode,undefined,"POST",{...config,accessToken:key,retain:true}),201);scope(await list(mf,mode,key),"Independent");}
   scope(await list(mf,"web","circleci-web:"+p.token),"Independent");scope(await list(mf,"mcp","circleci-mcp:"+p.token),"Independent");
   scope(await list(mf,"web",web),"Original");scope(await list(mf,"mcp",mcp),"Original");
   await json(await call(mf,"/public/connection/web",savedWeb,"DELETE"),204);await list(mf,"web",savedWeb,401);scope(await list(mf,"mcp",savedMcp),"Independent");await json(await call(mf,"/public/connection/mcp",savedMcp,"DELETE"),204);
  });
 }finally{await mf.dispose();}
 for(const target of ["native","old"]){
  mf=start(target,false);try{
   await check(target+"_default_misbinding_fails_closed",async()=>{
    const n=calls.length;assert.equal((await json(await call(mf,"/health"))).legacy_backend,"unavailable");
    await list(mf,"web",web,503);await list(mf,"mcp",mcp,503);assert.equal(calls.length,n);
   });
  }finally{await mf.dispose();}
 }
 assert.deepEqual(unexpected,[]);
 assert.equal(rows.length,8);
 console.log(JSON.stringify({native_service_entrypoint:{checks:rows,passed:rows.length,total:8,actual_combined_bundle:true,actual_public_bundle:true,synthetic_provider:true,external_network:false,old_runtime_executed:false,old_trap_calls:0,shipping_changes:false,hosted_verified:false}}));
}finally{rmSync(dir,{recursive:true,force:true});}
