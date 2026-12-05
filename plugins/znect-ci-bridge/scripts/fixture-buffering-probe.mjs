// E8 causal control: no CI Bridge source, credentials, or external provider.
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import miniflare from "miniflare";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const R=miniflare.Response??Response;
const directory=mkdtempSync(join(tmpdir(),"znect-fixture-probe-"));
const blockSize=64*1024,delay=1500,origin="https://probe.test",upstream="https://synthetic.invalid/bytes";
const first=new Uint8Array(blockSize).fill(17),second=new Uint8Array(blockSize).fill(83);
const expected=createHash("sha256").update(first).update(second).digest("hex");
const fastSize=25*1024*1024,fastUrl="https://synthetic.invalid/fast";
const fastBlock=new Uint8Array(blockSize);for(let i=0;i<fastBlock.length;i++)fastBlock[i]=(i*31+17)&255;
const fastExpected=(()=>{const h=createHash("sha256"),b=Buffer.from(fastBlock);for(let i=0;i<fastSize/blockSize;i++){b.writeUInt32LE(i,0);h.update(b);}return h.digest("hex");})();
function fastSource(ResponseType){
 let generated=0;
 const source=new ReadableStream({pull(c){if(generated===fastSize){c.close();return;}const block=fastBlock.slice();new DataView(block.buffer).setUint32(0,generated/blockSize,true);generated+=block.length;c.enqueue(block);}},{highWaterMark:0});
 const response=new ResponseType(source,{headers:{"content-type":"application/octet-stream","content-length":String(fastSize)}});
 return {response,open:()=>{},generated:()=>generated,reason:()=>null,generatedAtReturn:generated};
}
function gatedSource(ResponseType){
 let generated=0,reason=null,timer,release;
 const gate=new Promise(resolve=>{release=resolve;});
 const open=why=>{if(reason!==null)return;reason=why;clearTimeout(timer);release();};
 const source=new ReadableStream({
  async pull(c){
   if(generated===0){generated+=first.length;c.enqueue(first);timer=setTimeout(()=>open("timeout"),delay);return;}
   if(generated===first.length){await gate;generated+=second.length;c.enqueue(second);c.close();}
  },cancel(){open("cancel");}
 },{highWaterMark:0});
 const response=new ResponseType(source,{headers:{"content-type":"application/octet-stream","content-length":String(blockSize*2)}});
 return {response,open,generated:()=>generated,reason:()=>reason,generatedAtReturn:generated};
}
async function inspect(responsePromise,source,started,expectedBytes=blockSize*2,expectedHash=expected){
 let bytes=0,firstMs=null,generatedFirst=null;
 const response=await responsePromise;
 const headerMs=Math.round(performance.now()-started),generatedHeaders=source?.generated()??null;
 assert.equal(response.status,200);
 const hash=createHash("sha256");
 for await(const chunk of response.body){
  if(chunk.length&&firstMs===null){firstMs=Math.round(performance.now()-started);generatedFirst=source?.generated()??null;source?.open("consumer_first_byte");}
  bytes+=chunk.length;hash.update(chunk);
 }
 assert.equal(bytes,expectedBytes);assert.equal(hash.digest("hex"),expectedHash);assert.notEqual(firstMs,null);
 return {bytes,headers_ms:headerMs,first_byte_ms:firstMs,elapsed_ms:Math.round(performance.now()-started),
         generated_at_headers:generatedHeaders,generated_at_first_byte:generatedFirst,gate_released_by:source?.reason()??null,
         generated_at_response_construction:source?.generatedAtReturn??null,sha256_match:true};
}
const entry=join(directory,"probe.mjs");
writeFileSync(entry,`export default {async fetch(request){
 const path=new URL(request.url).pathname;
 if(path==="/passthrough")return fetch("${upstream}");
 if(path==="/fast")return fetch("${fastUrl}");
 if(path==="/fixed"){
  const upstream=await fetch("${fastUrl}");
  const fixed=new FixedLengthStream(${fastSize});
  void upstream.body.pipeTo(fixed.writable).catch(()=>{});
  return new Response(fixed.readable,{headers:{"content-type":"application/octet-stream"}});
 }
 if(path!=="/local")return new Response(null,{status:404});
 let phase=0;
 const stream=new ReadableStream({async pull(c){
  if(phase++===0){c.enqueue(new Uint8Array(${blockSize}).fill(17));return;}
  await new Promise(resolve=>setTimeout(resolve,${delay}));c.enqueue(new Uint8Array(${blockSize}).fill(83));c.close();
 }},{highWaterMark:0});
 return new Response(stream,{headers:{"content-type":"application/octet-stream"}});
 }};`);
