// Credential-free exact 1.0 bundles, real local service binding and synthetic 5.65 MB log.
import assert from "node:assert/strict";
import {resolve,dirname} from "node:path";
import miniflare from "miniflare";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const R=miniflare.Response??Response;
const [publicBundle,combinedBundle]=process.argv.slice(2);
assert.ok(publicBundle&&combinedBundle);
const uuid=n=>"123e4567-e89b-42d3-a456-"+String(n).padStart(12,"0");
const oldWeb="7".repeat(64),oldMcp="8".repeat(64),savedWeb="9".repeat(64);
const projects=[{name:"Original",slug:"gh/Example/Original",id:uuid(1),job:uuid(11),workflow:uuid(21),token:"fixture-original-pat"},{name:"Independent",slug:"gh/Example/Independent",id:uuid(2),job:uuid(12),workflow:uuid(22),token:"fixture-independent-pat"}];
const registry=JSON.stringify({version:1,projects:[{id:"original-project",name:"Original",repositories:[{fullName:"Example/Original"}],components:[],connections:[{id:"circleci",provider:"circleci",projectSlug:projects[0].slug}]}]});
const filler="\x1b[34m compiling synthetic source object at 42 percent \x1b[0m\n";
const n=Math.floor(5650000/Buffer.byteLength(filler));
const rawFor=p=>filler.repeat(n)+"warning: "+p.token+"\nwarning: synthetic repeated\nwarning: synthetic repeated\ncontext deadline exceeded\n";
const unexpected=[],logReads=[];
function out(data,status=200){return new R(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});}
async function outboundService(request){
 const u=new URL(request.url),owner=projects.find(p=>request.headers.get("authorization")==="Bearer "+p.token);
 if(u.origin!=="https://circleci.com"||request.method!=="GET"||!owner){unexpected.push("unexpected network");return out({},403);}
 if(u.pathname==="/api/v3/orgs")return out({data:[{id:uuid(100),attributes:{name:"Example",slug:"gh/Example"}}],page:{next:null}});
 if(u.pathname==="/api/v3/projects"&&(u.searchParams.get("filter[slug]")===owner.slug||u.searchParams.get("filter[org_id]")===uuid(100)))return out({data:[{id:owner.id,attributes:{slug:owner.slug,name:owner.name}}],page:{next:null}});
 if(u.pathname==="/api/v3/runs"&&u.searchParams.get("filter[project_id]")===owner.id)return out({data:[{id:uuid(owner.name==="Original"?101:102),references:{project:{id:owner.id},event:{attributes:{vcs:{branch:"main",revision:"a".repeat(40)}}}},attributes:{phase:"ended",current_outcome:"success",created_at:"2026-11-29T12:00:00Z"}}],page:{next:null}});
 const detail=projects.find(p=>u.pathname==="/api/v3/jobs/"+p.job);
 if(detail)return out({data:{id:detail.job,references:{project:{id:detail.id},workflow:{id:detail.workflow}},attributes:{name:"build",outcome:"failed"}}});
 if(u.pathname==="/api/v3/jobs/"+owner.job+"/stdout"&&u.searchParams.get("filter[step_num]")==="104"&&u.searchParams.get("filter[execution]")==="0"){
  logReads.push(owner.name);return new R(rawFor(owner),{headers:{"content-type":"text/plain; charset=utf-8"}});
 }
 unexpected.push("unexpected scoped provider path");return out({},403);
}
const common=bundle=>({modules:[{type:"ESModule",path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],outboundService,cf:false});
const rate=namespace_id=>({namespace_id,simple:{limit:60,period:60}});
const config={workers:[
 {...common(publicBundle),name:"candidate",serviceBindings:{LEGACY_BRIDGE:"original"},bindings:{PUBLIC_SESSION_KEY:"a".repeat(64),ZNECT_PUBLIC_SOURCE_SHA:"b".repeat(40)},durableObjects:{PUBLIC_SESSION_STORE:{className:"PublicSessionStore",useSQLite:true},PUBLIC_QUOTA_STORE:{className:"PublicQuotaStore",useSQLite:true}},ratelimits:{PUBLIC_ADMISSION_LIMITER:rate("1234501"),PUBLIC_READ_LIMITER:rate("1234502")}},
 {...common(combinedBundle),name:"original",bindings:{CIRCLECI_TOKEN:projects[0].token,WEB_ACCESS_TOKEN:oldWeb,MCP_ACCESS_TOKEN:oldMcp,ZNECT_PROJECT_REGISTRY:registry},ratelimits:{MCP_RATE_LIMITER:rate("1234503")}}
]};
const mf=new Miniflare(convertV4MiniflareOptions(config));
const origin="https://candidate.test";
const req=(path,token,method="GET",payload)=>mf.dispatchFetch(origin+path,{method,headers:{origin,...(token?{authorization:"Bearer "+token}:{}),...(payload?{"content-type":"application/json"}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
async function checked(response){assert.equal(response.status,200);return response.json();}
async function scoped(token,p){
 const catalog=await checked(await req("/api/v1/projects",token));
 assert.equal(catalog.projects.length,1);const pr=catalog.projects[0];assert.equal(pr.name,p.name);
 const connection=pr.connections.find(x=>x.provider==="circleci");assert.ok(connection);
 return "/api/v1/jobs/"+p.job+"/logs?"+new URLSearchParams({project_id:pr.id,connection_id:connection.id,step_num:"104",execution:"0",stream:"stdout",max_chars:"40000"});
}
async function inspect(token,p){
 const path=await scoped(token,p);
 const old=await checked(await req(path,token));
 assert.equal(old.truncated,true);assert.ok(old.output.length<=40000);assert.ok(!old.output.includes("context deadline exceeded"));
 const before=performance.now(),scan=await checked(await req(path+"&view=scan",token));
 assert.equal(scan.log_view_version,1);assert.equal(scan.source_truncated,false);assert.equal(scan.coverage,"provider_response_eof");
 assert.equal(scan.provider_full_log_verified,false);assert.equal(scan.observed_lines,n+4);
 assert.equal(scan.diagnostic_matches.timeout.count,1);assert.equal(scan.diagnostic_matches.timeout.last_line,n+4);
 assert.equal(scan.diagnostic_matches.warning.count,3);
 assert.equal(scan.warning_groups[0].count,2);
 assert.ok(!JSON.stringify(scan).includes(p.token));
 assert.ok(scan.network_budget.buffered_bytes>=Buffer.byteLength(rawFor(p)));
 assert.ok(scan.network_budget.buffered_bytes<=8*1024*1024);
 const tail=await checked(await req(path+"&view=tail&snapshot="+scan.snapshot,token));assert.ok(tail.output.includes("context deadline exceeded"));
 const range=await checked(await req(path+"&view=range&start_line="+(n+1)+"&snapshot="+scan.snapshot,token));assert.ok(range.output.includes("context deadline exceeded"));
 assert.ok(!range.output.includes(p.token));
 assert.equal((await req(path+"&view=range&offset=1&snapshot="+"0".repeat(64),token)).status,409);
 console.log(JSON.stringify({fixture:p.name,provider_bytes:Buffer.byteLength(rawFor(p)),summary_bytes:Buffer.byteLength(JSON.stringify(scan)),observed_lines:scan.observed_lines,timeout_last_line:scan.diagnostic_matches.timeout.last_line,redaction:true,coverage:scan.coverage,elapsed_ms:Math.round(performance.now()-before)}));
 return path;
}
try{
 assert.equal((await checked(await req("/health"))).product_version,"1.0.0");
 const originalPath=await inspect(oldWeb,projects[0]);
 assert.equal((await req(originalPath+"&view=scan",oldMcp)).status,401);
 const payload={circleToken:projects[1].token,projects:[{name:"Independent",repository:"https://github.com/Example/Independent",circleProject:projects[1].slug}],accessToken:savedWeb,retain:true};
 const saved=await req("/public/connection/web",undefined,"POST",payload);assert.equal(saved.status,201,await saved.clone().text());
 const independentPath=await inspect(savedWeb,projects[1]);
 const before=logReads.length;
 const foreign=await req(independentPath.replace(projects[1].job,projects[0].job)+"&view=scan",savedWeb);
 assert.notEqual(foreign.status,200);await foreign.body?.cancel();
 assert.equal(logReads.length,before);
 assert.deepEqual(unexpected,[]);
 console.log(JSON.stringify({large_log_local_acceptance:true,actual_bundled_workers:2,legacy_service_binding:true,independent_saved_session:true,wrong_mode_denied:true,cross_project_denied:true,private_log_used:false,external_network:false,provider_live_verified:false}));
}finally{await mf.dispose();}
