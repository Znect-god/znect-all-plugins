// Exact read-only metadata inspection. No provider token or runtime invocation.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const G=Object.freeze({"operation":"native_v2_export_inspect","request_id":"owner-native-2-0-export-inspect-20261207-01","source_sha":"41eaae218266f994867aa947437d132e7a9634ee","owner_active":"459327a0-7e85-4be2-9d71-3a3726cbb199","owner_deployment":"1139f7e4-3d8a-4316-9f44-63431e5ebcf6","owner_candidate":"88390283-1302-45be-a9c6-b5cc6350f6f9","public_active":"605e3e1d-34f4-439f-ab51-e6ed877499a5","public_deployment":"3123e14c-520a-450b-8f89-61a3ebd7b92d","public_candidate":"eca0ff70-bfd7-4dcb-b852-d15b70c4e5f8"});
const repo="Znect-god/znect-all-plugins",req=".github/znect-cloudflare-request.json",branch="ci-bridge-2.0";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,sha=/^[a-f0-9]{40}$/;
const need=(v,c)=>{if(!v)throw Error(c);};
const safe=e=>/^[a-z0-9_]{1,100}$/.test(e?.message||"")?e.message:"inspection_failed";
const profiles=[{name:"znect-ci-bridge",active:G.owner_active,deployment:G.owner_deployment,candidate:G.owner_candidate,source:G.source_sha,moduleHash:"c352d8d021db88cec780e5463359466f623bbc1ac6927d5f78f4eaf781249f65",moduleBytes:2416720},{name:"znect-ci-bridge-public-candidate",active:G.public_active,deployment:G.public_deployment,candidate:G.public_candidate,source:"ea4af0061a695d82fc7211f378367d2c859c05b5",moduleHash:"f5a6db371c265bf0a6db62953403b21ea87c70354b015fba22ff77be3403d84a",moduleBytes:3047221}];
function git(args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:"C.UTF-8",GIT_TERMINAL_PROMPT:"0"}}).trim();}
function grant(q){need(q&&Object.keys(q).length===Object.keys(G).length+1&&Object.entries(G).every(([k,v])=>q[k]===v)&&sha.test(q.prepared_sha||""),"grant_denied");return q;}
function guard(){const h=git(["rev-parse","HEAD"]),q=grant(JSON.parse(readFileSync(req,"utf8")));need(process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_SHA===h,"context");need(git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===h+"\trefs/heads/"+branch&&git(["rev-parse","HEAD^"])===q.prepared_sha&&git(["diff","--name-only",h+"^",h])===req&&git(["status","--porcelain","--untracked-files=no"])==="","stale_request");}
const knownExports=new Set(["default","BuildEventStore","SetupConfigurationStore","PublicSessionStore","PublicQuotaStore","ZnectNativeReadV2"]);
function exportsSummary(value){
 if(value===undefined||value===null)return {present:false,entries:[],unexpected:0};
 need(value&&typeof value==="object"&&!Array.isArray(value),"export_shape");
 let unexpected=0;const entries=[];
 for(const [name,e] of Object.entries(value)){
  if(!knownExports.has(name)){unexpected++;continue;}
  need(e&&typeof e==="object","export_entry_shape");
  const type=["worker","durable-object"].includes(e.type)?e.type:"other";
  const state=e.state===undefined?"implicit-created":["created","expecting-transfer","deleted","renamed","transferred"].includes(e.state)?e.state:"other";
  const storage=e.storage===undefined?null:["sqlite","legacy-kv"].includes(e.storage)?e.storage:"other";
  entries.push({name,type,state,storage,container:!!e.container,transfer:!!(e.transfer_from||e.transferred_to||e.renamed_to),cache_override:typeof e.cache?.enabled==="boolean"?e.cache.enabled:null});
 }
 return {present:true,entries:entries.sort((a,b)=>a.name.localeCompare(b.name)),unexpected};
}
const knownBindings=new Set(["CIRCLECI_TOKEN","MCP_ACCESS_TOKEN","WEB_ACCESS_TOKEN","ZNECT_PRIVATE_RELAY_ENABLED","ZNECT_PRIVATE_RELAY_GITHUB_TOKEN","ZNECT_PRIVATE_RELAY_PILOT","ZNECT_PROJECT_REGISTRY","ZNECT_RELAY_POLICY","EVENT_STORE","MCP_RATE_LIMITER","PUBLIC_SESSION_KEY","PUBLIC_SESSION_STORE","PUBLIC_QUOTA_STORE","PUBLIC_ADMISSION_LIMITER","PUBLIC_READ_LIMITER","ZNECT_PUBLIC_SOURCE_SHA","LEGACY_BRIDGE"]);
function bindingsSummary(v){
 const a=v.bindings??v.resources?.bindings,b=Array.isArray(a)?a:a&&typeof a==="object"?Object.entries(a).map(([name,value])=>({...value,name})):null;
 need(Array.isArray(b)&&b.every(x=>typeof x.name==="string"&&typeof x.type==="string")&&new Set(b.map(x=>x.name)).size===b.length,"binding_shape");
 let unknown=0;const entries=[];
 for(const x of b){if(!knownBindings.has(x.name)){unknown++;continue;}
  const row={name:x.name,type:["secret_text","plain_text","durable_object_namespace","ratelimit","service"].includes(x.type)?x.type:"other"};
  if(x.type==="durable_object_namespace"){row.class_name=knownExports.has(x.class_name)?x.class_name:"other";row.namespace_hash=/^[a-f0-9]{32}$/i.test(x.namespace_id||"")?createHash("sha256").update(x.namespace_id).digest("hex"):null;row.local=!x.environment&&!x.dispatch_namespace&&(!x.script_name||profiles.some(p=>p.name===x.script_name));}
  if(x.type==="ratelimit")row.limit=x.simple?.limit===60&&x.simple?.period===60?60:null;
  if(x.type==="service"){row.target=x.service==="znect-ci-bridge"?"owner":profiles.some(p=>p.name===x.service)?"public":"other";row.entrypoint=x.entrypoint===undefined||x.entrypoint===null?"default":x.entrypoint==="ZnectNativeReadV2"?"ZnectNativeReadV2":"other";row.environment=x.environment===undefined||x.environment==="production"?"production":"other";}
  entries.push(row);
 }
 return {entries:entries.sort((a,b)=>a.name.localeCompare(b.name)),unknown};
}
function summary(v,id){
 need(v.id===id,"version_identity");
 const rt=v.resources?.script_runtime??v;
 return {id,migration_tag:["v1","v2","public-v1","public-v2"].includes(rt.migration_tag)?rt.migration_tag:rt.migration_tag==null?null:"other",exports:exportsSummary(v.exports),runtime_exports:exportsSummary(v.resources?.script_runtime?.exports),resource_exports:exportsSummary(v.resources?.exports),bindings:bindingsSummary(v),source_tag:sha.test(v.annotations?.["workers/tag"]||"")?v.annotations["workers/tag"]:null,main_module:v.main_module==="index.js"?"index.js":null};
}
function allocation(data,p){const d=data?.deployments?.[0];need(d?.id===p.deployment&&d.versions?.length===1&&d.versions[0].version_id===p.active&&d.versions[0].percentage===100,"allocation_drift");}
function moduleProof(v,p){need(v.id===p.candidate&&v.annotations?.["workers/tag"]===p.source&&v.main_module==="index.js"&&v.modules?.length===1,"candidate_identity");const m=v.modules[0];need(m.name==="index.js"&&typeof m.content_base64==="string","module_shape");const code=Buffer.from(m.content_base64,"base64");need(code.length===p.moduleBytes&&createHash("sha256").update(code).digest("hex")===p.moduleHash,"module_drift");return true;}
function selfTest(){
 const p=profiles[0],sample={id:p.active,bindings:[{name:"CIRCLECI_TOKEN",type:"secret_text",text:"never_include_secret"},{name:"EVENT_STORE",type:"durable_object_namespace",class_name:"BuildEventStore",namespace_id:"a".repeat(32)},{name:"LEGACY_BRIDGE",type:"service",service:p.name,entrypoint:"ZnectNativeReadV2"}],exports:{BuildEventStore:{type:"durable-object",storage:"sqlite",state:"created"},ZnectNativeReadV2:{type:"worker"}},migration_tag:"v1",annotations:{"workers/tag":"b".repeat(40)}};
 let n=0;const check=f=>{f();n++;};
 check(()=>assert.equal(summary(sample,p.active).exports.entries.length,2));
 check(()=>assert.equal(summary({...sample,exports:undefined},p.active).exports.present,false));
 check(()=>assert(!JSON.stringify(summary(sample,p.active)).includes("never_include_secret")));
 check(()=>assert(!JSON.stringify(summary(sample,p.active)).includes("a".repeat(32))));
 check(()=>assert.equal(summary(sample,p.active).bindings.entries.find(x=>x.name==="LEGACY_BRIDGE").entrypoint,"ZnectNativeReadV2"));
 check(()=>assert.throws(()=>summary(sample,p.candidate),/version_identity/));
 check(()=>assert.equal(exportsSummary({UnknownPrivateName:{type:"worker"}}).unexpected,1));
 check(()=>assert.throws(()=>allocation({deployments:[{id:p.deployment,versions:[{version_id:p.active,percentage:0}]}]},p),/allocation_drift/));
 check(()=>assert.throws(()=>grant({...G,prepared_sha:"a".repeat(40),extra:true}),/grant_denied/));
 check(()=>assert.throws(()=>moduleProof({id:p.candidate,annotations:{"workers/tag":p.source},main_module:"index.js",modules:[{name:"index.js",content_base64:"YQ=="}]},p),/module_drift/));
 console.log("NATIVE_EXPORT_INSPECT_FIXTURES "+n+"/"+n+" PASS");
}
async function inspect(){
 guard();const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 need(/^[a-f0-9]{32}$/i.test(account||"")&&typeof token==="string"&&token.length>0,"cloud_credentials");
 const api="https://api.cloudflare.com/client/v4/accounts/"+account;
 const result={request_id:G.request_id,source:G.source_sha,operation:"GET_only",production_traffic_changed:false,secret_values_exported:false,runtime_requests:0,profiles:[],complete:false};
 try{
  for(const p of profiles){
   const classic="/workers/scripts/"+p.name,beta="/workers/workers/"+p.name;
   const paths=new Set([classic+"/deployments?per_page=1",classic+"/versions?per_page=1",...([p.active,p.candidate].flatMap(id=>[classic+"/versions/"+id,beta+"/versions/"+id])),beta+"/versions/"+p.candidate+"?include=modules"]);
   async function get(path){
    need(paths.has(path),"path_denied");
    const r=await fetch(api+path,{method:"GET",headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(25000)});
    need(r.ok,"cloud_http_"+r.status);const x=await r.json();need(x.success===true&&x.result,"cloud_response");return x.result;
   }
   allocation(await get(classic+"/deployments?per_page=1"),p);
   need((await get(classic+"/versions?per_page=1")).items?.[0]?.id===p.candidate,"latest_drift");
   const a=await get(beta+"/versions/"+p.active),b=await get(beta+"/versions/"+p.candidate),c=await get(classic+"/versions/"+p.active),d=await get(classic+"/versions/"+p.candidate);
   const report={worker:p.name,active_beta:summary(a,p.active),candidate_beta:summary(b,p.candidate),active_classic:summary(c,p.active),candidate_classic:summary(d,p.candidate),exact_candidate_module_verified:moduleProof(await get(beta+"/versions/"+p.candidate+"?include=modules"),p)};
   allocation(await get(classic+"/deployments?per_page=1"),p);need((await get(classic+"/versions?per_page=1")).items?.[0]?.id===p.candidate,"latest_drift");result.profiles.push(report);
  }
  guard();result.complete=true;
 }catch(e){result.failure=safe(e);}
 console.log("NATIVE_EXPORT_INSPECT "+JSON.stringify(result));if(!result.complete)process.exitCode=1;
}
if(process.argv[2]==="--self-test")selfTest();else if(process.argv.length===2)inspect().catch(e=>{console.error("NATIVE_EXPORT_INSPECT_FAILED "+safe(e));process.exitCode=1;});else throw Error("argument_denied");
