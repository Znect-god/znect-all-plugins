// E8 actual bundled Standard / workerd SQLite: concurrent signed delivery,
// committed-but-lost acknowledgement and persistent runtime restart.
// Synthetic sender and isolated disk only, never provider/hosted traffic.
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,copyFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import miniflare from 'miniflare';
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const [bundle,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(bundle&&receipt);
const bundleHash=createHash('sha256').update(readFileSync(bundle)).digest('hex');
const dir=mkdtempSync(join(tmpdir(),'e8-event-workerd-'));
const product=join(dir,'product.js'),wrapper=join(dir,'wrapper.mjs'),persist=join(dir,'storage');
const secret='fixture-webhook-secret-123456789',web='fixture-web-token-123456789',circle='fixture-provider-token-123456789';
const project=id=>({id,name:id,repositories:[{fullName:'example/'+id}],components:[],connections:[{id:id+'-ci',provider:'circleci',projectSlug:'gh/example/'+id}]});
const registry=JSON.stringify({version:1,projects:['alpha','beta'].map(project)});
const id=n=>'123e4567-e89b-42d3-a456-'+n.toString(16).padStart(12,'0');
const now=new Date().toISOString();
const payload=(n,p='alpha')=>JSON.stringify({id:id(n),type:'workflow-completed',happened_at:now,project:{slug:'gh/example/'+p},pipeline:{id:id(7000),vcs:{branch:'main',revision:'a'.repeat(40),commit:{subject:'synthetic test'}}},workflow:{id:id(7001),name:'build',status:'success',url:'https://app.circleci.com/pipelines/github/example/'+p+'/1?sig=fixture-sensitive-query'},author_email:'ignored@example.invalid'});
const sign=raw=>'v1='+createHmac('sha256',secret).update(raw).digest('hex');
let mf,external=0,instances=0;
const checks=[],metrics=[];
async function launch(drop=false){
 const options={modules:[{type:'ESModule',path:wrapper},{type:'ESModule',path:product}],modulesRoot:dir,compatibilityDate:'2026-11-11',compatibilityFlags:['nodejs_compat','enable_request_signal'],cf:false,
 bindings:{CIRCLECI_WEBHOOK_SECRET:secret,WEB_ACCESS_TOKEN:web,CIRCLECI_TOKEN:circle,ZNECT_PROJECT_REGISTRY:registry,FIXTURE_DROP_ACK:drop?'true':'false'},
 durableObjects:{EVENT_STORE:{className:'BuildEventStore',useSQLite:true}},
 ratelimits:{API_RATE_LIMITER:{namespace_id:'1234567',simple:{limit:1000,period:60}}},
 outboundService:async()=>{external++;throw Error('external network forbidden');}};
 // Miniflare v5: explicit resource persistence root, same as the verified legacy fixture.
 mf=new Miniflare({...convertV4MiniflareOptions(options),resourcePersistencePath:persist});instances++;
}
async function stop(){if(mf){await mf.dispose();mf=undefined;}}
async function post(raw,signature=sign(raw)){
 const r=await mf.dispatchFetch('https://fixture.invalid/webhooks/circleci',{method:'POST',headers:{'content-type':'application/json','circleci-event-type':'workflow-completed','circleci-signature':signature,'cf-connecting-ip':'192.0.2.90'},body:raw});
 const text=await r.text();for(const v of [secret,web,circle,'fixture-sensitive-query','ignored@example.invalid'])assert(!text.includes(v));
 return {status:r.status,body:r.headers.get('content-type')?.includes('application/json')?JSON.parse(text):text};
}
async function page(p,after=0,limit=50){
 const r=await mf.dispatchFetch('https://fixture.invalid/api/v1/events?project_id='+p+'&after='+after+'&limit='+limit,{headers:{authorization:'Bearer '+web,'cf-connecting-ip':'192.0.2.90'}});
 assert.equal(r.status,200);const text=await r.text();for(const v of [secret,web,circle,'fixture-sensitive-query','ignored@example.invalid'])assert(!text.includes(v));
 const value=JSON.parse(text);assert(value.events.every(x=>x.project_slug==='gh/example/'+p));return value;
}
const unique={status:202,body:{accepted:true,duplicate:false}},duplicate={status:202,body:{accepted:true,duplicate:true}};
async function burst(raws){
 const t=performance.now(),results=await Promise.all(raws.map(raw=>post(raw)));
 metrics.push({requests:raws.length,unique:results.filter(x=>x.status===202&&x.body.duplicate===false).length,duplicate:results.filter(x=>x.status===202&&x.body.duplicate===true).length,elapsed_ms:Math.round(performance.now()-t)});
 return results;
}
try{
 copyFileSync(bundle,product);
 // This one-shot private test wrapper replaces only an already successful DO
 // reply. It never uses a network header, production code or a new route.
 writeFileSync(wrapper,[
 "import product from './product.js';export * from './product.js';",
 "let dropped=false;",
 "export default {async fetch(request,env,ctx){",
 " if(env.FIXTURE_DROP_ACK!=='true')return product.fetch(request,env,ctx);",
 " const ns=env.EVENT_STORE,wrapped={idFromName:name=>ns.idFromName(name),get:id=>({fetch:async(url,init)=>{",
 " const response=await ns.get(id).fetch(url,init);",
 " if(!dropped&&new URL(typeof url==='string'?url:url.url).pathname==='/append'&&response.ok){dropped=true;await response.body?.cancel();return new Response(null,{status:503});}",
 " return response;",
 " }})};return product.fetch(request,{...env,EVENT_STORE:wrapped},ctx);",
 "}};"
 ].join('\n'));
 await launch();
 const a=payload(1,'alpha'),b=payload(1,'beta');
 const same=await burst([...Array(32).fill(a),...Array(32).fill(b)]);
 for(const part of [same.slice(0,32),same.slice(32)]){assert.equal(part.filter(x=>x.body.duplicate===false).length,1);assert.equal(part.filter(x=>x.body.duplicate===true).length,31);assert(part.every(x=>x.status===202));}
 checks.push('concurrent_same_id_exactly_once_per_project');
 const mixed=[];for(let n=2;n<=49;n++)mixed.push(payload(n,'alpha'),payload(n,'beta'));
 const accepted=await burst(mixed);assert(accepted.every(x=>x.status===202&&x.body.duplicate===false));
 for(const p of ['alpha','beta']){const snap=await page(p);assert.equal(snap.events.length,49);assert.equal(new Set(snap.events.map(x=>x.id)).size,49);assert.deepEqual(snap.events.map(x=>x.cursor),Array.from({length:49},(_,i)=>49-i));assert.equal(snap.next_cursor,49);}
 checks.push('mixed_concurrent_unique_events_and_cursor_isolation');
 const bad=await post(a,sign(a+' '));assert.equal(bad.status,401);checks.push('tampered_signature_denied');
 await stop();await launch(true);
 for(const p of ['alpha','beta']){const snap=await page(p);assert.equal(snap.events.length,49);assert.equal(snap.next_cursor,49);}
 checks.push('persistent_restart_retains_both_histories');
 const lost=payload(50,'alpha');assert.equal((await post(lost)).status,503);
 // Prove durable commit preceded the simulated lost acknowledgement.
 const afterLoss=await page('alpha',49);assert.equal(afterLoss.events.length,1);assert.equal(afterLoss.events[0].id,id(50));assert.equal(afterLoss.next_cursor,50);
 checks.push('committed_event_survives_lost_ack');
 await stop();await launch();
 assert.deepEqual(await post(lost),duplicate);assert.deepEqual(await post(a),duplicate);assert.deepEqual(await post(b),duplicate);
 checks.push('retry_after_restart_is_duplicate');
 const finalA=await page('alpha'),finalB=await page('beta');
 assert.equal(finalA.events.length,50);assert.equal(finalB.events.length,49);assert.equal(finalA.next_cursor,50);assert.equal(finalB.next_cursor,49);
 assert.equal(finalA.events.filter(x=>x.id===id(50)).length,1);assert.equal((await page('alpha',50)).events.length,0);
 assert.equal((await page('beta',49)).events.length,0);
 checks.push('no_duplicate_cursor_or_cross_project_write');
 assert.equal(external,0);checks.push('no_external_network');
 const result={kind:'e8-signed-event-concurrency-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHash,checks,metrics,instances,final_history:{alpha:50,beta:49},external_requests:external,hosted_verified:false,limitations:'Actual bundled Standard worker, local workerd and persisted SQLite, synthetic HMAC sender, graceful disposal/recreation, simulated lost acknowledgement after actual DO success. Not abrupt process crash/power loss, external CircleCI sender, hosted scheduled publication, cloud durability, independent rights/security or resource billing proof.'};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{await stop();rmSync(dir,{recursive:true,force:true});}
