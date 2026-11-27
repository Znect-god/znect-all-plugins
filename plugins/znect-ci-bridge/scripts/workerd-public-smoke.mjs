// Actual bundled public Worker, local workerd + SQLite Durable Objects.
// No production calls, real credentials or deployments.
import assert from "node:assert/strict";
import {resolve,dirname} from "node:path";
import miniflare from "miniflare";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const FixtureResponse=miniflare.Response??globalThis.Response;
const bundle=process.argv[2];assert.ok(bundle,"Specify public Worker bundle");
const origin="https://public.example";
const uuid=n=>"123e4567-e89b-42d3-a456-"+String(n).padStart(12,"0");
const projects=["alpha","beta"].map((name,i)=>({name,secret:"fixture-circle-"+name,slug:"gh/Example/"+name,project:uuid(100+i),run:uuid(200+i)}));
const unexpected=[],calls=[];
function out(status,value){return new FixtureResponse(JSON.stringify(value),{status,headers:{"content-type":"application/json"}});}
async function outboundService(request){
 const u=new URL(request.url),owner=projects.find(p=>request.headers.get("authorization")==="Bearer "+p.secret);
 if(u.origin!=="https://circleci.com"||request.method!=="GET"||!owner){unexpected.push("unexpected provider request");return out(403,{});}
 calls.push({owner:owner.name,path:u.pathname});
 if(u.pathname==="/api/v3/projects"&&u.searchParams.get("filter[slug]")===owner.slug)return out(200,{data:[{id:owner.project,attributes:{slug:owner.slug}}]});
 if(u.pathname==="/api/v3/runs"&&u.searchParams.get("filter[project_id]")===owner.project)return out(200,{data:[{id:owner.run,references:{project:{id:owner.project},event:{attributes:{vcs:{branch:"main",revision:"a".repeat(40)}}}},attributes:{phase:"ended",current_outcome:"success",created_at:"2026-11-27T12:00:00Z"}}],page:{next:null}});
 unexpected.push("unexpected scoped provider path");return out(403,{});
}
const options={modules:[{type:"ESModule",path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],bindings:{PUBLIC_SESSION_KEY:"a".repeat(64)},outboundService,cf:false,
 durableObjects:{PUBLIC_SESSION_STORE:{className:"PublicSessionStore",useSQLite:true},PUBLIC_QUOTA_STORE:{className:"PublicQuotaStore",useSQLite:true}},
 ratelimits:{PUBLIC_ADMISSION_LIMITER:{namespace_id:"1234567",simple:{limit:60,period:60}},PUBLIC_READ_LIMITER:{namespace_id:"1234568",simple:{limit:60,period:60}}}};
const mf=new Miniflare(convertV4MiniflareOptions(options));
try{
 const call=(path,{method="GET",token,payload,site=origin,marker=false}={})=>mf.dispatchFetch(origin+path,{method,headers:{origin:site,...(marker?{"x-znect-browser":"1"}:{}),...(token?{authorization:"Bearer "+token}:{}),...(payload?{"content-type":"application/json"}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
 assert.equal((await call("/health")).status,200);
 for(const path of ["/","/connect/web","/connect/mcp"]){const page=await call(path);assert.equal(page.status,200);assert.ok((await page.text()).includes('id="ai-tutor-panel"'));}
 const create=async(p)=>{const response=await call("/public/session",{method:"POST",payload:{circleToken:p.secret,projects:[{name:p.name,repository:"https://github.com/Example/"+p.name,circleProject:p.slug}]}});assert.equal(response.status,201,await response.clone().text());return response.json();};
 const [a,b]=await Promise.all(projects.map(create));
 assert.notEqual(a.webToken,b.webToken);
 for(const [keys,own,other] of [[a,projects[0],projects[1]],[b,projects[1],projects[0]]]){
  const list=await call("/api/v1/projects",{token:keys.webToken});assert.equal(list.status,200);const data=await list.json();assert.equal(data.projects.length,1);assert.equal(data.projects[0].id,"project-1");assert.equal(data.projects[0].name,own.name);assert.ok(!JSON.stringify(data).includes(other.name));
  const runs=await call("/api/v1/runs?project_id=project-1&connection_id=circleci&limit=1",{token:keys.webToken});assert.equal(runs.status,200,await runs.clone().text());assert.equal((await runs.json()).runs[0].id,own.run);
  assert.equal((await call("/api/v1/projects",{token:keys.mcpToken})).status,401);
  assert.equal((await call("/browser/mcp",{method:"POST",token:keys.mcpToken,site:"https://foreign.example",marker:true,payload:{}})).status,403);
 }
 const ns=await mf.getDurableObjectNamespace("PUBLIC_SESSION_STORE");
 const stored=await ns.get(ns.idFromName(a.webToken.split(".")[0])).fetch("https://public-session/session");
 assert.equal(stored.status,200);const ciphertext=await stored.text();assert.ok(!ciphertext.includes(a.webToken)&&!ciphertext.includes(projects[0].secret));
 assert.equal((await call("/public/session",{method:"DELETE",token:a.webToken})).status,204);
 assert.equal((await call("/api/v1/projects",{token:a.webToken})).status,401);
 assert.equal((await call("/api/v1/projects",{token:b.webToken})).status,200);
 assert.equal((await call("/setup/manage",{token:b.webToken})).status,404);
 assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({workerd:true,sqlite_durable_objects:true,isolated_sessions:2,overlapping_registry_ids:true,scoped_runs:true,encrypted_storage:true,revocation:true,foreign_origin_denied:true,private_setup_denied:true,provider_fixture_calls:calls.length,external_network:false,live_verified:false}));
}finally{await mf.dispose();}
