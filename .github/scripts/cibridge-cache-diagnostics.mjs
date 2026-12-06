// Narrow, read-only projection of Clockwork's bounded Build cache reports.
const NAMES = ['resolved-source-sha.txt','gradle-cache-online.json','gradle-cache-offline.json','gradle-unit-online.json','gradle-unit-offline.json'];
const KINDS = new Set(['dependency_resolution','kotlin_compilation','unit_tests','lint','jdk','memory','offline_missing','network']);
const DIAGS = new Set(['other','unresolved_reference','type_mismatch','type_inference','compose_context','visibility']);
const need = v => { if (!v) throw Error('artifact_identity'); };
const integer = (v,lo,hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const exact = (v,keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(',') === [...keys].sort().join(',');
const sourcePath = /^app\/src\/(?:main|test|androidTest)\/(?:java|kotlin)\/com\/znect\/clockwork\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.kt$/;

const UNIT_EXCEPTIONS = new Set(['other','java.lang.AssertionError','java.lang.IllegalStateException','java.lang.IllegalArgumentException','java.lang.NullPointerException','java.lang.UnsupportedOperationException','java.lang.ClassCastException','java.lang.NoClassDefFoundError','java.lang.ExceptionInInitializerError','java.io.IOException','java.security.GeneralSecurityException','org.junit.ComparisonFailure','kotlin.UninitializedPropertyAccessException','kotlin.KotlinNullPointerException']);
function parseUnit(name,value) {
  const stage=name==='gradle-unit-online.json'?'online':'offline';
  need(exact(value,['schema_version','stage','complete','files_read','files_rejected','failed_cases','omitted','failures'])&&value.schema_version===1&&value.stage===stage&&typeof value.complete==='boolean');
  const {files_read,files_rejected,failed_cases,omitted,failures}=value;
  need(integer(files_read,0,512)&&integer(files_rejected,0,512)&&files_read+files_rejected<=512&&integer(failed_cases,0,5120000)&&integer(omitted,0,failed_cases)&&Array.isArray(failures)&&failures.length<=20&&failed_cases===omitted+failures.length);
  need(!value.complete||(files_read>0&&failed_cases>0&&files_rejected===0&&omitted===0));
  const rows=failures.map(v=>{
    need(exact(v,['class','method','exception','line'])&&typeof v.class==='string'&&v.class.length<=240&&/^com\.znect\.clockwork(?:\.[A-Za-z_][A-Za-z0-9_]{0,79}){1,10}$/.test(v.class)&&typeof v.method==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(v.method)&&UNIT_EXCEPTIONS.has(v.exception)&&(v.line===null||integer(v.line,1,999999)));
    return {class:v.class,method:v.method,exception:v.exception,line:v.line};
  });
  need(new Set(rows.map(v=>v.class+'#'+v.method)).size===rows.length);
  return {stage,complete:value.complete,files_read,files_rejected,failed_cases,omitted,failures:rows};
}

export function parseCacheReport(name,content) {
  need(typeof content === 'string' && content.length > 0 && content.length <= 16000);
  if (name === NAMES[0]) {
    need(/^[a-f0-9]{40}\n?$/.test(content));
    return {source_sha:content.trim()};
  }
  need(NAMES.includes(name));
  let value;
  try { value=JSON.parse(content); } catch { throw Error('artifact_identity'); }
  if(name===NAMES[3]||name===NAMES[4]) return parseUnit(name,value);
  const stage=name===NAMES[1]?'online':'offline';
  need(exact(value,['schema_version','stage','exit_code','failed_tasks','categories','kotlin_diagnostics','diagnostic_unknown']) && value.schema_version===1 && value.stage===stage && integer(value.exit_code,0,255));
  const {failed_tasks,categories,kotlin_diagnostics,diagnostic_unknown}=value;
  need(Array.isArray(failed_tasks)&&failed_tasks.length<=20&&failed_tasks.every(t=>typeof t==='string'&&/^:app:[A-Za-z0-9_]{1,100}$/.test(t))&&new Set(failed_tasks).size===failed_tasks.length);
  need(Array.isArray(categories)&&categories.length<=KINDS.size&&categories.every(k=>KINDS.has(k))&&new Set(categories).size===categories.length);
  need(Array.isArray(kotlin_diagnostics)&&kotlin_diagnostics.length<=20);
  const diagnostics=kotlin_diagnostics.map(d=>{
    need(exact(d,['path','line','column','category'])&&typeof d.path==='string'&&d.path.length<=200&&sourcePath.test(d.path)&&integer(d.line,1,999999)&&integer(d.column,1,99999)&&DIAGS.has(d.category));
    return {path:d.path,line:d.line,column:d.column,category:d.category};
  });
  need(new Set(diagnostics.map(d=>`${d.path}:${d.line}:${d.column}`)).size===diagnostics.length);
  need(diagnostic_unknown === (value.exit_code!==0 && !(failed_tasks.length||categories.length||diagnostics.length)));
  return {stage,exit_code:value.exit_code,failed_tasks:[...failed_tasks],categories:[...categories],kotlin_diagnostics:diagnostics,diagnostic_unknown};
}
export async function readCacheReports(read,jobPath,scope,jobId,catalog) {
  const records=[];
  for(const name of NAMES) {
    const rows=catalog.filter(a=>typeof a.path==='string' && /^(?:[0-9]{1,6}\/)?clockwork-build-reports\//.test(a.path) && a.path.replace(/^(?:[0-9]{1,6}\/)?clockwork-build-reports\//,'')===name);
    if (!rows.length) continue;
    const rec={type:name,read:false};
    records.push(rec);
    try {
      need(rows.length===1);
      const a=rows[0];
      need(a.execution===undefined||a.execution===null||integer(a.execution,0,10000));
      const p={artifact_path:a.path,max_chars:16000,...(integer(a.execution,0,10000)?{execution:a.execution}:{})};
      const v=await read(jobPath+'/artifact',p);
      need(v?.job_id===jobId&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.read_only===true&&v.response_truncated!==true&&v.artifact_path===a.path&&(p.execution===undefined||v.execution===p.execution)&&v.truncated===false);
      rec.summary=parseCacheReport(name,v.content);
      rec.read=true;rec.chars=v.content.length;rec.truncated=false;
    } catch(e) { if(e?.message==='http_429')throw e;rec.error='artifact_identity'; }
  }
  return records;
}
export async function cacheDiagnosticsSelfTest(){
  const check=v=>{if(!v)throw Error('cache_diagnostics_self_test_failed');};
  const path='app/src/main/java/com/znect/clockwork/AlarmScreen.kt';
  const valid={schema_version:1,stage:'online',exit_code:1,failed_tasks:[':app:compileDebugKotlin'],categories:['kotlin_compilation'],kotlin_diagnostics:[{path,line:20,column:4,category:'unresolved_reference'}],diagnostic_unknown:false};
  const name=NAMES[1],sha='a'.repeat(40),scope={project_id:'znect-build',connection_id:'circleci-main'},jobId='fixture';
  check(parseCacheReport(name,JSON.stringify(valid)).kotlin_diagnostics[0].path===path);
  check(parseCacheReport(NAMES[0],sha+'\n').source_sha===sha);
  const bad=[{...valid,extra:'PRIVATE'},{...valid,stage:'offline'},{...valid,exit_code:true},{...valid,categories:['PRIVATE']},{...valid,kotlin_diagnostics:[{...valid.kotlin_diagnostics[0],path:'app/src/main/java/com/znect/clockwork/../Private.kt'}]},{...valid,kotlin_diagnostics:[{...valid.kotlin_diagnostics[0],message:'PRIVATE'}]},{...valid,diagnostic_unknown:true},{...valid,failed_tasks:Array(21).fill(':app:compileDebugKotlin')}];
  for(const v of bad){let rejected=false;try{parseCacheReport(name,JSON.stringify(v));}catch(e){rejected=e.message==='artifact_identity';}check(rejected);}
  const catalog=[{path:'0/clockwork-build-reports/'+name,execution:0},{path:'1/other/'+name,execution:0}];
  let calls=0;
  const read=async(p,x)=>{calls++;return {...scope,job_id:jobId,read_only:true,execution:0,artifact_path:x.artifact_path,truncated:false,content:JSON.stringify(valid)};};
  check((await readCacheReports(read,'/job',scope,jobId,catalog))[0].read&&calls===1);
  check(!(await readCacheReports(read,'/job',scope,jobId,[catalog[0],catalog[0]]))[0].read&&calls===1);
  check(!(await readCacheReports(async(p,x)=>({...await read(p,x),execution:1}),'/job',scope,jobId,catalog))[0].read);
  check(!(await readCacheReports(async(p,x)=>({...await read(p,x),truncated:true}),'/job',scope,jobId,catalog))[0].read);
  const unit={schema_version:1,stage:'online',complete:true,files_read:1,files_rejected:0,failed_cases:1,omitted:0,failures:[{class:'com.znect.clockwork.FixtureTest',method:'checkSaved',exception:'java.lang.IllegalStateException',line:42}]};
  check(parseCacheReport(NAMES[3],JSON.stringify(unit)).failures[0].line===42);
  for(const bad of [{...unit,stage:'offline'},{...unit,failed_cases:0},{...unit,failed_cases:0,failures:[]},{...unit,failures:[{...unit.failures[0],class:'com.znect.clockwork.'+Array(4).fill('A'.repeat(70)).join('.')}]},{...unit,complete:true,files_rejected:1},{...unit,failures:[{...unit.failures[0],message:'PRIVATE'}]},{...unit,failures:[{...unit.failures[0],exception:'PRIVATE'}]},{...unit,failures:[{...unit.failures[0],class:'external.Private'}]}]){
    let rejected=false;try{parseCacheReport(NAMES[3],JSON.stringify(bad));}catch(e){rejected=e.message==='artifact_identity';}check(rejected);
  }
  const ucat=[{path:'0/clockwork-build-reports/'+NAMES[3],execution:0}];
  check((await readCacheReports(async(p,x)=>({...scope,job_id:jobId,read_only:true,execution:0,artifact_path:x.artifact_path,truncated:false,content:JSON.stringify(unit)}),'/job',scope,jobId,ucat))[0].read);

  // Boundary fixtures: the maximal projected report fits the bridge read limit.
  const large={...unit,files_read:512,failed_cases:20,failures:Array.from({length:20},(_,i)=>({class:'com.znect.clockwork.'+'A'.repeat(70)+'.'+'B'.repeat(70)+'.'+'C'.repeat(70),method:'m'+String(i).padStart(2,'0')+'x'.repeat(125),exception:'java.lang.ExceptionInInitializerError',line:999999}))};
  const json=JSON.stringify(large);
  check(json.length<16000&&parseCacheReport(NAMES[3],json).failures.length===20);
  const target='0/clockwork-build-reports/'+NAMES[3], pinned=[{path:target,execution:2}];
  const reply=async(p,x)=>{check(p==='/job/artifact'&&x.artifact_path===target&&x.execution===2&&x.max_chars===16000);return {...scope,job_id:jobId,read_only:true,execution:2,artifact_path:target,truncated:false,content:json};};
  check((await readCacheReports(reply,'/job',scope,jobId,pinned))[0].read);
  for(const patch of [{connection_id:'other'},{job_id:'other'},{read_only:false},{response_truncated:true},{artifact_path:'1/clockwork-build-reports/'+NAMES[3]}]){
    check(!(await readCacheReports(async(p,x)=>({...await reply(p,x),...patch}),'/job',scope,jobId,pinned))[0].read);
  }
  check(parseCacheReport(NAMES[3],JSON.stringify({...large,complete:false,failed_cases:21,omitted:1})).omitted===1);
  for(const [reportName,raw] of [[NAMES[4],json],[NAMES[3],JSON.stringify({...large,failures:[...large.failures.slice(0,19),large.failures[0]]})]]){
    let rejected=false;try{parseCacheReport(reportName,raw);}catch(e){rejected=e.message==='artifact_identity';}check(rejected);
  }
  return '34/34';
}


const LEGACY_NAME='legacy-smoke-summary.json';
const STATUS=new Set(['passed','failed','incomplete']);
const HASH40=/^[0-9a-f]{40}$/;
const HASH64=/^[0-9a-f]{64}$/;
export function parseLegacySmokeReport(content,workflow,recipeHash,hash){
  need(typeof content==='string'&&content.length>0&&content.length<=16000);
  let v;try{v=JSON.parse(content);}catch{throw Error('artifact_identity');}
  need(exact(v,['schema_version','scope','status','project_id','source_sha','request_id','apk_sha256','ci_run','devices','full_acceptance','native_saf_tested','physical_device'])&&v.schema_version===1&&v.scope==='clockwork-legacy-low-resource-launch-capture-memory-only'&&STATUS.has(v.status)&&v.project_id==='znect-clockwork'&&typeof v.source_sha==='string'&&HASH40.test(v.source_sha)&&typeof v.request_id==='string'&&/^clockwork-legacy-smoke-[0-9]{8}-[0-9]{2}$/.test(v.request_id)&&typeof v.apk_sha256==='string'&&HASH64.test(v.apk_sha256)&&v.full_acceptance===false&&v.native_saf_tested===false&&v.physical_device===false);
  const c=v.ci_run;
  need(exact(c,['workflow_id','job','build_number','recipe_sha'])&&c.workflow_id===workflow&&c.job==='central-android-smoke'&&typeof c.build_number==='string'&&/^[0-9]{1,15}$/.test(c.build_number)&&typeof c.recipe_sha==='string'&&HASH40.test(c.recipe_sha)&&hash(c.recipe_sha)===recipeHash);
  need(Array.isArray(v.devices)&&v.devices.length===2);
  const devices=v.devices.map((d,i)=>{
    need((exact(d,['api','status','metrics'])||exact(d,['api','status','metrics','exit_codes']))&&d.api===[26,28][i]&&STATUS.has(d.status));
    const e=d.exit_codes;
    need(e===undefined||(e&&typeof e==='object'&&!Array.isArray(e)&&Object.keys(e).every(k=>['job','runner','smoke'].includes(k)&&integer(e[k],0,255))));
    let metrics=null;
    if(d.metrics!==null){
      const m=d.metrics;
      need(exact(m,['guest_ram_kib','online_cpus','low_ram_flag','cold_start_ms','total_pss_kib'])&&integer(m.guest_ram_kib,768*1024,1536*1024)&&m.online_cpus===2&&typeof m.low_ram_flag==='boolean'&&integer(m.cold_start_ms,1,120000)&&integer(m.total_pss_kib,1,m.guest_ram_kib));
      need(d.status==='passed'&&exact(e,['job','runner','smoke'])&&e.job===0&&e.runner===0&&e.smoke===0);
      metrics={guest_ram_kib:m.guest_ram_kib,online_cpus:2,low_ram_flag:m.low_ram_flag,cold_start_ms:m.cold_start_ms,total_pss_kib:m.total_pss_kib};
    }
    need(d.status!=='passed'||metrics!==null);
    return {api:d.api,status:d.status,metrics,...(e===undefined?{}:{exit_codes:{...e}})};
  });
  need(v.status!=='passed'||devices.every(d=>d.status==='passed'&&d.metrics!==null));
  need(v.status!=='incomplete'||devices.every(d=>d.status!=='failed'));
  return {scope:v.scope,status:v.status,source_sha:v.source_sha,request_id:v.request_id,apk_sha256:v.apk_sha256,ci_run:{...c},devices,full_acceptance:false,native_saf_tested:false,physical_device:false};
}
export async function readLegacySmokeReport(read,jobPath,scope,jobId,catalog,workflow,recipeHash,hash){
  const rows=catalog.filter(a=>typeof a.path==='string'&&/^(?:[0-9]{1,6}\/)?android-smoke-report\/legacy-smoke-summary\.json$/.test(a.path));
  if(!rows.length)return [];
  const rec={type:LEGACY_NAME,read:false};
  try{
    need(rows.length===1);
    const a=rows[0];
    need(a.execution===undefined||a.execution===null||integer(a.execution,0,10000));
    const p={artifact_path:a.path,max_chars:16000,...(integer(a.execution,0,10000)?{execution:a.execution}:{})};
    const v=await read(jobPath+'/artifact',p);
    need(v?.job_id===jobId&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.read_only===true&&v.response_truncated!==true&&v.artifact_path===a.path&&(p.execution===undefined||v.execution===p.execution)&&v.truncated===false);
    rec.summary=parseLegacySmokeReport(v.content,workflow,recipeHash,hash);
    rec.read=true;rec.chars=v.content.length;rec.truncated=false;
  }catch(e){if(e?.message==='http_429')throw e;rec.error='artifact_identity';}
  return [rec];
}
export async function legacySmokeSelfTest(){
  const check=v=>{if(!v)throw Error('legacy_smoke_self_test_failed');};
  const workflow='00000000-0000-4000-8000-000000000001',sha='a'.repeat(40),hash=v=>v===sha?'b'.repeat(64):'c'.repeat(64),recipeHash=hash(sha);
  const base={schema_version:1,scope:'clockwork-legacy-low-resource-launch-capture-memory-only',status:'passed',project_id:'znect-clockwork',source_sha:'d'.repeat(40),request_id:'clockwork-legacy-smoke-20261206-01',apk_sha256:'e'.repeat(64),ci_run:{workflow_id:workflow,job:'central-android-smoke',build_number:'1',recipe_sha:sha},devices:[26,28].map(api=>({api,status:'passed',metrics:{guest_ram_kib:1392640,online_cpus:2,low_ram_flag:false,cold_start_ms:1234,total_pss_kib:123456},exit_codes:{job:0,runner:0,smoke:0}})),full_acceptance:false,native_saf_tested:false,physical_device:false};
  const parse=v=>parseLegacySmokeReport(JSON.stringify(v),workflow,recipeHash,hash);
  check(parse(base).devices[0].metrics.total_pss_kib===123456);
  for(const bad of [{...base,full_acceptance:true},{...base,native_saf_tested:true},{...base,ci_run:{...base.ci_run,recipe_sha:'f'.repeat(40)}},{...base,ci_run:{...base.ci_run,workflow_id:'other'}},{...base,devices:[base.devices[0],base.devices[0]]},{...base,devices:[base.devices[0],{...base.devices[1],metrics:{...base.devices[1].metrics,online_cpus:4}}]},{...base,devices:[base.devices[0],{...base.devices[1],metrics:{...base.devices[1].metrics,guest_ram_kib:2000000}}]},{...base,devices:[base.devices[0],{...base.devices[1],exit_codes:{job:1,runner:0,smoke:0}}]},{...base,devices:[base.devices[0],{api:28,status:'incomplete',metrics:null}]}]){
    let rejected=false;try{parse(bad);}catch(e){rejected=e.message==='artifact_identity';}check(rejected);
  }
  check(parse({...base,status:'incomplete',devices:[base.devices[0],{api:28,status:'incomplete',metrics:null}]}).status==='incomplete');
  const scope={project_id:'znect-build',connection_id:'circleci-main'},jobId='fixture',path='0/android-smoke-report/'+LEGACY_NAME,rows=[{path,execution:0}];
  const read=async(p,x)=>({...scope,job_id:jobId,read_only:true,execution:0,artifact_path:x.artifact_path,truncated:false,content:JSON.stringify(base)});
  const get=(r,a)=>readLegacySmokeReport(r,'/job',scope,jobId,a,workflow,recipeHash,hash);
  check((await get(read,rows))[0].read);
  check(!(await get(read,[...rows,...rows]))[0].read);
  check(!(await get(async(p,x)=>({...await read(p,x),job_id:'foreign'}),rows))[0].read);
  check(!(await get(async(p,x)=>({...await read(p,x),truncated:true}),rows))[0].read);
  return '15/15';
}


// The native legacy profile is deliberately separate from historical baseline
// smoke. Accept only the reviewed immutable Clockwork run; no raw artifact text
// or arbitrary paths are projected into assistant-visible output.
const LEGACY_NATIVE = Object.freeze({
  source:'e2b3d8396ae8246f57677e1f6105091488028fd5',
  request:'clockwork-p4-legacy-native-saf-20261206',
  recipe:'ea75aab56172f8f923ad075e69738fff93bb6adc',
  workflow:'1059935e-602f-4b52-84fc-fcfe095e03b7',
});
const LEGACY_PHASES=Object.freeze([
  ['picker','LegacySafPickerGrantTest','selectExactFolderAndConfirmActualPersistedGrant','legacy-saf-picker-raw'],
  ['provider','LegacySafExcerptIntegrationTest','exactLegacyFolderSaveRecoveryAndAlarmReuse','legacy-saf-provider-raw'],
  ['prepare','LegacySafProcessDeathTest','preparePublishedExcerptForSeparateProcessRecovery','legacy-restart-prepare'],
  ['verify','LegacySafProcessDeathTest','recoverPublishedExcerptAfterSeparateProcessRestart','legacy-restart-verify'],
  ['revoke','LegacySafGrantRevocationTest','writeThenReadRevocationNeverRegrantsOrLosesCollectionMetadata','legacy-saf-revoke-raw'],
].map(([phase,cls,method,file])=>Object.freeze({phase,cls:'com.znect.clockwork.clock.'+cls,method,file})));
const NATIVE_SCOPE='clockwork-legacy-low-resource-saf-native';
const NATIVE_PROFILE='clockwork-legacy-saf';
const FAILURE_CODES=new Set(['legacy_saf_gate_closed','legacy_saf_wrong_api','invalid_legacy_input','invalid_test_apk','test_apk_hash_mismatch','unexpected_adb_device','wrong_legacy_avd','unexpected_qemu','unexpected_boot','unexpected_api','unexpected_abi','unexpected_instrumentation_runner','target_not_installed','test_install_not_confirmed','legacy_target_still_running','empty_expected_tests','oversized_result','runner_failure','status_after_final','malformed_status_bundle','nonpassing_test_status','unexpected_test_identity_or_count','duplicate_or_overlapping_test','missing_or_duplicate_start','missing_tests','missing_or_inconsistent_final_result','execution_or_result_error','legacy_empty_directory_failed','legacy_saf_picker_raw_failed','legacy_saf_provider_raw_failed','legacy_restart_prepare_failed','legacy_restart_verify_failed','legacy_saf_revoke_raw_failed','legacy_force_stop_failed','legacy_process_absent_failed','test_install_failed']);
export function isLegacyNativeRun(workflow,recipeHash,hash){
  return workflow===LEGACY_NATIVE.workflow&&recipeHash===hash(LEGACY_NATIVE.recipe);
}
function nativeIdentity(v,workflow,recipeHash,hash){
  need(isLegacyNativeRun(workflow,recipeHash,hash));
  const c=v.ci_run;
  need(exact(c,['workflow_id','job','build_number','recipe_sha'])&&c.workflow_id===workflow&&c.job==='central-android-smoke'&&typeof c.build_number==='string'&&/^[0-9]{1,15}$/.test(c.build_number)&&c.recipe_sha===LEGACY_NATIVE.recipe);
  need(v.project_id==='znect-clockwork'&&v.source_sha===LEGACY_NATIVE.source&&v.request_id===LEGACY_NATIVE.request);
  return {...c};
}
function nativeMetrics(m,e){
  need(exact(m,['guest_ram_kib','online_cpus','low_ram_flag','cold_start_ms','total_pss_kib'])&&integer(m.guest_ram_kib,768*1024,1536*1024)&&m.online_cpus===2&&typeof m.low_ram_flag==='boolean'&&integer(m.cold_start_ms,1,120000)&&integer(m.total_pss_kib,1,m.guest_ram_kib));
  need(exact(e,['job','runner','smoke'])&&e.job===0&&e.runner===0&&e.smoke===0);
  return {...m};
}
function nativePhases(phases){
  need(Array.isArray(phases)&&phases.length===LEGACY_PHASES.length);
  return phases.map((p,i)=>{
    const s=LEGACY_PHASES[i];
    need(exact(p,['phase','tests','result_sha256'])&&p.phase===s.phase&&Array.isArray(p.tests)&&p.tests.length===1&&p.tests[0]===s.cls+'#'+s.method&&typeof p.result_sha256==='string'&&HASH64.test(p.result_sha256));
    return {phase:s.phase,method:s.method,result_sha256:p.result_sha256};
  });
}
export function parseLegacyNativeMatrix(content,workflow,recipeHash,hash){
  need(typeof content==='string'&&content.length>0&&content.length<=16000);
  const v=JSON.parse(content);
  need(exact(v,['schema_version','scope','status','project_id','source_sha','request_id','apk_sha256','ci_run','devices','full_acceptance','native_saf_tested','physical_device','test_apk_sha256'])&&v.schema_version===1&&v.scope===NATIVE_SCOPE&&STATUS.has(v.status)&&v.full_acceptance===false&&v.physical_device===false&&typeof v.native_saf_tested==='boolean'&&v.native_saf_tested===(v.status==='passed')&&typeof v.apk_sha256==='string'&&HASH64.test(v.apk_sha256)&&typeof v.test_apk_sha256==='string'&&HASH64.test(v.test_apk_sha256)&&v.apk_sha256!==v.test_apk_sha256);
  const ci_run=nativeIdentity(v,workflow,recipeHash,hash);
  need(Array.isArray(v.devices)&&v.devices.length===2);
  const devices=v.devices.map((d,i)=>{
    need(d&&exact(d,['api','status','metrics',...(Object.hasOwn(d,'exit_codes')?['exit_codes']:[]),...(Object.hasOwn(d,'native_saf')?['native_saf']:[])])&&d.api===[26,28][i]&&STATUS.has(d.status));
    const e=d.exit_codes;
    need(e===undefined||(e&&typeof e==='object'&&!Array.isArray(e)&&Object.keys(e).every(k=>['job','runner','smoke'].includes(k)&&integer(e[k],0,255))));
    const metrics=d.metrics===null?null:nativeMetrics(d.metrics,e);
    let native_saf=null;
    if(Object.hasOwn(d,'native_saf')){
      const n=d.native_saf;
      need(d.status==='passed'&&metrics!==null&&exact(n,['status','api','test_apk_sha256','phases','target_stop_observed','full_acceptance'])&&n.status==='passed'&&n.api===d.api&&n.test_apk_sha256===v.test_apk_sha256&&n.target_stop_observed===true&&n.full_acceptance===false);
      native_saf={status:'passed',phases:nativePhases(n.phases),target_stop_observed:true};
    }
    need(d.status==='passed'?(metrics!==null&&native_saf!==null):(metrics===null&&native_saf===null));
    return {api:d.api,status:d.status,metrics,native_saf,...(e===undefined?{}:{exit_codes:{...e}})};
  });
  need(v.status!=='passed'||devices.every(d=>d.status==='passed'));
  need(v.status!=='incomplete'||devices.every(d=>d.status!=='failed'));
  return {scope:NATIVE_SCOPE,status:v.status,source_sha:LEGACY_NATIVE.source,request_id:LEGACY_NATIVE.request,ci_run,apk_sha256:v.apk_sha256,test_apk_sha256:v.test_apk_sha256,devices,native_saf_tested:v.native_saf_tested,full_acceptance:false,physical_device:false};
}
function parseLegacyNativeDevice(content,api,pair){
  need(typeof content==='string'&&content.length>0&&content.length<=16000);
  const v=JSON.parse(content);
  need(v&&v.version===1&&v.profile===NATIVE_PROFILE&&v.api===api&&v.source_sha===LEGACY_NATIVE.source&&typeof v.test_apk_sha256==='string'&&HASH64.test(v.test_apk_sha256)&&(!pair||v.test_apk_sha256===pair)&&['passed','failed'].includes(v.status)&&v.full_acceptance===false&&v.dispose_avd_required===true);
  if(v.status==='passed'){
    need(exact(v,['version','profile','api','status','source_sha','test_apk_sha256','phases','full_acceptance','dispose_avd_required','scope','target_stop_observed'])&&v.scope==='legacy SAF picker, provider, restart and revocation only'&&v.target_stop_observed===true);
    return {status:'passed',phases:nativePhases(v.phases),target_stop_observed:true};
  }
  need(exact(v,['version','profile','api','status','source_sha','test_apk_sha256','phases','full_acceptance','dispose_avd_required','failure'])&&Array.isArray(v.phases)&&v.phases.length===0&&typeof v.failure==='string');
  return {status:'failed',failure:FAILURE_CODES.has(v.failure)?v.failure:'other'};
}
function nativePhaseProjection(raw,s){
  need(typeof raw==='string'&&raw.length>0&&raw.length<=40000);
  const codes=[],final=[],ok=[],exceptions=new Set(),source_lines=new Set();
  const allowedExceptions=['AssertionError','IllegalStateException','IllegalArgumentException','SecurityException','NullPointerException','ActivityNotFoundException','IOException','OperationCanceledException','TestTimedOutException'];
  let bundle={},unknown=0,runner_failure=false,stack=false,valid=true,ended=false;
  const file=s.cls.split('.').pop()+'.kt';
  for(const l of raw.split(/\r?\n/)){
    const field=/^INSTRUMENTATION_STATUS: (class|test|numtests)=(.*)$/.exec(l);
    if(field){if(ended||Object.hasOwn(bundle,field[1]))valid=false;bundle[field[1]]=field[2];continue;}
    const code=/^INSTRUMENTATION_STATUS_CODE: (-?\d{1,2})$/.exec(l.trimEnd());
    if(code){
      if(ended)valid=false;
      const n=Number(code[1]);
      if(bundle.class!==s.cls||bundle.test!==s.method||bundle.numtests!=='1'||![-4,-3,-2,-1,0,1,2].includes(n)||codes.length>=4)unknown++;
      else codes.push(n);
      bundle={};stack=false;continue;
    }
    if(/^INSTRUMENTATION_STATUS: stack=/.test(l))stack=true;
    if(stack){
      for(const type of allowedExceptions)if(new RegExp('(?:^|[.$\\s=])'+type+'(?=[:\\s]|$)').test(l))exceptions.add(type);
      const m=/\(([A-Za-z0-9_]+\.kt):([0-9]{1,5})\)/.exec(l);
      if(m&&m[1]===file&&source_lines.size<8)source_lines.add(Number(m[2]));
    }
    const end=/^INSTRUMENTATION_CODE: (-?\d{1,3})$/.exec(l.trimEnd());
    if(end){if(ended||Object.keys(bundle).length||codes.length!==2)valid=false;ended=true;if(final.length<4)final.push(Number(end[1]));else valid=false;}
    if(/^OK \(\d+ tests?\)$/.test(l.trim())){if(ok.length<4)ok.push(l.trim()==='OK (1 test)');else valid=false;}
    if(/^(?:INSTRUMENTATION_FAILED:|INSTRUMENTATION_ABORTED:|INSTRUMENTATION_RESULT: (?:shortMsg|longMsg)=)/.test(l))runner_failure=true;
  }
  const passed=valid&&!unknown&&!runner_failure&&!Object.keys(bundle).length&&codes.length===2&&codes[0]===1&&codes[1]===0&&final.length===1&&final[0]===-1&&ok.length===1&&ok[0]===true;
  return {phase:s.phase,method:s.method,passed,status_codes:codes,final_codes:final,unknown_status_count:unknown,runner_failure,exception_types:[...exceptions],source_lines:[...source_lines]};
}
export async function readLegacyNativeReport(read,jobPath,scope,jobId,catalog,workflow,recipeHash,hash){
  if(!isLegacyNativeRun(workflow,recipeHash,hash))return [];
  const records=[];
  const get=async(type,rel,cap,project)=>{
    const rows=catalog.filter(a=>typeof a.path==='string'&&a.path.replace(/^[0-9]{1,6}\//,'')==='android-smoke-report/'+rel);
    const rec={type,read:false};records.push(rec);
    if(rows.length!==1){rec.error=rows.length?'artifact_identity':'not_listed';return null;}
    try{
      const a=rows[0];
      need(a.execution===undefined||a.execution===null||integer(a.execution,0,10000));
      const p={artifact_path:a.path,max_chars:cap,...(integer(a.execution,0,10000)?{execution:a.execution}:{})};
      const v=await read(jobPath+'/artifact',p);
      need(v?.job_id===jobId&&v.project_id===scope.project_id&&v.connection_id===scope.connection_id&&v.read_only===true&&v.response_truncated!==true&&v.artifact_path===a.path&&(p.execution===undefined||v.execution===p.execution)&&v.truncated===false&&typeof v.content==='string'&&v.content.length<=cap);
      rec.summary=project(v.content);rec.read=true;rec.chars=v.content.length;return rec.summary;
    }catch(e){if(e?.message==='http_429')throw e;rec.error='artifact_identity';return null;}
  };
  const matrix=await get('legacy-native-matrix',LEGACY_NAME,16000,v=>parseLegacyNativeMatrix(v,workflow,recipeHash,hash));
  const checked=[];
  for(const api of [26,28]){
    const prefix='api'+api+'/run/instrumentation/';
    const row=matrix?.devices.find(d=>d.api===api);
    const device=await get('legacy-native-api'+api,prefix+'instrumentation-summary.json',16000,v=>parseLegacyNativeDevice(v,api,matrix?.test_apk_sha256));
    // The verified Build matrix already reparses all ten raw phase receipts.
    // Avoid re-reading successful transcripts. On incomplete/failed devices,
    // read only existing phase artifacts in order through the first failure.
    if(row?.native_saf?.status==='passed'&&device?.status==='passed'){
      const r=records[records.length-1];
      if(JSON.stringify(row.native_saf.phases)!==JSON.stringify(device.phases)){
        r.read=false;r.error='artifact_identity';delete r.summary;
      }else checked.push(api);
      continue;
    }
    for(const s of LEGACY_PHASES){
      const raw=await get('legacy-native-api'+api+'-'+s.phase,prefix+s.file+'.txt',40000,v=>nativePhaseProjection(v,s));
      if(!raw?.passed)break;
    }
  }
  if(matrix){matrix.cross_checked_apis=checked;matrix.all_device_receipts_verified=matrix.status==='passed'&&checked.length===2;}
  return records;
}
export async function legacyNativeSelfTest(){
  let count=0;const check=v=>{if(!v)throw Error('legacy_native_self_test_failed');count++;};
  const workflow=LEGACY_NATIVE.workflow,hash=v=>v===LEGACY_NATIVE.recipe?'b'.repeat(64):'c'.repeat(64),recipeHash=hash(LEGACY_NATIVE.recipe),pair='d'.repeat(64);
  const phases=LEGACY_PHASES.map(s=>({phase:s.phase,tests:[s.cls+'#'+s.method],result_sha256:'e'.repeat(64)}));
  const base={schema_version:1,scope:NATIVE_SCOPE,status:'passed',project_id:'znect-clockwork',source_sha:LEGACY_NATIVE.source,request_id:LEGACY_NATIVE.request,apk_sha256:'f'.repeat(64),test_apk_sha256:pair,ci_run:{workflow_id:workflow,job:'central-android-smoke',build_number:'1',recipe_sha:LEGACY_NATIVE.recipe},devices:[26,28].map(api=>({api,status:'passed',metrics:{guest_ram_kib:1392640,online_cpus:2,low_ram_flag:false,cold_start_ms:1234,total_pss_kib:123456},exit_codes:{job:0,runner:0,smoke:0},native_saf:{status:'passed',api,test_apk_sha256:pair,phases,target_stop_observed:true,full_acceptance:false}})),full_acceptance:false,native_saf_tested:true,physical_device:false};
  const parse=v=>parseLegacyNativeMatrix(JSON.stringify(v),workflow,recipeHash,hash);
  const badDevice=patch=>({...base,devices:[base.devices[0],{...base.devices[1],...patch}]});
  check(parse(base).devices[1].native_saf.phases.length===5);
  for(const bad of [{...base,source_sha:'0'.repeat(40)},{...base,request_id:'other'},{...base,scope:'clockwork-legacy-low-resource-launch-capture-memory-only'},{...base,native_saf_tested:false},{...base,full_acceptance:true},{...base,physical_device:true},{...base,apk_sha256:pair},{...base,ci_run:{...base.ci_run,recipe_sha:'0'.repeat(40)}},{...base,ci_run:{...base.ci_run,workflow_id:'other'}},badDevice({api:26}),badDevice({exit_codes:{job:1,runner:0,smoke:0}}),badDevice({native_saf:{...base.devices[1].native_saf,phases:phases.slice(0,4)}}),badDevice({native_saf:{...base.devices[1].native_saf,phases:[...phases.slice(0,4),phases[0]]}}),badDevice({native_saf:{...base.devices[1].native_saf,test_apk_sha256:'0'.repeat(64)}}),badDevice({native_saf:{...base.devices[1].native_saf,target_stop_observed:false}})]){
    let rejected=false;try{parse(bad);}catch{rejected=true;}check(rejected);
  }
  check(parse({...base,status:'incomplete',native_saf_tested:false,devices:[base.devices[0],{api:28,status:'incomplete',metrics:null}]}).status==='incomplete');
  const device=api=>({version:1,profile:NATIVE_PROFILE,api,status:'passed',source_sha:LEGACY_NATIVE.source,test_apk_sha256:pair,phases,full_acceptance:false,dispose_avd_required:true,scope:'legacy SAF picker, provider, restart and revocation only',target_stop_observed:true});
  check(parseLegacyNativeDevice(JSON.stringify(device(26)),26,pair).phases.length===5);
  const failed={version:1,profile:NATIVE_PROFILE,api:26,status:'failed',source_sha:LEGACY_NATIVE.source,test_apk_sha256:pair,phases:[],full_acceptance:false,dispose_avd_required:true,failure:'PRIVATE_FIXTURE'};
  check(parseLegacyNativeDevice(JSON.stringify(failed),26,pair).failure==='other');
  const s=LEGACY_PHASES[0],bundle=n=>'INSTRUMENTATION_STATUS: class='+s.cls+'\nINSTRUMENTATION_STATUS: test='+s.method+'\nINSTRUMENTATION_STATUS: numtests=1\nINSTRUMENTATION_STATUS_CODE: '+n+'\n',raw=bundle(1)+bundle(0)+'OK (1 test)\nINSTRUMENTATION_CODE: -1\n';
  check(nativePhaseProjection(raw,s).passed);
  for(const bad of [raw.replace('CODE: 0','CODE: -2'),raw.replace('OK (1 test)','OK (2 tests)'),raw.replaceAll(s.cls,'foreign.Class'),raw+bundle(1),raw.replace('numtests=1','numtests=2'),'INSTRUMENTATION_CODE: -1\n'+bundle(1)+bundle(0)+'OK (1 test)\n',bundle(1)+'INSTRUMENTATION_CODE: -1\n'+bundle(0)+'OK (1 test)\n'])check(!nativePhaseProjection(bad,s).passed);
  const scope={project_id:'znect-build',connection_id:'circleci-main'},jobId='fixture',path='0/android-smoke-report/'+LEGACY_NAME,paths=[path,...[26,28].map(api=>'0/android-smoke-report/api'+api+'/run/instrumentation/instrumentation-summary.json')],rows=paths.map(path=>({path,execution:0}));
  let calls=0;
  const read=async(p,x)=>{calls++;return {...scope,job_id:jobId,read_only:true,execution:0,artifact_path:x.artifact_path,truncated:false,content:JSON.stringify(x.artifact_path===path?base:device(x.artifact_path.includes('/api26/')?26:28))};};
  const get=(r,a,w=workflow,h=recipeHash)=>readLegacyNativeReport(r,'/job',scope,jobId,a,w,h,hash);
  const good=await get(read,rows);
  check(good.every(r=>r.read)&&calls===3&&good[0].summary.all_device_receipts_verified===true);
  const altered=await get(async(p,x)=>{const v=await read(p,x);if(x.artifact_path.includes('/api28/')){const d=JSON.parse(v.content);d.phases[0].result_sha256='0'.repeat(64);v.content=JSON.stringify(d);}return v;},rows);
  check(altered[0].summary.all_device_receipts_verified===false&&altered[0].summary.cross_checked_apis.join(',')==='26'&&!altered[2].read);calls=3;
  check((await get(read,rows,'foreign')).length===0&&calls===3);
  check((await get(read,rows,workflow,'0'.repeat(64))).length===0&&calls===3);
  check(!(await get(read,[...rows,rows[0]]))[0].read);
  check(!(await get(async(p,x)=>({...await read(p,x),job_id:'foreign'}),rows))[0].read);
  check(!(await get(async(p,x)=>({...await read(p,x),truncated:true}),rows))[0].read);
  return count+'/'+count;
}
