// Explicit operator diagnostic, fixed provider origin and read-only routes.
 // No raw response bodies, names, UUIDs, URLs, credentials or provider messages are logged.
import {readFileSync} from "node:fs";
const request=JSON.parse(readFileSync(".github/znect-cloudflare-request.json","utf8"));
if(request.operation!=="acceptance"||process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_REPOSITORY!=="Znect-god/znect-all-plugins"||process.env.GITHUB_REF!=="refs/heads/ci-bridge-dev")throw Error("Unauthorized diagnostic");
const token=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
const orgName="znect-god",projectName="znect-build",slug="gh/Znect-god/znect-build",uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const result={};let limited=false;
const eq=(a,b)=>typeof a==="string"&&a.toLowerCase()===b.toLowerCase();
const fieldKeys=(o,keys)=>Object.fromEntries(keys.map(k=>[k,typeof o?.[k]]));
async function get(label,path,params={},v2=false){
 if(limited){result[label]={skipped:"rate_limit"};return null;}
 if(!token){result[label]={skipped:"no_token"};return null;}
 try{
  const u=new URL(path,"https://circleci.com");for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
  const r=await fetch(u,{method:"GET",headers:{...(v2?{"Circle-Token":token}:{Authorization:"Bearer "+token}),Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
  result[label]={http:r.status};if(r.status===429)limited=true;
  if(!r.ok){await r.body?.cancel();return null;}
  const reader=r.body.getReader(),chunks=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>4000000){await reader.cancel();result[label].bounded=false;return null;}chunks.push(value);}}finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 }catch{result[label]={...result[label],error:"network_or_parse"};return null;}
}
function projectRows(label,d,ids=[]){
 const rows=Array.isArray(d?.data)?d.data:null;if(!rows)return;
 const known=rows.filter(p=>eq(p?.attributes?.name,projectName)||eq(p?.attributes?.slug,slug)||ids.includes(p?.id));
 Object.assign(result[label],{count:rows.length,next_type:typeof d?.page?.next,target_count:known.length,with_slug:rows.filter(p=>typeof p?.attributes?.slug==="string").length,with_name:rows.filter(p=>typeof p?.attributes?.name==="string").length,valid_ids:rows.filter(p=>uuid.test(p?.id||"")).length,attribute_fields:fieldKeys((known[0]||rows[0])?.attributes,["name","slug","vcs_url","organization_id","organization_name","repository","vcs_info","vcs_type"]),reference_fields:fieldKeys((known[0]||rows[0])?.references,["org","organization","repository"])});
}
const orgs=await get("v3_orgs","/api/v3/orgs",{"page[limit]":"50"});
const matches=(orgs?.data||[]).filter(o=>eq(o?.attributes?.name,orgName)||eq(o?.attributes?.slug,"gh/"+orgName)||eq(o?.attributes?.slug,"github/"+orgName));
if(result.v3_orgs)Object.assign(result.v3_orgs,{count:Array.isArray(orgs?.data)?orgs.data.length:null,matching:matches.length,matching_with_slug:matches.filter(o=>typeof o.attributes.slug==="string").length});
const v2=await get("v2_exact","/api/v2/project/"+slug,{},true);
if(v2)Object.assign(result.v2_exact,{id_valid:uuid.test(v2.id||""),org_id_valid:uuid.test(v2.organization_id||""),slug_matches:eq(v2.slug,slug),name_matches:eq(v2.name,projectName),fields:fieldKeys(v2,["name","slug","organization_id","organization_name","vcs_info"])});
const ids=uuid.test(v2?.id||"")?[v2.id]:[];
const exact=await get("v3_exact","/api/v3/projects",{"filter[slug]":slug});projectRows("v3_exact",exact,ids);
const following=await get("v3_following","/api/v3/projects",{"filter[following]":"true","page[limit]":"50"});projectRows("v3_following",following,ids);
const orgIds=[...new Set([...matches.map(o=>o.id),v2?.organization_id].filter(v=>uuid.test(v||"")))].slice(0,3);
for(const [i,id] of orgIds.entries()){
 for(const [suffix,filter] of [["all",{}],["name",{"filter[name]":projectName}],["following",{"filter[following]":"true"}]]){
  const label="org_"+i+"_"+suffix,d=await get(label,"/api/v3/projects",{"filter[org_id]":id,"page[limit]":"50",...filter});projectRows(label,d,ids);result[label].matches_v2_org=id===v2?.organization_id;
 }
}
const followed=await get("v1_followed","/api/v1.1/projects",{},true);
if(Array.isArray(followed))Object.assign(result.v1_followed,{count:followed.length,org_matches:followed.filter(p=>eq(p?.username,orgName)).length,target_matches:followed.filter(p=>eq(p?.username,orgName)&&eq(p?.reponame,projectName)).length,github_type:followed.filter(p=>p?.vcs_type==="github").length});

