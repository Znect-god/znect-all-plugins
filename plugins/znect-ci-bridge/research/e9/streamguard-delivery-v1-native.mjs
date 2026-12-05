import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {deliver,verify} from './streamguard-delivery-v1.mjs';
const root=resolve(process.argv[2]),dir=mkdtempSync(join(tmpdir(),'streamguard-delivery-'));
const sha=s=>createHash('sha256').update(s).digest('hex');
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const pins={'large-log.ts':'3e977dfaef2cd3ab1a0a2f8e16674820557af5dc','security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca','network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814'};
try{
 for(const [file,expected] of Object.entries(pins))assert.equal(blob(readFileSync(join(root,'src',file))),expected);
 writeFileSync(join(dir,'hook.mjs'),`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&s.startsWith('.')&&!/\\.[a-z]+$/i.test(s))return n(s+'.ts',c);throw e;}}`);
 register(pathToFileURL(join(dir,'hook.mjs')));cpSync(join(root,'src'),join(dir,'src'),{recursive:true});
 const file=join(dir,'src','large-log.ts');let patched=readFileSync(file,'utf8');
 for(const [from,to] of [['env:SecretEnv) {','env:SecretEnv,observe?:(part:string)=>void) {'],['    keepTail(part,line);','    observe?.(part);\n    keepTail(part,line);']]){assert.equal(patched.split(from).length,2);patched=patched.replace(from,to);}
 writeFileSync(file,patched);const orig=(await import(pathToFileURL(join(root,'src','large-log.ts')).href)).createStreamLogProjection,project=(await import(pathToFileURL(file).href)).createStreamLogProjection;
 const scope='fixture:project:connection:job:step',token='fixture-secret-auth-123456789',env={CIRCLECI_TOKEN:token};
 const raw=Buffer.from(('normal 😀\r\n\x1b[31mERROR: \x1b[0m'+token+'\nAuthorization: Bearer\n private-continued\n-----BEGIN PRIVATE KEY-----\nfixture-pem-content\n-----END PRIVATE KEY-----\n').repeat(8)+'last 😀');
 async function* chunks(data,size){for(let i=0;i<data.length;i+=size)yield data.subarray(i,i+size);}
 function existing(data,size,truncated,options){const p=orig(options,scope,env);for(let i=0;i<data.length;i+=size)p.accept(data.subarray(i,i+size));return p.finish(truncated);}
 let parity=0;let example;
 for(const truncated of [false,true])for(const size of [1,2,3,7,17,257,65536]){
  let frames=[];for await(const f of deliver({source:chunks(raw,size),project,scope,env,truncated}))frames.push(f);
  let output='';const foot=await verify({source:frames,scope,onPart:p=>{output+=p;}});
  const expected=existing(raw,size,truncated,{view:'range',maxChars:30000,offset:0});
  assert.equal(foot.snapshot,expected.snapshot);assert.equal(output,expected.output);assert.equal(foot.units,expected.observed_utf16_units);assert.equal(foot.source_bytes,raw.length);
  for(const s of [token,'private-continued','fixture-pem-content','\x1b'])assert(!output.includes(s));assert.equal(foot.provider_full_log_verified,false);parity++;
  if(!truncated&&size===17)example=frames;
 }
 // Empty source and UTF-16 frame boundary across astral characters.
 for(const raw of [Buffer.alloc(0),Buffer.from('x'.repeat(16383)+'😀\n'+'z'.repeat(32768))]){
  let output='';const foot=await verify({source:deliver({source:chunks(raw,65536),project,scope,env,truncated:false}),scope,onPart:x=>{output+=x;}});assert.equal(output,raw.toString());assert.equal(foot.units,output.length);parity++;
 }
 let rejected=0;async function reject(source,expectedScope=scope){await assert.rejects(verify({source,scope:expectedScope}));rejected++;}
 await reject(example.slice(0,-1));await reject([example[0],...example.slice(2)]);await reject([example[0],example[1],...example.slice(1)]);await reject([...example,example.at(-1)]);await reject(example,'wrong-scope');
 await reject(example.map((f,i)=>i===1?{...f,text:'changed'}:f));await reject(example.map((f,i)=>i===1?{...f,offset:2}:f));await reject(example.map(f=>f.type==='end'?{...f,provider_full_log_verified:true}:f));
 for(const data of [Buffer.from([0xff]),Buffer.from('ok\n\x1b['),Buffer.from('x'.repeat(65537)),Buffer.from('ok\npassword="unfinished')]){
  await reject(deliver({source:chunks(data,1024),project,scope,env,truncated:false}));
 }
 async function* failing(){yield Buffer.from('ok\n');throw Error('synthetic provider failure');}await reject(deliver({source:failing(),project,scope,env,truncated:false}));
 // Actual pull discipline: do not advance the producer while a consumer is paused.
 let pulls=0,closed=false;async function* observed(){try{for(let i=0;i<5;i++){pulls++;yield Buffer.from('line '+i+'\n');}}finally{closed=true;}}
 const stream=deliver({source:observed(),project,scope,env,truncated:false});assert.equal((await stream.next()).value.type,'begin');assert.equal(pulls,0);assert.equal((await stream.next()).value.type,'part');assert.equal(pulls,1);await stream.return();assert.equal(pulls,1);assert(closed);
 // Count one pass on a generated 5 MiB fixture; verifier never assembles it.
 const line=Buffer.from('x'.repeat(1023)+'\n'),block=Buffer.concat(Array(64).fill(line));let read=0,parts=0;
 async function* large(){for(let i=0;i<80;i++){read++;yield block;}}
 const start=performance.now();const big=await verify({source:deliver({source:large(),project,scope,env,truncated:false}),scope,onPart:()=>{parts++;}});const ms=performance.now()-start;
 assert.equal(big.source_bytes,5*1024*1024);assert.equal(big.units,big.source_bytes);assert.equal(read,80);assert.equal(parts,320);assert.equal(big.snapshot,digestExpected());
 function digestExpected(){const h=createHash('sha256').update('cibridge-log-v2\0'+JSON.stringify(scope)+'\0');for(let i=0;i<80;i++)h.update(block);return h.update('\0'+'0').digest('hex');}
 // Observe truncation only after producer EOF, and enforce the byte cap.
 let capped=false;async function* boundedSource(){for(let i=0;i<400;i++)yield block;capped=true;}
 const cap=await verify({source:deliver({source:boundedSource(),project,scope,env,truncated:()=>capped}),scope});
 assert.equal(cap.source_bytes,25*1024*1024);assert.equal(cap.source_truncated,true);assert.equal(cap.coverage,'bounded_provider_prefix');
 async function* tooLarge(){for(let i=0;i<401;i++)yield block;}await reject(deliver({source:tooLarge(),project,scope,env,truncated:false}));
 await reject(deliver({source:[Buffer.alloc(65537)],project,scope,env,truncated:false}));
 await reject(deliver({source:[],project,scope,env,truncated:()=>null}));
 console.log(JSON.stringify({kind:'streamguard-delivery-v1-native',node:process.version,source_blobs:pins,candidate_large_log_sha256:sha(patched),parity,rejected,consumer_stop:true,cap_bytes:cap.source_bytes,cap_truncation_verified:true,large:{source_bytes:big.source_bytes,source_reads:read,parts,source_passes:1,elapsed_ms:ms,verified_snapshot:big.snapshot},limitations:'Research only. Already authorized synthetic iterator; no route, hosted test, MCP client, deadline/noncooperative iterator, persistence, reconnect/resume, or new license grant. Verified observed normalized redacted content, not provider original completeness.'},null,2));
}finally{rmSync(dir,{recursive:true,force:true});}
