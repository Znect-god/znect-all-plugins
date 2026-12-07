// Native 2.0 read-only catalog acceptance logic. No credentials, network client, cloud writes or historical fallback.
function need(condition,code){if(!condition)throw Error(code);}

function canon(v){return Array.isArray(v)?v.map(canon):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;}

function equal(a,b){return JSON.stringify(canon(a))===JSON.stringify(canon(b));}

function uuid(v){return typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);}

function scopeOf(catalog){const p=catalog?.projects?.filter(x=>x.id==="znect-build");need(p?.length===1,"build_scope_missing");const c=p[0].connections?.filter(x=>x.provider==="circleci");need(c?.length===1&&typeof c[0].id==="string"&&c[0].id.length>=2&&c[0].id.length<=63,"build_connection_ambiguous");return {project_id:p[0].id,connection_id:c[0].id};}

function pageShape(body,scope,job,offset,previous,seen){
 need(body?.job_id===job&&body.project_id===scope.project_id&&body.connection_id===scope.connection_id&&body.read_only===true,"catalog_scope");
 const p=body.artifact_catalog,a=body.artifacts;
 need(p?.format==="artifact-catalog-v2"&&typeof p.snapshot==="string"&&/^[a-f0-9]{64}$/.test(p.snapshot)&&p.page_limit===40&&p.offset===offset&&Array.isArray(a)&&a.length<=40,"catalog_shape");
 need(Number.isSafeInteger(p.observed_total)&&p.observed_total>=0&&p.observed_total<=1000&&Number.isSafeInteger(p.source_observed_rows)&&p.source_observed_rows>=p.observed_total&&p.source_observed_rows<=1000&&p.excluded_rows===p.source_observed_rows-p.observed_total,"catalog_counts");
 need(typeof p.provider_pagination_verified==="boolean"&&p.coverage===(p.provider_pagination_verified?"provider_pagination_end_observed":"provider_response_observed")&&p.provider_catalog_complete===false&&p.stateless_refetch===true&&p.selection_authority===false,"catalog_coverage");
 const fixed={snapshot:p.snapshot,observed_total:p.observed_total,source_observed_rows:p.source_observed_rows,excluded_rows:p.excluded_rows,coverage:p.coverage,provider_pagination_verified:p.provider_pagination_verified};
 need(!previous||equal(previous,fixed),"catalog_drift");
 const end=offset+a.length;
 need(end<=p.observed_total&&p.end_offset===end&&p.next_offset===(end<p.observed_total?end:null)&&a.length===Math.min(40,p.observed_total-offset)&&offset<=p.observed_total,"catalog_coordinates");
 const rows=a.map(r=>{need(r&&Object.keys(r).every(k=>["id","path","execution","size"].includes(k))&&typeof r.id==="string"&&r.id.length>0&&r.id.length<=1024&&typeof r.path==="string"&&r.path.length>0&&r.path.length<=512&&!r.id.includes("://")&&!r.path.includes("://")&&!seen.has(r.id),"catalog_row");need(r.execution===undefined||Number.isSafeInteger(r.execution)&&r.execution>=0&&r.execution<=10000,"catalog_execution");need(r.size===undefined||Number.isSafeInteger(r.size)&&r.size>=0,"catalog_size");seen.add(r.id);return r;});
 return {fixed,rows,next:p.next_offset};
}

async function pairedCatalog(client,scope,job){
 let offset=0,fixed=null,pages=0;const webSeen=new Set(),mcpSeen=new Set(),rows=[];
 while(offset!==null){
  need(pages<25,"catalog_page_limit");
  const args={...scope,catalog_version:2,catalog_limit:40,catalog_offset:offset,...(fixed?{catalog_snapshot:fixed.snapshot}:{})};
  const web=await client.read("/api/v1/jobs/"+job+"/artifacts",args),mcp=await client.rpc("list_job_artifacts",{...args,job_id:job});
  const a=pageShape(web,scope,job,offset,fixed,webSeen),b=pageShape(mcp,scope,job,offset,fixed,mcpSeen);
  need(equal(a,b),"catalog_transport_mismatch");fixed=a.fixed;rows.push(...a.rows);offset=a.next;pages++;
 }
 need(rows.length===fixed.observed_total,"catalog_incomplete_observation");
 return {fixed,pages,rows};
}

function textCandidate(rows){
 return rows.find(r=>/\.(xml|json|jsonl|txt|log)$/i.test(r.path)&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(r.path)&&rows.filter(x=>x.path===r.path&&(r.execution===undefined||x.execution===r.execution)).length===1);
}

