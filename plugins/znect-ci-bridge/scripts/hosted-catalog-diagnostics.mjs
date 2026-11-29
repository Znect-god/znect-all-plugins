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
console.log(JSON.stringify({catalog_diagnostics:result}));
