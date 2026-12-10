// Read-only exact current owner sealed relay observation. No policy, deployment, provider dispatch or data publication.
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
import {cloud,client} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {derive} from "../../plugins/znect-ci-bridge/scripts/native-owner-policy-preflight.mjs";
import {collectSealedReport,parseSealedGrant} from "../../plugins/znect-ci-bridge/scripts/sealed-relay.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",path=".github/znect-cloudflare-request.json",version="544b63a4-3260-4db4-b696-5cbe24b90cd6",deployment="165a3d5b-f98b-418a-94dd-d5c19a167756",source="ab09f0be0ec7aee9207d10834f22314aff5d2094",worker="znect-ci-bridge",origin="https://znect-ci-bridge.znect699.workers.dev";
const marker="native-owner-sealed-observe-20261210-02",grantName="ZNECT_RELAY_SEALED_GRANT",requestId="sealed-owner-read-20261210-01";
const sha=x=>createHash("sha256").update(x).digest("hex"),need=(x,c)=>{if(!x)throw Error(c);};
const git=args=>execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",GIT_TERMINAL_PROMPT:"0"}}).trim();
const safe=e=>/^(?:sealed_[a-z0-9_]{1,70}|bridge_http_[0-9]{3}|mcp_error|http_[0-9]{3})$/.test(e?.message??"")?e.message:"observation_failed";
function guard(){
 const q=JSON.parse(readFileSync(path,"utf8")),head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(q.operation==="native_owner_sealed_observe"&&q.request_id===marker&&Object.keys(q).length===2&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_ACTOR==="Znect-god"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1200&&git(["diff","--name-only","HEAD^","HEAD"])===path&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"sealed_observation_context");
}
async function request(url,headers,body,cap=2000000){
 const r=await fetch(url,{method:body?"POST":"GET",headers:{...headers,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
 if(!r.ok){await r.body?.cancel();throw Error("http_"+r.status);}
 let n=0;const chunks=[];for await(const x of r.body){n+=x.length;need(n<=cap,"sealed_observation_limit");chunks.push(x);}return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function main(){
 guard();const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},get=cloud(credentials);
 const active=async()=>{const d=(await get("/deployments?per_page=1")).deployments?.[0];need(d?.id===deployment&&d.versions?.length===1&&d.versions[0].version_id===version&&d.versions[0].percentage===100,"sealed_active_changed");};
 await active();const headers={Authorization:"Bearer "+credentials.token,Accept:"application/json"},base="https://api.cloudflare.com/client/v4/accounts/"+credentials.account;
 const v=await request(base+"/workers/workers/"+worker+"/versions/"+version,headers);
 need(v.success===true&&v.result.id===version&&v.result.annotations?.["workers/tag"]===source,"sealed_version_identity");
 const bs=v.result.bindings??v.result.resources?.bindings,list=Array.isArray(bs)?bs:Object.entries(bs??{}).map(([name,b])=>({...b,name})),binding=list.filter(b=>b.name===grantName);
 need(binding.length===1&&binding[0].type==="plain_text","sealed_grant_missing");const g=parseSealedGrant(binding[0].text);
 need(g.request_id===requestId&&g.recipient_sha256==="cb689e65bfd1ac842b7b3fa0abad4322110c04e307213f3bcfdbe8a8229677d7","sealed_grant_identity");
 const now=Date.now(),from=Math.max(Date.parse("2026-12-10T07:33:44Z"),now-600000),filter=(key,value)=>({key,value,type:"string",operation:"eq"});
 const body={queryId:"owner-sealed-delivery-observation",timeframe:{from,to:now},dry:true,limit:50,view:"events",parameters:{filters:[filter("$workers.scriptName",worker),filter("$workers.scriptVersion.id",version),{kind:"group",filterCombination:"or",filters:[filter("$workers.eventType","cron"),filter("$workers.eventType","scheduled")]}],filterCombination:"and"}};
 const d=await request(base+"/workers/observability/telemetry/query",headers,body);
 need(d.success===true&&Array.isArray(d.result?.events?.events),"sealed_observation_shape");
 const allowed=new Set(["disabled","no_request","outside_window","already_exists","published","ambiguous_run","missing_revision","revision_mismatch","awaiting_run","awaiting_terminal","failed","failure_stage=credentials","failure_stage=registry","failure_stage=policy","failure_stage=destination_repository","failure_stage=destination_branch","failure_stage=inbox_read","failure_stage=inbox_validate","failure_stage=route_registry","failure_stage=report_read","failure_stage=report_existing_validate","failure_stage=provider_catalog","failure_stage=provider_revision","failure_stage=provider_diagnostic","failure_stage=report_validate","failure_stage=report_write","failure_stage=publication_receipt"]);
 const counts={};let scheduled=0;
 for(const e of d.result.events.events){
  const w=e["$workers"];if(w?.scriptName!==worker||w.scriptVersion?.id!==version||!["cron","scheduled"].includes(w.eventType)||e.timestamp<from||e.timestamp>now||w.preview||w.truncated===true)continue;
  scheduled++;
  // Only accept exact fixed log strings; never emit the raw event, message or provider data.
  const scan=(x,depth=0)=>{if(depth>8)return;if(typeof x==="string"){const m=/^configured-private-relay:\s*(.+)$/.exec(x);if(m&&allowed.has(m[1]))counts[m[1]]=(counts[m[1]]??0)+1;return;}if(Array.isArray(x))for(const y of x)scan(y,depth+1);else if(x&&typeof x==="object")for(const y of Object.values(x))scan(y,depth+1);};scan(e);
 }
 console.log("SEALED_CRON_OBSERVATION "+JSON.stringify({scheduled_events:scheduled,counts,version,cloud_writes:0}));
 if(counts.published||counts.already_exists){await active();return;}
 // Read-only reproduction through already authorized Web. No raw logs returned.
 const policy=derive(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE),route=policy.routes.find(r=>r.id===g.route_id),pin=route.recipe_bindings[0],q={request_id:g.request_id,route_id:g.route_id,run_id:g.run_id,recipe_sha:g.recipe_sha,source_sha:g.source_sha,product_id:g.product_id,recipe_branch:route.branches[0],target:pin.target,source_repository:pin.product.repository,source_ref:pin.product.source_ref,expires_at:g.expires_at};
 const ctx={request:q,route,destination:policy.destination},web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,c=client(origin,web,mcp);let calls=0,last=null;
 try{
  const result=await collectSealedReport(g,ctx,{id:g.run_id,branch:q.recipe_branch,commitSha:q.recipe_sha,providerPhase:"ended",status:"failed"},async(p,args)=>{calls++;last=p.includes("/logs")?"logs":p.includes("/tests")?"tests":p.includes("/artifacts")?"artifacts":p.includes("/jobs/")?"job":"run";return c.call(p+"?"+new URLSearchParams({project_id:route.project_id,connection_id:route.connection_id,...args}),web);},()=>Date.now()<Date.parse(g.expires_at),[web,mcp]);
  console.log("SEALED_WEB_REPRODUCTION "+JSON.stringify({status:"observed_collection_complete",coverage:result.report.coverage,content_sha256:sha(JSON.stringify(result.report)),cloud_writes:0}));
 }catch(e){console.log("SEALED_WEB_REPRODUCTION "+JSON.stringify({status:"blocked",reason:safe(e),calls,last,cloud_writes:0}));}
 await active();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("SEALED_OBSERVATION_FAILED "+safe(e));process.exitCode=2;});