function jobRefs(body,run){need(body?.run?.id===run&&Array.isArray(body.workflows),"run_detail_identity");const rows=[];for(const w of body.workflows){need(uuid(w.workflow?.id)&&Array.isArray(w.jobs),"workflow_shape");for(const j of w.jobs){need(uuid(j.id),"job_identity");rows.push([w.workflow.id,j.id]);}}need(new Set(rows.map(x=>JSON.stringify(x))).size===rows.length,"job_duplicate");return rows;}

async function audit(client,onEvidence=()=>{}){
 const wc=await client.read("/api/v1/projects",{}),mc=await client.rpc("list_projects",{}),scope=scopeOf(wc);
 need(equal(scope,scopeOf(mc)),"scope_transport_mismatch");
 const ar=await client.read("/api/v1/runs",{...scope,limit:30}),br=await client.rpc("list_recent_runs",{...scope,limit:30});
 const runRows=x=>{need(Array.isArray(x?.runs)&&x.runs.length>0&&x.runs.length<=30&&x.runs.every(r=>uuid(r.id)&&typeof r.status==="string"),"run_list_shape");return x.runs.map(r=>[r.id,r.status]);};
 need(equal(runRows(ar),runRows(br)),"run_transport_mismatch");
 const chosen=["failed","success"].map(status=>ar.runs.find(r=>r.status===status));need(chosen.every(Boolean),"run_fixture_missing");
 const jobs=[];for(const r of chosen){const a=await client.read("/api/v1/runs/"+r.id,scope),b=await client.rpc("get_run_details",{...scope,run_id:r.id}),x=jobRefs(a,r.id),y=jobRefs(b,r.id);need(equal(x,y),"job_transport_mismatch");for(const [,id] of x)if(jobs.length<4&&!jobs.includes(id))jobs.push(id);}
 need(jobs.length>0,"job_fixture_missing");
 const report={runs:ar.runs.length,run_details:chosen.length,catalogs:[],text_verified:false,log_verified:false,large_catalog_verified:false,complete:false};const observe=()=>onEvidence(JSON.parse(JSON.stringify(report)));observe();
 for(const job of jobs){
  // The legacy request is a diagnostic control on the native 2.0 candidate only.
  // Never send provider traffic to the old runtime or retry auth/throttle errors.
  const legacy=await client.legacy("/api/v1/jobs/"+job+"/artifacts",scope);
  need(legacy?.http===200||legacy?.http===502,"legacy_catalog_status");
  const itemReport={legacy_http:legacy.http,legacy_code:legacy.code??null,legacy_class:legacy.classification??null,legacy_upstream_http:legacy.upstream_http??null};
  report.catalogs.push(itemReport);observe();
  need(legacy.upstream_http===null||legacy.upstream_http===undefined,"typed_provider_outage");
  const c=await pairedCatalog(client,scope,job);
  const p=c.fixed;Object.assign(itemReport,{pages:c.pages,observed_rows:p.observed_total,source_rows:p.source_observed_rows,excluded_rows:p.excluded_rows,coverage:p.coverage});observe();
  if(p.source_observed_rows>100&&p.provider_pagination_verified&&p.observed_total===c.rows.length)report.large_catalog_verified=true;
  const item=textCandidate(c.rows);
  if(!report.text_verified&&item&&(p.source_observed_rows<=100||p.provider_pagination_verified)){
   const params={...scope,artifact_path:item.path,...(item.execution===undefined?{}:{execution:item.execution}),max_chars:4000};
   const a=await client.read("/api/v1/jobs/"+job+"/artifact",params),b=await client.rpc("get_job_artifact",{...params,job_id:job});
   need(a.job_id===job&&b.job_id===job&&a.artifact_path===item.path&&b.artifact_path===item.path&&typeof a.content==="string"&&a.content.length>0&&a.content.length<=4000&&a.content===b.content&&a.truncated===b.truncated&&a.execution===b.execution&&(item.execution===undefined||a.execution===item.execution),"artifact_text_parity");
   report.text_verified=true;report.text_chars=a.content.length;report.text_truncated=a.truncated===true;observe();
  }
  if(!report.log_verified){
   const a=await client.read("/api/v1/jobs/"+job,scope),b=await client.rpc("get_job_details",{...scope,job_id:job});
   need(a.job_id===job&&b.job_id===job&&a.job?.id===job&&b.job?.id===job,"job_detail_identity");
   const steps=x=>(x.job.steps||[]).flatMap(s=>(s.actions||[]).map(t=>({step:t.stepNumber,execution:s.execution,exitCode:t.exitCode}))).filter(t=>Number.isSafeInteger(t.step)&&t.step>=0&&Number.isSafeInteger(t.execution)&&t.execution>=0);
   const x=steps(a),y=steps(b);need(equal(x,y),"job_steps_parity");
   if(x.length){const step=x.find(s=>s.exitCode!==undefined&&s.exitCode!==0)||x[0],args={...scope,step_num:step.step,execution:step.execution,stream:"stdout",max_chars:4000};
    const l=await client.read("/api/v1/jobs/"+job+"/logs",args),m=await client.rpc("get_job_logs",{...args,job_id:job});need(l.job_id===job&&m.job_id===job&&typeof l.output==="string"&&l.output.length<=4000&&l.output===m.output&&l.truncated===m.truncated,"log_parity");if(l.output.length){report.log_verified=true;report.log_chars=l.output.length;report.log_truncated=l.truncated===true;observe();}
   }
  }
  if(report.text_verified&&report.log_verified&&report.large_catalog_verified)break;
 }
 report.complete=report.text_verified&&report.log_verified&&report.large_catalog_verified;observe();return report;
}

