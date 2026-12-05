import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {deliver,verify} from './streamguard-delivery-v1.mjs';
import {encode,decode,guard} from './streamguard-wire-v1.mjs';
const root=resolve(process.argv[2]),dir=mkdtempSync(join(tmpdir(),'streamguard-wire-'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
const pins={'large-log.ts':'3e977dfaef2cd3ab1a0a2f8e16674820557af5dc','security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca','network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function bounded(p){let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('test timed out')),1000);})]);}finally{clearTimeout(timer);}}
const scope='fixture:project:connection:job:step',secret='fixture-secret-auth-123456789',env={CIRCLECI_TOKEN:secret};
async function* chunks(data,size){for(let i=0;i<data.length;i+=size)yield data.subarray(i,i+size);}
async function collect(source){const a=[];for await(const x of source)a.push(x);return a;}
let parity=0,negative=0,guards=0;
try{
 for(const [p,h] of Object.entries(pins))assert.equal(blob(readFileSync(join(root,'src',p))),h);
 assert.equal(blob(readFileSync(new URL('./streamguard-delivery-v1.mjs',import.meta.url))),'b995ef00253cd1241a83da528222467f5036f491');
 writeFileSync(join(dir,'hook.mjs'),`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&s.startsWith('.')&&!/\\.[a-z]+$/i.test(s))return n(s+'.ts',c);throw e;}}`);
 register(pathToFileURL(join(dir,'hook.mjs')));cpSync(join(root,'src'),join(dir,'src'),{recursive:true});
 const file=join(dir,'src','large-log.ts');let patched=readFileSync(file,'utf8');for(const [a,b] of [['env:SecretEnv) {','env:SecretEnv,observe?:(part:string)=>void) {'],['    keepTail(part,line);','    observe?.(part);\n    keepTail(part,line);']]){assert.equal(patched.split(a).length,2);patched=patched.replace(a,b);}writeFileSync(file,patched);
 assert.equal(sha(patched),'741d4b83c8e3b583828986bd1d1d65eb493c3701e99401e33b0e4b36409dd7ce');
 const orig=(await import(pathToFileURL(join(root,'src','large-log.ts')).href)).createStreamLogProjection,project=(await import(pathToFileURL(file).href)).createStreamLogProjection;
 const source=(data,size,truncated=false)=>deliver({source:chunks(data,size),project,scope,env,truncated});
 const raw=Buffer.from(('ordinary 😀\r\n\x1b[31mERROR: \x1b[0m'+secret+'\nAuthorization: Bearer\n private-continued\n-----BEGIN PRIVATE KEY-----\nfixture-pem-content\n-----END PRIVATE KEY-----\n').repeat(8)+'last 😀');
 function baseline(data,size,truncated,options){const p=orig(options,scope,env);for(let i=0;i<data.length;i+=size)p.accept(data.subarray(i,i+size));return p.finish(truncated);}
 let example;
 for(const truncated of [false,true])for(const size of [1,17,65536])for(const split of [1,7,65536]){
  const wire=Buffer.concat(await collect(encode(source(raw,size,truncated))));let output='';const f=await verify({source:decode(chunks(wire,split)),scope,onPart:x=>{output+=x;}});
  const b=baseline(raw,size,truncated,{view:'range',maxChars:30000,offset:0});assert.equal(output,b.output);assert.equal(f.snapshot,b.snapshot);assert.equal(f.source_bytes,raw.length);for(const s of [secret,'private-continued','fixture-pem-content','\x1b'])assert(!output.includes(s));parity++;if(!truncated&&size===17&&split===7)example=wire;
 }
 for(const data of [Buffer.alloc(0),Buffer.from('x'.repeat(16383)+'😀\n'+'z'.repeat(32768)),Buffer.from('\\\t"😀\n'.repeat(3000))]){
  const wire=encode(source(data,113));let output='';const f=await verify({source:decode(wire),scope,onPart:x=>{output+=x;}});assert.equal(output,data.toString());assert.equal(f.units,output.length);parity++;
 }
 async function reject(data,expectedScope=scope){await assert.rejects(verify({source:decode(chunks(data,97)),scope:expectedScope}));negative++;}
 const rows=example.toString().trimEnd().split('\n');assert(rows.length>=3);const edit=(n,fn)=>Buffer.from(rows.map((s,i)=>i===n?fn(s):s).join('\n')+'\n');
 await reject(example.subarray(0,-1));await reject(Buffer.from(rows.slice(0,-1).join('\n')+'\n'));await reject(Buffer.from([...rows,rows.at(-1)].join('\n')+'\n'));await reject(example,'wrong');
 await reject(edit(1,s=>s.replace('"v":1','"v":1,"v":1')));await reject(edit(1,s=>s.replace('"v":1','"v":1,"extra":"fixture"')));await reject(edit(1,s=>' '+s));await reject(edit(1,s=>s+'\r'));
 await reject(Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),example]));await reject(Buffer.concat([example.subarray(0,10),Buffer.from([0xff]),example.subarray(10)]));
 await reject(edit(1,s=>JSON.stringify({...JSON.parse(s),seq:2})));await reject(edit(1,s=>JSON.stringify({...JSON.parse(s),offset:2})));await reject(edit(1,s=>JSON.stringify({...JSON.parse(s),text:'wrong'})));
 await reject(edit(rows.length-1,s=>JSON.stringify({...JSON.parse(s),source_truncated:true,coverage:'bounded_provider_prefix'})));
 await reject(edit(rows.length-1,s=>JSON.stringify({...JSON.parse(s),source_bytes:26214401})));await reject(edit(rows.length-1,s=>JSON.stringify({...JSON.parse(s),provider_full_log_verified:true})));
 await reject(Buffer.alloc(100000,120));await reject(edit(1,s=>JSON.stringify({...JSON.parse(s),text:'x'.repeat(16385)})));await reject(edit(1,s=>JSON.stringify({...JSON.parse(s),text:'\ud800'})));
 await reject(Buffer.from(rows[0]+'\n\n'+rows.slice(1).join('\n')+'\n'));
 await assert.rejects(collect(decode([Buffer.alloc(65537)])));negative++;
 // A count bound stops pathological tiny-frame streams even if a hostile sender
 // tries to exhaust CPU without reaching the content size limit.
 const tiny=JSON.stringify({v:1,type:'part',seq:0,offset:0,text:'x'})+'\n';await assert.rejects(collect(decode(chunks(Buffer.from(tiny.repeat(4099)),65536))));negative++;
 // Authorization/cancel/deadline are separate from digest verification.
 function fixture({hang=false,hangReturn=false,late=false}={}){let pulls=0,returns=0;return {stats:()=>({pulls,returns}),[Symbol.asyncIterator](){return {next(){pulls++;if(hang)return new Promise(()=>{});if(late)return sleep(60).then(()=>({done:false,value:'late'}));return Promise.resolve(pulls>3?{done:true}:{done:false,value:'part'+pulls});},return(){returns++;return hangReturn?new Promise(()=>{}):Promise.resolve({done:true});}};}};}
 const opts=(c,authorized=()=>true,ms=500)=>({signal:c.signal,authorized,deadline:Date.now()+ms});
 {const f=fixture(),c=new AbortController();assert.deepEqual(await collect(guard(f,opts(c))),['part1','part2','part3']);assert.deepEqual(f.stats(),{pulls:4,returns:0});guards++;}
 {const f=fixture(),c=new AbortController();c.abort(Error(secret));await assert.rejects(collect(guard(f,opts(c))),/Delivery stopped/);assert.equal(f.stats().pulls,0);guards++;}
 {const f=fixture(),c=new AbortController();await assert.rejects(collect(guard(f,opts(c,()=>false))),/Delivery stopped/);assert.deepEqual(f.stats(),{pulls:0,returns:1});guards++;}
 {const f=fixture(),c=new AbortController();let calls=0;await assert.rejects(collect(guard(f,opts(c,()=>++calls===1))),/Delivery stopped/);assert.deepEqual(f.stats(),{pulls:1,returns:1});guards++;}
 {const f=fixture(),c=new AbortController();let allowed=true;const g=guard(f,opts(c,()=>allowed));assert.equal((await g.next()).value,'part1');allowed=false;await assert.rejects(g.next(),/Delivery stopped/);assert.deepEqual(f.stats(),{pulls:1,returns:1});guards++;}
 {const f=fixture({hang:true,hangReturn:true}),c=new AbortController();setTimeout(()=>c.abort(),10);await assert.rejects(bounded(collect(guard(f,opts(c)))),/Delivery stopped/);assert.deepEqual(f.stats(),{pulls:1,returns:1});guards++;}
 {const f=fixture({late:true,hangReturn:true}),c=new AbortController();setTimeout(()=>c.abort(),10);await assert.rejects(bounded(collect(guard(f,opts(c)))),/Delivery stopped/);await sleep(70);assert.deepEqual(f.stats(),{pulls:1,returns:1});guards++;}
 {const f=fixture({hang:true}),c=new AbortController();await assert.rejects(bounded(collect(guard(f,opts(c,()=>true,15)))),/Delivery stopped/);assert.deepEqual(f.stats(),{pulls:1,returns:1});guards++;}
 {const f=fixture(),c=new AbortController();await assert.rejects(bounded(collect(guard(f,opts(c,()=>new Promise(()=>{}),15)))),/Delivery stopped/);assert.deepEqual(f.stats(),{pulls:0,returns:1});guards++;}
 {const f=fixture({hangReturn:true}),c=new AbortController();const g=guard(f,opts(c));await g.next();await bounded(g.return());assert.deepEqual(f.stats(),{pulls:1,returns:1});guards++;}
 {const f=fixture(),c=new AbortController();const g=guard(f,opts(c,()=>true,20));await g.next();await sleep(30);await assert.rejects(g.next(),/Delivery stopped/);assert.equal(f.stats().pulls,1);guards++;}
 // Final footer alone does not commit a successful operation: verification
 // must observe authorized EOF; source byte metadata isn't signed by snapshot.
 {const c=new AbortController();let approved=true;async function* output(){for await(const chunk of encode(source(raw,65536))){yield chunk;}approved=false;}
 await assert.rejects(verify({source:decode(guard(output(),opts(c,()=>approved))),scope}),/Delivery stopped/);guards++;}
 // Research 2: measure existing stateless ranges versus a one-pass delivery,
 // same exact projector, scope, snapshot and normalized payload, no network.
 const profile=Buffer.from(('x'.repeat(1023)+'\n').repeat(1024));const samples=[];
 for(let round=0;round<3;round++){
  const pair={};for(const kind of round%2?['wire','range']:['range','wire']){
   const start=performance.now();let first=null,passes=0,wireBytes=0,hash=createHash('sha256'),snapshot;
   if(kind==='range'){let offset=0;do{const r=baseline(profile,65536,false,{view:'range',maxChars:30000,offset,...(snapshot?{snapshot}:{})});passes++;snapshot=r.snapshot;hash.update(r.output);if(first===null)first=performance.now()-start;offset=r.next_offset;wireBytes+=Buffer.byteLength(JSON.stringify(r));}while(offset!==null);}
   else{async function* measured(){for await(const chunk of encode(source(profile,65536))){wireBytes+=chunk.length;yield chunk;}}const r=await verify({source:decode(measured()),scope,onPart:text=>{if(first===null)first=performance.now()-start;hash.update(text);}});snapshot=r.snapshot;passes=1;}
   pair[kind]={ms:performance.now()-start,first_ms:first,passes,source_bytes_read:passes*profile.length,serialized_payload_bytes:wireBytes,snapshot,output_sha256:hash.digest('hex')};
  }assert.equal(pair.wire.snapshot,pair.range.snapshot);assert.equal(pair.wire.output_sha256,pair.range.output_sha256);assert.equal(pair.wire.output_sha256,sha(profile));samples.push(pair);
 }
 // Count framing overhead for tiny source chunks, before and after coalescing.
 const small=Buffer.from('x\n'.repeat(16384));const uncoalesced=await collect(source(small,2)),wire=Buffer.concat(await collect(encode(source(small,2))));const packed=await collect(decode(chunks(wire,65536)));assert.equal((await verify({source:packed,scope})).snapshot,uncoalesced.at(-1).snapshot);
 const framing={source_bytes:small.length,object_parts:uncoalesced.length-2,wire_parts:packed.length-2,uncoalesced_jsonl_bytes:Buffer.byteLength(uncoalesced.map(x=>JSON.stringify(x)+'\n').join('')),wire_bytes:wire.length};
 console.log(JSON.stringify({kind:'streamguard-wire-v1-native',node:process.version,pins,parity,negative,guards,samples,framing,limitations:'Research only. Native fixture and exact projector, no actual authorization or provider route, live client, transport cancellation, hosted CPU/RAM, or production performance. Guard predicate synthetic; per-pull checks may be expensive. Source byte count is not covered by snapshot. 3 local alternating-order samples are not a p95 benchmark. Serialized payload bytes omit HTTP headers and transport framing.'},null,2));
}finally{rmSync(dir,{recursive:true,force:true});}
