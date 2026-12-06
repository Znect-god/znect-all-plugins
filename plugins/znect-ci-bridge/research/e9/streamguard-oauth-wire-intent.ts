// Isolated research: independent classification of the exact JSON-RPC bytes.
export type OAuthWireIntent="guarded"|"other"|"uncertain";
const record=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const own=(x:Record<string,unknown>,k:string)=>Object.prototype.hasOwnProperty.call(x,k);
export function classifyOAuthIntent(text:string):OAuthWireIntent{
 let value:unknown;try{value=JSON.parse(text);}catch{return "uncertain";}
 if(!record(value)||!own(value,"jsonrpc")||value.jsonrpc!=="2.0"||!own(value,"method")||typeof value.method!=="string")return "uncertain";
 if(value.method!=="tools/call")return "other";
 const params=value.params;
 if(!own(value,"params")||!record(params)||!own(params,"name")||typeof params.name!=="string")return "uncertain";
 if(params.name==="github_actions_get_job_logs")return "guarded";
 if(params.name!=="get_job_logs")return "other";
 if(!own(params,"arguments"))return "other";
 const args=params.arguments;
 if(!record(args))return "uncertain";
 if(!own(args,"log_version"))return "other";
 return args.log_version===2?"guarded":"uncertain";
}
// The independent witness is necessary for guarded success; observed SDK error
// may pass with no materialization. Unknown successful envelopes fail closed.
export function wireDecision(intent:OAuthWireIntent,decision:"pass"|"verify"|"deny",status:number,failed:boolean):boolean{
 if(decision==="deny")return false;
 if(decision==="verify")return intent==="guarded"&&status===200&&!failed;
 if(status!==200)return true;
 return intent==="other"||intent==="guarded"&&failed;
}
