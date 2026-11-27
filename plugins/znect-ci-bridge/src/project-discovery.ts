// Read-only, admin-authorized CircleCI catalog discovery. No registry writes.
import {circleV3Get,isCircleCiUuid} from "./circleci-v3";
import {isCircleCiProjectSlug} from "./registry";
import {NetworkBudget} from "./network-budget";
import {redactKnownSecrets} from "./security";
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const orgSlug=/^(?:gh|github|circleci|bb|bitbucket)\/[A-Za-z0-9_.-]{1,120}$/;
const uuid=(v:unknown):v is string=>typeof v==="string"&&isCircleCiUuid(v);
function canonical(v:string){return v.replace(/^github\//,"gh/").replace(/^bitbucket\//,"bb/").toLowerCase();}
export function organizationHint(raw:unknown):string|null{
 if(raw===undefined||raw==="")return null;
 if(typeof raw!=="string"||raw.length>1024)throw Error("invalid_discovery");
 const text=raw.trim();
 if(orgSlug.test(text)&&!text.endsWith("/.")&&!text.endsWith("/.."))return canonical(text);
 let u:URL;try{u=new URL(text);}catch{throw Error("invalid_discovery");}
 if(u.origin!=="https://app.circleci.com"||u.username||u.password||u.hash)throw Error("invalid_discovery");
 if(u.pathname==="/pipelines"||u.pathname==="/pipelines/"||u.pathname==="/")return null;
 const match=/^\/(?:pipelines|settings\/organization)\/(gh|github|circleci|bb|bitbucket)\/([A-Za-z0-9_.-]{1,120})\/?$/.exec(u.pathname);
 if(!match||[".",".."].includes(match[2]))throw Error("invalid_discovery");
 return canonical(match[1]+"/"+match[2]);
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
  if(!record(page)||!Array.isArray(page.data)||page.data.length>50||!record(page.page))throw Error("invalid_catalog");
  for(const item of page.data){
   if(!record(item)||!uuid(item.id)||seen.has(item.id)||!record(item.attributes))throw Error("invalid_catalog");
   seen.add(item.id);rows.push(item);
  }
  if(!Object.prototype.hasOwnProperty.call(page.page,"next"))return {rows:rows.slice(0,200),complete:false};
  const next=page.page.next;
  if(next!==null&&(typeof next!=="string"||!next||next.length>4096||cursors.has(next)))throw Error("invalid_catalog");
  if(rows.length>=200)return {rows:rows.slice(0,200),complete:rows.length===200&&next===null};
  if(next===null)return {rows,complete:true};
  cursors.add(next);cursor=next;
 }
 return {rows,complete:false};
}
export async function discoverCatalog(token:string,input:ReturnType<typeof discoveryInput>,secrets:Parameters<typeof redactKnownSecrets>[1]){
 const budget=new NetworkBudget({requests:24,bytes:4*1024*1024,ms:45000});
 const safe=(v:unknown,max:number)=>typeof v==="string"&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v)&&redactKnownSecrets(v,{...secrets,CIRCLECI_TOKEN:token})===v?v.trim():"";
 const orgs=await collect(token,"orgs",{},budget);
 const organizations=orgs.rows.map(item=>{
  const a=item.attributes as Record<string,unknown>,slug=safe(a.slug,256);
  return {id:item.id as string,name:safe(a.name,160)||slug||item.id as string,slug:orgSlug.test(slug)?slug:""};
 }).filter(org=>!input.hint||org.slug&&canonical(org.slug)===input.hint);
 if(!input.orgId)return {organizations,projects:[],complete:orgs.complete};
 const org=organizations.find(o=>o.id===input.orgId);
 if(!org)throw Error("organization_not_visible");
 const page=await collect(token,"projects",{"filter[org_id]":org.id,order_by:"name",...(input.name?{"filter[name]":input.name}:{})},budget);
 const projects=page.rows.map(item=>{
  const a=item.attributes as Record<string,unknown>,slug=safe(a.slug,256),supported=isCircleCiProjectSlug(slug);
  const repo=supported&&/^(?:gh|github)\//.test(slug)?slug.split("/").slice(1).join("/"):"";
  return {id:item.id as string,name:safe(a.name,160)||repo||slug||item.id as string,circleProject:supported?slug:"",repository:repo?"https://github.com/"+repo:""};
 });
 return {organizations,projects,complete:orgs.complete&&page.complete};
}
