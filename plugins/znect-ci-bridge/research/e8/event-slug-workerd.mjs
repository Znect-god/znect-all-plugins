// Actual local Standard Worker + HMAC + SQLite, isolated source candidate.
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import miniflare from 'miniflare';
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const [base,candidate,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(base&&candidate&&receipt);
const bundleHashes=[base,candidate].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));assert.notEqual(...bundleHashes);
const dir=mkdtempSync(join(tmpdir(),'e8-event-slug-'));
const secret='fixture-webhook-secret-only',web='fixture-web-access-only',circle='fixture-provider-read-only';
const project=(id,slug)=>({id,name:id,repositories:[{fullName:'Example/'+id}],components:[],connections:[{id:id+'-ci',provider:'circleci',projectSlug:slug}]});
const alpha='gh/Example/Alpha',renamed='github/EXAMPLE/ALPHA',opaque='circleci/AbC/DeF',gamma='github/Example/Gamma';
const registry=slug=>JSON.stringify({version:1,projects:[project('alpha',slug),project('beta',opaque),project('gamma',gamma)]});
const id=n=>'123e4567-e89b-42d3-a456-'+n.toString(16).padStart(12,'0');
const now=new Date().toISOString();
const payload=(n,slug)=>JSON.stringify({id:id(n),type:'workflow-completed',happened_at:now,project:{slug},pipeline:{id:id(7000),vcs:{branch:'main',revision:'a'.repeat(40)}},workflow:{id:id(7001),name:'build',status:'success'}});
const sign=raw=>'v1='+createHmac('sha256',secret).update(raw).digest('hex');
let mf,external=0;const rows=[],checks=[];
async function launch(bundle,arm,slug){
 const opts={modules:[{type:'ESModule',path:bundle}],modulesRoot:dirname(bundle),compatibilityDate:'2026-11-11',compatibilityFlags:['nodejs_compat','enable_request_signal'],cf:false,
 bindings:{CIRCLECI_WEBHOOK_SECRET:secret,WEB_ACCESS_TOKEN:web,CIRCLECI_TOKEN:circle,ZNECT_PROJECT_REGISTRY:registry(slug)},
 durableObjects:{EVENT_STORE:{className:'BuildEventStore',useSQLite:true}},ratelimits:{API_RATE_LIMITER:{namespace_id:'1234567',simple:{limit:1000,period:60}}},
 outboundService:async()=>{external++;throw Error('external network forbidden');}};
 mf=new Miniflare({...convertV4MiniflareOptions(opts),resourcePersistencePath:join(dir,arm)});
}
async function stop(){if(mf){await mf.dispose();mf=undefined;}}
async function json(r){const body=await r.text();for(const s of [secret,web,circle])assert(!body.includes(s));let data;try{data=JSON.parse(body);}catch{data=null;}return {status:r.status,data};}
const post=(raw,sig=sign(raw))=>mf.dispatchFetch('https://fixture.invalid/webhooks/circleci',{method:'POST',headers:{'content-type':'application/json','circleci-event-type':'workflow-completed','circleci-signature':sig,'cf-connecting-ip':'192.0.2.90'},body:raw}).then(json);
const page=(p,after=0,auth=true)=>mf.dispatchFetch('https://fixture.invalid/api/v1/events?project_id='+p+'&after='+after+'&limit=50',{headers:{...(auth?{authorization:'Bearer '+web}:{}),'cf-connecting-ip':'192.0.2.90'}}).then(json);
const scenarios=[
 ['exact',1,alpha,'new','new'],['prefix',2,'github/Example/Alpha','ignored','new'],
 ['case',3,'gh/example/alpha','ignored','new'],['foreign',4,'gh/Example/Foreign','ignored','ignored'],
 ['invalid_dot',5,'gh/Example/..','ignored','ignored'],['control',6,'gh/Example/Al\u0000pha','new','ignored'],
 ['opaque_exact',7,opaque,'new','new'],['opaque_case',8,'circleci/abc/DeF','ignored','ignored'],
 ['reverse_prefix',9,'gh/example/gamma','ignored','new'],['alias_retry',1,'github/example/alpha','ignored','duplicate']
];
function outcome(r){assert.equal(r.status,202);assert.equal(r.data.accepted,true);return r.data.ignored===true?'ignored':r.data.duplicate===true?'duplicate':r.data.duplicate===false?'new':'invalid';}
function history(r,slug,expected){assert.equal(r.status,200);assert.equal(r.data.events.length,expected);assert(r.data.events.every(x=>x.project_slug===slug));assert.deepEqual(r.data.events.map(x=>x.cursor),Array.from({length:expected},(_,i)=>expected-i));assert.equal(r.data.next_cursor,expected);return r.data.events;}
try{
 for(const [arm,bundle] of [['baseline',base],['candidate',candidate]]){
  const strict=arm==='candidate';await launch(bundle,arm,alpha);
  for(const [scenario,n,slug,b,c] of scenarios){const actual=outcome(await post(payload(n,slug)));assert.equal(actual,strict?c:b,scenario);rows.push({arm,scenario,actual});}
  const bad=await post(payload(10,alpha),sign(payload(10,alpha)+' '));assert.equal(bad.status,401);rows.push({arm,scenario:'tampered_signature',status:bad.status});
  const unauth=await page('alpha',0,false);assert.equal(unauth.status,401);rows.push({arm,scenario:'unauthenticated_read',status:unauth.status});
  const old=history(await page('alpha'),alpha,strict?3:2);history(await page('beta'),opaque,1);history(await page('gamma'),gamma,strict?1:0);
  checks.push({arm,scenario:'isolated_history',alpha:old.length,beta:1,gamma:strict?1:0});
  await stop();await launch(bundle,arm,renamed);
  const reopened=await page('alpha');
  if(strict){
   const current=history(reopened,renamed,3);assert.deepEqual(current.map(x=>[x.id,x.cursor]),old.map(x=>[x.id,x.cursor]));
   assert.equal(outcome(await post(payload(1,alpha))),'duplicate');assert.equal(outcome(await post(payload(11,alpha))),'new');
   const delta=await page('alpha',3);assert.equal(delta.status,200);assert.equal(delta.data.events.length,1);assert.equal(delta.data.events[0].project_slug,renamed);assert.equal(delta.data.events[0].cursor,4);assert.equal(delta.data.events[0].id,id(11));
   checks.push({arm,scenario:'historical_alias_and_new_delivery',status:200,old_cursor:3,new_cursor:4,duplicate_denied:true});
  }else{assert.equal(reopened.status,503);checks.push({arm,scenario:'historical_alias_and_new_delivery',status:503});}
  history(await page('beta'),opaque,1);
  await stop();await launch(bundle,arm,'gh/Example/Other');const foreign=await page('alpha');assert.equal(foreign.status,503);assert(!JSON.stringify(foreign).includes(id(1)));
  checks.push({arm,scenario:'different_repository_historical_rows_denied',status:503});
  await stop();
 }
 assert.equal(rows.length,24);assert.equal(checks.length,6);assert.equal(external,0);
 const result={kind:'e8-event-slug-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,checks,external_requests:external,hosted_verified:false,limitations:'Actual local Standard bundled Worker, synthetic HMAC sender, real SQLite. Proposed alias correction only; no hosted CircleCI sender or scheduler, production deployment or independent security certification. Registry identity change to a different repository fails closed, not a migration.'};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{await stop();rmSync(dir,{recursive:true,force:true});}
