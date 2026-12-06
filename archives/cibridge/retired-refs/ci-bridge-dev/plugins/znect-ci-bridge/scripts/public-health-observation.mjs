// Public, credential-free health observation. Not a deployment or acceptance gate.
import {pathToFileURL} from "node:url";
const targets=[
 {id:"candidate",url:"https://znect-ci-bridge-public-candidate.znect699.workers.dev/health"},
 {id:"previous_public",url:"https://znect-ci-bridge-public.znect699.workers.dev/health"}
];
const shaPattern=/^[a-f0-9]{40}$/;
async function boundedJSON(response){
 const reader=response.body?.getReader();
 if(!reader)throw Error("empty");
 let length=0;const chunks=[];
 try{
  while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>8192){await reader.cancel();throw Error("size");}chunks.push(value);}
 }finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
export async function observePublic(expected,fetcher=fetch){
 if(!shaPattern.test(expected||""))throw Error("Invalid expected revision");
 return Promise.all(targets.map(async({id,url})=>{
  const result={target:id,expected_source_sha:expected,live_acceptance:false};
  try{
   const r=await fetcher(url,{method:"GET",redirect:"manual",cache:"no-store",credentials:"omit",headers:{Accept:"application/json"},signal:AbortSignal.timeout(12000)});
   const http_status=r.status;
   if(http_status>=300&&http_status<400){await r.body?.cancel();return {...result,http_status,state:"redirect_not_followed"};}
   if(http_status===401||http_status===403){await r.body?.cancel();return {...result,http_status,state:"access_restricted"};}
   if(!r.ok){await r.body?.cancel();return {...result,http_status,state:"http_error"};}
   if(!/^application\/json(?:\s*;|$)/i.test(r.headers.get("content-type")||"")){await r.body?.cancel();return {...result,http_status,state:"unexpected_content_type"};}
   let data;
   try{data=await boundedJSON(r);}catch{return {...result,http_status,state:"invalid_health_response"};}
   if(data?.service!=="znect-ci-bridge-public"||data?.mode!=="isolated-sessions"||data?.status!=="ok"||!["1.0.0","2.0.0"].includes(data?.product_version))return {...result,http_status,state:"unexpected_health_identity"};
   const marker=typeof data.configured_source_sha==="string"&&shaPattern.test(data.configured_source_sha)?data.configured_source_sha:null;
   return {...result,http_status,state:marker===expected?"marker_matches":marker?"marker_differs":"marker_absent",configured_source_sha:marker,observed_product_version:data.product_version};
  }catch{return {...result,state:"network_unavailable"};}
 }));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 observePublic(process.argv[2]).then(results=>console.log(JSON.stringify({kind:"public_health_observation",results,credentials_sent:false,provider_calls:false,deployment_verified:false}))).catch(()=>{console.error("Invalid observation input");process.exitCode=1;});
}
