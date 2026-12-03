// Read-only inspection of the original Worker; never log bindings' values.
import {readFileSync} from "node:fs";
const req=JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8"));
if(process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-dev"||req.operation!=="inspect"||req.request_id!=="inspect-original-for-artifact-fix-20261130")throw Error("unauthorized");
const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
if(!/^[a-f0-9]{32}$/i.test(account||"")||!token)throw Error("missing_credentials");
const name="znect-ci-bridge",base="https://api.cloudflare.com/client/v4/accounts/"+account+"/workers/scripts/"+name;
async function get(path){const r=await fetch(base+path,{headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(20000)});if(!r.ok){await r.body?.cancel();throw Error("http_"+r.status);}const v=await r.json();if(v.success!==true)throw Error("invalid_api");return v.result;}
const deployments=await get("/deployments?per_page=1");
const active=deployments.deployments?.[0]??deployments[0];
if(!active||active.versions?.length!==1||active.versions[0].percentage!==100)throw Error("ambiguous_active");
const versionId=active.versions[0].version_id;
const [version,latest,schedules,subdomain]=await Promise.all([get("/versions/"+versionId),get("/versions?per_page=1"),get("/schedules"),get("/subdomain")]);
const raw=version.resources?.bindings,bindings=Array.isArray(raw)?raw:raw?.bindings;
if(!Array.isArray(bindings))throw Error("bindings_unknown");
const safe=s=>typeof s==="string"&&/^[A-Za-z0-9_.:-]{1,128}$/.test(s)?s:null;
const rt=version.resources?.script_runtime||{};
const result={deployment_id:active.id,active_version_id:versionId,latest_version_id:latest.items?.[0]?.id,annotations:Object.fromEntries(Object.entries(version.annotations||{}).filter(([k,v])=>/tag|source/i.test(k)&&typeof v==="string"&&/^[a-f0-9]{40}$/.test(v))),bindings:bindings.map(b=>({name:safe(b.name),type:safe(b.type),...(b.type==="durable_object_namespace"?{class_name:safe(b.class_name),local:!b.script_name||b.script_name===name,namespace_present:/^[a-f0-9]{32}$/i.test(b.namespace_id||"")}:{}),...(b.type==="ratelimit"?{namespace_id:safe(b.namespace_id),limit:b.simple?.limit,period:b.simple?.period}:{}),...(b.name==="ZNECT_PUBLIC_SOURCE_SHA"&&/^[a-f0-9]{40}$/.test(b.text||"")?{source_sha:b.text}:{})})),runtime:{compatibility_date:rt.compatibility_date,compatibility_flags:rt.compatibility_flags,migration_tag:rt.migration_tag},schedule_count:schedules.schedules?.length,cron_matches:schedules.schedules?.length===1&&schedules.schedules[0].cron==="* * * * *",workers_dev:subdomain.enabled,preview_urls:subdomain.previews_enabled};
console.log(JSON.stringify({legacy_baseline:result}));
