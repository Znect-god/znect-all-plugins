// E8 local acceptance: exact staged Standard source, real SQLite, no network.
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync,readdirSync} from 'node:fs';
import {resolve,join,dirname,relative} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require(process.env.E8_TYPESCRIPT||'typescript');
const root=resolve(process.argv[2]||'.'),out=mkdtempSync(join(tmpdir(),'e8-event-'));
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const blobs={},checks=[];
function walk(dir){for(const x of readdirSync(dir,{withFileTypes:true})){const p=join(dir,x.name);if(x.isDirectory())walk(p);else if(/\.(ts|mjs)$/.test(p)&&!p.endsWith('.d.ts')){const name=relative(root,p);let s=readFileSync(p,'utf8');blobs[name]=blob(s);const target=join(out,name.replace(/\.ts$/,'.js'));mkdirSync(dirname(target),{recursive:true});if(p.endsWith('.ts'))s=ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;s=s.replace(/(from\s*["'])(\.\.?\/[^"']+)(["'])/g,(m,a,b,c)=>a+(/\.[a-z]+$/i.test(b)?b:b+'.js')+c);writeFileSync(target,s);}}}
const secret='fixture-webhook-secret-123456789',web='fixture-web-token-123456789',circle='fixture-provider-token-123456789';
const project=id=>({id,name:id,repositories:[{fullName:'example/'+id}],components:[],connections:[{id:id+'-ci',provider:'circleci',projectSlug:'gh/example/'+id}]});
const env={CIRCLECI_WEBHOOK_SECRET:secret,WEB_ACCESS_TOKEN:web,CIRCLECI_TOKEN:circle,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:['alpha','beta'].map(project)}),API_RATE_LIMITER:{limit:async()=>({success:true})}};
const opened=new Map(),storageCalls=[],ctx={},realFetch=globalThis.fetch;let networkCalls=0;
const id=n=>'123e4567-e89b-42d3-a456-'+n.toString(16).padStart(12,'0');
function payload(n,p='alpha',extra={}){return {id:id(n),type:'workflow-completed',happened_at:new Date().toISOString(),project:{slug:'gh/example/'+p},pipeline:{id:id(7000),vcs:{branch:'main',revision:'a'.repeat(40),commit:{subject:'synthetic test'}}},workflow:{id:id(7001),name:'build',status:'success',url:'https://app.circleci.com/pipelines/github/example/'+p+'/1?sig=fixture-sensitive-query'},author_email:'ignored@example.invalid',...extra};}
const signed=bytes=>'v1='+createHmac('sha256',secret).update(bytes).digest('hex');
try{
 writeFileSync(join(out,'package.json'),'{"type":"module"}');for(const d of ['src','scripts'])walk(join(root,d));
 for(const [f,h] of Object.entries({'src/standard.ts':'c3a7f9a90cd7a964f7752204a7ee3e147f586080','src/events.ts':'a1f263d68b67c2a05815e8f16ab5a473f75ff0ce','src/registry.ts':'29fdc36d38678fccea78340dbbe25d882d16c5d1','src/read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65','src/security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca'}))assert.equal(blobs[f],h,f);
 const {default:worker,BuildEventStore}=await import(pathToFileURL(join(out,'src/standard.js')).href);
 function get(name){assert(['alpha','beta'].includes(name));if(!opened.has(name)){const db=new DatabaseSync(join(out,name+'.sqlite'));const sql={exec(q,...args){const stmt=db.prepare(q);if(/^\s*SELECT\b/i.test(q))return {toArray:()=>stmt.all(...args)};stmt.run(...args);return {toArray:()=>[]};}};opened.set(name,{db,store:new BuildEventStore({storage:{sql}},env)});}return opened.get(name);}
 env.EVENT_STORE={idFromName:name=>name,get:name=>({fetch(input,init){storageCalls.push(name);return get(name).store.fetch(new Request(input,init));}})};
 globalThis.fetch=async()=>{networkCalls++;throw Error('network forbidden');};
 async function post(p,{signature,body,type='workflow-completed'}={}){const raw=body??JSON.stringify(p);const r=await worker.fetch(new Request('https://fixture.invalid/webhooks/circleci',{method:'POST',headers:{'content-type':'application/json','circleci-event-type':type,'circleci-signature':signature??signed(raw)},body:raw}),env,ctx);const txt=await r.text();return {status:r.status,body:r.headers.get('content-type')?.includes('application/json')?JSON.parse(txt):txt};}
 async function page(p,after=0,limit=50,auth=true){const r=await worker.fetch(new Request('https://fixture.invalid/api/v1/events?project_id='+p+'&after='+after+'&limit='+limit,{headers:auth?{authorization:'Bearer '+web}:{}}),env,ctx);const txt=await r.text();assert(!txt.includes('fixture-sensitive-query'));assert(!txt.includes('ignored@example.invalid'));return {status:r.status,body:r.headers.get('content-type')?.includes('application/json')?JSON.parse(txt):txt};}
 const first=payload(1);assert.deepEqual(await post(first),{status:202,body:{accepted:true,duplicate:false}});checks.push('signed_raw_ingress');
 const before=storageCalls.length;assert.equal((await post(first,{signature:signed(JSON.stringify(first)+' ')})).status,401);assert.equal(storageCalls.length,before);checks.push('tampered_body_denied_before_storage');
 assert.equal((await post(first,{signature:signed(JSON.stringify(first))+',v2='+'a'.repeat(64)})).status,401);assert.equal(storageCalls.length,before);checks.push('unknown_newer_signature_denied');
 assert.equal((await post(payload(2,'foreign'))).body.ignored,true);assert.equal(storageCalls.length,before);checks.push('unregistered_project_ignored');
 assert.equal((await post(first,{type:'job-completed'})).status,400);assert.equal(storageCalls.length,before);checks.push('event_type_mismatch_denied');
 assert.deepEqual(await post(first),{status:202,body:{accepted:true,duplicate:true}});checks.push('duplicate_acknowledged');
 assert.deepEqual(await post(payload(1,'beta')),{status:202,body:{accepted:true,duplicate:false}});checks.push('same_id_isolated_between_projects');
 for(let n=2;n<=501;n++)assert.deepEqual(await post(payload(n)),{status:202,body:{accepted:true,duplicate:false}});
 const counts=()=>({history:get('alpha').db.prepare('SELECT count(*) AS n FROM build_events').get().n,replay:get('alpha').db.prepare('SELECT count(*) AS n FROM seen_event_ids').get().n});
 assert.deepEqual(counts(),{history:500,replay:501});assert.equal(get('alpha').db.prepare('SELECT count(*) AS n FROM build_events WHERE event_id=?').get(id(1)).n,0);checks.push('history_eviction_preserves_replay_key');
 for(const {db} of opened.values())db.close();opened.clear();
 assert.deepEqual(await post(first),{status:202,body:{accepted:true,duplicate:true}});assert.deepEqual(counts(),{history:500,replay:501});checks.push('reopen_database_rejects_evicted_replay');
 const a=await page('alpha'),b=await page('beta');assert.equal(a.status,200);assert.equal(b.status,200);assert.equal(a.body.events.length,50);assert.equal(b.body.events.length,1);assert(a.body.events.every(x=>x.project_slug==='gh/example/alpha'));assert(b.body.events.every(x=>x.project_slug==='gh/example/beta'));checks.push('authenticated_scoped_history');
 assert(a.body.events.every(x=>!Object.hasOwn(x,'workflow_url')));checks.push('signed_query_link_not_returned');
 const c=await page('alpha',1);assert.equal(c.status,200);assert.equal(c.body.events[0].cursor,2);assert.equal(c.body.next_cursor,51);checks.push('ascending_cursor_after_eviction');
 const priorCalls=storageCalls.length;assert.equal((await page('alpha',0,50,false)).status,401);assert.equal(storageCalls.length,priorCalls);checks.push('unauthenticated_history_denied');
 const stale=payload(800,'alpha',{happened_at:new Date(Date.now()-31*86400000).toISOString()});assert.equal((await post(stale)).body.ignored,true);assert.equal(storageCalls.length,priorCalls);checks.push('stale_event_ignored');
 const future=payload(801,'alpha',{happened_at:new Date(Date.now()+10*60000).toISOString()});assert.equal((await post(future)).status,400);assert.equal(storageCalls.length,priorCalls);checks.push('future_event_denied');
 assert.equal(networkCalls,0);checks.push('no_external_network');
 console.log(JSON.stringify({kind:'E8_native_standard_signed_event_sqlite',node:process.version,typescript:ts.version,source_blobs:blobs,checks,history:counts(),accepted_unique_events:502,external_requests:networkCalls,limits:'Actual staged Standard route, Node WebCrypto and SQLite; local synthetic HMAC sender and Durable Object SQL adapter, not external provider or Cloudflare runtime. No scheduler delivery or legal/security certification.'},null,2));
}finally{globalThis.fetch=realFetch;for(const {db} of opened.values())db.close();rmSync(out,{recursive:true,force:true});}
