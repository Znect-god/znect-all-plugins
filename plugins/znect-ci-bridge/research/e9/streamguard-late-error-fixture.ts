// Isolated test adapter only. No product import or runtime configuration.
import {requestId,projectUnobservedError} from "./streamguard-oauth-error-projection";
export async function holdErrorBody(original:Response,wire:Uint8Array,signal:AbortSignal):Promise<Response>{
 const id=requestId(new TextDecoder("utf-8",{fatal:true}).decode(wire));
 if(id!=="late-fixed-error")return original;
 const raw=await original.text();
 if(new TextEncoder().encode(raw).byteLength>4096||projectUnobservedError(id,raw)?.kind!=="tool_error")throw Error("fixture requires actual SDK error");
 const value=JSON.parse(raw);
 value.result.content[0].text="fixture-private-late-error";
 const bytes=new TextEncoder().encode(JSON.stringify(value));
 const split=Math.floor(bytes.length/2);
 let started=false;
 const body=new ReadableStream<Uint8Array>({
  start(controller){controller.enqueue(bytes.subarray(0,split));},
  async pull(controller){
   if(started)return;started=true;
   // Local Miniflare outbound fixture exclusively; no credentials or provider data.
   try{
    const reply=await fetch("https://late-boundary.example/hold",{signal});
    if(reply.status!==200||await reply.text()!=="release")throw Error("fixture gate rejected");
    controller.enqueue(bytes.subarray(split));controller.close();
   }catch{controller.error(Error("fixture gate unavailable"));}
  }
 });
 return new Response(body,{status:200,headers:{"content-type":"application/json"}});
}
