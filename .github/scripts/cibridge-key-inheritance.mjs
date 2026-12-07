// Read-only exact active-version inheritance admission. No upload, activation,
// access-token material, public-session writes or code from archived versions.
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
export const REQUEST_ID="owner-key-inheritance-preflight-20261207-01";
const req=".github/znect-cloudflare-request.json";
const sha=/^[a-f0-9]{40}$/,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(v,c)=>{if(!v)throw Error(c);};
const safe=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"operation_failed";
const originalSecrets=["CIRCLECI_TOKEN","MCP_ACCESS_TOKEN","WEB_ACCESS_TOKEN","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_PRIVATE_RELAY_PILOT","ZNECT_PROJECT_REGISTRY","ZNECT_RELAY_POLICY"];
export const PROFILES=Object.freeze([
 Object.freeze({worker:"znect-ci-bridge",entry:"src/index.ts",active:"459327a0-7e85-4be2-9d71-3a3726cbb199",deployment:"017b9076-5f46-462d-858f-8aa472dbcf2e",baselineSource:"ae2f6f0a9cbbef3b6bfecf8254539b43756d84aa",latest:"7fd19dfb-df5e-435e-abb7-e0866305941d",source:"c968be5bf32eab363ff47732b3cb9f57821a31d3",bindingNames:Object.freeze([...originalSecrets,"EVENT_STORE","MCP_RATE_LIMITER"]),secrets:Object.freeze(originalSecrets),classes:Object.freeze(["BuildEventStore"])}),
 Object.freeze({worker:"znect-ci-bridge-public-candidate",entry:"src/public-worker.ts",active:"605e3e1d-34f4-439f-ab51-e6ed877499a5",deployment:"3123e14c-520a-450b-8f89-61a3ebd7b92d",baselineSource:"32b18c7ac1b18e43fbdd69fde8b4be2838c90745",latest:"c8bff5f3-ffeb-4979-bca0-dcb9e2c661d9",source:"ca177a7364f77eb0977f0ebf5e22650b4ee77c87",bindingNames:Object.freeze(["PUBLIC_SESSION_KEY","PUBLIC_SESSION_STORE","PUBLIC_QUOTA_STORE","PUBLIC_ADMISSION_LIMITER","PUBLIC_READ_LIMITER","ZNECT_PUBLIC_SOURCE_SHA","LEGACY_BRIDGE"]),secrets:Object.freeze(["PUBLIC_SESSION_KEY"]),classes:Object.freeze(["PublicSessionStore","PublicQuotaStore"])})
]);
function canonical(v){return Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;}
const hash=v=>createHash("sha256").update(JSON.stringify(canonical(v))).digest("hex");
function rows(v){const b=v?.bindings??v?.resources?.bindings;const a=Array.isArray(b)?b:b&&typeof b==="object"?Object.entries(b).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(a)&&a.every(x=>typeof x.name==="string"&&typeof x.type==="string")&&new Set(a.map(x=>x.name)).size===a.length,"binding_shape");return a;}
function assertAllocation(list,p){const d=list?.deployments?.[0];need(d?.id===p.deployment&&d.versions?.length===1&&d.versions[0].version_id===p.active&&d.versions[0].percentage===100,"allocation_drift");}
export function plan(p,v){
 need(PROFILES.includes(p)&&v.id===p.active&&v.annotations?.["workers/tag"]===p.baselineSource&&sha.test(p.source),"identity_drift");
 const a=rows(v),names=a.map(b=>b.name).sort();
 need(names.join(",")===[...p.bindingNames].sort().join(","),"binding_inventory_drift");
 const byName=new Map(a.map(b=>[b.name,b]));
 for(const n of p.secrets)need(byName.get(n)?.type==="secret_text","secret_binding_drift");
 for(const [name,cls] of p.worker==="znect-ci-bridge"?[["EVENT_STORE","BuildEventStore"]]:[["PUBLIC_SESSION_STORE","PublicSessionStore"],["PUBLIC_QUOTA_STORE","PublicQuotaStore"]]){
  const b=byName.get(name);need(b?.type==="durable_object_namespace"&&b.class_name===cls&&typeof b.namespace_id==="string"&&/^[a-f0-9-]{32,36}$/i.test(b.namespace_id)&&(!b.script_name||b.script_name===p.worker),"namespace_drift");
 }
 for(const n of p.bindingNames.filter(n=>n.endsWith("LIMITER")))need(byName.get(n)?.type==="ratelimit","limiter_drift");
 if(byName.has("ZNECT_PUBLIC_SOURCE_SHA"))need(byName.get("ZNECT_PUBLIC_SOURCE_SHA").type==="plain_text"&&byName.get("ZNECT_PUBLIC_SOURCE_SHA").text===p.baselineSource,"source_binding_drift");
 if(byName.has("LEGACY_BRIDGE"))need(byName.get("LEGACY_BRIDGE").type==="service"&&byName.get("LEGACY_BRIDGE").service==="znect-ci-bridge","service_binding_drift");
 // This is a plan, NOT an upload payload. Keep every existing binding exact
 // except the source marker. The existing public service binding needs a
 // separate current-2.0-only routing decision before any production upgrade.
 // Never infer that matching metadata means matching secret values.
 const bindings=a.map(b=>b.name==="ZNECT_PUBLIC_SOURCE_SHA"?{name:b.name,type:"plain_text",text:p.source}:{name:b.name,type:"inherit",old_name:b.name,version_id:p.active}).sort((x,y)=>x.name.localeCompare(y.name));
 need(bindings.every(b=>b.type==="plain_text"||b.version_id===p.active&&b.old_name===b.name),"inheritance_drift");
 return {worker:p.worker,entry:p.entry,source:p.source,inherit_from:p.active,existing_deployment:p.deployment,bindings,deploy:false,legacy_service_review_required:byName.has("LEGACY_BRIDGE"),secret_values_exported:false};
}
function fixture(p){
 const bindings=p.bindingNames.map(name=>p.secrets.includes(name)?{name,type:"secret_text",text:"never_include_secret"}:name==="ZNECT_PUBLIC_SOURCE_SHA"?{name,type:"plain_text",text:p.baselineSource}:name==="LEGACY_BRIDGE"?{name,type:"service",service:"znect-ci-bridge"}:name.endsWith("LIMITER")?{name,type:"ratelimit"}:{name,type:"durable_object_namespace",class_name:name==="EVENT_STORE"?"BuildEventStore":name==="PUBLIC_SESSION_STORE"?"PublicSessionStore":"PublicQuotaStore",namespace_id:"a".repeat(32)});
 return {id:p.active,annotations:{"workers/tag":p.baselineSource},bindings};
}
function selfTest(){
 let count=0;const check=(f)=>{f();count++;};const a=PROFILES[0],b=PROFILES[1];
 for(const p of PROFILES){const v=fixture(p),r=plan(p,v);
 check(()=>assert(r.bindings.filter(x=>x.type==="inherit").every(x=>x.version_id===p.active)&&r.deploy===false));
 check(()=>assert(!JSON.stringify(r).includes("never_include_secret")&&!JSON.stringify(r).includes("a".repeat(32))));
 check(()=>assert.throws(()=>plan(p,{...v,id:p.latest}),/identity_drift/));
 check(()=>assert.throws(()=>plan(p,{...v,bindings:v.bindings.slice(1)}),/binding_inventory_drift/));
 check(()=>assert.throws(()=>plan(p,{...v,bindings:[...v.bindings,v.bindings[0]]}),/binding_shape/));
 check(()=>assert.throws(()=>plan(p,{...v,bindings:v.bindings.map(x=>p.secrets.includes(x.name)?{...x,type:"plain_text"}:x)}),/secret_binding_drift/));
 check(()=>assert.throws(()=>plan(p,{...v,bindings:v.bindings.map(x=>x.type==="durable_object_namespace"?{...x,script_name:"other"}:x)}),/namespace_drift/));
 }
 check(()=>assert.throws(()=>plan({...a},fixture(a)),/identity_drift/));
 check(()=>assert.throws(()=>plan(a,fixture(b)),/identity_drift/));
 check(()=>assert.throws(()=>plan(b,{...fixture(b),bindings:fixture(b).bindings.map(x=>x.name==="LEGACY_BRIDGE"?{...x,service:"other"}:x)}),/service_binding_drift/));
 check(()=>assert.throws(()=>plan(b,{...fixture(b),bindings:fixture(b).bindings.map(x=>x.name==="ZNECT_PUBLIC_SOURCE_SHA"?{...x,text:a.baselineSource}:x)}),/source_binding_drift/));
 check(()=>assert.throws(()=>assertAllocation({deployments:[{id:a.deployment,versions:[{version_id:a.active,percentage:0}]}]},a),/allocation_drift/));
 console.log("INHERITANCE_FIXTURES "+count+"/"+count+" PASS");}
