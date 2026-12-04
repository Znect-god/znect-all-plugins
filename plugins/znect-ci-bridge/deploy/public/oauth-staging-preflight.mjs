// Read-only preflight for the owner-approved temporary E6 staging environment.
// No arbitrary account/target/path supplied by the request; no mutation at all.
export const stagingWorker="znect-ci-bridge-public-e6-oauth-staging";
export const stagingKV=stagingWorker+"-kv";
export const stagingSource="1b7f225c1239bee995c733f6360a6cca5e51e825";
export const stagingRequestId="e6-oauth-free-staging-preflight-20261205";
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const safeStatus=n=>Number.isSafeInteger(n)&&n>=100&&n<=599?n:null;
export async function inspectOAuthStaging({account,token},fetcher=fetch){
 const blocked={worker:stagingWorker,kv_title:stagingKV,source_sha:stagingSource,read_only:true,provisioned:false,free_capacity_verified:false};
 if(!/^[a-f0-9]{32}$/i.test(account||"")||typeof token!=="string"||!token.trim())return {...blocked,reason:"credentials_unavailable"};
 const base="https://api.cloudflare.com/client/v4/accounts/"+account;
 // Only these four documented GETs. Account-wide inventory is reduced to
 // counts and exact staging-name collisions; raw data stays in memory.
 const paths={billing:"/subscriptions",worker_settings:"/workers/account-settings",workers:"/workers/scripts",kv:"/storage/kv/namespaces?page=1&per_page=1000",durable_objects:"/workers/durable_objects/namespaces"};
 const get=async path=>{
  try{
   const r=await fetcher(base+path,{method:"GET",redirect:"error",cache:"no-store",headers:{authorization:"Bearer "+token,accept:"application/json"},signal:AbortSignal.timeout(15000)});
   if(!r.ok){await r.body?.cancel().catch(()=>{});return {http:safeStatus(r.status),ok:false};}
   // Do not return or log provider error text, account details or IDs.
   const data=await r.json();return {http:safeStatus(r.status),ok:data?.success===true,result:data?.result,info:data?.result_info};
  }catch{return {http:null,ok:false};}
 };
 const entries=await Promise.all(Object.entries(paths).map(async([k,path])=>[k,await get(path)]));
 const data=Object.fromEntries(entries),http=Object.fromEntries(entries.map(([k,v])=>[k,v.http]));
 function inventory(x,key){
  if(!x.ok||!Array.isArray(x.result)||!x.result.every(v=>object(v)&&typeof v[key]==="string"))return {complete:false,count:null,collision:null};
  // If provider reports pagination, require a complete first page.
  const info=x.info,complete=info===undefined||object(info)&&Number.isSafeInteger(info.total_count)&&info.total_count===x.result.length;
  return {complete,count:complete?x.result.length:null,collision:complete?x.result.some(v=>v[key]===(key==="title"?stagingKV:stagingWorker)):null};
 }
 const workers=inventory(data.workers,"id"),kv=inventory(data.kv,"title");
 const doInventory=data.durable_objects.ok&&Array.isArray(data.durable_objects.result)?data.durable_objects.result:null;
 const stagingNamespaces=doInventory?doInventory.filter(x=>object(x)&&(x.script===stagingWorker||x.script_name===stagingWorker||typeof x.name==="string"&&x.name.startsWith(stagingWorker+"-"))).length:null;
 const bills=data.billing,subscriptionList=bills.ok&&Array.isArray(bills.result)&&bills.result.every(object)&&
  (bills.info===undefined||object(bills.info)&&Number.isSafeInteger(bills.info.total_count)&&bills.info.total_count===bills.result.length);
 // Do not infer free from an empty list, from a default usage model, or
 // from the absence of a known paid plan. Report explicit evidence only.
 const active=subscriptionList?bills.result.filter(x=>!["Cancelled","Expired","Failed"].includes(x.state)):[];
 const workerPlans=active.filter(x=>typeof x.rate_plan?.id==="string"&&/^workers(?:_|-)/i.test(x.rate_plan.id)||typeof x.rate_plan?.public_name==="string"&&/^workers\b/i.test(x.rate_plan.public_name));
 const explicitFree=workerPlans.some(x=>x.price===0&&["Provisioned","Paid"].includes(x.state)&&(/^(?:workers[_-]free|free)$/i.test(x.rate_plan?.id||"")||/^workers free(?: plan)?$/i.test(x.rate_plan?.public_name||"")));
 const paid=workerPlans.some(x=>typeof x.price==="number"&&x.price>0||/paid|enterprise|standard/i.test(x.rate_plan?.id||""));
 const plan=paid?"paid_or_contract":explicitFree?"explicit_free_subscription":"unverified";
 const settings=data.worker_settings.ok&&object(data.worker_settings.result)?data.worker_settings.result.default_usage_model:undefined;
 const usageModel=["bundled","unbound","standard","free"].includes(settings)?settings:null;
 return {...blocked,http,workers,kv,durable_objects:{readable:!!doInventory,count:doInventory?.length??null,staging_name_matches:stagingNamespaces},workers_plan:plan,worker_default_usage_model:usageModel,
  subscriptions_read:!!subscriptionList,
  resource_slots_observed:workers.complete&&kv.complete&&workers.count<100&&kv.count<1000&&workers.collision===false&&kv.collision===false,
  // Account-wide daily usage and the exact entitlement still need review.
  // This operation never creates anything even with affirmative evidence.
  reason:"read_only_capacity_observation"};
}
