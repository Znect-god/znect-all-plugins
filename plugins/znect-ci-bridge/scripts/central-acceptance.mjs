// Inactive Znect Build candidate. This is a fixed offline test recipe, NOT an isolation boundary.
import {spawnSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {dirname, isAbsolute, join, normalize} from 'node:path';
import {pathToFileURL} from 'node:url';

const source='/source', cache='/npm-cache', scratch='/run/znect-cibridge';
const install=['ci','--offline','--no-audit','--no-fund'];
const step=(id,cwd,command,args)=>({id,cwd,command,args});
export function acceptancePlan(work) {
  if(typeof work!=='string'||!isAbsolute(work)||normalize(work)!==work||work=== '/')throw Error('invalid_work_root');
  const combined=join(work,'combined'), standard=join(work,'standard'), mcp=join(work,'mcp');
  const bundles=join(work,'bundles'), publicBundle=join(bundles,'public/public-worker.js');
  return [
    step('stage_standard',combined,'node',['scripts/stage-edition.mjs','standard',standard]),
    step('stage_mcp',combined,'node',['scripts/stage-edition.mjs','mcp',mcp]),
    step('standard_lock',combined,'node',['scripts/check-edition-lock.mjs','standard',join(standard,'package-lock.json')]),
    step('mcp_lock',combined,'node',['scripts/check-edition-lock.mjs','mcp',join(mcp,'package-lock.json')]),
    step('combined_install',combined,'npm',[...install]),
    step('combined_check',combined,'npm',['run','check']),
    step('combined_bundle',combined,'npm',['exec','--offline','--no','--','wrangler','deploy','--dry-run','--outdir',join(bundles,'combined')]),
    step('public_bundle',combined,'npm',['exec','--offline','--no','--','wrangler','deploy','--config','wrangler.public.toml','--dry-run','--outdir',join(bundles,'public')]),
    step('combined_scheduled_fixture',combined,'node',['scripts/workerd-relay-smoke.mjs',join(bundles,'combined/index.js'),'combined']),
    step('public_session_fixture',combined,'node',['scripts/workerd-public-smoke.mjs',join(bundles,'public/public-worker.js')]),
    step('public_persistence_fixture',combined,'node',['scripts/workerd-legacy-persistence-smoke.mjs',join(bundles,'public/public-worker.js'),join(bundles,'combined/index.js')]),
    step('direct_log_node',combined,'node',['--test','test/observed-log-client.node.mjs']),
    {...step('direct_artifact_node',combined,'node',['--test','test/artifact-client.node.mjs']),env:{ZNECT_ARTIFACT_WORKER_BUNDLE:publicBundle}},
    step('direct_log_worker',combined,'node',['research/e9/observed-log-client-workerd.mjs',publicBundle,join(work,'direct-log-receipt.json')]),
    step('direct_cli_https',combined,'node',['research/e9/direct-clients-https-workerd.mjs',publicBundle,join(work,'direct-https-receipt.json')]),
    step('standard_install',standard,'npm',[...install]),
    step('standard_check',standard,'npm',['run','check']),
    step('standard_bundle',standard,'npm',['run','dry-run']),
    step('standard_scheduled_fixture',standard,'node',['scripts/workerd-relay-smoke.mjs','dist/standard.js','standard']),
    step('mcp_install',mcp,'npm',[...install]),
    step('mcp_check',mcp,'npm',['run','check']),
  ];
}

// A failure stops the sequence; unexecuted stages never appear as passing.
export function executePlan(work, run) {
  let failed=false;
  const stages=acceptancePlan(work).map(s=>{
    if(failed)return {id:s.id,status:'not_run'};
    let code=null;
    try {const result=run(s); if(Number.isInteger(result?.status)&&!result.signal&&!result.error)code=result.status;} catch { /* do not export raw errors */ }
    failed=code!==0;
    return {id:s.id,status:failed?'failed':'passed',exit_code:code};
  });
  return {schema_version:1,scope:'cibridge-central-offline-candidate',status:failed?'failed':'passed',stages,
    dependency_audit:'not_run',live_scheduled_delivery:'not_run',browser_acceptance:'not_run',deployment_performed:false};
}

function mountIsReadOnly(path) {
  const lines=readFileSync('/proc/self/mountinfo','utf8').split('\n');
  return lines.some(line=>{const f=line.split(' ');return f[4]===path&&f[5]?.split(',').includes('ro');});
}
function runInsideIsolation() {
  // The trusted outer Build recipe must independently verify image, Git tree,
  // mount/network/process isolation, cache provenance, provider identity and limits.
  if(process.platform!=='linux'||process.getuid?.()===0||process.env.ZNECT_CIBRIDGE_ISOLATED!=='1'||
      !mountIsReadOnly(source)||!mountIsReadOnly(cache)||!mountIsReadOnly('/'))throw Error('isolation_preflight_required');
  const work=mkdtempSync(join(scratch,'acceptance-'));
  try {
    // Scratch and cache are bounded by the outer executor; no host writes.
    const home=join(work,'home'),tmp=join(work,'tmp'),npmCache=join(work,'cache');
    for(const dir of [home,tmp,npmCache,join(work,'bundles')])mkdirSync(dir,{mode:0o700});
    cpSync(source,join(work,'combined'),{recursive:true,errorOnExist:true,force:false});
    cpSync(join(cache,'_cacache'),join(npmCache,'_cacache'),{recursive:true,errorOnExist:true,force:false});
    const env={PATH:dirname(process.execPath)+':/usr/bin:/bin',HOME:home,TMPDIR:tmp,CI:'true',LANG:'C.UTF-8',
      npm_config_cache:npmCache,npm_config_offline:'true',npm_config_audit:'false',npm_config_fund:'false',
      npm_config_userconfig:join(home,'user.npmrc'),npm_config_globalconfig:join(home,'global.npmrc'),WRANGLER_SEND_METRICS:'false'};
    return executePlan(work,s=>spawnSync(s.command,s.args,{cwd:s.cwd,env:{...env,...s.env},stdio:'ignore',timeout:300000,killSignal:'SIGKILL'}));
  } finally {rmSync(work,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    if(process.argv.length!==3)throw Error('invalid_mode');
    if(process.argv[2]==='--plan')console.log(JSON.stringify(acceptancePlan('/run/znect-cibridge/example'),null,2));
    else if(process.argv[2]==='--run'){
      const report=runInsideIsolation(); console.log(JSON.stringify(report)); if(report.status!=='passed')process.exitCode=1;
    } else throw Error('invalid_mode');
  } catch {console.log(JSON.stringify({scope:'cibridge-central-offline-candidate',status:'failed',error:'preflight_or_execution_failed'}));process.exitCode=1;}
}
