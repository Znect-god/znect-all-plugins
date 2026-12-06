// E8 actual Standard bundle, real local SQLite, retention/replay across alias changes.
// Synthetic signed traffic only; no provider, hosted runtime or production changes.
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import miniflare from 'miniflare';
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const [bundleArg,receiptArg]=process.argv.slice(2);
assert(bundleArg&&receiptArg);
const bundle=resolve(bundleArg),receipt=resolve(receiptArg);
const bundleHash=createHash('sha256').update(readFileSync(bundle)).digest('hex');
const dir=mkdtempSync(join(tmpdir(),'e8-event-retention-'));
const secret='fixture-retention-webhook-only',web='fixture-retention-web-only',circle='fixture-retention-provider-only';
const project=(id,slug)=>({id,name:id,repositories:[{fullName:'Example/'+id}],components:[],connections:[{id:id+'-ci',provider:'circleci',projectSlug:slug}]});
const original='gh/Example/Alpha',renamed='github/EXAMPLE/ALPHA',other='gh/Example/Beta';
const registry=slug=>JSON.stringify({version:1,projects:[project('alpha',slug),project('beta',other)]});
const id=n=>'123e4567-e89b-42d3-a456-'+n.toString(16).padStart(12,'0');
const now=new Date().toISOString();
const payload=(n,slug=original,time=now)=>JSON.stringify({id:id(n),type:'workflow-completed',happened_at:time,project:{slug},pipeline:{id:id(7000),vcs:{branch:'main',revision:'a'.repeat(40)}},workflow:{id:id(7001),name:'build',status:'success'}});
const sign=raw=>'v1='+createHmac('sha256',secret).update(raw).digest('hex');
let mf,external=0,instances=0;
const checks=[],metrics=[];
async function launch(slug){
 const opts={modules:[{type:'ESModule',path:bundle}],modulesRoot:dirname(bundle),compatibilityDate:'2026-11-11',compatibilityFlags:['nodejs_compat','enable_request_signal'],cf:false,
 bindings:{CIRCLECI_WEBHOOK_SECRET:secret,WEB_ACCESS_TOKEN:web,CIRCLECI_TOKEN:circle,ZNECT_PROJECT_REGISTRY:registry(slug)},
 durableObjects:{EVENT_STORE:{className:'BuildEventStore',useSQLite:true}},
 ratelimits:{API_RATE_LIMITER:{namespace_id:'1234567',simple:{limit:1000,period:60}}},
 outboundService:async()=>{external++;throw Error('external network forbidden');}};
 mf=new Miniflare({...convertV4MiniflareOptions(opts),resourcePersistencePath:join(dir,'storage')});instances++;
}
async function stop(){if(mf){await mf.dispose();mf=undefined;}}
async function json(r){const body=await r.text();for(const s of [secret,web,circle])assert(!body.includes(s));return {status:r.status,data:r.headers.get('content-type')?.includes('application/json')?JSON.parse(body):null};}
const post=raw=>mf.dispatchFetch('https://fixture.invalid/webhooks/circleci',{method:'POST',headers:{'content-type':'application/json','circleci-event-type':'workflow-completed','circleci-signature':sign(raw),'cf-connecting-ip':'192.0.2.90'},body:raw}).then(json);
const page=(p,after=0,limit=50)=>mf.dispatchFetch('https://fixture.invalid/api/v1/events?project_id='+p+'&after='+after+'&limit='+limit,{headers:{authorization:'Bearer '+web,'cf-connecting-ip':'192.0.2.90'}}).then(json);
const fresh={status:202,data:{accepted:true,duplicate:false}},duplicate={status:202,data:{accepted:true,duplicate:true}};
async function snapshot(slug,last){
 const r=await page('alpha');assert.equal(r.status,200);assert.equal(r.data.next_cursor,last);
 assert.deepEqual(r.data.events.map(x=>[x.cursor,x.id,x.project_slug]),Array.from({length:50},(_,i)=>[last-i,id(last-i),slug]));
 return r.data.events;
}
async function history(slug,first,last){
 let after=1,items=[];
 for(let step=0;step<12;step++){
  const r=await page('alpha',after);assert.equal(r.status,200);
  const a=r.data.events;assert(a.length<=50);
  if(!a.length){assert.equal(r.data.next_cursor,after);break;}
  assert(r.data.next_cursor>after);assert.equal(r.data.next_cursor,a.at(-1).cursor);
  items.push(...a);after=r.data.next_cursor;
 }
 assert.deepEqual(items.map(x=>[x.cursor,x.id,x.project_slug]),Array.from({length:last-first+1},(_,i)=>[first+i,id(first+i),slug]));
 const empty=await page('alpha',last);assert.deepEqual(empty,{status:200,data:{events:[],next_cursor:last}});
 return items.length;
}
async function beta(){
 const r=await page('beta');assert.equal(r.status,200);assert.equal(r.data.next_cursor,1);
 assert.deepEqual(r.data.events.map(x=>[x.cursor,x.id,x.project_slug]),[[1,id(1),other]]);
}
try{
 await launch(original);
 assert.deepEqual(await post(payload(1)),fresh);assert.deepEqual(await post(payload(1,other)),fresh);
 const t=performance.now();
 // Sequential delivery makes the authoritative cursor-to-ID mapping deterministic.
 for(let n=2;n<=501;n++)assert.deepEqual(await post(payload(n)),fresh);
 metrics.push({unique_alpha:501,unique_beta:1,fill_ms:Math.round(performance.now()-t)});
 await snapshot(original,501);assert.equal(await history(original,2,501),500);await beta();
 checks.push('500_retained_exact_cursor_boundary','same_event_id_independent_project');
 assert.deepEqual(await post(payload(1)),duplicate);
 await snapshot(original,501);assert.equal(await history(original,2,501),500);
 checks.push('evicted_event_id_still_deduplicated');
 await stop();await launch(renamed);
 await snapshot(renamed,501);assert.equal(await history(renamed,2,501),500);
 assert.deepEqual(await post(payload(1,original)),duplicate);
 assert.deepEqual(await post(payload(501,renamed)),duplicate);
 assert.deepEqual(await post(payload(1,other)),duplicate);
 checks.push('persistent_alias_projection_retains_500_and_replay_keys');
 assert.deepEqual(await post(payload(502,original)),fresh);
 await snapshot(renamed,502);assert.equal(await history(renamed,3,502),500);
 assert.deepEqual(await post(payload(2,renamed)),duplicate);await beta();
 checks.push('new_cursor_after_alias_and_second_eviction');
 const stale=await post(payload(503,renamed,new Date(Date.parse(now)-31*86400000).toISOString()));
 assert.equal(stale.status,202);assert.equal(stale.data.ignored,true);
 await snapshot(renamed,502);assert.equal(await history(renamed,3,502),500);
 checks.push('stale_signed_delivery_does_not_advance_cursor');
 await stop();await launch(renamed);
 assert.deepEqual(await post(payload(1,original)),duplicate);
 assert.deepEqual(await post(payload(2,renamed)),duplicate);
 assert.equal(await history(renamed,3,502),500);await beta();
 checks.push('second_restart_preserves_evicted_replay_keys_and_scope');
 assert.equal(external,0);checks.push('no_external_network');
 assert.equal(checks.length,8);
 const result={kind:'e8-event-retention-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHash,checks,metrics,instances,retained_alpha:500,last_alpha_cursor:502,last_beta_cursor:1,external_requests:external,hosted_verified:false,limitations:'Actual local Standard bundled Worker with real persisted SQLite; synthetic HMAC sender, graceful restart. No abrupt crash, hosted sender, hosted resource billing or independent security proof.'};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{await stop();rmSync(dir,{recursive:true,force:true});}
