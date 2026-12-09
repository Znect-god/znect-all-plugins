// Promotion of the exact tested inactive owner diagnostics candidate only.
// Does not alter policy, secrets, public Worker, registry, inbox or provider jobs.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {cloud,fingerprint,client,secretNames} from '../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs';
import {inspectHosted,verifyChecks,githubReader} from '../../plugins/znect-ci-bridge/deploy/public/build.mjs';
import {derive} from '../../plugins/znect-ci-bridge/scripts/native-owner-policy-preflight.mjs';
const request='native-owner-relay-diagnostics-promote-20261209-03',op='native_relay_diagnostics_promote';
const path='.github/znect-cloudflare-request.json',repo='Znect-god/znect-all-plugins',branch='ci-bridge-2.0';
const old='7f8c7c95-f26b-490a-9597-04d38b5e3806',next='ea905d2b-6bf5-4be6-a9cc-085f66432a27',initial='493e14e1-c186-42fd-ae74-a0c6e0978395';
const oldSource='41eaae218266f994867aa947437d132e7a9634ee',source='cefe6dcfb415f72a2e8897909917331d15a4b9ec';
const publicVersion='85085097-6be5-4b83-879b-da18f76e1039',publicDeployment='741c6ebd-bb77-4e0f-b3da-b6835e56f5af';
const name='znect-ci-bridge',origin='https://znect-ci-bridge.znect699.workers.dev',publicOrigin='https://znect-ci-bridge-public-candidate.znect699.workers.dev';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(v,c)=>{if(!v)throw Error(c);};
const safe=e=>/^[a-z0-9_]{1,100}$/.test(e?.message??'')?e.message:'operation_failed';
const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
const digest=v=>createHash('sha256').update(canon(v)).digest('hex');
const rows=v=>[{version_id:v,percentage:100}],stage=[...rows(old),{version_id:next,percentage:0}];
function equalRows(a,b){return Array.isArray(a)&&a.length===b.length&&new Set(a.map(x=>x.version_id)).size===a.length&&a.every(x=>b.some(y=>x.version_id===y.version_id&&x.percentage===y.percentage));}
function validate(q){need(q&&Object.keys(q).sort().join(',')==='operation,request_id'&&q.operation===op&&q.request_id===request,'grant_denied');}
function guard(){
 validate(JSON.parse(readFileSync(path,'utf8')));
 const git=args=>execFileSync('git',args,{env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:'C.UTF-8',GIT_TERMINAL_PROMPT:'0'},encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:30000}).trim();
 const head=git(['rev-parse','HEAD']),age=Date.now()/1000-Number(git(['log','-1','--format=%ct']));
 need(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==='refs/heads/'+branch&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_RUN_ATTEMPT==='1'&&process.env.GITHUB_SHA===head&&age>=-30&&age<=3600&&git(['diff','--name-only','HEAD^','HEAD'])===path&&git(['status','--porcelain','--untracked-files=no'])===''&&git(['ls-remote','https://github.com/'+repo+'.git','refs/heads/'+branch])===head+'\trefs/heads/'+branch,'context_denied');
 git(['merge-base','--is-ancestor',source,head]);
 need(git(['diff','--name-only',source,head,'--','plugins/znect-ci-bridge/src','plugins/znect-ci-bridge/scripts','plugins/znect-ci-bridge/package.json','plugins/znect-ci-bridge/package-lock.json','plugins/znect-ci-bridge/tsconfig.json'])==='','runtime_source_changed');
}
// The already staged candidate now reports the existing v1 tag in both APIs.
// Require exact matching runtime and storage identity; no tag substitution.
export function candidateBindings(a,b,x,y){
 const rt=v=>v?.resources?.script_runtime;
 const compatible=v=>/^2026-11-11(?:T00:00:00(?:\.000)?Z)?$/.test(v?.compatibility_date||'')&&canon(v.compatibility_flags)===canon(['nodejs_compat']);
 const noMigrations=v=>v.migrations==null||typeof v.migrations==='object'&&Object.keys(v.migrations).length===0;
 need(a.id===old&&b.id===next&&x.id===old&&y.id===next,'metadata_identity');
 need(rt(a)?.migration_tag==='v1'&&x.migration_tag==='v1'&&rt(b)?.migration_tag==='v1'&&y.migration_tag==='v1','migration_tag_unexpected');
 need([rt(a),rt(b),x,y].every(compatible)&&noMigrations(x)&&noMigrations(y),'runtime_or_migration_changed');
 const bindingRows=v=>{
  const z=v.bindings??v.resources?.bindings;
  const list=Array.isArray(z)?z:z&&typeof z==='object'?Object.entries(z).map(([name,value])=>({...value,name})):null;
  need(Array.isArray(list)&&new Set(list.map(b=>b.name)).size===list.length,'binding_shape');
  return list.map(b=>b.type==='secret_text'?{name:b.name,type:b.type}:b).sort((a,b)=>a.name.localeCompare(b.name));
 };
 need(canon(bindingRows(x))===canon(bindingRows(y)),'beta_bindings_changed');
 for(const k of ['limits','placement','cache_options','usage_model','tail_consumers'])need(canon(x[k]??null)===canon(y[k]??null),'runtime_settings_changed');
 for(const v of [x,y]){
  need(!v.assets&&!v.containers?.length,'unexpected_resource');
  if(v.exports){for(const [n,e] of Object.entries(v.exports)){need(e&&(e.state===undefined||e.state==='created'),'lifecycle_change');need(e.type==='durable-object'?n==='BuildEventStore'&&e.storage==='sqlite'&&!e.container:e.type==='worker'&&['default','ZnectNativeReadV2'].includes(n),'export_changed');}}
 }
 const fp=fingerprint(a);
 need(fingerprint(b)===fp,'standard_bindings_changed');return fp;
}
export async function promote({get,checkMetadata,checkOld,probe,publicCheck,observe,verify,guard,pause}){
 const result={activated:false,preview_verified:false,rollback_verified:false,manual_inspection_required:false,cloud_writes:0,phase:'preflight',resumed_existing_stage:true};
 let owned=null,allocation=null,attempted=false,writeUncertain=false;
 const read=async()=>{const d=(await get('/deployments?per_page=1')).deployments?.[0];need(uuid.test(d?.id??'')&&Array.isArray(d.versions),'allocation_invalid');return d;};
 const requireState=async(id,a)=>{const d=await read();need(d.id===id&&equalRows(d.versions,a),'allocation_changed');};
 const own=async()=>{need(owned&&allocation,'ownership_unknown');await requireState(owned,allocation);await checkMetadata();await publicCheck();await requireState(owned,allocation);};
 // Allow only the immediately previous exact allocation to be observed during
 // propagation. An unrelated allocation never authorizes an additional write.
 const move=async(a)=>{
  await requireState(owned,allocation);
  const prior={id:owned,rows:allocation};attempted=true;writeUncertain=true;
  const r=await get('/deployments',{strategy:'percentage',versions:a});
  need(uuid.test(r?.id??'')&&r.id!==prior.id,'deployment_receipt_unknown');
  result.cloud_writes++;owned=r.id;allocation=a;writeUncertain=false;
  for(let i=0;i<5;i++){
   const d=await read();
   if(d.id===owned&&equalRows(d.versions,allocation))return;
   need(d.id===prior.id&&equalRows(d.versions,prior.rows),'allocation_changed');
   if(i<4)await pause();
  }
  throw Error('allocation_not_converged');
 };
 try{
  guard();await verify();await requireState(initial,stage);owned=initial;allocation=stage;
  await checkOld();await own();const before=await probe(null);
  result.phase='preview';result.stage_deployment=owned;
  const start=Date.now();const p=await probe(next);need(canon(p)===canon(before),'preview_scope_changed');await own();
  need(await observe(start,Date.now()),'preview_version_unconfirmed');
  result.preview_verified=true;
  guard();await verify();await own();result.phase='promotion';await move(rows(next));await own();await pause();
  const after=await probe(null);need(canon(after)===canon(before),'active_scope_changed');await publicCheck();await own();
  result.activated=true;result.active_deployment=owned;result.phase='complete';return result;
 }catch(e){
  result.failure=safe(e);
  if(writeUncertain){result.manual_inspection_required=true;}
  else if(owned){
   try{
    // Do not require the failed candidate's metadata to restore the known
    // old allocation. Verify ownership and the old version independently.
    await requireState(owned,allocation);await checkOld();await publicCheck();
    await requireState(owned,allocation);await move(rows(old));await pause();
    await probe(null);await publicCheck();await checkOld();await requireState(owned,allocation);
    result.rollback_verified=true;result.restored_deployment=owned;
   }catch(error){result.rollback_failure=safe(error);result.manual_inspection_required=true;}
  }else if(attempted){result.manual_inspection_required=true;}
  return result;
 }
}
export function eventMatch(d,from,to){
 const r=d?.events?.events;need(Array.isArray(r)&&r.length<=50,'telemetry_shape');
 const paths=new Set();
 for(const e of r){const w=e?.['$workers'];if(!Number.isSafeInteger(e?.timestamp)||e.timestamp<from||e.timestamp>to||w?.scriptName!==name||w.scriptVersion?.id!==next||w.eventType!=='fetch'||w.preview||w.truncated===true)continue;
  const req=w.event?.request;let p=req?.path;try{if(typeof p!=='string'){const u=new URL(req?.url??'');if(u.origin!==origin)continue;p=u.pathname;}}catch{continue;}
  if(['/api/v1/bridge','/mcp','/internal/relay-policy-status'].includes(p)&&(w.event?.response?.status??e?.['$metadata']?.statusCode)===200)paths.add(p);
 }
 return paths.size===3;
}
async function selfTest(){
 const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',c='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 const run=async(mode)=>{let state={id:initial,versions:stage},writes=0,stale=null;
 const r=await promote({get:async(p,body)=>{if(!body){if(stale){const s=stale;stale=null;return {deployments:[s]};}return {deployments:[state]};}writes++;if(mode==='unknown_write')throw Error('fixture_unknown_write');if(mode==='stale_read')stale=state;state={id:[a,b,c][writes-1],versions:body.versions};return {id:state.id};},checkMetadata:async()=>{if(mode==='candidate_metadata_failure')throw Error('candidate_invalid');},checkOld:async()=>{},probe:async()=>({scope:'fixture'}),publicCheck:async()=>{},observe:async()=>mode!=='no_attribution',verify:async()=>{},guard:()=>{},pause:async()=>{}});
 return {r,writes,state};};
 let r=await run('ok');assert.equal(r.r.activated,true);assert.equal(r.writes,1);
 r=await run('stale_read');assert.equal(r.r.activated,true);assert.equal(r.writes,1);
 r=await run('unknown_write');assert.equal(r.r.manual_inspection_required,true);assert.equal(r.writes,1);
 r=await run('candidate_metadata_failure');assert.equal(r.r.activated,false);assert.equal(r.r.rollback_verified,true);assert.equal(r.state.versions[0].version_id,old);
 r=await run('no_attribution');assert.equal(r.r.activated,false);assert.equal(r.r.rollback_verified,true);assert.equal(r.state.versions[0].version_id,old);
 assert.equal(equalRows([rows(old)[0],rows(old)[0]],stage),false);
 assert.throws(()=>validate({operation:'inspect',request_id:request}));
 const t=1000,ev=p=>({timestamp:t,'$workers':{scriptName:name,scriptVersion:{id:next},eventType:'fetch',event:{request:{path:p},response:{status:200}}}});
 const entries=['/api/v1/bridge','/mcp','/internal/relay-policy-status'].map(ev);
 assert.equal(eventMatch({events:{events:entries}},t,t),true);assert.equal(eventMatch({events:{events:entries.slice(0,2)}},t,t),false);
 const binding=[...secretNames.map(name=>({name,type:'secret_text'})),{name:'EVENT_STORE',type:'durable_object_namespace',class_name:'BuildEventStore',namespace_id:'a'.repeat(32)},{name:'MCP_RATE_LIMITER',type:'ratelimit',namespace_id:'2026111101',simple:{limit:60,period:60}}];
 const rt={compatibility_date:'2026-11-11',compatibility_flags:['nodejs_compat']};
 const oa={id:old,resources:{bindings:binding,script_runtime:{...rt,migration_tag:'v1'}}},nb={id:next,resources:{bindings:binding,script_runtime:{...rt,migration_tag:'v1'}}},ox={id:old,...rt,migration_tag:'v1',bindings:binding},ny={id:next,...rt,migration_tag:'v1',bindings:binding};
 assert.equal(candidateBindings(oa,nb,ox,ny),fingerprint(oa));
 assert.throws(()=>candidateBindings(oa,nb,ox,{...ny,migration_tag:'v2'}));assert.throws(()=>candidateBindings(oa,nb,ox,{...ny,migration_tag:null}));
 assert.throws(()=>candidateBindings(oa,nb,ox,{...ny,migrations:{new_classes:['Other']}}));
 assert.throws(()=>candidateBindings(oa,nb,ox,{...ny,bindings:binding.map(b=>b.name==='EVENT_STORE'?{...b,namespace_id:'b'.repeat(32)}:b)}));
 assert.throws(()=>candidateBindings(oa,{...nb,resources:{...nb.resources,script_runtime:{...rt,compatibility_flags:[]}}},ox,ny));
 console.log('NATIVE_DIAGNOSTICS_PROMOTION_FIXTURES PASS (existing stage, propagation, independent rollback, 6 metadata checks)');
}
async function bounded(r,max=1000000){const chunks=[];let n=0;for await(const x of r.body){n+=x.length;need(n<=max,'response_limit');chunks.push(x);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
async function main(){
 if(process.argv[2]==='--self-test')return selfTest();need(process.argv.length===2,'arguments_denied');guard();
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},get=cloud(credentials);
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web??'')&&/^[a-f0-9]{64}$/.test(mcp??'')&&web!==mcp,'keys_unavailable');
 const hash=digest(derive(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE));
 let baseFingerprint=null,baseEtag=null;
 const checkOld=async()=>{const a=await get('/versions/'+old);need(a.id===old&&a.annotations?.['workers/tag']===oldSource,'old_source_changed');const fp=fingerprint(a),etag=a.resources?.script?.etag;need(/^[a-f0-9]{64}$/i.test(etag??''),'old_code_identity');if(baseFingerprint===null){baseFingerprint=fp;baseEtag=etag;}need(fp===baseFingerprint&&etag===baseEtag,'baseline_drift');};
 const beta=async id=>{need([old,next].includes(id),'version_denied');const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+credentials.account+'/workers/workers/'+name+'/versions/'+id,{method:'GET',headers:{Authorization:'Bearer '+credentials.token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok){await r.body?.cancel();throw Error('beta_http_'+r.status);}const v=await bounded(r);need(v.success===true&&v.result?.id===id,'beta_identity');return v.result;};
 const checkMetadata=async()=>{
  const [a,b,l,s,h,x,y]=await Promise.all([get('/versions/'+old),get('/versions/'+next),get('/versions?per_page=1'),get('/schedules'),get('/subdomain'),beta(old),beta(next)]);
  need(a.id===old&&a.annotations?.['workers/tag']===oldSource&&b.id===next&&b.annotations?.['workers/tag']===source&&b.annotations?.['workers/message']==='native-owner-relay-diagnostics-upload-20261209-01'&&l.items?.[0]?.id===next,'version_identity');
  const fp=candidateBindings(a,b,x,y),etag=a.resources?.script?.etag;
  need(/^[a-f0-9]{64}$/i.test(etag??'')&&/^[a-f0-9]{64}$/i.test(b.resources?.script?.etag??'')&&etag!==b.resources.script.etag,'code_or_binding_identity');
  if(baseFingerprint===null){baseFingerprint=fp;baseEtag=etag;}need(fp===baseFingerprint&&etag===baseEtag,'baseline_drift');
  need(s.schedules?.length===1&&s.schedules[0].cron==='* * * * *'&&h.enabled===true&&h.previews_enabled===true,'routing_drift');
 };
 const probe=async(override)=>{
  const c=client(origin,web,mcp,override??undefined);
  const identity=(x,mode)=>need(x?.service==='znect-ci-bridge'&&x.product_version==='2.0.0'&&x.active_mode===mode&&x.client_authentication==='verified_for_this_request'&&x.permissions==='read-only','runtime_identity_changed');
  identity(await c.call('/api/v1/bridge',web),'standard');identity(await c.rpc('get_bridge_info',{}),'mcp');
  const s=await c.call('/internal/relay-policy-status',web);need(s.schema_version===1&&s.policy_state==='valid'&&s.relay_enabled===true&&s.route_count===6&&s.registered_route_count===6&&s.bound_route_count===1&&s.shared_main_route_count===1,'policy_summary_mismatch');
  const r=await fetch(origin+'/internal/relay-policy-status',{method:'GET',headers:{Authorization:'Bearer '+web,Accept:'application/json','x-znect-expected-policy-sha256':hash,...(override?{'Cloudflare-Workers-Version-Overrides':name+'="'+override+'"'}:{})},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!r.ok){await r.body?.cancel();throw Error('policy_http_'+r.status);}
  const v=await bounded(r);need(Object.keys(v).join(',')==='policy_matches'&&v.policy_matches===true,'policy_digest_mismatch');
  const w=c.select(await c.call('/api/v1/projects',web)),m=c.select(await c.rpc('list_projects',{}));need(w.project_id==='znect-build'&&w.connection_id==='circleci-main'&&canon(w)===canon(m),'scope_changed');return w;
 };
 const publicCheck=async()=>{const p=await inspectHosted(credentials);need(p.deployment_id===publicDeployment&&p.active_version_id===publicVersion,'public_allocation_changed');const c=client(publicOrigin,web,mcp),h=await c.call('/health');need(h.status==='ok'&&h.configured_source_sha===oldSource,'public_health_changed');const w=c.select(await c.call('/api/v1/projects',web)),m=c.select(await c.rpc('list_projects',{}));need(w.project_id==='znect-build'&&w.connection_id==='circleci-main'&&canon(w)===canon(m),'public_scope_changed');};
 const pause=()=>new Promise(r=>setTimeout(r,7000));
 const observe=async(from,to)=>{
  const filter=(key,value)=>({key,value,type:'string',operation:'eq'});
  const body={queryId:'native-owner-diagnostics-preview',timeframe:{from,to:to+1000},dry:true,limit:50,view:'events',parameters:{filters:[filter('$workers.scriptName',name),filter('$workers.scriptVersion.id',next),filter('$workers.eventType','fetch')],filterCombination:'and'}};
  for(let i=0;i<4;i++){await pause();const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+credentials.account+'/workers/observability/telemetry/query',{method:'POST',headers:{Authorization:'Bearer '+credentials.token,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok){await r.body?.cancel();throw Error('telemetry_http_'+r.status);}const v=await bounded(r);need(v.success===true,'telemetry_rejected');if(eventMatch(v.result,from,to+1000))return true;}return false;
 };
 const verify=async()=>need(await verifyChecks(source,githubReader(process.env.ZNECT_GITHUB_CI_READ_TOKEN||''))===48294494937,'engineering_run_changed');
 const result=await promote({get,checkMetadata,checkOld,probe,publicCheck,observe,verify,guard,pause});
 console.log('NATIVE_DIAGNOSTICS_PROMOTION '+JSON.stringify(result));if(!result.activated)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('NATIVE_DIAGNOSTICS_PROMOTION_FAILED '+safe(e));process.exitCode=1;});
