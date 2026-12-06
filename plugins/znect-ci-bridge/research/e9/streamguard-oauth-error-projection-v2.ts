// Isolated research: never release raw provider/SDK text from an unobserved guarded call.
export type RpcId = string | number;
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const keys=(v:Record<string,unknown>,expected:string[])=>Object.keys(v).length===expected.length&&expected.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const safeId=(v:unknown):v is RpcId=>typeof v==="number"&&Number.isSafeInteger(v)||typeof v==="string"&&v.length>=1&&v.length<=128&&!/[^A-Za-z0-9._:-]/.test(v);
// Accept the observed SDK extension shape only for a strict error result.
// Metadata is never copied, interpreted as authorization, or returned.
const extendedError=(v:Record<string,unknown>)=>{
 if(!record(v._meta)||Object.keys(v).length!==4||!Object.prototype.hasOwnProperty.call(v,"content")||!Object.prototype.hasOwnProperty.call(v,"isError"))return false;
 const extra=Object.keys(v).filter(k=>!["content","isError","_meta"].includes(k));
 return extra.length===1&&!["structuredContent","result","error","data","__proto__","constructor","prototype"].includes(extra[0]);
};
function parse(text:string):unknown{try{return JSON.parse(text);}catch{return undefined;}}
export function requestId(text:string):RpcId|undefined{
 const v=parse(text);
 return record(v)&&v.jsonrpc==="2.0"&&v.method==="tools/call"&&safeId(v.id)?v.id:undefined;
}
export function projectUnobservedError(id:RpcId|undefined,text:string):{kind:"invalid_params"|"tool_error";body:string}|undefined{
 if(!safeId(id))return undefined;
 const v=parse(text);
 if(!record(v)||v.jsonrpc!=="2.0"||v.id!==id)return undefined;
 if(keys(v,["jsonrpc","id","error"])&&record(v.error)&&keys(v.error,["code","message"])&&v.error.code===-32602&&typeof v.error.message==="string"){
  return {kind:"invalid_params",body:JSON.stringify({jsonrpc:"2.0",id,error:{code:-32602,message:"Invalid tool arguments."}})};
 }
 if(keys(v,["jsonrpc","id","result"])&&record(v.result)&&(keys(v.result,["content","isError"])||extendedError(v.result))&&v.result.isError===true&&Array.isArray(v.result.content)&&v.result.content.length===1){
  const item:unknown=v.result.content[0];
  if(record(item)&&keys(item,["type","text"])&&item.type==="text"&&typeof item.text==="string"){
   return {kind:"tool_error",body:JSON.stringify({jsonrpc:"2.0",id,result:{content:[{type:"text",text:"Tool execution was rejected."}],isError:true}})};
  }
 }
 return undefined;
}
