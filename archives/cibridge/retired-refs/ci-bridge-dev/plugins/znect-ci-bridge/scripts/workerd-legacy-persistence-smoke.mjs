// Real local Worker-to-Worker service binding and persisted SQLite acceptance.
// Neither production credentials nor external network are used.
import assert from "node:assert/strict";
import {resolve,dirname,join} from "node:path";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import miniflare from "miniflare";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const R=miniflare.Response??Response;
const [publicBundle,combinedBundle]=process.argv.slice(2);
assert.ok(publicBundle&&combinedBundle,"Specify public and combined Worker bundles");
const directory=mkdtempSync(join(tmpdir(),"znect-auth-"));
const origin="https://candidate.test",oldWeb="7".repeat(64),oldMcp="8".repeat(64),savedWeb="9".repeat(64),savedMcp="0".repeat(64);
const pat="fixture-candidate-pat",oldPat="fixture-original-pat";
const uuid=n=>"123e4567-e89b-42d3-a456-"+String(n).padStart(12,"0");
const projects=[{name:"Original",slug:"gh/Example/Original",id:uuid(1),run:uuid(11),token:oldPat},{name:"Independent",slug:"gh/Example/Independent",id:uuid(2),run:uuid(12),token:pat}];
const registry=JSON.stringify({version:1,projects:[{id:"original-project",name:"Original",repositories:[{fullName:"Example/Original"}],components:[],connections:[{id:"circleci",provider:"circleci",projectSlug:projects[0].slug}]}]});
const unexpected=[],providerCalls=[];
function out(data,status=200){return new R(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});}
async function outboundService(request){
 const u=new URL(request.url),owner=projects.find(p=>request.headers.get("authorization")==="Bearer "+p.token);
 if(u.origin!=="https://circleci.com"||request.method!=="GET"||!owner){unexpected.push("unexpected network");return out({},403);}
 providerCalls.push(owner.name);
 if(u.pathname==="/api/v3/orgs")return out({data:[{id:uuid(100),attributes:{name:"Example",slug:"gh/Example"}}],page:{next:null}});
 if(u.pathname==="/api/v3/projects"&&(u.searchParams.get("filter[slug]")===owner.slug||u.searchParams.get("filter[org_id]")===uuid(100)))return out({data:[{id:owner.id,attributes:{slug:owner.slug,name:owner.name}}],page:{next:null}});
 if(u.pathname==="/api/v3/runs"&&u.searchParams.get("filter[project_id]")===owner.id)return out({data:[{id:owner.run,references:{project:{id:owner.id},event:{attributes:{vcs:{branch:"main",revision:"a".repeat(40)}}}},attributes:{phase:"ended",current_outcome:"success",created_at:"2026-11-29T12:00:00Z"}}],page:{next:null}});
 unexpected.push("unexpected provider path");return out({},403);
}
const common=bundle=>({modules:[{type:"ESModule",path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],outboundService,cf:false});
const rate=namespace_id=>({namespace_id,simple:{limit:60,period:60}});
const config={workers:[
 {...common(publicBundle),name:"candidate",serviceBindings:{LEGACY_BRIDGE:"original"},bindings:{PUBLIC_SESSION_KEY:"a".repeat(64),ZNECT_PUBLIC_SOURCE_SHA:"b".repeat(40)},durableObjects:{PUBLIC_SESSION_STORE:{className:"PublicSessionStore",useSQLite:true},PUBLIC_QUOTA_STORE:{className:"PublicQuotaStore",useSQLite:true}},ratelimits:{PUBLIC_ADMISSION_LIMITER:rate("1234501"),PUBLIC_READ_LIMITER:rate("1234502")}},
 {...common(combinedBundle),name:"original",bindings:{CIRCLECI_TOKEN:oldPat,WEB_ACCESS_TOKEN:oldWeb,MCP_ACCESS_TOKEN:oldMcp,ZNECT_PROJECT_REGISTRY:registry},ratelimits:{MCP_RATE_LIMITER:rate("1234503")}}
]};
let mf;
// Miniflare v5 uses a single explicit resource persistence root, not v4 per-resource options.
const start=()=>new Miniflare({...convertV4MiniflareOptions(config),resourcePersistencePath:directory});
const req=(path,token,method="GET",payload,extra={})=>mf.dispatchFetch(origin+path,{method,headers:{...(path==="/mcp"?{}:{origin}), ...(token?{authorization:"Bearer "+token}:{}),...(payload?{"content-type":"application/json"}:{}),...extra},...(payload?{body:JSON.stringify(payload)}:{})});
async function web(token,name){const r=await req("/api/v1/projects",token);assert.equal(r.status,200,await r.clone().text());assert.deepEqual((await r.json()).projects.map(p=>p.name),[name]);}
async function rpc(token,name,mode="external",expected=200,args={}){
 const tool=Object.keys(args).length?"list_recent_runs":"list_projects",path=mode==="browser"?"/browser/mcp":"/mcp";
 const r=await req(path,token,"POST",{jsonrpc:"2.0",id:1,method:"tools/call",params:{name:tool,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}},{...(mode==="browser"?{"x-znect-browser":"1"}:{}),accept:"application/json, text/event-stream","MCP-Protocol-Version":"2026-07-28","Mcp-Method":"tools/call","Mcp-Name":tool});
 assert.equal(r.status,expected,await r.clone().text());if(expected!==200){await r.body?.cancel();return;}
 const raw=await r.text();let data;if((r.headers.get("content-type")||"").includes("text/event-stream")){for(const block of raw.split(/\r?\n\r?\n/)){const value=block.split(/\r?\n/).filter(x=>x.startsWith("data:")).map(x=>x.slice(5).trimStart()).join("\n");if(value){const item=JSON.parse(value);if(item.id===1){data=item;break;}}}}else data=JSON.parse(raw);
 assert.ok(data&&!data.error&&!data.result?.isError,JSON.stringify(data));const value=JSON.parse(data.result.content[0].text);
 if(tool==="list_projects")assert.deepEqual(value.projects.map(p=>p.name),[name]);else assert.equal(value.runs[0].id,name);
}
async function verify(mode,token){const r=await req("/public/connection/"+mode+"/verify",token,"POST");assert.equal(r.status,200);assert.deepEqual(await r.json(),{mode,saved:true,retention:"until_deleted",projects:1});}
async function denied(path,token,method="GET"){const r=await req(path,token,method);assert.equal(r.status,401);await r.body?.cancel();}
try{
 mf=start();
 const health=await req("/health");assert.equal(health.status,200);assert.equal((await health.json()).legacy_backend,"available");
 await web(oldWeb,"Original");await rpc(oldMcp,"Original");await rpc(oldMcp,"Original","browser");
 await denied("/api/v1/projects",oldMcp);await rpc(oldWeb,"","external",401);
 await denied("/api/v1/projects","6".repeat(64));await denied("/api/v1/setup",oldWeb);
 await denied("/public/connection/web/check",oldWeb,"POST");
 const before=providerCalls.length;
 const legacyRuns=await req("/api/v1/runs?project_id=original-project&connection_id=circleci&limit=1",oldWeb);
 assert.equal(legacyRuns.status,200,await legacyRuns.clone().text());assert.equal((await legacyRuns.json()).runs[0].id,projects[0].run);
 assert.ok(providerCalls.slice(before).every(p=>p==="Original"));
 const payload={circleToken:pat,projects:[{name:"Independent",repository:"https://github.com/Example/Independent",circleProject:projects[1].slug}]};
 const temporary=await req("/public/session",undefined,"POST",payload);assert.equal(temporary.status,201,await temporary.clone().text());const session=await temporary.json();
 for(const [mode,accessToken] of [["web",savedWeb],["mcp",savedMcp]]){
  const r=await req("/public/connection/"+mode,undefined,"POST",{...payload,accessToken,retain:true});assert.equal(r.status,201,await r.clone().text());await verify(mode,accessToken);
 }
 await web(savedWeb,"Independent");await rpc(savedMcp,"Independent","browser");
 await mf.dispose();mf=undefined;
 // New runtime instance, same SQLite database. No browser/session memory retained.
 mf=start();
 await verify("web",savedWeb);await verify("mcp",savedMcp);
 await web(savedWeb,"Independent");await rpc(savedMcp,"Independent");await rpc(savedMcp,"Independent","browser");
 await web(session.webToken,"Independent");await rpc(session.mcpToken,"Independent");
 await web(oldWeb,"Original");await rpc(oldMcp,"Original");
 await denied("/api/v1/projects",savedMcp);await rpc(savedWeb,"","external",401);
 const wrong=await req("/api/v1/runs?project_id=original-project&connection_id=circleci&limit=1",savedWeb);assert.notEqual(wrong.status,200);await wrong.body?.cancel();
 const revoke=await req("/public/session",session.webToken,"DELETE");assert.equal(revoke.status,204);
 await denied("/api/v1/projects",session.webToken);
 await web(savedWeb,"Independent");await rpc(savedMcp,"Independent");
 for(const [mode,token] of [["web",savedWeb],["mcp",savedMcp]]){
  const r=await req("/public/connection/"+mode,token,"DELETE");assert.equal(r.status,204);await denied("/public/connection/"+mode+"/check",token,"POST");
 }
 await denied("/api/v1/projects",savedWeb);await rpc(savedMcp,"","external",401);
 await web(oldWeb,"Original");await rpc(oldMcp,"Original");
 assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({actual_bundled_workers:2,local_service_binding:true,legacy_web:true,legacy_mcp_external:true,legacy_mcp_browser:true,legacy_run_read:true,persistent_sqlite_restart:true,temporary_session_restart:true,saved_web_restart:true,saved_mcp_restart:true,independent_revocation:true,wrong_mode_denied:true,cross_project_denied:true,original_unchanged:true,external_network:false,provider_live_verified:false}));
}finally{try{if(mf)await mf.dispose();}finally{rmSync(directory,{recursive:true,force:true});}}
