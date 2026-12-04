// One product identity, independently deployable connection modes.
export const BRIDGE_PRODUCT = "znect-ci-bridge";
export const BRIDGE_VERSION = "2.0.0";
export type BridgeMode = "standard"|"mcp";
export type BridgeTransport = "worker-rest"|"stdio"|"loopback-http"|"oauth-https";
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
    ...(authenticated?{diagnostic_protocol:{analysis:["rules-v1"],report_formats:["compact-v1"],checkpoint:"client_comparison_hint_v1",log_view_versions:[1,2],provider_connectivity_implied:false}}:{})};
}
// Public identity only. A health check never establishes CircleCI or AI linking.
export function bridgeHealth(mode:BridgeMode,transport:BridgeTransport){
  return {...bridgeInfo(mode,transport),status:"ok",mode:"read-only",edition:mode};
}
export function healthCors(requestOrigin:string|undefined,configuredPeer?:string):Record<string,string>{
  const peer=peerOrigin(configuredPeer);
  return peer&&requestOrigin===peer?{"Access-Control-Allow-Origin":peer,"Vary":"Origin"}:{};
}
