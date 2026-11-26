// Shared browser diagnostic path construction and response validation, executed in VM tests.
export const JOB_DIAGNOSTICS_HELPERS=String.raw`
function validJobId(id){return typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);}
function jobInteger(n,max){return Number.isSafeInteger(n)&&n>=0&&n<=max;}
function diagnosticArtifactPath(path){return typeof path==="string"&&path.length<=512&&/\.(?:xml|json|jsonl|txt|log)$/i.test(path)&&!path.split("/").some(function(p){return !p||p==="."||p==="..";})&&!/[\\\u0000-\u001f\u007f]/.test(path)&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(path);}
function jobDiagnosticPath(id,project,connection,operation,choice){
 if(!validJobId(id)||typeof project!=="string"||!project||typeof connection!=="string"||!connection||!["details","logs","tests","artifacts","artifact"].includes(operation))throw Error("Invalid job selection.");
 var query=new URLSearchParams({project_id:project,connection_id:connection});
 if(operation==="logs"){
   if(!choice||!jobInteger(choice.step,100000)||!jobInteger(choice.execution,10000)||!["stdout","stderr"].includes(choice.stream))throw Error("Invalid diagnostic selection.");
   query.set("step_num",String(choice.step));query.set("execution",String(choice.execution));query.set("stream",choice.stream);
 }
 if(operation==="artifact"){
   if(!choice||!diagnosticArtifactPath(choice.path)||(choice.execution!==undefined&&!jobInteger(choice.execution,10000)))throw Error("Invalid diagnostic selection.");
   query.set("artifact_path",choice.path);if(choice.execution!==undefined)query.set("execution",String(choice.execution));
 }
 if(["logs","tests","artifact"].includes(operation))query.set("max_chars","30000");
 return "/api/v1/jobs/"+encodeURIComponent(id)+(operation==="details"?"":"/"+operation)+"?"+query.toString();
}
function validateJobResponse(data,id,project,connection,operation,choice){
 if(!data||data.job_id!==id||data.project_id!==project||data.connection_id!==connection||data.read_only!==true||data.data_trust!=="untrusted_ci_output")throw Error("Diagnostic identity mismatch.");
 if(operation==="details"&&data.job?.id!==id)throw Error("Diagnostic identity mismatch.");
 if(operation==="logs"&&(data.step_num!==choice.step||data.execution!==choice.execution||data.stream!==choice.stream))throw Error("Diagnostic identity mismatch.");
 if(operation==="artifact"&&(data.artifact_path!==choice.path||(choice.execution!==undefined&&data.execution!==choice.execution)))throw Error("Diagnostic identity mismatch.");
 return data;
}
// Accept only server-owned codes and fixed shape vocabulary, never raw provider messages.
function jobFailureSummary(data){
 var codes=["job_provider_rate_limit","job_detail_identity","job_project_ownership","job_workflow_ownership","job_step_shape","job_execution_shape","job_execution_index","job_execution_steps","job_execution_limit","job_execution_array_entries","job_execution_object_keys","job_execution_outer_type","job_provider_not_found","job_provider_auth","job_provider_budget","job_detail_unavailable","circleci_rate_limited"];
 if(!data||!codes.includes(data.code))return null;
 var result={code:data.code};
 var keys=["index","execution","num","number","node_index","execution_index","parallel_execution_index","parallel_run_index","parallel_index","run_index","parallel_run","position","id","steps","actions","parallelism","job_parallelism"];
 var kinds=["absent","null","array","integer","number","object","string","boolean","other"];
 if(typeof data.job_execution_schema==="string"&&data.job_execution_schema.length<=1024){
   var fields=data.job_execution_schema.split(";");
   if(fields.length===keys.length&&fields.every(function(field,i){var pair=field.split("=");return pair.length===2&&pair[0]===keys[i]&&kinds.includes(pair[1]);}))result.job_execution_schema=data.job_execution_schema;
 }
 return result;
}
function jobLogChoices(job){
 var choices=[],seen=new Set();
 for(var step of Array.isArray(job?.steps)?job.steps:[]){
   for(var action of Array.isArray(step?.actions)?step.actions:[]){
     var n=action?.stepNumber,e=step.execution;
     if(!jobInteger(n,100000)||!jobInteger(e,10000)||seen.has(n+":"+e))continue;
     var name=typeof action.name==="string"&&action.name.trim()?action.name:typeof step.name==="string"&&step.name.trim()?step.name:"Step";
     var failed=action.isInsignificant!==true&&["failed","failure"].some(function(status){return action.outcome===status||action.status===status;});
     seen.add(n+":"+e);choices.push({step:n,execution:e,label:name.slice(0,120),...(failed?{failed:true}:{})});
   }
 }
 // Stable ordering: preserve provider order within failure/non-failure groups.
 // Apply the display cap only afterwards so late failed steps remain visible.
 return choices.sort(function(a,b){return Number(!!b.failed)-Number(!!a.failed);}).slice(0,200);
}
function jobLogChoiceLabel(item,translate){
 var tr=typeof translate==="function"?translate:function(text){return text;};
 return (item.failed?"⚠ "+tr("Failed step")+": ":"")+item.label+" · "+item.step+" / "+item.execution;
}
function jobArtifactChoices(artifacts){
 var choices=[],seen=new Set();
 for(var item of Array.isArray(artifacts)?artifacts:[]){
   if(!diagnosticArtifactPath(item?.path)||(item.execution!==undefined&&!jobInteger(item.execution,10000)))continue;
   var key=JSON.stringify([item.path,item.execution]);if(seen.has(key))continue;
   seen.add(key);choices.push({path:item.path,execution:item.execution});
   if(choices.length>=100)return choices;
 }
 return choices;
}
`;