function guard(){
 const git=a=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();
 const head=git(["rev-parse","HEAD"]);
 need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY==="Znect-god/znect-all-plugins"&&process.env.GITHUB_REF==="refs/heads/ci-bridge-2.0"&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===head,"context");
 need(git(["ls-remote","https://github.com/Znect-god/znect-all-plugins.git","refs/heads/ci-bridge-2.0"])===head+"\trefs/heads/ci-bridge-2.0"&&git(["diff","--name-only",head+"^",head])===req,"stale_request");
 const q=JSON.parse(readFileSync(req,"utf8"));need(q.operation==="inspect"&&q.request_id===REQUEST_ID&&Object.keys(q).length===2,"request_denied");
 for(const p of PROFILES){git(["merge-base","--is-ancestor",p.source,head]);const changes=git(["diff","--name-only",p.source,head,"--","plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json","plugins/znect-ci-bridge/tsconfig.json"]);need(changes==="","accepted_runtime_changed");}
}
async function main(){
 if(process.argv[2]==="--self-test"){selfTest();return;}need(process.argv.length===2,"argument_denied");guard();
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0,"cloud_credentials");
 async function get(path){
  need(PROFILES.some(p=>path==="/workers/scripts/"+p.worker+"/deployments?per_page=1"||path==="/workers/scripts/"+p.worker+"/versions?per_page=1"||path==="/workers/workers/"+p.worker+"/versions/"+p.active),"path_denied");
  const r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+account+path,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});
  if(!r.ok){await r.body?.cancel();throw Error("cloud_http_"+r.status);}
  const x=await r.json();need(x.success===true&&x.result,"cloud_response");return x.result;
 }
 const out={mode:"read_only_exact_version_inheritance",mutated:false,results:[]};
 for(const p of PROFILES){
  try{
   const base="/workers/scripts/"+p.worker;
   assertAllocation(await get(base+"/deployments?per_page=1"),p);
   need((await get(base+"/versions?per_page=1")).items?.[0]?.id===p.latest,"latest_drift");
   const v=await get("/workers/workers/"+p.worker+"/versions/"+p.active),r=plan(p,v);
   assertAllocation(await get(base+"/deployments?per_page=1"),p);
   need((await get(base+"/versions?per_page=1")).items?.[0]?.id===p.latest,"latest_drift");
   out.results.push({worker:p.worker,active:p.active,latest:p.latest,source:p.source,entry:p.entry,exact_active_read:true,inheritance_plan_sha256:hash(r),inherited_count:r.bindings.filter(b=>b.type==="inherit").length,secret_bindings:p.secrets.length,legacy_service_review_required:r.legacy_service_review_required,secret_values_exported:false,upload_tested:false});
  }catch(e){out.results.push({worker:p.worker,error:safe(e)});}
 }
 console.log("INHERITANCE_PREFLIGHT "+JSON.stringify(out));if(out.results.some(r=>r.error))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error("INHERITANCE_FAILED "+safe(e));process.exitCode=1;});
