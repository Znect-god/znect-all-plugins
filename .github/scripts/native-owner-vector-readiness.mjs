// Read-only preflight of the existing native owner Worker. No upload, activation,
// new grant, policy change, binary permission, provider dispatch or secret export.
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",path=".github/znect-cloudflare-request.json";
const worker="znect-ci-bridge",operation="native_owner_vector_readiness",requestId="native-owner-vector-readiness-20261214-01";
const pin=Object.freeze({version:"4ba07f07-b6a2-4496-912a-10d70649c584",source:"1639385177bab7f007c345d800d55148b468f387",
 module_sha256:"64d1cae9343d9c4c594faeb2aea0680483bc7c80fad33336f87fc6b5717e1ebd",module_bytes:2544077});
const candidate=Object.freeze({source:"1abc5662c26b470da2ce2f3e95e15884fe1d7634",module_sha256:"c29d700f7ef73828f2234698c50d0fcedccf49dc7bf4698e9734985dfbab0696"});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha=/^[a-f0-9]{40}$/;
const need=(v,code)=>{if(!v)throw Error(code);};
const hash=b=>createHash("sha256").update(b).digest("hex");
const secretNames=["CIRCLECI_TOKEN","MCP_ACCESS_TOKEN","WEB_ACCESS_TOKEN","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_PRIVATE_RELAY_PILOT","ZNECT_PROJECT_REGISTRY","ZNECT_RELAY_POLICY"];
const flag="ZNECT_OWNER_FULL_LOG_EXPORTS",sealed="ZNECT_RELAY_SEALED_GRANT";
function allocation(v,p){
 const d=v?.deployments?.[0];
 need(uuid.test(d?.id??"")&&d.versions?.length===1&&d.versions[0].version_id===p.version&&d.versions[0].percentage===100,"owner_allocation_changed");
 return d.id;
}
function proof(v,p,now){
 need(v?.id===p.version&&v.annotations?.["workers/tag"]===p.source,"owner_version_changed");
 need(/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(v.compatibility_date??"")&&
 JSON.stringify(v.compatibility_flags)===JSON.stringify(["nodejs_compat"])&&
 v.migration_tag==="v1"&&(!v.migrations||Object.keys(v.migrations).length===0)&&!v.assets&&!v.containers?.length,"owner_runtime_changed");
 const raw=v.bindings??v.resources?.bindings,rows=Array.isArray(raw)?raw:raw&&typeof raw==="object"?Object.entries(raw).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(rows)&&rows.every(x=>typeof x.name==="string")&&new Set(rows.map(x=>x.name)).size===rows.length,"owner_binding_shape");
 const names=[...secretNames,"EVENT_STORE","MCP_RATE_LIMITER",flag,sealed],m=new Map(rows.map(x=>[x.name,x]));
 need(rows.length===names.length&&names.every(n=>m.has(n))&&secretNames.every(n=>m.get(n).type==="secret_text")&&m.get(flag).type==="plain_text"&&m.get(flag).text==="true","owner_binding_changed");
 const d=m.get("EVENT_STORE"),r=m.get("MCP_RATE_LIMITER"),s=m.get(sealed);
 need(d.type==="durable_object_namespace"&&d.class_name==="BuildEventStore"&&/^[a-f0-9]{32}$/i.test(d.namespace_id??"")&&(!d.script_name||d.script_name===worker)&&!d.environment&&!d.dispatch_namespace,"owner_namespace_changed");
 need(r.type==="ratelimit"&&String(r.namespace_id)==="2026111101"&&r.simple?.limit===60&&r.simple?.period===60&&!r.simple.mitigation_timeout,"owner_limiter_changed");
 let grant;try{grant=JSON.parse(s.text);}catch{throw Error("owner_grant_changed");}
 need(s.type==="plain_text"&&grant?.schema_version===2&&Number.isFinite(Date.parse(grant.expires_at))&&Date.parse(grant.expires_at)<=now,"owner_grant_not_expired");
 if(v.exports)for(const [n,e] of Object.entries(v.exports)){
  need(e&&(e.state===undefined||e.state==="created")&&(e.type==="durable-object"?n==="BuildEventStore"&&e.storage==="sqlite"&&!e.container:e.type==="worker"&&["default","ZnectNativeReadV2"].includes(n)),"owner_exports_changed");
 }
 need(Array.isArray(v.modules)&&v.modules.length===1&&v.modules[0].name==="index.js"&&typeof v.modules[0].content_base64==="string"&&v.modules[0].content_base64.length<=4*Math.ceil(p.module_bytes/3),"owner_module_shape");
 const bytes=Buffer.from(v.modules[0].content_base64,"base64");
 need(bytes.length===p.module_bytes&&hash(bytes)===p.module_sha256,"owner_module_changed");
 // No raw binding metadata, code bytes, namespaces, grant, or credential emitted.
 return {rollback_module_verified:true,bindings_verified:true,expired_grant:true,binary_download_enabled:false};
}
export async function inspect(get,p=pin,now=Date.now()){
 const before=allocation(await get("allocation"),p);
 const [v,s,h]=await Promise.all([get("version"),get("schedules"),get("subdomain")]);
 const result=proof(v,p,now);
 need(s.schedules?.length===1&&s.schedules[0].cron==="* * * * *"&&h.enabled===true&&h.previews_enabled===true,"owner_routing_changed");
 need(allocation(await get("allocation"),p)===before,"owner_allocation_changed");
 return {active_version:p.version,active_source:p.source,active_deployment:before,active_module_sha256:p.module_sha256,
  candidate_source:candidate.source,candidate_module_sha256:candidate.module_sha256,...result,
  routing_verified:true,cloud_writes:0,provider_dispatches:0,deployment_authorized:false,live_candidate_verified:false};
}
function selftest(){
 const bytes=Buffer.from("synthetic rollback fixture"),p={...pin,module_bytes:bytes.length,module_sha256:hash(bytes)},id="123e4567-e89b-42d3-a456-426614174000";
 const version={id:p.version,annotations:{"workers/tag":p.source},compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"],migration_tag:"v1",modules:[{name:"index.js",content_base64:bytes.toString("base64")}],bindings:[
 ...secretNames.map(name=>({name,type:"secret_text"})),{name:"EVENT_STORE",type:"durable_object_namespace",class_name:"BuildEventStore",namespace_id:"a".repeat(32)},
 {name:"MCP_RATE_LIMITER",type:"ratelimit",namespace_id:"2026111101",simple:{limit:60,period:60}},{name:flag,type:"plain_text",text:"true"},
 {name:sealed,type:"plain_text",text:JSON.stringify({schema_version:2,expires_at:"2026-12-10T10:00:00Z"})}]};
 const fixture={allocation:{deployments:[{id,versions:[{version_id:p.version,percentage:100}]}]},version,schedules:{schedules:[{cron:"* * * * *"}]},subdomain:{enabled:true,previews_enabled:true}};
 const now=Date.parse("2026-12-14T18:50:00Z");
 let tests=0;
 const run=async()=>{
  const keys=[];const good=await inspect(async k=>{keys.push(k);return structuredClone(fixture[k]);},p,now);
  assert.equal(good.cloud_writes,0);assert.equal(good.rollback_module_verified,true);assert.equal(good.deployment_authorized,false);
  assert.deepEqual(keys,["allocation","version","schedules","subdomain","allocation"]);tests++;
  for(const [k,mutate] of [["allocation",x=>x.deployments[0].versions[0].percentage=50],["version",x=>x.annotations["workers/tag"]="b".repeat(40)],
   ["version",x=>x.modules[0].content_base64=Buffer.from("different").toString("base64")],["version",x=>x.bindings.push({name:"ZNECT_OWNER_ARTIFACT_DOWNLOADS",type:"plain_text",text:"true"})],
   ["version",x=>x.bindings.find(b=>b.name===sealed).text=JSON.stringify({schema_version:2,expires_at:"2026-12-15T00:00:00Z"})],
   ["version",x=>x.migration_tag="v2"],["version",x=>x.bindings.find(b=>b.name==="EVENT_STORE").namespace_id="bad"],["schedules",x=>x.schedules=[]],["subdomain",x=>x.previews_enabled=false]]){
   const f=structuredClone(fixture);mutate(f[k]);await assert.rejects(inspect(async k=>f[k],p,now));tests++;
  }
  let reads=0;await assert.rejects(inspect(async k=>{const x=structuredClone(fixture[k]);if(k==="allocation"&&++reads===2)x.deployments[0].id="123e4567-e89b-42d3-a456-426614174099";return x;},p,now),/allocation_changed/);tests++;
  console.log("VECTOR_OWNER_READINESS_FIXTURES "+JSON.stringify({tests,passed:tests,cloud_writes:0}));
 };return run();
}
function guard(){
 const git=args=>execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",GIT_TERMINAL_PROMPT:"0"}}).trim();
 const head=git(["rev-parse","HEAD"]),q=JSON.parse(readFileSync(path,"utf8")),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(q&&Object.keys(q).sort().join(",")==="candidate_source,expires_at,operation,prepared_sha,request_id"&&q.operation===operation&&q.request_id===requestId&&q.candidate_source===candidate.source&&sha.test(q.prepared_sha)&&Number.isFinite(Date.parse(q.expires_at))&&Date.parse(q.expires_at)>Date.now()&&Date.parse(q.expires_at)-Date.now()<=30*60000,"request_denied");
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_ACTOR==="Znect-god"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1800&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only","HEAD^","HEAD"])===path&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
 return head;
}
async function live(){
 need(process.argv.length===2,"argument_denied");const head=guard();
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account??"")&&typeof token==="string"&&token.length>0,"cloud_credentials_missing");
 const base="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/";
 const paths={allocation:"scripts/"+worker+"/deployments?per_page=1",version:"workers/"+worker+"/versions/"+pin.version+"?include=modules",schedules:"scripts/"+worker+"/schedules",subdomain:"scripts/"+worker+"/subdomain"};
 const get=async k=>{
  need(Object.hasOwn(paths,k),"cloud_path_denied");const url=base+paths[k];
  let r;try{r=await fetch(url,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});}catch{throw Error("cloud_network_failure");}
  if(!r.ok||r.redirected||(r.url&&r.url!==url)){await r.body?.cancel();throw Error("cloud_read_failed");}
  const cap=k==="version"?18*1024*1024:262144,chunks=[];let n=0;
  for await(const b of r.body??[]){n+=b.length;need(n<=cap,"cloud_response_limit");chunks.push(b);}
  const v=JSON.parse(Buffer.concat(chunks).toString("utf8"));need(v?.success===true&&v.result,"cloud_invalid_response");return v.result;
 };
 const receipt=await inspect(get);need(guard()===head,"context_changed");console.log("VECTOR_OWNER_READINESS "+JSON.stringify(receipt));
}
try{if(process.argv[2]==="--self-test")await selftest();else await live();}catch(e){console.error("VECTOR_OWNER_READINESS_BLOCKED "+(/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"operation_failed"));process.exitCode=1;}
