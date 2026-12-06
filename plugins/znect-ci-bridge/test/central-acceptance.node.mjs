import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {acceptancePlan,executePlan} from '../scripts/central-acceptance.mjs';
const work='/run/znect-cibridge/test';
test('fixed plan covers independent editions and offline Worker fixtures',()=>{
  const plan=acceptancePlan(work);
  assert.equal(plan.length,21);assert.equal(new Set(plan.map(s=>s.id)).size,21);
  assert.deepEqual(plan.filter(s=>s.id.endsWith('_install')).map(s=>s.args),Array(3).fill(['ci','--offline','--no-audit','--no-fund']));
  for(const s of plan){assert.ok(s.cwd.startsWith(work+'/'));assert.ok(['node','npm'].includes(s.command));if(s.args.includes('deploy')){assert.ok(s.args.includes('--dry-run'));assert.ok(s.args.includes('--no'));}}
  for(const id of ['combined_scheduled_fixture','public_session_fixture','public_persistence_fixture','direct_log_node','direct_artifact_node','direct_log_worker','direct_cli_https','standard_scheduled_fixture','mcp_check'])assert.ok(plan.some(s=>s.id===id));
});
test('reject ambiguous work directories',()=>{for(const p of ['/',null,'relative','/tmp/../other'])assert.throws(()=>acceptancePlan(p),/invalid_work_root/);});
test('all successful stages do not assert hosted, security audit or browser acceptance',()=>{
  const report=executePlan(work,()=>({status:0,signal:null}));assert.equal(report.status,'passed');assert.equal(report.stages.length,21);assert.ok(report.stages.every(s=>s.status==='passed'));
  assert.equal(report.dependency_audit,'not_run');assert.equal(report.live_scheduled_delivery,'not_run');assert.equal(report.browser_acceptance,'not_run');assert.equal(report.deployment_performed,false);
});
test('first failing stage stops and cannot leak process output',()=>{
  let n=0;const report=executePlan(work,()=>({status:++n===4?7:0,stdout:'private',stderr:'private'}));
  assert.equal(n,4);assert.equal(report.status,'failed');assert.equal(report.stages[3].exit_code,7);assert.ok(report.stages.slice(4).every(s=>s.status==='not_run'));assert.ok(!JSON.stringify(report).includes('private'));
});
test('timeouts, signals and thrown errors fail closed',()=>{
  for(const run of [()=>({status:null,error:Error('secret')}),()=>({status:0,signal:'SIGKILL'}),()=>{throw Error('secret');}]){
    const report=executePlan(work,run);assert.equal(report.status,'failed');assert.equal(report.stages[0].exit_code,null);assert.ok(!JSON.stringify(report).includes('secret'));
  }
});
test('CLI rejects execution outside approved mount environment and unknown flags',()=>{
  const path=fileURLToPath(new URL('../scripts/central-acceptance.mjs',import.meta.url));
  for(const args of [['--run'],['--deploy'],[]]){const r=spawnSync(process.execPath,[path,...args],{env:{PATH:process.env.PATH},encoding:'utf8'});assert.equal(r.status,1);assert.equal(JSON.parse(r.stdout).status,'failed');}
  const plan=spawnSync(process.execPath,[path,'--plan'],{encoding:'utf8'});assert.equal(plan.status,0);assert.equal(JSON.parse(plan.stdout).length,21);
});

test('direct clients run after exact Public bundle with fixed paths and explicit no-skip input',()=>{
  const plan=acceptancePlan(work),ids=plan.map(s=>s.id),bundle=work+'/bundles/public/public-worker.js';
  const i=ids.indexOf('public_persistence_fixture');assert.deepEqual(ids.slice(i+1,i+5),['direct_log_node','direct_artifact_node','direct_log_worker','direct_cli_https']);
  assert.deepEqual(plan.filter(s=>s.env).map(s=>[s.id,s.env]),[['direct_artifact_node',{ZNECT_ARTIFACT_WORKER_BUNDLE:bundle}]]);
  assert.deepEqual(plan[i+1].args,['--test','test/observed-log-client.node.mjs']);
  assert.deepEqual(plan[i+2].args,['--test','test/artifact-client.node.mjs']);
  assert.deepEqual(plan[i+3].args,['research/e9/observed-log-client-workerd.mjs',bundle,work+'/direct-log-receipt.json']);
  assert.deepEqual(plan[i+4].args,['research/e9/direct-clients-https-workerd.mjs',bundle,work+'/direct-https-receipt.json']);
  const report=executePlan(work,s=>({status:s.id==='direct_cli_https'?1:0}));assert.equal(report.status,'failed');assert.equal(report.stages[i+4].status,'failed');assert.ok(report.stages.slice(i+5).every(s=>s.status==='not_run'));
});