// Compare the real legacy configuration, without exposing identifiers or sharing
// its provider credential. Only the operator's separately supplied PAT is used
// in all CircleCI queries above and below.
const oldKey=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN;
const oldOrigin="https://znect-ci-bridge.znect699.workers.dev";
async function original(label,path,params={}){
 if(!oldKey){result[label]={skipped:"no_key"};return null;}
 try{
  const u=new URL(path,oldOrigin);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
  const r=await fetch(u,{method:"GET",headers:{Authorization:"Bearer "+oldKey,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(20000)});
  result[label]={http:r.status};
  if(!r.ok){await r.body?.cancel();return null;}
  const reader=r.body.getReader(),chunks=[];let n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>1000000){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 }catch{result[label]={...result[label],error:"network_or_parse"};return null;}
}
const catalog=await original("old_projects","/api/v1/projects");
const oldRows=Array.isArray(catalog?.projects)?catalog.projects:[];
const build=oldRows.find(p=>[p?.name,p?.id].some(v=>typeof v==="string"&&v.toLowerCase().replace(/[^a-z0-9]/g,"")==="znectbuild"));
result.old_projects={...result.old_projects,count:oldRows.length,build_found:!!build};
const connection=build?.connections?.find(c=>c?.provider==="circleci");
if(build&&connection){
 const params={project_id:build.id,connection_id:connection.id};
 const status=await original("old_provider_status","/api/v1/status",params);
 if(status)Object.assign(result.old_provider_status,{connected:status.connected===true,available:status.provider_availability==="available"});
 const correlations=await original("old_project_identity","/api/v1/event-correlations",{...params,event_limit:"1",run_limit:"1"});
 const exactSlug=correlations?.connection?.project_slug;
 if(typeof exactSlug==="string"&&/^(?:gh|github|circleci)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(exactSlug)&&!exactSlug.split("/").some(v=>v==="."||v==="..")){
  Object.assign(result.old_project_identity,{slug_type:exactSlug.split("/")[0],matches_manual:eq(exactSlug,slug),opaque_org_matches:matches.some(o=>o.id===exactSlug.split("/")[1])});
  const oldV2=await get("pat_exact_original_slug","/api/v2/project/"+exactSlug.split("/").map(encodeURIComponent).join("/"),{},true);
  if(oldV2)Object.assign(result.pat_exact_original_slug,{id_valid:uuid.test(oldV2.id||""),org_matches:matches.some(o=>o.id===oldV2.organization_id)});
  const oldV3=await get("pat_v3_original_slug","/api/v3/projects",{"filter[slug]":exactSlug});projectRows("pat_v3_original_slug",oldV3);
  const resolved=oldV2?.id||oldV3?.data?.[0]?.id;
  if(uuid.test(resolved||"")){const runs=await get("pat_original_runs","/api/v3/runs",{"filter[project_id]":resolved,"page[limit]":"1"});if(runs)result.pat_original_runs.count=Array.isArray(runs.data)?runs.data.length:null;}
 }
}
const collaborations=await get("v2_collaborations","/api/v2/me/collaborations",{},true);
if(Array.isArray(collaborations))Object.assign(result.v2_collaborations,{count:collaborations.length,matching:collaborations.filter(o=>eq(o?.name,orgName)||eq(o?.slug,"gh/"+orgName)||eq(o?.slug,"github/"+orgName)).length,matching_v3_ids:collaborations.filter(o=>matches.some(m=>m.id===o.id)).length});
for(const [i,orgSlug] of [...new Set(["gh/Znect-god","github/Znect-god",...matches.map(o=>"circleci/"+o.id)])].slice(0,4).entries()){
 const label="v2_org_"+i,info=await get(label,"/api/v2/organization/"+orgSlug,{},true);
 if(info)Object.assign(result[label],{id_valid:uuid.test(info.id||""),matches_v3:matches.some(o=>o.id===info.id),slug_type:typeof info.slug==="string"&&/^(gh|github|circleci)\//.test(info.slug)?info.slug.split("/")[0]:"other"});
 const pl="v2_pipelines_"+i,pipe=await get(pl,"/api/v2/pipeline",{"org-slug":orgSlug,"mine":"false"},true);
 if(Array.isArray(pipe?.items))Object.assign(result[pl],{count:pipe.items.length,distinct_slugs:new Set(pipe.items.map(p=>p?.project_slug).filter(v=>typeof v==="string")).size,matching_manual:pipe.items.filter(p=>eq(p?.project_slug,slug)).length});
}

// Known completed workflows from authenticated GitHub commit status records.
// Exact identities, not guessed project UUIDs. No provider data printed.
for(const [i,id] of ["ed45228c-d553-4181-b812-164d73e691a0","2da59b0a-46b8-47e8-bbfe-5077f962f01e"].entries()){
 const label="known_workflow_"+i,w=await get(label,"/api/v2/workflow/"+id,{},true);
 if(w){const s=w.project_slug;
  Object.assign(result[label],{identity_matches:w.id===id,pipeline_id_valid:uuid.test(w.pipeline_id||""),slug_matches_manual:eq(s,slug),slug_kind:typeof s==="string"&&/^(gh|github|circleci)\//.test(s)?s.split("/")[0]:"other"});
  if(typeof s==="string"&&/^(gh|github|circleci)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(s)&&!s.split("/").some(v=>v==="."||v==="..")){
   const p=await get(label+"_project","/api/v2/project/"+s.split("/").map(encodeURIComponent).join("/"),{},true);
   if(p)Object.assign(result[label+"_project"],{id_valid:uuid.test(p.id||""),org_matches:matches.some(o=>o.id===p.organization_id)});
  }
  if(uuid.test(w.pipeline_id||"")){const p=await get(label+"_pipeline","/api/v2/pipeline/"+w.pipeline_id,{},true);if(p)Object.assign(result[label+"_pipeline"],{id_matches:p.id===w.pipeline_id,slug_matches_workflow:p.project_slug===s});}
 }
}
const me=await get("v2_me","/api/v2/me",{},true);if(me)Object.assign(result.v2_me,{id_valid:uuid.test(me.id||""),login_matches_owner:eq(me.login,orgName),has_login:typeof me.login==="string"});
// v3 run listing requires documented project scope; do not treat an unsupported caller-only filter as evidence of lost access.
// Compare the developer guide's minimal query (no optional pagination/filter fields), and documented OAuth alias.
for(const [i,o] of matches.entries()){
 const label="minimal_org_"+i,p=await get(label,"/api/v3/projects",{"filter[org_id]":o.id});projectRows(label,p);
}
const aliasSlug="github/Znect-god/znect-build";
const aliasV3=await get("v3_github_alias","/api/v3/projects",{"filter[slug]":aliasSlug});projectRows("v3_github_alias",aliasV3,ids);
const aliasV2=await get("v2_github_alias","/api/v2/project/"+aliasSlug,{},true);
if(aliasV2)Object.assign(result.v2_github_alias,{id_valid:uuid.test(aliasV2.id||""),org_matches:matches.some(o=>o.id===aliasV2.organization_id)});
console.log(JSON.stringify({catalog_diagnostics:result}));