async function selfTest(){
 const scope={project_id:"znect-build",connection_id:"build-circleci"},job="123e4567-e89b-42d3-a456-426614174003",snap="a".repeat(64),rows=Array.from({length:121},(_,i)=>({id:"row"+i,path:"build/file-"+i+".txt",execution:0,size:32}));
 const response=(args,mutate=x=>x)=>{const offset=args.catalog_offset,a=rows.slice(offset,offset+40),end=offset+a.length;return mutate({job_id:job,...scope,read_only:true,artifacts:a,artifact_catalog:{format:"artifact-catalog-v2",snapshot:snap,offset,end_offset:end,next_offset:end<rows.length?end:null,page_limit:40,observed_total:rows.length,source_observed_rows:rows.length,excluded_rows:0,coverage:"provider_pagination_end_observed",provider_pagination_verified:true,provider_catalog_complete:false,stateless_refetch:true,selection_authority:false}});};
 const mock=(mutate=x=>x)=>({read:async(p,a)=>response(a),rpc:async(n,a)=>response(a,x=>mutate(x,a))});
 let count=0;const ok=(v)=>{need(v,"self_test_failed");count++;};
 const got=await pairedCatalog(mock(),scope,job);ok(got.pages===4&&got.rows.length===121&&got.fixed.provider_pagination_verified);
 for(const mutate of [(x)=>({...x,project_id:"wrong"}),(x)=>({...x,artifacts:x.artifacts.map((r,i)=>i===0?{...r,url:"https://example.invalid"}:r)}),(x,a)=>a.catalog_offset>0?{...x,artifact_catalog:{...x.artifact_catalog,snapshot:"b".repeat(64)}}:x,(x)=>({...x,artifact_catalog:{...x.artifact_catalog,next_offset:0}}),(x,a)=>a.catalog_offset>0?{...x,artifacts:[{...x.artifacts[0],id:"row0"},...x.artifacts.slice(1)]}:x,(x)=>({...x,artifact_catalog:{...x.artifact_catalog,provider_catalog_complete:true}}),(x)=>({...x,artifact_catalog:{...x.artifact_catalog,source_observed_rows:1001}}),(x)=>({...x,artifacts:x.artifacts.map((r,i)=>i===0?{...r,path:"different.txt"}:r)})]){
  let rejected=false;try{await pairedCatalog(mock(mutate),scope,job);}catch{rejected=true;}ok(rejected);
 }
 ok(textCandidate([{id:"a",path:"build/token.txt"},{id:"b",path:"build/report.json",execution:0}])?.id==="b");
 ok(textCandidate([{id:"a",path:"same.txt",execution:0},{id:"b",path:"same.txt",execution:0}])===undefined);
 ok(equal(scopeOf({projects:[{id:"znect-build",connections:[{id:"build-circleci",provider:"circleci"}]}]}),scope));
 let denied=false;try{scopeOf({projects:[{id:"znect-build",connections:[{id:"a1",provider:"circleci"},{id:"a2",provider:"circleci"}]}]});}catch{denied=true;}ok(denied);
 return count;
}

export {audit,pairedCatalog,selfTest};
