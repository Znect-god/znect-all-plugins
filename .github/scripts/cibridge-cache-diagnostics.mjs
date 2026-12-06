// Narrow, read-only projection of Clockwork's bounded Build cache reports.
const NAMES = ['resolved-source-sha.txt','gradle-cache-online.json','gradle-cache-offline.json'];
const KINDS = new Set(['dependency_resolution','kotlin_compilation','unit_tests','lint','jdk','memory','offline_missing','network']);
const DIAGS = new Set(['other','unresolved_reference','type_mismatch','type_inference','compose_context','visibility']);
const need = v => { if (!v) throw Error('artifact_identity'); };
const integer = (v,lo,hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const exact = (v,keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(',') === [...keys].sort().join(',');
const sourcePath = /^app\/src\/(?:main|test|androidTest)\/(?:java|kotlin)\/com\/znect\/clockwork\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.kt$/;
export function parseCacheReport(name,content) {
  need(typeof content === 'string' && content.length > 0 && content.length <= 16000);
  if (name === NAMES[0]) {
    need(/^[a-f0-9]{40}\n?$/.test(content));
    return {source_sha:content.trim()};
  }
  need(NAMES.includes(name));
  let value;
  try { value=JSON.parse(content); } catch { throw Error('artifact_identity'); }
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
  return '14/14';
}
