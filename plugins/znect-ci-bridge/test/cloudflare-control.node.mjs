import test from "node:test";
import assert from "node:assert/strict";
import {parseRequest,makeGrant} from "../deploy/public/github-control.mjs";
const sha="a".repeat(40),v="11111111-1111-1111-1111-111111111111",d="22222222-2222-2222-2222-222222222222",u="33333333-3333-3333-3333-333333333333";
test("strict request allowlist",()=>{
 assert.equal(parseRequest({operation:"inspect",request_id:"initial"}).operation,"inspect");
 assert.equal(parseRequest({operation:"original_receipts",request_id:"original-api-capability-after-cron-20261203"}).operation,"original_receipts");
 assert.throws(()=>parseRequest({operation:"original_receipts",request_id:"original-api-parameters-20261203"}));
 assert.throws(()=>parseRequest({operation:"original_receipts",request_id:"original-cibridge-acceptance-receipt-20261203"}));
 assert.throws(()=>parseRequest({operation:"original_receipts",request_id:"original-api-capability-after-cron-20261203",source_sha:sha}));
 assert.throws(()=>parseRequest({operation:"original_receipts",request_id:"original-receipt-cursor-20261203"}));
 assert.throws(()=>parseRequest({operation:"original_receipts",request_id:"other"}));
 assert.throws(()=>parseRequest({operation:"original_receipts",request_id:"original-api-parameters-20261203",source_sha:sha}));
 assert.throws(()=>parseRequest({operation:"deploy",request_id:"next",source_sha:sha}));
 const q={operation:"public_upload",request_id:"public-2-0-upload-20261203-120000",source_sha:sha,baseline_deployment:d,baseline_version:v};
 assert.equal(parseRequest(q).operation,"public_upload");
 for(const bad of [{...q,request_id:"old"},{...q,baseline_version:null},{...q,percentage:100},{...q,baseline_deployment:"auto"}])assert.throws(()=>parseRequest(bad));
 const preview={...q,operation:"public_preview",request_id:"public-2-0-preview-20261203-120001",baseline_source:"b".repeat(40),uploaded_version:u};
 assert.equal(parseRequest(preview).operation,"public_preview");
 for(const bad of [{...preview,uploaded_version:v},{...preview,baseline_source:sha},{...preview,activate:true}])assert.throws(()=>parseRequest(bad));
 assert.equal(parseRequest({operation:"acceptance",request_id:"test",source_sha:sha}).operation,"acceptance");
 assert.equal(parseRequest({operation:"original_upload",request_id:"original-2-0-0-upload-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v}).operation,"original_upload");
 assert.throws(()=>parseRequest({operation:"original_upload",request_id:"original-policy-comparison-upload-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v}));
 assert.throws(()=>parseRequest({operation:"original_upload",request_id:"other",source_sha:sha,baseline_deployment:d,baseline_version:v}));
 assert.equal(parseRequest({operation:"original_preview",request_id:"original-2-0-0-preview-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u}).operation,"original_preview");
 assert.throws(()=>parseRequest({operation:"original_preview",request_id:"original-routing-preview-receipts-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u}));
 assert.throws(()=>parseRequest({operation:"original_preview",request_id:"original-routing-preview-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u}));
 assert.throws(()=>parseRequest({operation:"original_preview",request_id:"original-routing-preview-evidence-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u}));
 assert.throws(()=>parseRequest({operation:"original_preview",request_id:"original-routing-preview-history-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u}));
 assert.throws(()=>parseRequest({operation:"original_preview",request_id:"original-routing-preview-20261203",source_sha:sha,baseline_deployment:d,baseline_version:v,uploaded_version:u,percentage:100}));
 for(const value of [null,{}, {operation:"shell",request_id:"x"},{operation:"legacy_update",request_id:"retired",source_sha:sha},{operation:"inspect",request_id:"x",worker:"other"},{operation:"deploy",request_id:"x",source_sha:"main"}])assert.throws(()=>parseRequest(value));
});
test("baseline must preserve configuration",()=>{
 const checks=Object.fromEntries(["durable_objects","rate_limits","session_secret_present","known_bindings_only","compatibility","migration","cron_disabled","preview_urls_disabled"].map(k=>[k,true]));
 checks.workers_dev_disabled=false;
 const report={status:"metadata_differs",deployment_id:d,active_version_id:v,checks};
 const q={operation:"public_upload",request_id:"public-2-0-upload-20261203-120000",source_sha:sha,baseline_deployment:d,baseline_version:v};
 assert.deepEqual(makeGrant(report,q),{kind:"upload",sha,deployment:d,version:v});
 assert.throws(()=>makeGrant({...report,checks:{...checks,session_secret_present:false}},q));
 assert.throws(()=>makeGrant({...report,deployment_id:u},q));
 assert.throws(()=>makeGrant(report,{...q,baseline_version:u}));
});
test("policy-comparison preview accepts only the new exact grant",()=>{const q={operation:"original_preview",request_id:"original-2-0-0-preview-20261203",source_sha:"a".repeat(40),baseline_deployment:"11111111-1111-4111-8111-111111111111",baseline_version:"22222222-2222-4222-8222-222222222222",uploaded_version:"33333333-3333-4333-8333-333333333333"};assert.equal(parseRequest(q).operation,"original_preview");assert.throws(()=>parseRequest({...q,request_id:"original-policy-comparison-preview-20261203"}));assert.throws(()=>parseRequest({...q,request_id:"original-routing-preview-receipts-20261203"}));});

test("storage acceptance grant binds only the previously previewed version and restored lease",()=>{const q={"operation":"public_storage","request_id":"public-2-0-storage-refresh-20261203","source_sha":"31f1afcf86ffc82a334d3a0a7b8ac5e191a93c1b","baseline_source":"16e293eab69e6522392627084ba4090f30ac4dc9","baseline_deployment":"70bc0d11-c97a-46da-acc8-9ef0caa10b38","baseline_version":"dbcf1693-628f-4ffd-b8ec-33242fccc2d8","uploaded_version":"38ebb07e-45c8-4986-bea7-a657a89ab1af"};assert.equal(parseRequest(q).operation,"public_storage");assert.throws(()=>parseRequest({"operation":"public_storage","request_id":"public-2-0-storage-20261203","source_sha":"f0649cb2791872bb20cdce168ba9843c9d2347f0","baseline_source":"16e293eab69e6522392627084ba4090f30ac4dc9","baseline_deployment":"5a4e9082-4522-4cef-b636-6fa60070fbac","baseline_version":"dbcf1693-628f-4ffd-b8ec-33242fccc2d8","uploaded_version":"a4e4a051-7dcc-4f96-b293-37653a337133"}));for(const k of Object.keys(q))assert.throws(()=>parseRequest({...q,[k]:"wrong"}));assert.throws(()=>parseRequest({...q,activate:true}));});

import {validatePriorPublicUpload} from "../deploy/public/build.mjs";
const refresh={operation:"public_upload",request_id:"public-2-0-refresh-20261203-211100",source_sha:"c".repeat(40),
 baseline_deployment:"28445f89-9d5e-4397-b0a3-0c9ec4a0c058",baseline_version:"dbcf1693-628f-4ffd-b8ec-33242fccc2d8",
 baseline_source:"16e293eab69e6522392627084ba4090f30ac4dc9",prior_version:"38ebb07e-45c8-4986-bea7-a657a89ab1af",prior_source:"31f1afcf86ffc82a334d3a0a7b8ac5e191a93c1b"};
test("public refresh grant pins the existing inactive candidate and live baseline",()=>{
 assert.equal(parseRequest(refresh),refresh);
 for(const k of ["baseline_deployment","baseline_version","baseline_source","prior_version","prior_source"]){
  assert.throws(()=>parseRequest({...refresh,[k]:"wrong"}));
 }
 assert.throws(()=>parseRequest({...refresh,source_sha:refresh.prior_source}));
 assert.throws(()=>parseRequest({...refresh,activate:true}));
 assert.throws(()=>parseRequest({...refresh,request_id:"public-2-0-refresh-20261203-130000"}));
 assert.throws(()=>parseRequest({...refresh,baseline_deployment:"50ea77ed-b827-479a-97a6-c10881159324"}));
});
const refreshMeta=(id,source)=>({id,annotations:{"workers/tag":source},resources:{bindings:[
 {name:"PUBLIC_SESSION_STORE",type:"durable_object_namespace",class_name:"PublicSessionStore",namespace_id:"a".repeat(32)},
 {name:"PUBLIC_QUOTA_STORE",type:"durable_object_namespace",class_name:"PublicQuotaStore",namespace_id:"b".repeat(32)},
 {name:"PUBLIC_ADMISSION_LIMITER",type:"ratelimit",namespace_id:"2026112701",simple:{limit:60,period:60}},
 {name:"PUBLIC_READ_LIMITER",type:"ratelimit",namespace_id:"2026112702",simple:{limit:60,period:60}},
 {name:"PUBLIC_SESSION_KEY",type:"secret_text"},
 {name:"LEGACY_BRIDGE",type:"service",service:"znect-ci-bridge"},
 {name:"ZNECT_PUBLIC_SOURCE_SHA",type:"plain_text",text:source}
 ],script_runtime:{migration_tag:"public-v2",compatibility_date:"2026-11-11",compatibility_flags:["nodejs_compat"]}}});
test("public refresh requires both exact source tags and matching bindings",()=>{
 const grant={kind:"upload",sha:refresh.source_sha,deployment:refresh.baseline_deployment,version:refresh.baseline_version,
 prior:{version:refresh.prior_version,source:refresh.prior_source,baseline_source:refresh.baseline_source}};
 const active=refreshMeta(refresh.baseline_version,refresh.baseline_source),prior=refreshMeta(refresh.prior_version,refresh.prior_source);
 assert.match(validatePriorPublicUpload(active,prior,grant),/^[a-f0-9]{64}$/);
 assert.throws(()=>validatePriorPublicUpload(active,{...prior,id:active.id},grant));
 assert.throws(()=>validatePriorPublicUpload(active,{...prior,annotations:{"workers/tag":"d".repeat(40)}},grant));
 const altered=structuredClone(prior);altered.resources.bindings[0].namespace_id="e".repeat(32);
 assert.throws(()=>validatePriorPublicUpload(active,altered,grant));
 const missing=structuredClone(prior);missing.resources.bindings=missing.resources.bindings.filter(x=>x.name!=="LEGACY_BRIDGE");
 assert.throws(()=>validatePriorPublicUpload(active,missing,grant));
});


import {inspectOAuthStaging,stagingWorker,stagingKV,stagingRequestId} from "../deploy/public/oauth-staging-preflight.mjs";
test("E6 staging preflight is exact read-only and never treats billing ambiguity as free capacity",async()=>{
 const q={operation:"oauth_staging_preflight",request_id:stagingRequestId};assert.equal(parseRequest(q),q);
 for(const bad of [{...q,worker:"production"},{...q,activate:true},{...q,request_id:"other"}])assert.throws(()=>parseRequest(bad));
 const paths=[];
 const fake=async(url,init)=>{
  assert.equal(init.method,"GET");assert.equal(init.redirect,"error");assert.equal(new Headers(init.headers).get("authorization"),"Bearer fixture-token");
  const path=new URL(url).pathname.split("/"+"a".repeat(32))[1];paths.push(path);
  const responses={"/subscriptions":[], "/workers/account-settings":{default_usage_model:"bundled"},"/workers/scripts":[{id:"existing-private"}],"/storage/kv/namespaces":[{title:"existing-private-kv",id:"private-id"}],"/workers/durable_objects/namespaces":[{name:"existing-private-do"}]};
  return Response.json({success:true,result:responses[path]});
 };
 const r=await inspectOAuthStaging({account:"a".repeat(32),token:"fixture-token"},fake);
 assert.equal(paths.length,5);assert.equal(r.durable_objects.readable,true);assert.equal(r.durable_objects.count,1);assert.equal(r.workers_plan,"unverified");assert.equal(r.free_capacity_verified,false);assert.equal(r.provisioned,false);assert.equal(r.resource_slots_observed,true);
 assert.doesNotMatch(JSON.stringify(r),/fixture-token|existing-private|private-id/);
 const missing=await inspectOAuthStaging({account:"a".repeat(32),token:"fixture-token"},async()=>new Response(null,{status:403}));assert.equal(missing.resource_slots_observed,false);assert.equal(missing.free_capacity_verified,false);assert.equal(missing.http.billing,403);
 const collision=await inspectOAuthStaging({account:"a".repeat(32),token:"fixture-token"},async(url)=>{
  const path=new URL(url).pathname;
  return Response.json({success:true,result:path.endsWith("/subscriptions")?[{price:0,state:"Provisioned",rate_plan:{id:"WORKERS_FREE"}}]:path.endsWith("/workers/scripts")?[{id:stagingWorker}]:path.endsWith("/storage/kv/namespaces")?[{title:stagingKV}]:{default_usage_model:"free"}});
 });
 assert.equal(collision.workers_plan,"explicit_free_subscription");assert.equal(collision.resource_slots_observed,false);assert.equal(collision.free_capacity_verified,false);
});


import {isStagingCreate,stagingConfig,stagingSource,createRequestId,inspectNewTarget,validateStagingVersion} from "../deploy/public/oauth-staging-create.mjs";
test("E6 consumed create grant is closed; staging config retains SQLite and no existing bindings",async()=>{
 const q={operation:"oauth_staging_create",request_id:createRequestId,source_sha:stagingSource};
 assert.throws(()=>parseRequest(q));assert.equal(isStagingCreate(q),false);
 assert.throws(()=>parseRequest({...q,request_id:"e6-oauth-sqlite-staging-api-20261205"}));
 for(const bad of [{...q,source_sha:"a".repeat(40)},{...q,worker:"production"},{...q,request_id:"other"}])assert.throws(()=>parseRequest(bad));
 const config=stagingConfig("/fixture/src/public-worker.ts");
 assert.equal(config.name,"znect-ci-bridge-public-e6-oauth-staging");assert.equal(config.vars.PUBLIC_OAUTH_STORAGE,"durable-object");
 assert.equal(config.kv_namespaces,undefined);assert.equal(config.services,undefined);assert.equal(config.triggers,undefined);assert.equal(config.vars.PUBLIC_SESSION_KEY,undefined);assert.equal(config.preview_urls,false);
 assert.equal(config.durable_objects.bindings.every(x=>!x.script_name&&!x.environment),true);
 const bindings=[...Object.entries(config.vars).map(([name,text])=>({name,type:"plain_text",text})),{name:"PUBLIC_SESSION_KEY",type:"secret_text"},...config.durable_objects.bindings.map((x,i)=>({...x,type:"durable_object_namespace",namespace_id:String(i+1).repeat(32)})),...config.ratelimits.map(x=>({...x,type:"ratelimit"}))];
 const version={resources:{bindings,script_runtime:{migration_tag:"public-v2",compatibility_flags:config.compatibility_flags}}};
 assert.equal(validateStagingVersion(version),true);
 assert.throws(()=>validateStagingVersion({resources:{...version.resources,bindings:[...bindings,{name:"LEGACY_BRIDGE",type:"service"}]}}));
 const fake=async(url,init)=>{assert.equal(init.method,"GET");const path=new URL(url).pathname;return Response.json({success:true,result:path.endsWith("/workers/subdomain")?{subdomain:"znect699"}:[{id:config.name}]});};
 await assert.rejects(inspectNewTarget({account:"a".repeat(32),token:"fixture"},fake),/already exists/);
});


import {stagingCliDiagnostic} from "../deploy/public/oauth-staging-create.mjs";
test("staging CLI diagnostics report only fixed categories and numeric error codes",()=>{
 const d=stagingCliDiagnostic({status:1,stderr:"Cloudflare API request failed: Authentication error [code: 10000] HTTP 403\nAuthorization: Bearer fixture-secret\nsecret=private"});
 assert.deepEqual(d,{exit_status:1,codes:[10000],http:[403],categories:["authorization","api_request"]});
 assert.doesNotMatch(JSON.stringify(d),/fixture-secret|Bearer|private/);
 assert.equal(stagingCliDiagnostic({}).exit_status,null);
});


import {stagingUploadMetadata} from "../deploy/public/oauth-staging-create.mjs";
test("staging API metadata uses a single initial SQLite migration and no inherited bindings",()=>{
 const m=stagingUploadMetadata("a".repeat(64));
 assert.equal(m.main_module,"index.js");assert.deepEqual(m.migrations,{new_tag:"public-v2",new_sqlite_classes:["PublicSessionStore","PublicQuotaStore"]});
 assert.equal(m.keep_bindings,undefined);assert.equal(m.bindings.filter(b=>b.type==="secret_text").length,1);
 assert.equal(m.bindings.filter(b=>b.type==="durable_object_namespace").every(b=>!b.namespace_id&&!b.script_name&&!b.environment),true);
 assert.equal(m.bindings.some(b=>["service","kv_namespace"].includes(b.type)),false);
 assert.throws(()=>stagingUploadMetadata("wrong"));
});

import {readFileSync} from "node:fs";
test("staging creation uses a separate temporary token and fails closed without it",()=>{
 const workflow=readFileSync(new URL("../../../.github/workflows/znect-cloudflare-control.yml",import.meta.url),"utf8");
 const step=name=>{
  const marker="      - name: "+name+"\n";
  const start=workflow.indexOf(marker);
  assert.notEqual(start,-1);
  const end=workflow.indexOf("\n      - name: ",start+marker.length);
  return workflow.slice(start,end<0?undefined:end);
 };
 const normal=step("Execute scoped request");
 const staging=step("Create isolated E6 staging with dedicated temporary token");
 assert.ok(normal.includes("steps.request.outputs.operation != 'oauth_staging_create'"));
 assert.ok(normal.includes("secrets.CLOUDFLARE_API_TOKEN"));
 assert.ok(!normal.includes("secrets.CLOUDFLARE_STAGING_API_TOKEN"));
 assert.ok(staging.includes("if: steps.request.outputs.operation == 'oauth_staging_create'"));
 assert.ok(staging.includes("CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_STAGING_API_TOKEN }}"));
 assert.ok(!staging.includes("secrets.CLOUDFLARE_API_TOKEN"));
 assert.ok(staging.includes('if [[ -z "$CLOUDFLARE_API_TOKEN" ]]; then'));
 assert.ok(staging.indexOf("exit 1")<staging.indexOf("node plugins/znect-ci-bridge/deploy/public/github-control.mjs"));
 const update=workflow.slice(workflow.indexOf("  staging_update_upload:\n"),workflow.indexOf("  staging_activate:\n"));
 assert.ok(update.includes("[cibridge-staging-update]"));
 assert.ok(update.includes("secrets.CLOUDFLARE_STAGING_API_TOKEN"));
 assert.ok(!update.includes("secrets.CLOUDFLARE_API_TOKEN"));
 assert.ok(update.includes("deploy/public/staging-update.mjs"));
 const activation=workflow.slice(workflow.indexOf("  staging_activate:\n"),workflow.indexOf("  staging_binary_preview:\n"));
 assert.ok(activation.includes("[cibridge-staging-activate]"));
 assert.ok(activation.includes("secrets.CLOUDFLARE_STAGING_API_TOKEN"));
 assert.ok(!activation.includes("secrets.CLOUDFLARE_API_TOKEN"));
 assert.ok(activation.includes("deploy/public/staging-activate.mjs"));
 // Match exact job blocks rather than letting an old slice include later jobs.
 const jobs=new Map([...workflow.matchAll(/^  ([a-z_]+):\n([\s\S]*?)(?=^  [a-z_]+:\n|(?![\s\S]))/gm)].map(m=>[m[1],m[2]]));
 const trial=jobs.get("staging_binary_preview"),inspect=jobs.get("staging_observability_inspect"),delivery=jobs.get("staging_route_delivery");
 assert.ok(trial.includes("[cibridge-binary-preview]")&&trial.includes("deploy/public/staging-binary-preview.mjs"));
 assert.ok(trial.includes("secrets.CLOUDFLARE_STAGING_API_TOKEN")&&!trial.includes("secrets.CLOUDFLARE_API_TOKEN"));
 assert.ok(inspect.includes("[cibridge-staging-observability]")&&inspect.includes("deploy/public/staging-observability-inspect.mjs"));
 assert.ok(inspect.includes("secrets.CLOUDFLARE_STAGING_API_TOKEN")&&!inspect.includes("secrets.CLOUDFLARE_API_TOKEN"));
 assert.ok(inspect.includes("Validate exact fresh request")&&inspect.includes("--self-test")&&inspect.includes("Read current isolated staging settings without modification"));
 assert.ok(inspect.indexOf("--self-test")<inspect.indexOf("secrets.CLOUDFLARE_STAGING_API_TOKEN"));
 assert.ok(delivery.includes("[cibridge-staging-route-delivery]")&&delivery.includes("deploy/public/staging-route-delivery.mjs"));
 assert.ok(delivery.includes("secrets.CIRCLECI_ACCEPTANCE_TOKEN")&&!delivery.includes("secrets.CLOUDFLARE_API_TOKEN")&&!delivery.includes("secrets.CLOUDFLARE_STAGING_API_TOKEN"));
 assert.ok(jobs.get("control").includes("!contains(github.event.head_commit.message, '[cibridge-staging-observability]')"));
 assert.ok(jobs.get("control").includes("!contains(github.event.head_commit.message, '[cibridge-staging-route-delivery]')"));
 const schema=jobs.get("staging_metrics_schema");
 assert.ok(schema.includes("[cibridge-staging-metrics-schema]")&&schema.includes("deploy/public/staging-metrics-schema.mjs"));
 assert.ok(schema.includes("secrets.CLOUDFLARE_STAGING_API_TOKEN")&&!schema.includes("secrets.CLOUDFLARE_API_TOKEN")&&!schema.includes("secrets.CIRCLECI_ACCEPTANCE_TOKEN"));
 assert.ok(schema.indexOf("--self-test")<schema.indexOf("secrets.CLOUDFLARE_STAGING_API_TOKEN"));
 assert.ok(jobs.get("control").includes("!contains(github.event.head_commit.message, '[cibridge-staging-metrics-schema]')"));
 const expected=["staging_update_upload","staging_activate","staging_binary_preview","staging_observability_inspect","staging_metrics_schema","control"].sort();
 const actual=[...jobs].filter(([,body])=>body.includes("secrets.CLOUDFLARE_STAGING_API_TOKEN")).map(([name])=>name).sort();
 assert.deepEqual(actual,expected);
 for(const name of expected)assert.equal(jobs.get(name).split("secrets.CLOUDFLARE_STAGING_API_TOKEN").length,2,name);
 assert.equal(workflow.split("secrets.CLOUDFLARE_STAGING_API_TOKEN").length,expected.length+1);
});

test("HOLD is inert, strict and cannot create an upload grant",()=>{
 const value={operation:"hold",reason:"One-shot request retired."};
 assert.deepEqual(parseRequest(value),value);
 assert.throws(()=>makeGrant({},value));
 for(const bad of [{operation:"hold"},{...value,request_id:"old"},{...value,source_sha:sha},{...value,reason:""},{...value,reason:" "},{...value,reason:42},{...value,reason:"x".repeat(1025)},{...value,reason:"a\nb"}])assert.throws(()=>parseRequest(bad));
});
