// Read-only CircleCI catalog discovery for authorized setup and isolated public sessions. No registry writes.
import {circleV3Get,isCircleCiUuid,CircleCiV3HttpError,resolveCircleCiProject,getCircleCiV2Project} from "./circleci-v3";
import {isCircleCiProjectSlug} from "./registry";
import {NetworkBudget,CircleCiRateLimitError} from "./network-budget";
import {redactKnownSecrets,fetchWithSafeErrors,readBoundedJson,discardResponseBody,retryAfterSeconds} from "./security";
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const orgSlug=/^(?:gh|github|circleci|bb|bitbucket)\/[A-Za-z0-9_.-]{1,120}$/;
const uuid=(v:unknown):v is string=>typeof v==="string"&&isCircleCiUuid(v);
function apiSlug(v:string){return v.replace(/^github\//,"gh/").replace(/^bitbucket\//,"bb/");}
function canonical(v:string){const slug=apiSlug(v);return slug.startsWith("circleci/")?slug:slug.toLowerCase();}
export function organizationHint(raw:unknown):string|null{
 if(raw===undefined||raw==="")return null;
 if(typeof raw!=="string"||raw.length>1024)throw Error("invalid_discovery");
 const text=raw.trim();
 if(!text)return null;
 if(orgSlug.test(text)&&!text.endsWith("/.")&&!text.endsWith("/.."))return apiSlug(text);
 let u:URL;try{u=new URL(text);}catch{throw Error("invalid_discovery");}
 if(u.origin!=="https://app.circleci.com"||u.username||u.password||u.hash)throw Error("invalid_discovery");
 if(u.pathname==="/pipelines"||u.pathname==="/pipelines/"||u.pathname==="/")return null;
 const match=/^\/(?:pipelines|settings\/organization)\/(gh|github|circleci|bb|bitbucket)\/([A-Za-z0-9_.-]{1,120})\/?$/.exec(u.pathname)
  ||/^\/pipelines\/(gh|github|circleci|bb|bitbucket)\/([A-Za-z0-9_.-]{1,120})\/[A-Za-z0-9_.-]{1,120}\/?$/.exec(u.pathname);
 if(!match||[".",".."].includes(match[2]))throw Error("invalid_discovery");
 return apiSlug(match[1]+"/"+match[2]);
}
export function discoveryInput(raw:unknown){
 if(!record(raw)||Object.keys(raw).some(k=>!["circleToken","organization","orgId","name"].includes(k)))throw Error("invalid_discovery");
 const hint=organizationHint(raw.organization);
 if(raw.orgId!==undefined&&!uuid(raw.orgId))throw Error("invalid_discovery");
 if(raw.name!==undefined&&(typeof raw.name!=="string"||raw.name.length>120||!raw.orgId||/[\x00-\x1f\x7f]/.test(raw.name)))throw Error("invalid_discovery");
 if(raw.circleToken!==undefined&&(typeof raw.circleToken!=="string"||raw.circleToken.length<8||raw.circleToken.length>512||!/^[!-~]+$/.test(raw.circleToken)))throw Error("invalid_discovery");
 return {hint,orgId:raw.orgId as string|undefined,name:typeof raw.name==="string"?raw.name.trim():"",circleToken:raw.circleToken as string|undefined};
}
async function collect(token:string,route:"orgs"|"projects",query:Record<string,string>,budget:NetworkBudget){
 const rows:Record<string,unknown>[]=[],seen=new Set<string>(),cursors=new Set<string>();
 let cursor:string|undefined;
 for(let n=0;n<12;n++){
  const q=new URLSearchParams({...query,"page[limit]":"50"});
  if(cursor)q.set("page[cursor]",cursor);
  const page=await circleV3Get<unknown>(token,"/api/v3/"+route+"?"+q,budget);
  if(!record(page)||!Array.isArray(page.data)||page.data.length>50||(page.page!==undefined&&page.page!==null&&!record(page.page)))throw Error("invalid_catalog");
  for(const item of page.data){
   if(!record(item)||!uuid(item.id)||seen.has(item.id)||!record(item.attributes))throw Error("invalid_catalog");
   seen.add(item.id);rows.push(item);
  }
  // The project endpoint explicitly documents absence of next as end-of-list.
  // For orgs, absent pagination metadata is not proof of completeness except for exact slug resolution.
  if(!record(page.page)||!Object.prototype.hasOwnProperty.call(page.page,"next"))return {rows:rows.slice(0,200),complete:rows.length<=200&&(route==="projects"||!!query["filter[slug]"])};
  const next=page.page.next;
  if(next!==null&&(typeof next!=="string"||!next||next.length>4096||cursors.has(next)))throw Error("invalid_catalog");
  if(rows.length>=200)return {rows:rows.slice(0,200),complete:rows.length===200&&next===null};
  if(next===null)return {rows,complete:true};
  cursors.add(next);cursor=next;
 }
 return {rows,complete:false};
}
// The v2 collaborations catalog includes repository collaborators not necessarily
// returned by the v3 membership list. It is an authenticated GET to a fixed URL.
async function collaborations(token:string,budget:NetworkBudget){
 const r=await fetchWithSafeErrors("https://circleci.com/api/v2/me/collaborations",{method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(15000)},"CircleCI API",budget);
 if(!r.ok){
  const status=r.status,retry=retryAfterSeconds(r.headers.get("retry-after"));
  await discardResponseBody(r);
  if(status===429){const error=new CircleCiRateLimitError(retry);budget.markRateLimit(error);throw error;}
  throw new CircleCiV3HttpError(status,"CircleCI collaboration catalog request failed");
 }
 const data=await readBoundedJson<unknown>(r,1000000,budget);
 if(!Array.isArray(data))throw Error("invalid_catalog");
 const rows:Record<string,unknown>[]=[],seen=new Set<string>();
 for(const item of data){
  if(!record(item)||!uuid(item.id)||typeof item.slug!=="string"||!orgSlug.test(item.slug))throw Error("invalid_catalog");
  if(seen.has(item.id))continue;
  seen.add(item.id);rows.push({id:item.id,attributes:{slug:item.slug,name:item.name}});
  if(rows.length>200)break;
 }
 return {rows:rows.slice(0,200),complete:rows.length<=200};
}
// Compatibility for classic GitHub projects absent from the v3 org index.
 // The followed-project list is only a source of candidate slugs. Each candidate
 // must be independently resolved by v2 and match the selected organization UUID.
 async function followedClassic(token:string,org:VerifiedOrganization,name:string,budget:NetworkBudget){
  const owner=/^(?:gh|github)\/([A-Za-z0-9_.-]+)$/.exec(org.slug)?.[1]||(/^[A-Za-z0-9_.-]+$/.test(org.name)?org.name:"");
  if(!owner)return {rows:[],complete:false};
  const r=await fetchWithSafeErrors("https://circleci.com/api/v1.1/projects",{method:"GET",headers:{"Circle-Token":token,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(15000)},"CircleCI API",budget);
  if(!r.ok){const status=r.status,retry=retryAfterSeconds(r.headers.get("retry-after"));await discardResponseBody(r);if(status===429){const error=new CircleCiRateLimitError(retry);budget.markRateLimit(error);throw error;}throw new CircleCiV3HttpError(status,"CircleCI followed project catalog failed");}
  const data=await readBoundedJson<unknown>(r,1000000,budget);
  if(!Array.isArray(data))throw Error("invalid_catalog");
  const rows:Record<string,unknown>[]=[],seen=new Set<string>(),slugs=new Set<string>();
  let attempts=0;
  for(const item of data){
   if(!record(item)||item.vcs_type!=="github"||typeof item.username!=="string"||item.username.toLowerCase()!==owner.toLowerCase()||typeof item.reponame!=="string"||!/^[A-Za-z0-9_.-]+$/.test(item.reponame)||name&&!item.reponame.toLowerCase().includes(name.toLowerCase()))continue;
   const slug="gh/"+item.username+"/"+item.reponame;
   if(!isCircleCiProjectSlug(slug)||slugs.has(slug.toLowerCase()))continue;
   if(attempts>=16||budget.snapshot().limit_reached||budget.snapshot().requests_used>=budget.snapshot().max_requests)break;
   attempts++;slugs.add(slug.toLowerCase());
   try{const p=await getCircleCiV2Project(token,slug,budget),a=p.attributes||{};
    if(a.organization_id!==org.id||seen.has(p.id))continue;
    seen.add(p.id);rows.push({id:p.id,attributes:{slug:a.slug,name:typeof a.name==="string"?a.name:item.reponame}});
   }catch(e){if(e instanceof CircleCiRateLimitError||e instanceof CircleCiV3HttpError&&e.status===401)throw e;}
  }
  // Following is a subset, never report the entire organization as enumerated.
  return {rows,complete:false};
 }
 export class DiscoveryError extends Error {
 readonly code:string;
 readonly httpStatus:number|null;
 readonly retryAfterSeconds:number|null;
 constructor(readonly stage:"organizations"|"projects",error:unknown){
  super("CircleCI discovery failed");
  this.httpStatus=error instanceof CircleCiV3HttpError?error.status:error instanceof CircleCiRateLimitError?429:null;
  this.retryAfterSeconds=error instanceof CircleCiRateLimitError?error.retryAfterSeconds:null;
  this.code=this.httpStatus===401?"circleci_token_invalid":this.httpStatus===403?"circleci_access_denied":this.httpStatus===429?"rate_limited":this.httpStatus===400?"circleci_request_rejected":this.httpStatus===404?"circleci_not_found":this.httpStatus!==null?"circleci_upstream_error":error instanceof Error&&error.message==="invalid_catalog"?"circleci_catalog_invalid":error instanceof Error&&error.message==="organization_not_visible"?"circleci_org_not_visible":"circleci_discovery_failed";
 }
}
type VerifiedOrganization={id:string;name:string;slug:string};
// verifiedOrg is internal only: a row from the same token's authenticated catalog
// within this request. Never pass an organization supplied by a browser here.
export async function discoverCatalog(token:string,input:ReturnType<typeof discoveryInput>,secrets:Parameters<typeof redactKnownSecrets>[1],budget=new NetworkBudget({requests:24,bytes:4*1024*1024,ms:45000}),verifiedOrg?:VerifiedOrganization){
 const safe=(v:unknown,max:number)=>typeof v==="string"&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v)&&redactKnownSecrets(v,{...secrets,CIRCLECI_TOKEN:token})===v?v.trim():"";
 let organizations:VerifiedOrganization[],complete:boolean;
 if(verifiedOrg){
  if(input.orgId!==verifiedOrg.id||input.hint)throw new DiscoveryError("organizations",Error("organization_not_visible"));
  organizations=[verifiedOrg];complete=true;
 }else{
 let orgs:Awaited<ReturnType<typeof collect>>;
 let orgV3Error:CircleCiV3HttpError|undefined;
 try{orgs=await collect(token,"orgs",input.hint?{"filter[slug]":input.hint}:{},budget);}
 catch(e){
  // A legacy collaboration can be accessible through v2 even when the v3
  // organization catalog is unavailable. Use the same token, never bypass
  // provider authentication, and do not retry 401, 429 or malformed data.
  if(!(e instanceof CircleCiV3HttpError)||![403,404].includes(e.status))throw new DiscoveryError("organizations",e);
  orgV3Error=e;orgs={rows:[],complete:false};
 }
 // An exact lookup may resolve a legacy organization that is absent from membership enumeration.
 const normalizeOrganizations=(rows:Record<string,unknown>[],exactFilter=false)=>rows.map(item=>{
  const a=item.attributes as Record<string,unknown>;
  // An exact authenticated v3 slug filter can return a single row without
  // the redundant slug attribute. Never apply this to an unfiltered fallback.
  const slug=safe(a.slug,256)||((exactFilter&&rows.length===1&&a.slug===undefined)?input.hint||"":"");
  return {id:item.id as string,name:safe(a.name,160)||slug||item.id as string,slug:orgSlug.test(slug)?slug:""};
 }).filter(org=>!input.hint||org.slug&&canonical(org.slug)===canonical(input.hint));
 organizations=normalizeOrganizations(orgs.rows,!!input.hint&&!orgV3Error&&orgs.complete);
 complete=orgs.complete;
 if(!organizations.length||input.orgId&&!organizations.some(o=>o.id===input.orgId)){
  try{
   const fallback=await collaborations(token,budget),extra=normalizeOrganizations(fallback.rows);
   const seen=new Set(organizations.map(o=>o.id));
   for(const o of extra)if(!seen.has(o.id)){seen.add(o.id);organizations.push(o);}
   if(orgV3Error&&!organizations.length)throw orgV3Error;
   complete=!orgV3Error&&organizations.length<=200&&fallback.complete&&(!orgs.rows.length||orgs.complete);
   organizations=organizations.slice(0,200);
  }catch(e){throw new DiscoveryError("organizations",e);}
 }
 }
 if(!input.orgId)return {organizations,projects:[],complete};
 const org=organizations.find(o=>o.id===input.orgId);
 if(!org)throw new DiscoveryError("organizations",Error("organization_not_visible"));
 let page:Awaited<ReturnType<typeof collect>>;
 let primaryError:unknown;
 try{page=await collect(token,"projects",{"filter[org_id]":org.id,...(input.name?{"filter[name]":input.name}:{})},budget);}
 catch(e){if(!(e instanceof CircleCiV3HttpError)||e.status!==404)throw new DiscoveryError("projects",e);primaryError=e;page={rows:[],complete:false};}
 if(!page.rows.length){
  try{const fallback=await followedClassic(token,org,input.name,budget);if(fallback.rows.length)page=fallback;else if(primaryError)throw primaryError;}
  catch(e){if(e instanceof CircleCiRateLimitError||e instanceof CircleCiV3HttpError&&e.status===401||primaryError)throw new DiscoveryError("projects",e);}
 }
 // Some real v3 catalog rows contain only a name and UUID. Recover a
 // candidate slug for classic GitHub projects, then verify the exact UUID.
 // Never infer an opaque CircleCI slug from a project display name.
 const projects:{id:string;name:string;circleProject:string;repository:string}[]=[];
 let remaining=16,unresolvedByBudget=false;
 const budgetExhausted=()=>{const state=budget.snapshot();return state.limit_reached||state.requests_used>=state.max_requests;};
 for(const item of page.rows){
  const a=item.attributes as Record<string,unknown>,id=item.id as string,name=safe(a.name,160);
  let slug=safe(a.slug,256),verifiedRepository="";
  if(!isCircleCiProjectSlug(slug)){
   slug="";
   const classic=/^(?:gh|github)\/([A-Za-z0-9_.-]+)$/.exec(org.slug);
   // A v3 org resource can omit slug. Its name is only a candidate, never
   // evidence of identity: the authenticated v2/v3 project ID must match.
   const owner=classic?.[1]||(/^[A-Za-z0-9_.-]+$/.test(org.name)?org.name:"");
   const candidates=owner&&/^[A-Za-z0-9_.-]+$/.test(name)&&name!=="."&&name!==".."?["gh/"+owner+"/"+name,"github/"+owner+"/"+name]:[];
   // Documented opaque project slug for GitHub App integrations.
   candidates.push("circleci/"+org.id+"/"+id);
   // An exact detail response may provide a slug absent from list results.
   if(remaining>0&&!budgetExhausted()){
    remaining--;
    try{
     const detail=await circleV3Get<unknown>(token,"/api/v3/projects/"+id,budget);
     if(record(detail)&&record(detail.data)&&detail.data.id===id&&record(detail.data.attributes)){
      const exact=safe(detail.data.attributes.slug,256);
      if(isCircleCiProjectSlug(exact))candidates.unshift(exact);
     }
    }catch(e){if(e instanceof CircleCiRateLimitError||e instanceof CircleCiV3HttpError&&e.status===401)throw new DiscoveryError("projects",e);}
   }else unresolvedByBudget=true;
   for(const candidate of new Set(candidates)){
    if(!isCircleCiProjectSlug(candidate))continue;
    if(remaining<=0||budgetExhausted()){unresolvedByBudget=true;break;}
    remaining--;
    try{
     // v2 has a documented canonical project record even if the v3 index
     // omits the slug. Prefer it, then use v3 for integrations without v2 metadata.
     let verified;
     try{verified=await getCircleCiV2Project(token,candidate,budget);}
     catch(e){
      if(e instanceof CircleCiRateLimitError||e instanceof CircleCiV3HttpError&&e.status===401)throw e;
      verified=await resolveCircleCiProject(token,candidate,budget);
     }
     if(verified.id!==id)continue;
     const a=verified.attributes||{},ownerId=a.organization_id;
     if(typeof ownerId==="string"&&ownerId!==org.id)continue;
     const canonicalSlug=safe(a.slug,256);
     slug=isCircleCiProjectSlug(canonicalSlug)?canonicalSlug:candidate;
     const vcs=record(a.vcs_info)?safe(a.vcs_info.vcs_url,1024):"";
     if(/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/.test(vcs))verifiedRepository=vcs.replace(/\/$/,"");
     break;
    }catch(e){if(e instanceof CircleCiRateLimitError||e instanceof CircleCiV3HttpError&&e.status===401)throw new DiscoveryError("projects",e);}
   }
  }
  const repo=/^(?:gh|github)\//.test(slug)?slug.split("/").slice(1).join("/"):"";
  projects.push({id,name:name||repo||slug||id,circleProject:slug,repository:repo?"https://github.com/"+repo:verifiedRepository});
 }
 // A selected organization is already authenticated; incomplete enumeration
 // of other organizations must not mark its project list as incomplete.
 return {organizations,projects,complete:page.complete&&!unresolvedByBudget&&!budgetExhausted()};
}
