const assert=require('node:assert/strict');
const {boundaryFixture}=require('./out/streamguard-boundary-fixture.js');
const {projectUnobservedError}=require('./out/streamguard-oauth-error-projection.js');
const enc=new TextEncoder();
const wire=id=>enc.encode(JSON.stringify({jsonrpc:'2.0',method:'tools/call',id}));
const raw=id=>JSON.stringify({jsonrpc:'2.0',id,result:{content:[{type:'text',text:'original fixture'}],isError:true,_meta:{},extension:'unused'}});
const make=async mode=>{const id='boundary-'+mode,original=new Response(raw(id));const x=await boundaryFixture(original,wire(id),new AbortController().signal);assert(original.bodyUsed);return {id,...x};};
const rows=[];
async function test(name,f){await f();rows.push(name);}
(async()=>{
 await test('numeric passthrough',async()=>{const r=new Response(raw(1)),s=new AbortController().signal,x=await boundaryFixture(r,wire(1),s);assert.equal(x.response,r);assert.equal(x.signal,s);assert(!r.bodyUsed);});
 await test('unknown mode passthrough',async()=>{const r=new Response(raw('boundary-other')),s=new AbortController().signal,x=await boundaryFixture(r,wire('boundary-other'),s);assert.equal(x.response,r);assert(!r.bodyUsed);});
 await test('requires actual error shape',async()=>{await assert.rejects(boundaryFixture(new Response('{}'),wire('boundary-exact'),new AbortController().signal),/requires actual SDK tool error/);});
 for(const [name,n] of [['exact',8192],['over',8193]])await test(name,async()=>{const x=await make(name);const reader=x.response.body.getReader(),a=await reader.read(),b=await reader.read(),end=await reader.read();assert.equal(a.value.length,4096);assert.equal(a.value.length+b.value.length,n);assert(end.done);const full=Buffer.concat([a.value,b.value]).toString();assert.equal(projectUnobservedError(x.id,full).kind,'tool_error');});
 await test('over-open',async()=>{const x=await make('over-open'),r=x.response.body.getReader();assert.equal((await r.read()).value.length+(await r.read()).value.length,8193);await r.cancel();});
 await test('stall-empty',async()=>{const x=await make('stall-empty'),r=x.response.body.getReader();const p=r.read();assert.equal(await Promise.race([p.then(()=>false),new Promise(res=>setTimeout(()=>res(true),20))]),true);await r.cancel();await p;});
 await test('stall-prefix',async()=>{const x=await make('stall-prefix'),r=x.response.body.getReader();assert.equal(projectUnobservedError(x.id,Buffer.from((await r.read()).value).toString()).kind,'tool_error');const p=r.read();assert.equal(await Promise.race([p.then(()=>false),new Promise(res=>setTimeout(()=>res(true),20))]),true);await r.cancel();await p;});
 await test('pre-abort',async()=>{const x=await make('pre-abort');assert(x.signal.aborted);await x.response.body.cancel();});
 await test('during-abort',async()=>{const x=await make('during-abort');assert(!x.signal.aborted);await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('missing abort')),500);x.signal.addEventListener('abort',()=>{clearTimeout(timeout);resolve()},{once:true})});assert(x.signal.aborted);await x.response.body.cancel();});
 await test('wrong-type',async()=>{const x=await make('wrong-type');assert.equal(x.response.headers.get('content-type'),'text/event-stream');await x.response.body.cancel();});
 await test('invalid-utf8',async()=>{const x=await make('invalid-utf8');const bytes=await x.response.arrayBuffer();assert.throws(()=>new TextDecoder('utf-8',{fatal:true}).decode(bytes));});
 for(const name of ['wrong-id','success-shape'])await test(name,async()=>{const x=await make(name);assert.equal(projectUnobservedError(x.id,await x.response.text()),undefined);});
 await test('parent abort propagation',async()=>{const s=new AbortController();const x=await boundaryFixture(new Response(raw('boundary-stall-empty')),wire('boundary-stall-empty'),s.signal);s.abort();assert(x.signal.aborted);await x.response.body.cancel();});
 console.log(JSON.stringify({node:process.version,tsc:'5.8.3',passed:rows.length,cases:rows,scope:'exact fixture adapter + simulated SDK errors, not real SDK/Worker acceptance'},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
