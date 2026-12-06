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
