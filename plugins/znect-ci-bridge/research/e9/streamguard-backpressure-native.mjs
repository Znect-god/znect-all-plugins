// Research only: exact bounded reader, isolated async consumer candidate.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,cpSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const root=resolve(process.argv[2]),dir=mkdtempSync(join(tmpdir(),'streamguard-backpressure-'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const pins={'security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca','network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
async function bounded(p){let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('test timed out')),1000);})]);}finally{clearTimeout(timer);}}
let tests=0;
try{
 for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(root,'src',p))),h);
 writeFileSync(join(dir,'hook.mjs'),`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&s.startsWith('.')&&!/\\.[a-z]+$/i.test(s))return n(s+'.ts',c);throw e;}}`);
 register(pathToFileURL(join(dir,'hook.mjs')));cpSync(join(root,'src'),join(dir,'src'),{recursive:true});
 const file=join(dir,'src','security.ts');let patched=readFileSync(file,'utf8');
 function replace(a,b){assert.equal(patched.split(a).length,2);patched=patched.replace(a,b);}
 replace('consume:(bytes:Uint8Array)=>void,signal?:AbortSignal','consume:(bytes:Uint8Array)=>void|Promise<void>,signal?:AbortSignal');
 replace('          consume(value.subarray(i,Math.min(accepted,i+64*1024)));',`          const consumed=consume(value.subarray(i,Math.min(accepted,i+64*1024)));
          if(consumed!==undefined)await new Promise<void>((resolve,reject)=>{
            let settled=false;
            const finish=(ok:boolean)=>{if(settled)return;settled=true;stop.removeEventListener("abort",abort);if(ok)resolve();else reject(Error("Stream consumer stopped."));};
            const abort=()=>finish(false);
            Promise.resolve(consumed).then(()=>finish(true),()=>finish(false));
            if(stop.aborted){abort();return;}
            stop.addEventListener("abort",abort,{once:true});
          });
          budget.assertTime();if(stop.aborted)throw Error("Stream deadline reached.");`);
 writeFileSync(file,patched);
 const orig=(await import(pathToFileURL(join(root,'src','security.ts')).href)).consumeBoundedBytes;
 const cand=(await import(pathToFileURL(file).href)).consumeBoundedBytes;
 const [BA,BB]=await Promise.all([root,dir].map(async r=>(await import(pathToFileURL(join(r,'src','network-budget.ts')).href)).NetworkBudget));
 const data=Buffer.from('x'.repeat(170000));
 function fixture(chunks,{hang=false}={}){let pulls=0,cancels=0;const body=new ReadableStream({pull(c){const n=pulls++;if(n===chunks.length){c.close();return;}c.enqueue(chunks[n]);},cancel(){cancels++;if(hang)return new Promise(()=>{});}},{highWaterMark:0});return {response:new Response(body),stats:()=>({pulls,cancels})};}
 for(const [cap,budgetBytes] of [[170000,200000],[80000,200000],[170000,70000],[170001,200000]]){
  const pair=[];for(const [reader,B] of [[orig,BA],[cand,BB]]){const f=fixture([data.subarray(0,100000),data.subarray(100000)]),budget=new B({requests:4,bytes:budgetBytes,ms:1000}),hash=createHash('sha256');let maxChunk=0;const r=await reader(f.response,cap,budget,part=>{maxChunk=Math.max(maxChunk,part.length);hash.update(part);});pair.push({r,stats:f.stats(),hash:hash.digest('hex'),budget:budget.snapshot(),maxChunk});}
  assert.deepEqual(pair[0],pair[1]);assert(pair[1].maxChunk<=65536);tests++;
 }
 // Synchronous contract currently ignores an async return: reproduce with a
 // delayed callback that does not reject, then compare actual read pacing.
 const observations=[];
 for(const [name,reader,B] of [['baseline',orig,BA],['candidate',cand,BB]]){
  const f=fixture([Buffer.from('a'),Buffer.from('b'),Buffer.from('c')]),gate=deferred(),started=deferred(),budget=new B({requests:4,bytes:10,ms:1000});let callbacks=0;
  const op=reader(f.response,10,budget,async()=>{callbacks++;if(callbacks===1){started.resolve();await gate.promise;}});
  await started.promise;await sleep(10);observations.push({name,before_release:f.stats(),callbacks});gate.resolve();assert.deepEqual(await bounded(op),{bytesRead:3,truncated:false});
 }
 assert.equal(observations[0].before_release.pulls,4);assert.equal(observations[1].before_release.pulls,1);assert.equal(observations[1].callbacks,1);tests++;
 // A provider chunk larger than the working slice remains accounted once;
 // do not move on to slice 2 while the first async callback is blocked.
 {const f=fixture([data]),gate=deferred(),started=deferred(),budget=new BB({requests:4,bytes:200000,ms:1000});let callbacks=0;const op=cand(f.response,200000,budget,async part=>{assert(part.length<=65536);callbacks++;if(callbacks===1){started.resolve();await gate.promise;}});await started.promise;await sleep(5);assert.equal(callbacks,1);assert.equal(f.stats().pulls,1);assert.equal(budget.snapshot().buffered_bytes,170000);gate.resolve();assert.deepEqual(await bounded(op),{bytesRead:170000,truncated:false});assert.equal(callbacks,3);tests++;}
 // A consumer can reject with private data; existing generic error survives.
 {const f=fixture([Buffer.from('a'),Buffer.from('b')]),budget=new BB({requests:4,bytes:10,ms:500});await assert.rejects(cand(f.response,10,budget,async()=>{throw Error('fixture-private');}),e=>e.message==='Provider stream could not be read safely.');assert.deepEqual(f.stats(),{pulls:1,cancels:1});tests++;}
 // Abort during async delivery must stop the reader even if both callback and
 // provider cancel ignore the signal. No claim that remote work terminated.
 {const f=fixture([Buffer.from('a'),Buffer.from('b')],{hang:true}),c=new AbortController(),started=deferred(),budget=new BB({requests:4,bytes:10,ms:500});const op=cand(f.response,10,budget,()=>{started.resolve();return new Promise(()=>{});},c.signal);await started.promise;c.abort(Error('fixture-private'));await assert.rejects(bounded(op),e=>e.message==='Provider stream could not be read safely.');assert.deepEqual(f.stats(),{pulls:1,cancels:1});tests++;}
 {const f=fixture([Buffer.from('a'),Buffer.from('b')]),budget=new BB({requests:4,bytes:10,ms:25});await assert.rejects(bounded(cand(f.response,10,budget,()=>new Promise(()=>{}))),e=>e.message==='Provider stream could not be read safely.');assert.equal(budget.snapshot().reason,'deadline');assert.deepEqual(f.stats(),{pulls:1,cancels:1});tests++;}
 {const f=fixture([Buffer.from('a'),Buffer.from('b')]),budget=new BB({requests:4,bytes:10,ms:500}),c=new AbortController(),late=deferred(),started=deferred();const op=cand(f.response,10,budget,()=>{started.resolve();return late.promise;},c.signal);await started.promise;c.abort();await assert.rejects(bounded(op));late.reject(Error('fixture-private-late'));await sleep(5);assert.deepEqual(f.stats(),{pulls:1,cancels:1});tests++;}
 {const f=fixture([Buffer.from('a'),Buffer.from('b')]),budget=new BB({requests:4,bytes:10,ms:500}),c=new AbortController();await assert.rejects(cand(f.response,10,budget,()=>{c.abort();},c.signal));assert.deepEqual(f.stats(),{pulls:1,cancels:1});tests++;}
 console.log(JSON.stringify({kind:'streamguard-backpressure-native',node:process.version,pins,candidate_sha256:createHash('sha256').update(patched).digest('hex'),tests,observations,limitations:'Native exact bounded-reader source only; provider adapters, strict TypeScript and actual Worker transport not tested. No external traffic or auth claim. Awaiting callbacks stops local reads but cannot undo emitted bytes or terminate a noncooperative consumer/remote work. Existing budget charges the accepted provider chunk before callback. Provider-wide compatibility and complete-envelope privacy checks require separate audit.'},null,2));
}finally{rmSync(dir,{recursive:true,force:true});}
