// Fresh, exact authorized non-secret inbox handoff to the operator.
// Only a prepared request for the already verified Build job is sealed.
// Never export credentials, provider records, raw logs or policy values.
import assert from 'node:assert/strict';
import {createPublicKey,createHash,randomBytes,createCipheriv,createDecipheriv,publicEncrypt,privateDecrypt,generateKeyPairSync,constants} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chooseRun,readyRun,liveInputs} from '../../plugins/znect-ci-bridge/scripts/native-owner-relay-activation-check.mjs';
import {parseRelayRequest,prepareRelayRequest} from '../../plugins/znect-ci-bridge/scripts/configured-relay.mjs';
import {deployment,fingerprint} from '../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs';
const requestId='native-browser-inbox-handoff-20261209-01',path='.github/znect-cloudflare-request.json';
const sha='12367e251c03fedf19dfc64c7e14241cdc587425',job='b0e1d811-9b3e-49b9-b919-06a27c57e510',workflow='64e8a11e-f128-408b-8f11-ac6fd15133dc';
const repo='Znect-god/znect-build',scope={project_id:'znect-build',connection_id:'circleci-main'};
const version='ea905d2b-6bf5-4be6-a9cc-085f66432a27',active='bbf28e1f-5ebd-4109-8ac6-230f69e5feca',source='cefe6dcfb415f72a2e8897909917331d15a4b9ec';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const recipientFingerprint='2b57fa12511463c659163d44e8ebec182eca38cd8c04b34267aad094708382aa';
const recipientPem='-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAoJt3VIk1mWHmHVYWZ44V\nAtVkeZKNOhh5e9gSzlzGwFim18wjVSlG79uggvmY54E4M0fAk72kR/WsUWtG2bFv\nLTxcjvFwdD+fNMYFJWhvYGOtah2tGFMfQ3PGp9QBVjrWO0RZIaVds3F1hxAw5RNq\nzZJEUEOsQel0eqdNwTdfsXKCmshmMpM1ORLNnfcpFP1cHmesut7rH4fpha7acmtR\nYtZM0/OWj7ydbJBdu8LwKQ3jFQDxKVKwj5vkG5VXUVqrUdmTrQF6qIwWUoHGoFZX\nKeYrq+ZtqKgPHUPvAxtZEJxHl+fyjs+Ap6/d9qxART7JZsDI5VxnQkA+4t2+Ok3z\nAWn+gGZVa9NdlwQnTRQB202gysOgGUyG0b60roiyCiUvlzTOkkR3CtcxFHENXGmK\n0yzusQt2gHxHb2nh0EOo+lMoezBbkD4+uNNUIZQi1NbBEhdiT19UQ1cdmGaA/STh\n43Q1SNr4W/RNBWooAIbfv+nV6bQVtc3cnTP5Nn/H5wGZAgMBAAE=\n-----END PUBLIC KEY-----';
const need=(v,c)=>{if(!v)throw Error(c);};
const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
const hash=v=>createHash('sha256').update(v).digest('hex');
const fixed={version:1,request_id:'browser-host-relay-20261209-01',route_id:'central-main',target:'browser-host-probe',recipe_sha:sha,recipe_branch:'main',source_sha:sha,product_id:'znect-build',source_repository:repo,source_ref:'main',not_before:'2026-12-09T10:24:05.279Z',expires_at:'2026-12-10T10:24:05.279Z'};
function checkRequest(q){need(q&&Object.keys(q).length===Object.keys(fixed).length+1&&Object.entries(fixed).every(([k,v])=>q[k]===v)&&uuid.test(q.run_id??''),'request_identity');}
function seal(q,key,expected){
 checkRequest(q);need(key.asymmetricKeyType==='rsa'&&key.asymmetricKeyDetails?.modulusLength===3072&&hash(key.export({type:'spki',format:'der'}))===expected,'recipient_identity');
 const aad=Buffer.from('znect-native-browser-inbox-v1:'+expected,'utf8'),secret=randomBytes(32),nonce=randomBytes(12);
 try{
  const c=createCipheriv('aes-256-gcm',secret,nonce);c.setAAD(aad);
  const ciphertext=Buffer.concat([c.update(JSON.stringify(q),'utf8'),c.final()]);
  const wrapped=publicEncrypt({key,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},secret);
  return {schema_version:1,recipient_sha256:expected,wrapped_key:wrapped.toString('base64'),nonce:nonce.toString('base64'),tag:c.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')};
 }finally{secret.fill(0);}
}
async function prepare({get,read,provider,readWorkflow,policy,now}){
 const verify=async()=>{const d=deployment(await get('/deployments?per_page=1'));need(d.deployment===active&&d.version===version,'allocation_changed');const v=await get('/versions/'+version);need(v.id===version&&v.annotations?.['workers/tag']===source,'source_changed');fingerprint(v);};
 await verify();
 const info=await read('/api/v1/bridge');need(info?.service==='znect-ci-bridge'&&info.product_version==='2.0.0'&&info.active_mode==='standard'&&info.client_authentication==='verified_for_this_request'&&info.permissions==='read-only','runtime_identity');
 const compare=await read('/internal/relay-policy-status',undefined,hash(canon(policy)));need(compare?.policy_matches===true,'policy_changed');
 const d=await read('/api/v1/jobs/'+job,scope);need(d?.job_id===job&&d.project_id===scope.project_id&&d.connection_id===scope.connection_id&&d.read_only===true&&d.response_truncated!==true&&d.job?.id===job&&d.job.projectId===scope.project_id&&d.job.workflowId===workflow,'job_identity');
 const wf=await readWorkflow();need(wf?.id===workflow&&uuid.test(wf.pipeline_id),'workflow_identity');
 const rows=await read('/api/v1/runs',{...scope,limit:30}),run=chooseRun(rows,wf.pipeline_id);
 need(run&&readyRun(run,now),'run_unavailable');
 const detail=await read('/api/v1/runs/'+run.id,scope);need(detail?.run?.id===run.id&&detail.run.projectId===scope.project_id&&detail.response_truncated!==true&&Array.isArray(detail.workflows),'run_detail');
 const w=detail.workflows.filter(x=>x.workflow?.id===workflow);need(w.length===1&&w[0].jobs?.filter(x=>x.id===job).length===1,'job_workflow');
 const c=await read('/api/v1/event-correlations',{...scope,event_limit:1,run_limit:1}),slug=c?.connection?.project_slug;
 need(typeof slug==='string'&&/^(?:gh|github|circleci)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug),'provider_scope');
 const pipeline=await provider(run.id,false),named=/^(?:gh|github)\//i.test(slug);
 const values=!named||!pipeline.vcs?.revision||!pipeline.vcs?.branch?await provider(run.id,true):undefined;
 const {version:_v,not_before:_n,...intent}=fixed;
 const q=await prepareRelayRequest(JSON.stringify(policy),JSON.stringify({...intent,run_id:run.id}),JSON.stringify({project:rows.project,connection:{id:scope.connection_id},project_slug:slug,run,pipeline,...(values?{values}:{})}),now);
 checkRequest(q);need(parseRelayRequest(JSON.stringify(q),policy,Date.now())?.request.run_id===run.id,'prepared_request_expired');await verify();return q;
}
function selfTest(){
 const q={...fixed,run_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'},pair=generateKeyPairSync('rsa',{modulusLength:3072}),fp=hash(pair.publicKey.export({type:'spki',format:'der'})),out=seal(q,pair.publicKey,fp);
 const key=privateDecrypt({key:pair.privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(out.wrapped_key,'base64'));
 try{const d=createDecipheriv('aes-256-gcm',key,Buffer.from(out.nonce,'base64'));d.setAAD(Buffer.from('znect-native-browser-inbox-v1:'+fp));d.setAuthTag(Buffer.from(out.tag,'base64'));assert.deepEqual(JSON.parse(Buffer.concat([d.update(Buffer.from(out.ciphertext,'base64')),d.final()])),q);}finally{key.fill(0);}
 assert.throws(()=>seal(fixed,pair.publicKey,fp));assert.throws(()=>seal({...q,recipe_sha:'a'.repeat(40)},pair.publicKey,fp));assert.throws(()=>seal({...q,extra:'forbidden'},pair.publicKey,fp));assert.throws(()=>seal(q,pair.publicKey,'0'.repeat(64)));assert.ok(!JSON.stringify(out).includes(q.run_id));assert.equal(hash(createPublicKey(recipientPem).export({type:'spki',format:'der'})),recipientFingerprint);console.log('NATIVE_BROWSER_INBOX_HANDOFF_FIXTURES PASS (7 checks)');
}
async function main(){
 if(process.argv[2]==='--self-test')return selfTest();need(process.argv.length===2,'arguments_denied');
 const q=JSON.parse(readFileSync(path,'utf8'));need(q&&Object.keys(q).sort().join(',')==='operation,request_id'&&q.operation==='inspect'&&q.request_id===requestId,'grant_denied');
 const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000}).trim();
 const head=git(['rev-parse','HEAD']),age=Date.now()/1000-Number(git(['log','-1','--format=%ct']));
 need(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='Znect-god/znect-all-plugins'&&process.env.GITHUB_REF==='refs/heads/ci-bridge-2.0'&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_RUN_ATTEMPT==='1'&&process.env.GITHUB_SHA===head&&age>=-30&&age<=3600&&git(['diff','--name-only','HEAD^','HEAD'])===path,'context_denied');
 need(typeof process.env.RUNNER_TEMP==='string'&&process.env.RUNNER_TEMP.startsWith('/'),'runner_temp');
 const prepared=await prepare(liveInputs()),envelope=seal(prepared,createPublicKey(recipientPem),recipientFingerprint);
 writeFileSync(join(process.env.RUNNER_TEMP,'znect-browser-inbox-sealed.json'),JSON.stringify(envelope),{flag:'wx',mode:0o600});console.log('NATIVE_BROWSER_INBOX_HANDOFF PASS exact_job=true exact_revision=true prepared=true encrypted=true cloud_writes=0');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('NATIVE_BROWSER_INBOX_HANDOFF_FAILED '+(/^[a-z0-9_]{1,80}$/.test(e?.message??'')?e.message:'handoff_failed'));process.exitCode=1;});
