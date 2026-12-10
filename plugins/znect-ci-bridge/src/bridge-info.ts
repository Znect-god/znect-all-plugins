// One product identity, independently deployable connection modes.
export const BRIDGE_PRODUCT = "znect-ci-bridge";
export const BRIDGE_VERSION = "2.0.0";
export type BridgeMode = "standard"|"mcp";
export type BridgeTransport = "worker-rest"|"stdio"|"loopback-http"|"oauth-https"|"bearer-https";
export function peerOrigin(raw?:string):string|undefined {
  if(!raw)return undefined;
  try {
    const url=new URL(raw);
    if(url.protocol!=="https:"||url.username||url.password||url.pathname!=="/"||url.search||url.hash||!/^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(url.hostname))return undefined;
    return url.origin;
  }catch{return undefined;}
}
export function bridgeInfo(mode:BridgeMode,transport:BridgeTransport,authenticated=false){
  return {service:BRIDGE_PRODUCT,product_version:BRIDGE_VERSION,connection_modes:["standard","mcp"],
    active_mode:mode,transport,permissions:"read-only",bridge_status:"available",
    client_authentication:authenticated?(transport==="stdio"?"local_process_trust":"verified_for_this_request"):"not_checked",
    provider_connectivity:"not_checked",ai_client_connection:"not_checked",
    worker_required:mode==="standard",mcp_enabled:mode==="mcp",
    event_history:mode==="standard"?"configuration_required":"not_supported",
    ...(authenticated?{diagnostic_protocol:{analysis:["rules-v1"],report_formats:["compact-v1"],checkpoint:"client_comparison_hint_v1",log_view_versions:[1,2],artifact_catalog_versions:[1,2],artifact_catalog_v2:{max_observed_rows:1000,max_page_rows:40,stateless_refetch:true,snapshot_required_for_continuation:true},provider_connectivity_implied:false}}:{})};
}
// Authenticated Web capability only; independent MCP does not advertise an
// HTTP download endpoint unless a separately verified Web connection exists.
export function artifactDownloadInfo(maxBytes:number,native=true){
 return {format:"opaque-binary-v1",method:"GET",route:"/api/v1/jobs/{job_id}/artifact-download",
  max_bytes:maxBytes,range_supported:true,range_mode:"single_open_ended_with_bridge_etag",provider_range_support:"conditional",
  provider_connectivity_implied:false,requires_explicit_project_connection_and_path:true,credentials_in_url:false,
  ...(native?{native_download:{format:"native-post-v1",issue_path:"/artifact-transfer/ticket",redeem_path:"/artifact-transfer/redeem",expires_in_seconds:60,one_use:true,resume_supported:false}}:{})};
}
// Public identity only. A health check never establishes CircleCI or AI linking.
export function bridgeHealth(mode:BridgeMode,transport:BridgeTransport){
  return {...bridgeInfo(mode,transport),status:"ok",mode:"read-only",edition:mode};
}
export function healthCors(requestOrigin:string|undefined,configuredPeer?:string):Record<string,string>{
  const peer=peerOrigin(configuredPeer);
  return peer&&requestOrigin===peer?{"Access-Control-Allow-Origin":peer,"Vary":"Origin"}:{};
}