let mf,callbackSource,callbackCount=0;
try{
 let started=performance.now();
 const direct=gatedSource(Response);
 const node=await inspect(Promise.resolve(direct.response),direct,started);
 assert.equal(node.gate_released_by,"consumer_first_byte");
 assert.equal(node.generated_at_headers,0);
 assert.equal(node.generated_at_first_byte,blockSize);
 mf=new Miniflare(convertV4MiniflareOptions({
  modules:[{type:"ESModule",path:entry}],modulesRoot:directory,compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],cf:false,
  outboundService(request){assert.ok([upstream,fastUrl].includes(request.url));assert.equal(request.method,"GET");callbackCount++;callbackSource=request.url===fastUrl?fastSource(R):gatedSource(R);return callbackSource.response;}
 }));
 // Warm the Worker without calling the synthetic provider.
 const warm=await mf.dispatchFetch(origin+"/warm");assert.equal(warm.status,404);await warm.body?.cancel();
 started=performance.now();
 const local=await inspect(mf.dispatchFetch(origin+"/local"),null,started);
 assert.equal(callbackCount,0);
 started=performance.now();
 const pending=mf.dispatchFetch(origin+"/passthrough");
 // Source is created inside the outbound callback, so sample its counters
 // lazily when the client actually observes headers/bytes.
 const observation={generated:()=>callbackSource?.generated()??0,open:reason=>callbackSource?.open(reason),reason:()=>callbackSource?.reason()??null,get generatedAtReturn(){return callbackSource?.generatedAtReturn??null;}};
 const passthrough=await inspect(pending,observation,started);
 assert.equal(callbackCount,1);assert.equal(callbackSource.generated(),blockSize*2);
 console.log(JSON.stringify({e8_fixture_buffering_probe:true,node_direct:node,worker_local:local,worker_outbound_callback:passthrough,
  synthetic_delay_ms:delay,callback_count:callbackCount,bridge_code_loaded:false,external_network:false,cloudflare_isolate_memory_measured:false}));
 started=performance.now();
 const directFast=fastSource(Response);
 const nodeFast=await inspect(Promise.resolve(directFast.response),directFast,started,fastSize,fastExpected);
 assert.equal(nodeFast.generated_at_headers,0);assert.equal(nodeFast.generated_at_first_byte,blockSize);
 const fastResults={};
 for(const path of ["/fast","/fixed"]){callbackSource=null;started=performance.now();fastResults[path.slice(1)]=await inspect(mf.dispatchFetch(origin+path),observation,started,fastSize,fastExpected);assert.equal(callbackSource.generated(),fastSize);}
 assert.equal(callbackCount,3);
 console.log(JSON.stringify({e8_fast_fixture_buffering_probe:true,node_direct:nodeFast,worker_outbound_callback:fastResults.fast,worker_fixed_length_pipe:fastResults.fixed,callback_count:callbackCount,bridge_code_loaded:false,external_network:false,cloudflare_isolate_memory_measured:false}));
}finally{callbackSource?.open("cleanup");try{if(mf)await mf.dispose();}finally{rmSync(directory,{recursive:true,force:true});}}
