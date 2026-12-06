// Bounded, stateless, opt-in artifact inventory pagination. No download authority,
// provider URLs, cursor forwarding to clients, or server-side persisted state.
import {createHash} from "node:crypto";
import {validBinaryArtifactPath,redactKnownSecrets,ARTIFACT_TRANSFER_MAX_BYTES,type SecretEnv} from "./security";
import {MAX_ARTIFACT_INVENTORY} from "./circleci-v3";
import type {CiArtifact,CiProjectScope} from "./providers/contract";
export const ARTIFACT_CATALOG_PAGE_MAX=40;
const keys=["catalog_version","catalog_offset","catalog_limit","catalog_snapshot"];
export type ArtifactCatalogOptions={offset:number;limit:number;snapshot?:string};
export class ArtifactCatalogError extends Error{
 constructor(readonly code:string,readonly status:400|409|413|416){super(code);}
}
export function parseArtifactCatalogOptions(params:URLSearchParams,operation:string):ArtifactCatalogOptions|null{
 if(!keys.some(k=>params.has(k)))return null;
 const allowed=new Set(["project_id","connection_id","download_info",...keys]);
 if(operation!=="artifacts"||params.get("catalog_version")!=="2"||
    [...params.keys()].some(k=>!allowed.has(k)||params.getAll(k).length!==1)||
    !params.get("project_id")||!params.get("connection_id"))throw new ArtifactCatalogError("invalid_artifact_catalog_parameters",400);
 const integer=(name:string,def:number,min:number,max:number)=>{
  const raw=params.get(name);
  if(raw===null)return def;
  if(!/^(?:0|[1-9][0-9]*)$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<min||Number(raw)>max)throw new ArtifactCatalogError("invalid_artifact_catalog_coordinate",400);
  return Number(raw);
 };
 const offset=integer("catalog_offset",0,0,MAX_ARTIFACT_INVENTORY);
 const limit=integer("catalog_limit",20,1,ARTIFACT_CATALOG_PAGE_MAX);
 const snapshot=params.get("catalog_snapshot")??undefined;
 if(snapshot!==undefined&&!/^[a-f0-9]{64}$/.test(snapshot)||offset>0&&!snapshot)throw new ArtifactCatalogError("artifact_catalog_snapshot_required_or_invalid",400);
 return {offset,limit,snapshot};
}
type Row={id:string;path:string;size?:number;execution?:number};
export function projectArtifactCatalog(inventory:{items:CiArtifact[];paginationVerified:boolean},scope:CiProjectScope,jobId:string,options:ArtifactCatalogOptions,env:SecretEnv,descriptors:boolean){
 if(!Array.isArray(inventory.items)||inventory.items.length>MAX_ARTIFACT_INVENTORY)throw new ArtifactCatalogError("artifact_catalog_limit",413);
 const safe:Row[]=[],seen=new Set<string>(),pathCounts=new Map<string,number>(),exactCounts=new Map<string,number>();
 const exact=(a:CiArtifact)=>JSON.stringify([a.path,a.execution??null]);
 for(const a of inventory.items){
  if(typeof a.id!=="string"||!a.id||seen.has(a.id)||typeof a.path!=="string"||!a.path||
    (a.size!==undefined&&(!Number.isSafeInteger(a.size)||a.size<0))||
    (a.execution!==undefined&&(!Number.isSafeInteger(a.execution)||a.execution<0||a.execution>10000)))throw new ArtifactCatalogError("artifact_catalog_identity_invalid",409);
  seen.add(a.id);pathCounts.set(a.path,(pathCounts.get(a.path)??0)+1);exactCounts.set(exact(a),(exactCounts.get(exact(a))??0)+1);
  // Only metadata that is safe to disclose and usable as an exact path.
  // Never emit an upstream URL, a redacted alias, or an unsafe artifact path.
  if(a.id.length>1024||/[\u0000-\u001f\u007f]/.test(a.id)||a.id.includes("://")||!validBinaryArtifactPath(a.path)||
     redactKnownSecrets(a.id,env)!==a.id||redactKnownSecrets(a.path,env)!==a.path)continue;
  safe.push({id:a.id,path:a.path,...(a.size===undefined?{}:{size:a.size}),...(a.execution===undefined?{}:{execution:a.execution})});
 }
 // Stable deterministic order, independent of provider row ordering.
 safe.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:(a.execution??-1)-(b.execution??-1)||(a.id<b.id?-1:a.id>b.id?1:0));
 const eligible=(a:Row)=>inventory.paginationVerified&&
  (a.size===undefined||a.size<=ARTIFACT_TRANSFER_MAX_BYTES)&&
  (a.execution===undefined?pathCounts.get(a.path)===1:exactCounts.get(JSON.stringify([a.path,a.execution]))===1);
 const snapshot=createHash("sha256").update(JSON.stringify(["artifact-catalog-v2",scope.projectId,scope.connectionId,jobId,inventory.paginationVerified,inventory.items.length,descriptors,safe.map(a=>[a,eligible(a)])])).digest("hex");
 if(options.snapshot!==undefined&&options.snapshot!==snapshot)throw new ArtifactCatalogError("artifact_catalog_snapshot_changed",409);
 if(options.offset>safe.length||options.offset===safe.length&&safe.length!==0)throw new ArtifactCatalogError("artifact_catalog_offset_outside_view",416);
 const artifacts=safe.slice(options.offset,options.offset+options.limit),end=options.offset+artifacts.length;
 return {artifacts,artifact_catalog:{format:"artifact-catalog-v2",snapshot,offset:options.offset,end_offset:end,next_offset:end<safe.length?end:null,
  page_limit:options.limit,observed_total:safe.length,source_observed_rows:inventory.items.length,excluded_rows:inventory.items.length-safe.length,
  coverage:inventory.paginationVerified?"provider_pagination_end_observed":"provider_response_observed",provider_pagination_verified:inventory.paginationVerified,
  provider_catalog_complete:false,stateless_refetch:true,selection_authority:false},
  ...(descriptors?{artifact_transfer:{format:"descriptor-v1",method:"GET",route_template:"/api/v1/jobs/{job_id}/artifact-download",
    query_fields:["project_id","connection_id","artifact_path","execution"],max_bytes:ARTIFACT_TRANSFER_MAX_BYTES,
    requires_separately_verified_web_access:true,verify_web_capability_at:"/api/v1/bridge",
    availability:"not_checked",catalog_completeness:"not_verified",range_support:"conditional",raw_binary_in_mcp:false,
    candidates:artifacts.filter(eligible).map(({path,size,execution})=>({artifact_path:path,execution:execution??null,size_bytes:size??null}))}}:{})};
}
