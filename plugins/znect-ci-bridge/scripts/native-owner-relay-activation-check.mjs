// Read-only activation prerequisite for one already executed browser probe.
// No raw policy, raw provider records, credentials, or identifiers are printed.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {derive} from './native-owner-policy-preflight.mjs';
import {prepareRelayRequest} from './configured-relay.mjs';
import {cloud,deployment,fingerprint} from '../deploy/public/legacy-update.mjs';
const requestId='native-browser-relay-activation-check-20261209-02';
const path='.github/znect-cloudflare-request.json';
const expected={deployment:'55bcef9a-33ab-4def-bb06-9381482c94f0',version:'88390283-1302-45be-a9c6-b5cc6350f6f9'};
const source='41eaae218266f994867aa947437d132e7a9634ee';
const sha='12367e251c03fedf19dfc64c7e14241cdc587425';
const job='b0e1d811-9b3e-49b9-b919-06a27c57e510',workflow='64e8a11e-f128-408b-8f11-ac6fd15133dc';
const scope={project_id:'znect-build',connection_id:'circleci-main'};
const repo='Znect-god/znect-build',subject='Znect Build approved request browser-host-20261209-02';
const origin='https://znect-ci-bridge.znect699.workers.dev';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const need=(v,c)=>{if(!v)throw Error(c);};
export function chooseRun(rows,pipelineId){
 need(rows?.project?.id===scope.project_id&&rows.project.provider==='circleci'&&rows.response_truncated!==true&&Array.isArray(rows.runs)&&rows.runs.length<=30,'catalog_invalid');
 need(pipelineId===undefined||uuid.test(pipelineId),'pipeline_identity_invalid');
 const matches=rows.runs.filter(r=>pipelineId!==undefined?r.id===pipelineId:r.branch==='main'&&(r.commitSha===sha||(!r.commitSha&&r.commitMessage===subject)));
 need(matches.length<=1,'catalog_ambiguous');return matches[0]??null;
}
export function readyRun(run,now){
 need(uuid.test(run.id)&&run.projectId===scope.project_id&&run.branch==='main'&&run.providerPhase==='ended'&&['failed','failure'].includes(run.status),'terminal_mismatch');
 const created=Date.parse(run.createdAt);
 need(Number.isFinite(created)&&created<=now,'time_invalid');
 return created+86400000>now+120000;
}
export async function inspect({get,read,provider,readWorkflow,policy,now}){
 const a=deployment(await get('/deployments?per_page=1'));
 need(a.deployment===expected.deployment&&a.version===expected.version,'owner_allocation_changed');
 const [v,l,s,h]=await Promise.all([get('/versions/'+expected.version),get('/versions?per_page=1'),get('/schedules'),get('/subdomain')]);
 need(v.id===expected.version&&v.annotations?.['workers/tag']===source,'owner_source_changed');
 fingerprint(v);
 need(s.schedules?.length===1&&s.schedules[0].cron==='* * * * *'&&h.enabled===true&&h.previews_enabled===true,'routing_changed');
 need(JSON.stringify(deployment(await get('/deployments?per_page=1')))===JSON.stringify(a),'owner_allocation_changed');
 const out={owner_active_verified:true,latest_is_active:l.items?.[0]?.id===expected.version,code_etag_present:/^[a-f0-9]{64}$/i.test(v.resources?.script?.etag??''),policy_candidate_valid:true,eligible:false,cloud_writes:0};
 const info=await read('/api/v1/bridge');need(info?.service==='znect-ci-bridge'&&info.product_version==='2.0.0'&&info.active_mode==='standard'&&info.client_authentication==='verified_for_this_request','wrong_runtime');
 const cmp=await read('/internal/relay-policy-status',undefined,'cb97cd5c26b73efd450197908699ad06051c00bd36da3374cd17b3df432f5019');
 need(cmp?.policy_matches===true,'policy_baseline_changed');
 const d=await read('/api/v1/jobs/'+job,scope);
 need(d?.job_id===job&&d.project_id===scope.project_id&&d.connection_id===scope.connection_id&&d.read_only===true&&d.response_truncated!==true&&d.job?.id===job&&d.job.projectId===scope.project_id&&d.job.workflowId===workflow,'job_scope_mismatch');
 const wf=await readWorkflow();
 need(wf?.id===workflow&&uuid.test(wf.pipeline_id),'provider_workflow_mismatch');
 const rows=await read('/api/v1/runs',{...scope,limit:30});const run=chooseRun(rows,wf.pipeline_id);
 if(!run)return {...out,workflow_pipeline_verified:true,reason:'exact_pipeline_absent_from_catalog',catalog_count:rows.runs.length};
 if(!readyRun(run,now))return {...out,reason:'insufficient_remaining_window'};
 const detail=await read('/api/v1/runs/'+run.id,scope);
 need(detail?.run?.id===run.id&&detail.run.projectId===scope.project_id&&detail.response_truncated!==true&&Array.isArray(detail.workflows),'run_detail_mismatch');
 const w=detail.workflows.filter(x=>x.workflow?.id===workflow);
 need(w.length===1&&w[0].jobs?.filter(x=>x.id===job).length===1,'job_workflow_mismatch');
 const c=await read('/api/v1/event-correlations',{...scope,event_limit:1,run_limit:1});
 const slug=c?.connection?.project_slug;
 need(typeof slug==='string'&&/^(?:gh|github|circleci)\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug),'provider_scope_missing');
 const p=await provider(run.id,false);
 const named=/^(?:gh|github)\//i.test(slug);
 const values=!named||!p.vcs?.revision||!p.vcs?.branch?await provider(run.id,true):undefined;
 const expires_at=new Date(Date.parse(run.createdAt)+86400000).toISOString();
 const intent={request_id:'browser-host-relay-20261209-01',route_id:'central-main',target:'browser-host-probe',recipe_sha:sha,source_sha:sha,recipe_branch:'main',product_id:'znect-build',source_repository:repo,source_ref:'main',run_id:run.id,expires_at};
 const receipt={project:rows.project,connection:{id:scope.connection_id},project_slug:slug,run,pipeline:p,...(values?{values}:{})};
 await prepareRelayRequest(JSON.stringify(policy),JSON.stringify(intent),JSON.stringify(receipt),now);
 return {...out,eligible:true,exact_workflow_job:true,independent_revision_verified:true,expires_at,request_prepared_only:true};
}
function selfTest(){
 const now=Date.now(),run={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',projectId:scope.project_id,branch:'main',commitSha:sha,providerPhase:'ended',status:'failed',createdAt:new Date(now-1000).toISOString()};
 const rows={project:{id:scope.project_id,provider:'circleci'},runs:[run]};
 assert.equal(chooseRun(rows),run);assert.equal(chooseRun({...rows,runs:[{...run,commitSha:sha.slice(0,7)}]},run.id).id,run.id);assert.equal(chooseRun(rows,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),null);assert.throws(()=>chooseRun(rows,'bad'));assert.equal(chooseRun({...rows,runs:[{...run,commitSha:'a'.repeat(40)}]}),null);assert.throws(()=>chooseRun({...rows,runs:[run,run]}));assert.throws(()=>chooseRun({...rows,response_truncated:true}));assert.equal(readyRun(run,now),true);assert.equal(readyRun({...run,createdAt:new Date(now-86400000).toISOString()},now),false);assert.throws(()=>readyRun({...run,status:'running'},now));console.log('NATIVE_ACTIVATION_CHECK_FIXTURES PASS (10 checks)');
}
async function json(url,headers){
 const r=await fetch(url,{method:'GET',headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000)});need(r.ok,'http_'+r.status);
 const chunks=[];let n=0;for await(const chunk of r.body){n+=chunk.length;need(n<=262144,'response_limit');chunks.push(chunk);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function liveInputs(){
 const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,token=process.env.CIRCLECI_ACCEPTANCE_TOKEN;need(/^[a-f0-9]{64}$/.test(web??'')&&typeof token==='string'&&token.length>0&&web!==token,'credentials_unavailable');
 const policy=derive(process.env.ZNECT_CIBRIDGE_POLICY_CANDIDATE);
 const c=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
 const get=p=>c(p);
 const read=(p,q,h)=>{need(['/api/v1/bridge','/internal/relay-policy-status','/api/v1/runs','/api/v1/event-correlations','/api/v1/jobs/'+job].includes(p)||/^\/api\/v1\/runs\/[a-f0-9-]{36}$/.test(p),'path_denied');const u=new URL(p,origin);if(q)u.search=new URLSearchParams(q);return json(u,{Authorization:'Bearer '+web,Accept:'application/json',...(h?{'x-znect-expected-policy-sha256':h}:{})});};
 const provider=(id,values)=>{need(uuid.test(id),'pipeline_denied');return json('https://circleci.com/api/v2/pipeline/'+id+(values?'/values':''),{'Circle-Token':token,Accept:'application/json'});};
 const readWorkflow=()=>json('https://circleci.com/api/v2/workflow/'+workflow,{'Circle-Token':token,Accept:'application/json'});
 return {get,read,provider,readWorkflow,policy,now:Date.now()};
}
async function main(){
 if(process.argv[2]==='--self-test')return selfTest();need(process.argv.length===2,'arguments_denied');
 const q=JSON.parse(readFileSync(path,'utf8'));need(q&&Object.keys(q).sort().join(',')==='operation,request_id'&&q.operation==='inspect'&&q.request_id===requestId,'request_denied');
 const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000}).trim();
 const head=git(['rev-parse','HEAD']),age=Date.now()/1000-Number(git(['log','-1','--format=%ct']));
 need(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='Znect-god/znect-all-plugins'&&process.env.GITHUB_REF==='refs/heads/ci-bridge-2.0'&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_RUN_ATTEMPT==='1'&&process.env.GITHUB_SHA===head&&age>=-30&&age<=3600&&git(['diff','--name-only','HEAD^','HEAD'])===path,'context_denied');
 const inputs=liveInputs();
 console.log('NATIVE_ACTIVATION_CHECK '+JSON.stringify(await inspect(inputs)));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('NATIVE_ACTIVATION_CHECK_FAILED '+(/^[a-z0-9_]{1,80}$/.test(e?.message??'')?e.message:'verification_failed'));process.exitCode=1;});
