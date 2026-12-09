// Exact approved native 2.0 owner-only policy update. No runtime rebuild,
// unrelated Worker changes, secret export, provider dispatch or inbox write.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {inspect,liveInputs} from './native-owner-relay-activation-check.mjs';
import {client,fingerprint,secretNames} from '../deploy/public/legacy-update.mjs';
import {inspectHosted} from '../deploy/public/build.mjs';
import {parseVersionReceipt,archiveDigest} from '../deploy/public/original-policy-upload.mjs';
import {expectedSecretRejection} from '../deploy/public/original-policy-restore.mjs';
const requestId='native-owner-browser-policy-activate-20261209-01';
const requestPath='.github/znect-cloudflare-request.json';
const source='41eaae218266f994867aa947437d132e7a9634ee';
const oldVersion='88390283-1302-45be-a9c6-b5cc6350f6f9';
const oldDeployment='55bcef9a-33ab-4def-bb06-9381482c94f0';
const publicVersion='85085097-6be5-4b83-879b-da18f76e1039';
const publicDeployment='741c6ebd-bb77-4e0f-b3da-b6835e56f5af';
const worker='znect-ci-bridge',origin='https://znect-ci-bridge.znect699.workers.dev',publicOrigin='https://znect-ci-bridge-public-candidate.znect699.workers.dev';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const need=(v,c)=>{if(!v)throw Error(c);};
const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
const digest=v=>createHash('sha256').update(canon(v)).digest('hex');
const code=e=>/^[a-z0-9_]{1,100}$/.test(e?.message??'')?e.message:'operation_failed';
const rowsOld=()=>[{version_id:oldVersion,percentage:100}];
const rowsStage=v=>[...rowsOld(),{version_id:v,percentage:0}];
const rowsNew=v=>[{version_id:v,percentage:100}];
function sameRows(a,b){return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&new Set(a.map(x=>x?.version_id)).size===a.length&&new Set(b.map(x=>x?.version_id)).size===b.length&&a.every(x=>uuid.test(x?.version_id??'')&&Number.isInteger(x.percentage)&&x.percentage>=0&&x.percentage<=100&&b.some(y=>x.version_id===y.version_id&&x.percentage===y.percentage));}
function validateGrant(q){need(q&&Object.keys(q).sort().join(',')==='operation,request_id'&&q.operation==='native_owner_policy_activate'&&q.request_id===requestId,'grant_denied');}
export async function activate({get,post,verify,upload,probe,publicCheck,guard,pause,policy,now=Date.now}){
 const result={activated:false,uploaded_version:null,stage_deployment:null,active_deployment:null,rollback_verified:false,rollback_confirmation_used:false,manual_inspection_required:false,cloud_writes:0,phase:'preflight'};
 let owned=null,ownedRows=null,attemptedDeployment=false,attemptedUpload=false,baseFingerprint=null,baseEtag=null;
 const active=async()=>{const d=(await get('/deployments?per_page=1')).deployments?.[0];need(uuid.test(d?.id??'')&&Array.isArray(d.versions),'allocation_invalid');return d;};
 const requireState=async(id,rows)=>{const a=await active();need(a.id===id&&sameRows(a.versions,rows),'allocation_changed');};
 const latest=async()=>{const id=(await get('/versions?per_page=1')).items?.[0]?.id;need(uuid.test(id??''),'latest_invalid');return id;};
 const routing=async()=>{const [s,h]=await Promise.all([get('/schedules'),get('/subdomain')]);need(s.schedules?.length===1&&s.schedules[0].cron==='* * * * *'&&h.enabled===true&&h.previews_enabled===true,'routing_changed');};
 const verifyOld=async()=>{const v=await get('/versions/'+oldVersion);need(v.id===oldVersion&&v.annotations?.['workers/tag']===source,'old_source_changed');need(fingerprint(v)===baseFingerprint&&v.resources?.script?.etag===baseEtag,'old_metadata_changed');};
 const verifyClone=async(v)=>{need(uuid.test(v)&&v!==oldVersion,'candidate_id');const x=await get('/versions/'+v);need(x.id===v&&x.annotations?.['workers/tag']===source&&x.annotations?.['workers/message']===requestId,'candidate_identity');need(fingerprint(x)===baseFingerprint&&x.resources?.script?.etag===baseEtag,'candidate_code_or_bindings_changed');};
 const deploy=async(rows,confirmRollback=false)=>{attemptedDeployment=true;const r=await post(rows,confirmRollback);if(r.expected_secret_change===true)return r;need(uuid.test(r?.id??''),'deployment_receipt_unknown');result.cloud_writes++;return r;};
 const checkOwned=async()=>{need(owned&&ownedRows,'ownership_unknown');await requireState(owned,ownedRows);await routing();await verifyOld();await verifyClone(result.uploaded_version);need(await latest()===result.uploaded_version,'latest_changed');await requireState(owned,ownedRows);};
 const verifiedProbe=async(override,hash,count,bound,shared,check)=>{for(let i=0;i<3;i++){await pause();await check();try{return await probe(override,hash,count,bound,shared);}catch(e){if(code(e)!=='bridge_http_404'||i===2)throw e;}}};
 try{
  guard();const p=await verify();need(p.eligible===true&&p.exact_workflow_job===true&&p.independent_revision_verified===true&&p.latest_is_active===true&&p.owner_active_verified===true&&p.code_etag_present===true&&Date.parse(p.expires_at)>now()+120000,'activation_prerequisites_failed');
  const hash=digest(policy);
  await requireState(oldDeployment,rowsOld());need(await latest()===oldVersion,'latest_changed');await routing();await publicCheck();
  const base=await get('/versions/'+oldVersion);need(base.id===oldVersion&&base.annotations?.['workers/tag']===source,'old_source_changed');baseFingerprint=fingerprint(base);baseEtag=base.resources?.script?.etag;need(/^[a-f0-9]{64}$/i.test(baseEtag??''),'old_code_identity_unavailable');
  const before=await probe(null,archiveDigest,5,0,0);
  guard();await requireState(oldDeployment,rowsOld());need(await latest()===oldVersion,'latest_changed');await verifyOld();
  result.phase='inactive_upload';attemptedUpload=true;const v=await upload(canon(policy));need(uuid.test(v)&&v!==oldVersion,'candidate_receipt_unknown');result.uploaded_version=v;result.cloud_writes++;
  await requireState(oldDeployment,rowsOld());need(await latest()===v,'candidate_not_latest');await verifyClone(v);await routing();await publicCheck();
  result.inactive_code_and_bindings_verified=true;
  guard();need(Date.parse(p.expires_at)>now()+120000,'request_window_closed');await requireState(oldDeployment,rowsOld());await verifyClone(v);
  result.phase='zero_traffic_preview';let r=await deploy(rowsStage(v));need(r.expected_secret_change!==true,'stage_policy_confirmation_required');owned=r.id;ownedRows=rowsStage(v);result.stage_deployment=owned;
  await checkOwned();const preview=await verifiedProbe(v,hash,6,1,1,checkOwned);need(canon(preview)===canon(before),'preview_scope_changed');await publicCheck();result.preview_verified=true;
  guard();await checkOwned();need(Date.parse(p.expires_at)>now()+120000,'request_window_closed');
  result.phase='promotion';r=await deploy(rowsNew(v));need(r.expected_secret_change!==true,'promotion_policy_confirmation_required');owned=r.id;ownedRows=rowsNew(v);
  await checkOwned();const after=await verifiedProbe(null,hash,6,1,1,checkOwned);need(canon(after)===canon(before),'active_scope_changed');await publicCheck();await checkOwned();
  result.activated=true;result.active_deployment=owned;result.phase='complete';result.policy_routes=6;result.preserved_routes=5;result.bound_routes=1;result.automatic_delivery_verified=false;return result;
 }catch(e){
  result.failure=code(e);
  if(owned){
   try{
    await checkOwned();let r=await deploy(rowsOld());
    if(r.expected_secret_change===true){await checkOwned();r=await deploy(rowsOld(),true);result.rollback_confirmation_used=true;}
    need(r.expected_secret_change!==true,'rollback_confirmation_failed');await requireState(r.id,rowsOld());await verifyOld();await routing();await pause();await probe(null,archiveDigest,5,0,0);await publicCheck();await requireState(r.id,rowsOld());result.rollback_verified=true;result.restored_deployment=r.id;
   }catch(error){result.rollback_failure=code(error);result.manual_inspection_required=true;}
  }else if(attemptedUpload||attemptedDeployment){
   try{await requireState(oldDeployment,rowsOld());result.old_allocation_verified=true;}
   catch{result.manual_inspection_required=true;}
   // Unknown version upload outcome is not permission to retry or delete.
   if(attemptedUpload&&!result.uploaded_version)result.upload_outcome_unknown=true;
  }
  return result;
 }
}
async function selfTest(){
 const newV='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',stage='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',next='cccccccc-cccc-4ccc-8ccc-cccccccccccc',back='dddddddd-dddd-4ddd-8ddd-dddddddddddd',foreign='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
 const bindings=[...secretNames.map(name=>({name,type:'secret_text'})),{name:'EVENT_STORE',type:'durable_object_namespace',class_name:'BuildEventStore',namespace_id:'a'.repeat(32)},{name:'MCP_RATE_LIMITER',type:'ratelimit',namespace_id:'2026111101',simple:{limit:60,period:60}}];
 const resources={bindings,script_runtime:{compatibility_date:'2026-11-11',compatibility_flags:['nodejs_compat'],migration_tag:'v1'},script:{etag:'f'.repeat(64)}};
 const run=async(mode)=>{
  let state={id:oldDeployment,versions:rowsOld()},last=oldVersion,posts=[],uploads=0;
  const get=async p=>p.startsWith('/deployments')?{deployments:[state]}:p==='/versions?per_page=1'?{items:[{id:last}]}:p==='/schedules'?{schedules:[{cron:'* * * * *'}]}:p==='/subdomain'?{enabled:true,previews_enabled:true}:p==='/versions/'+oldVersion?{id:oldVersion,annotations:{'workers/tag':source},resources}:{id:newV,annotations:{'workers/tag':source,'workers/message':requestId},resources:mode==='changed_code'?{...resources,script:{etag:'e'.repeat(64)}}:resources};
  const post=async(rows,force)=>{posts.push({rows,force});if(mode==='ambiguous_stage'&&rows.length===2){state={id:foreign,versions:rows};throw Error('deployment_outcome_unknown');}if(mode==='rollback_ack'&&sameRows(rows,rowsOld())&&!force)return {id:null,expected_secret_change:true};const id=rows.length===2?stage:rows[0].version_id===newV?next:back;state={id,versions:rows};return {id,expected_secret_change:false};};
  const probe=async(v,hash)=>{if(v&&(mode==='preview_failure'||mode==='rollback_ack'))throw Error('fixture_preview_failure');if(v&&mode==='foreign_stage'){state={id:foreign,versions:rowsStage(newV)};throw Error('fixture_foreign');}return {scope:'fixture'};};
  const result=await activate({get,post,verify:async()=>({eligible:mode!=='ineligible',exact_workflow_job:true,independent_revision_verified:true,latest_is_active:true,owner_active_verified:true,code_etag_present:true,expires_at:new Date(Date.now()+3600000).toISOString()}),upload:async()=>{uploads++;last=newV;return newV;},probe,publicCheck:async()=>{},guard:()=>{},pause:async()=>{},policy:{fixture:true}});
  return {result,posts,uploads,state};
 };
 let r=await run('ok');assert.equal(r.result.activated,true);assert.equal(r.posts.length,2);assert.equal(r.state.id,next);
 r=await run('ineligible');assert.equal(r.uploads,0);assert.equal(r.posts.length,0);
 r=await run('changed_code');assert.equal(r.posts.length,0);assert.equal(r.result.old_allocation_verified,true);
 r=await run('preview_failure');assert.equal(r.result.rollback_verified,true);assert.equal(r.state.id,back);
 r=await run('rollback_ack');assert.equal(r.result.rollback_verified,true);assert.equal(r.result.rollback_confirmation_used,true);assert.equal(r.posts.filter(p=>p.force).length,1);
 r=await run('foreign_stage');assert.equal(r.result.manual_inspection_required,true);assert.equal(r.posts.length,1);
 r=await run('ambiguous_stage');assert.equal(r.result.manual_inspection_required,true);assert.equal(r.posts.length,1);
 assert.throws(()=>validateGrant({operation:'inspect',request_id:requestId}));assert.equal(sameRows([rowsOld()[0],rowsOld()[0]],rowsStage(newV)),false);
 console.log('NATIVE_POLICY_ACTIVATION_FIXTURES PASS (8 scenarios + duplicate allocation denial)');
}
function guard(){
 validateGrant(JSON.parse(readFileSync(requestPath,'utf8')));
 const git=args=>execFileSync('git',args,{env:{PATH:process.env.PATH,HOME:process.env.HOME,LANG:'C.UTF-8',GIT_TERMINAL_PROMPT:'0'},encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:30000}).trim();
 const head=git(['rev-parse','HEAD']),age=Date.now()/1000-Number(git(['log','-1','--format=%ct']));
 need(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='Znect-god/znect-all-plugins'&&process.env.GITHUB_REF==='refs/heads/ci-bridge-2.0'&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_RUN_ATTEMPT==='1'&&process.env.GITHUB_SHA===head&&age>=-30&&age<=3600&&git(['diff','--name-only','HEAD^','HEAD'])===requestPath&&git(['status','--porcelain','--untracked-files=no'])===''&&git(['ls-remote','https://github.com/Znect-god/znect-all-plugins.git','refs/heads/ci-bridge-2.0'])===head+'\trefs/heads/ci-bridge-2.0','context_denied');
}
function uploader(credentials){
 const dir=mkdtempSync(join(tmpdir(),'znect-native-policy-')),config=join(dir,'wrangler.toml');
 writeFileSync(config,'name = "znect-ci-bridge"\n',{flag:'wx',mode:0o600});
 const bin=fileURLToPath(new URL('../node_modules/.bin/wrangler',import.meta.url));
 const env={PATH:process.env.PATH,HOME:dir,CI:'true',LANG:'C.UTF-8',WRANGLER_SEND_METRICS:'false',WRANGLER_LOG_PATH:join(dir,'wrangler.log')};
 const run=(args,options={})=>execFileSync(bin,args,{cwd:dir,env,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:60000,maxBuffer:1000000,...options});
 return {upload:raw=>{
  try{need(run(['--version']).trim()==='4.160.0','wrangler_version_mismatch');const h=run(['versions','secret','put','--help']);need(h.includes('--tag')&&h.includes('--message')&&h.includes('--name'),'wrangler_command_missing');}catch{throw Error('wrangler_preflight_failed');}
  guard();try{return parseVersionReceipt(run(['versions','secret','put','ZNECT_RELAY_POLICY','--name',worker,'--config',config,'--tag',source,'--message',requestId],{input:raw,env:{...env,CLOUDFLARE_ACCOUNT_ID:credentials.account,CLOUDFLARE_API_TOKEN:credentials.token},timeout:120000}));}catch{throw Error('version_upload_outcome_unknown');}
 },cleanup:()=>rmSync(dir,{recursive:true,force:true})};
}
async function bounded(r){const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.length;need(n<=262144,'response_limit');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
function poster(credentials){
 const url='https://api.cloudflare.com/client/v4/accounts/'+credentials.account+'/workers/scripts/'+worker+'/deployments';
 return async(rows,force=false)=>{
  need(Array.isArray(rows)&&(sameRows(rows,rowsOld())||rows.length===2&&sameRows(rows,rowsStage(rows[1].version_id))&&uuid.test(rows[1].version_id)&&rows[1].version_id!==oldVersion||rows.length===1&&uuid.test(rows[0].version_id)&&rows[0].version_id!==oldVersion&&rows[0].percentage===100),'deployment_shape_denied');
  need(!force||sameRows(rows,rowsOld()),'confirmation_denied');
  let r;try{r=await fetch(url+(force?'?force=true':''),{method:'POST',headers:{Authorization:'Bearer '+credentials.token,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({strategy:'percentage',versions:rows}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});}catch{throw Error('deployment_outcome_unknown');}
  const d=await bounded(r);
  if(r.ok&&d?.success===true&&uuid.test(d.result?.id??''))return {id:d.result.id,expected_secret_change:false};
  if(!force&&expectedSecretRejection(r.status,d))return {id:null,expected_secret_change:true};
  throw Error('deployment_http_'+r.status);
 };
}
async function main(){
 if(process.argv[2]==='--self-test')return selfTest();
 need(process.argv.length===2,'arguments_denied');guard();
 const inputs=liveInputs(),credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN;
 need(/^[a-f0-9]{64}$/.test(web??'')&&/^[a-f0-9]{64}$/.test(mcp??'')&&web!==mcp,'keys_unavailable');
 const publicCheck=async()=>{const p=await inspectHosted(credentials);need(p.deployment_id===publicDeployment&&p.active_version_id===publicVersion,'public_allocation_changed');const c=client(publicOrigin,web,mcp),h=await c.call('/health');need(h.status==='ok'&&h.configured_source_sha===source,'public_health_changed');const w=c.select(await c.call('/api/v1/projects',web)),m=c.select(await c.rpc('list_projects',{}));need(w.project_id==='znect-build'&&w.connection_id==='circleci-main'&&canon(w)===canon(m),'public_scope_changed');};
 const probe=async(override,hash,count,bound,shared)=>{
  const c=client(origin,web,mcp,override??undefined),identity=(x,mode)=>need(x?.service==='znect-ci-bridge'&&x.product_version==='2.0.0'&&x.active_mode===mode&&x.client_authentication==='verified_for_this_request'&&x.permissions==='read-only','runtime_identity_changed');
  identity(await c.call('/api/v1/bridge',web),'standard');identity(await c.rpc('get_bridge_info',{}),'mcp');
  const s=await c.call('/internal/relay-policy-status',web);need(s.schema_version===1&&s.policy_state==='valid'&&s.relay_enabled===true&&s.route_count===count&&s.registered_route_count===count&&s.bound_route_count===bound&&s.shared_main_route_count===shared,'policy_summary_mismatch');
  const r=await fetch(origin+'/internal/relay-policy-status',{method:'GET',headers:{Authorization:'Bearer '+web,Accept:'application/json','x-znect-expected-policy-sha256':hash,...(override?{'Cloudflare-Workers-Version-Overrides':worker+'="'+override+'"'}:{})},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!r.ok){await r.body?.cancel();throw Error('bridge_http_'+r.status);}
  const d=await bounded(r);need(Object.keys(d).join(',')==='policy_matches'&&d.policy_matches===true,'policy_digest_mismatch');
  const w=c.select(await c.call('/api/v1/projects',web)),m=c.select(await c.rpc('list_projects',{}));need(w.project_id==='znect-build'&&w.connection_id==='circleci-main'&&canon(w)===canon(m),'scope_changed');return w;
 };
 const u=uploader(credentials);
 try{const result=await activate({get:inputs.get,post:poster(credentials),verify:()=>inspect({...inputs,now:Date.now()}),upload:u.upload,probe,publicCheck,guard,pause:()=>new Promise(r=>setTimeout(r,6000)),policy:inputs.policy});console.log('NATIVE_POLICY_ACTIVATION '+JSON.stringify(result));if(!result.activated)process.exitCode=1;}finally{u.cleanup();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('NATIVE_POLICY_ACTIVATION_FAILED '+code(e));process.exitCode=1;});
