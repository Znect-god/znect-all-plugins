// Test-only adapter copied solely into isolated candidate. No production import.
import {requestId,projectUnobservedError} from "./streamguard-oauth-error-projection";
const modes=new Set(["exact","over","over-open","stall-empty","stall-prefix","pre-abort","during-abort","invalid-utf8","wrong-type","wrong-id","success-shape"]);
export async function boundaryFixture(original:Response,wire:Uint8Array,signal:AbortSignal):Promise<{response:Response;signal:AbortSignal}>{
 const id=requestId(new TextDecoder("utf-8",{fatal:true}).decode(wire));
 if(typeof id!=="string"||!id.startsWith("boundary-")||!modes.has(id.slice(9)))return {response:original,signal};
 const mode=id.slice(9);
 // This is the actual SDK output, before synthetic stream fault injection.
 const raw=await original.text();
 if(raw.length>4096||projectUnobservedError(id,raw)?.kind!=="tool_error")throw Error("boundary fixture requires actual SDK tool error");
 const value=JSON.parse(raw);
 value.result.content[0].text="fixture-private-boundary";
 if(mode==="wrong-id")value.id="different-id";
 if(mode==="success-shape")value.result.isError=false;
 let bytes=new TextEncoder().encode(JSON.stringify(value));
 if(mode==="exact"||mode==="over"||mode==="over-open"){
  const padded=new Uint8Array(mode==="exact"?8192:8193);padded.fill(32);
  if(bytes.length>padded.length)throw Error("fixture payload too large");padded.set(bytes);bytes=padded;
 }
 if(mode==="invalid-utf8")bytes=Uint8Array.of(255);
 const stop=new AbortController();
 const combined=AbortSignal.any([signal,stop.signal]);
 let timer:ReturnType<typeof setTimeout>|undefined;
 const body=new ReadableStream<Uint8Array>({
  start(controller){
   if(mode==="stall-empty"||mode==="pre-abort"||mode==="wrong-type")return;
   const split=Math.min(4096,bytes.length);
   controller.enqueue(bytes.subarray(0,split));
   if(split<bytes.length)controller.enqueue(bytes.subarray(split));
   if(!["stall-prefix","over-open","during-abort"].includes(mode))controller.close();
  },
  cancel(){if(timer!==undefined)clearTimeout(timer);}
 });
 if(mode==="pre-abort")stop.abort(new Error("fixture-private-boundary"));
 if(mode==="during-abort")timer=setTimeout(()=>stop.abort(new Error("fixture-private-boundary")),60);
 return {response:new Response(body,{status:200,headers:{"content-type":mode==="wrong-type"?"text/event-stream":"application/json"}}),signal:combined};
}
