// Opt-in external repair contribution. No GitHub or CI credential in this path.
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {constants,openSync,fstatSync,readFileSync,closeSync,writeFileSync,fsyncSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const MAX=8192, HEX=/^[a-f0-9]{64}$/, SHA=/^[a-f0-9]{40}$/;
const categories=new Set(['configuration','dependency','compilation','test','network','resource','permission','infrastructure','security']);
const tools=new Set(['gradle','jdk','android-sdk','node','npm','typescript','python','rust','cmake','git','circleci','github-actions','other']);
const sensitive=/(?:https?[:/]|www\.|(?:gh[pousr]_|github_pat_|sk-|AKIA|ASIA)|(?:password|passwd|secret|token|private.key|authorization|bearer)\s*[:= ]|[A-Za-z0-9_+/-]{28,}|(?:^|\s)(?:\/|[A-Za-z]:\/)|\.git\b|\b(?:\d{1,3}\.){3}\d{1,3}\b)/i;
const text=/^[A-Za-z0-9][A-Za-z0-9 ,.;:()_+/-]{0,319}$/;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===keys.split(' ').sort().join('|');
const need=ok=>{if(!ok)throw Error('repair_contribution_rejected')};
const match=(r,x)=>typeof x==='string'&&x===x.trim()&&r.test(x);
const hash=x=>createHash('sha256').update(x).digest('hex');
const canonical=x=>JSON.stringify(Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0)));
export function validateCard(c){
 need(exact(c,'schema submission_id consent provider category signature tool version symptom remedy verification limitations'));
 need(c.schema===1&&c.consent==='repair-opt-in-v1'&&match(HEX,c.submission_id));
 need(['circleci','github-actions'].includes(c.provider)&&categories.has(c.category)&&tools.has(c.tool));
 need(match(/^[a-z][a-z0-9_-]{2,63}$/,c.signature)&&c.signature===c.signature.trim()&&!sensitive.test(c.signature));
 need(match(/^(?:[0-9]{1,4}(?:\.[0-9]{1,4}){0,3}|unknown)$/,c.version)&&c.version===c.version.trim());
 for(const field of ['symptom','remedy','verification','limitations'])need(match(text,c[field])&&c[field]===c[field].trim()&&!sensitive.test(c[field]));
 return c;
}
function validateRun(r){
 need(exact(r,'provider repository check revision run_id result tests_passed'));
 need(['circleci','github-actions'].includes(r.provider)&&match(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/,r.repository));
 need(match(/^[A-Za-z0-9_.:/ -]{1,160}$/,r.check)&&match(SHA,r.revision)&&match(/^[A-Za-z0-9_.:-]{1,160}$/,r.run_id));
 need(['failure','success'].includes(r.result)&&typeof r.tests_passed==='boolean');
}
function origin(value){
 need(typeof value==='string'&&value.length<=512);
 const u=new URL(value);need(u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash&&u.origin===value);
 return u.origin;
}
export function previewRepair(input){
 need(exact(input,'enabled origin before after authorization knowledge')&&input.enabled===true&&input.authorization==='owner-approved-sharing');
 validateRun(input.before);validateRun(input.after);
 const a=input.before,b=input.after;
 need(a.provider===b.provider&&a.repository===b.repository&&a.check===b.check&&a.revision!==b.revision&&a.run_id!==b.run_id&&a.result==='failure'&&!a.tests_passed&&b.result==='success'&&b.tests_passed);
 need(exact(input.knowledge,'category signature tool version symptom remedy verification limitations'));
 const card=validateCard({schema:1,submission_id:randomBytes(32).toString('hex'),consent:'repair-opt-in-v1',provider:a.provider,...input.knowledge});
 // A user-entered summary must not accidentally copy known private identifiers.
 const prose=[card.signature,card.symptom,card.remedy,card.verification,card.limitations].join(' ').toLowerCase();
 const privateIds=[a.repository,...a.repository.split('/'),a.check,a.revision,b.revision,a.run_id,b.run_id].map(x=>x.toLowerCase()).filter(x=>x.length>=6);
 need(privateIds.every(x=>!prose.includes(x)));
 return {origin:origin(input.origin),card};
}
export function reviewDigest(preview){
 need(exact(preview,'origin card'));return hash(origin(preview.origin)+'\n'+canonical(validateCard(preview.card)));
}
export async function submitRepair(preview,approvedDigest,token,transport=fetch){
 const d=reviewDigest(preview);need(match(HEX,approvedDigest)&&timingSafeEqual(Buffer.from(d),Buffer.from(approvedDigest)));
 need(match(/^[A-Za-z0-9_-]{43,128}$/,token));
 const body=canonical(preview.card);need(Buffer.byteLength(body)<=MAX&&!body.includes(token)&&!preview.origin.includes(token));
 const signal=AbortSignal.timeout(10000);
 const response=await transport(preview.origin+'/v1/repairs',{method:'POST',headers:{'content-type':'application/json','authorization':'Bearer '+token},body,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal});
 if(![200,202].includes(response.status)||response.headers.get('content-type')?.split(';')[0]!=='application/json'){void response.body?.cancel().catch(()=>{});need(false);}
 const reader=response.body?.getReader();need(reader);const chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;need(size<=512);chunks.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 signal.throwIfAborted();const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));need(exact(result,'status receipt')&&result.status==='quarantined'&&match(HEX,result.receipt));
 return result;
}
function privateJson(path){
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const s=fstatSync(fd);need(s.isFile()&&s.uid===process.getuid()&&!(s.mode&0o077)&&s.nlink===1&&s.size<=MAX);const raw=readFileSync(fd);need(raw.length<=MAX);return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}finally{closeSync(fd);}
}
function savePrivate(path,value){const fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);try{writeFileSync(fd,JSON.stringify(value)+'\n');fsyncSync(fd);}finally{closeSync(fd);}}
// Read-only evidence preparation from the existing authenticated Web API.
// A complete observed test set is not proof of causal correctness or suite coverage.
const ciId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const scopeId=/^[a-z0-9][a-z0-9-]{1,62}$/;
const safeLabel=x=>typeof x==='string'&&x.length>0&&x.length<=160&&x===x.trim()&&!/[\x00-\x1f\x7f]|\[REDACTED/i.test(x);
const passed=x=>x==='success'||x==='succeeded';
const failed=x=>x==='failed'||x==='failure';
const testPassed=x=>['success','passed','pass'].includes(x);
const testFailed=x=>['failure','failed','error'].includes(x);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const evidenceFail=code=>{throw Error(code)};
function usableBudget(value){return obj(value)&&value.limit_reached===false&&value.upstream_rate_limited===false;}
async function readEvidenceJson(transport,url,token,signal){
 const r=await transport(url,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal});
 if(r.status!==200||r.headers.get('content-type')?.split(';')[0]!=='application/json'){
  await r.body?.cancel().catch(()=>{});evidenceFail(r.status===429?'repair_evidence_rate_limited':'repair_evidence_unavailable');
 }
 const reader=r.body?.getReader();need(reader);const chunks=[];let n=0;
 try{for(;;){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;n+=value.byteLength;need(n<=512*1024);chunks.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 signal.throwIfAborted();const d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
 need(obj(d)&&d.response_truncated!==true&&usableBudget(d.network_budget));return d;
}
function circleRunEvidence(data,scope,id,expected){
 need(data.project?.id===scope.project_id&&data.project?.provider==='circleci'&&data.connection?.id===scope.connection_id&&data.connection?.provider==='circleci');
 const r=data.run,s=data.diagnostics_summary;
 need(obj(r)&&r.id===id&&r.projectId===scope.project_id&&r.providerPhase==='ended'&&(expected==='failure'?failed(r.status):passed(r.status))&&match(SHA,r.commitSha)&&safeLabel(r.branch)&&typeof r.createdAt==='string'&&Number.isFinite(Date.parse(r.createdAt)));
 need(obj(s)&&s.incomplete===false&&s.workflows_truncated===false&&s.jobs_truncated===false&&s.jobs_unavailable===false&&Array.isArray(data.workflows)&&data.workflows.length>0&&data.workflows.length<=10&&s.workflows_total===data.workflows.length&&s.workflows_inspected===data.workflows.length);
 const groups=new Set(),ids=new Set(),workflows=new Set(),inventory=[];let target;
 for(const row of data.workflows){
  const w=row?.workflow;need(obj(w)&&match(ciId,w.id)&&w.runId===id&&safeLabel(w.name)&&!groups.has(w.name)&&!workflows.has(w.id));groups.add(w.name);workflows.add(w.id);
  need(row.jobs_status==='available'&&row.jobs_truncated===false&&Array.isArray(row.jobs)&&row.jobs.length>0&&row.jobs.length<=40&&row.jobs_total===row.jobs.length);
  const names=new Set();for(const j of row.jobs){
   need(obj(j)&&match(ciId,j.id)&&j.projectId===scope.project_id&&j.runId===id&&j.workflowId===w.id&&safeLabel(j.name)&&!names.has(j.name)&&!ids.has(j.id));names.add(j.name);ids.add(j.id);
   const selected=w.name===scope.workflow_name&&j.name===scope.job_name;
   need(selected&&expected==='failure'?failed(j.status):passed(j.status));
   if(selected){need(!target);target=j.id;}
   inventory.push([w.name,j.name,w.id,j.id,j.status]);
  }
 }
 need(target);inventory.sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:JSON.stringify(a)>JSON.stringify(b)?1:0);
 return {id,revision:r.commitSha,branch:r.branch,createdAt:r.createdAt,target,inventory};
}
function circleTestEvidence(data,scope,id,expected){
 need(data.job_id===id&&data.project_id===scope.project_id&&data.connection_id===scope.connection_id&&data.read_only===true&&data.data_trust==='untrusted_ci_output'&&data.format==='jsonl'&&data.truncated===false&&typeof data.results==='string'&&data.results.length<=40000&&!/\[REDACTED/i.test(data.results));
 const rows=new Map();let failures=0;
 for(const line of data.results.split(/\r?\n/)){
  if(!line.trim())continue;
  const t=JSON.parse(line);need(obj(t)&&safeLabel(t.name));
  // The provider text is untrusted. Reject ambiguous duplicate keys (including nested keys).
  const keys=new Set();for(const m of line.matchAll(/"(?:[^"\\]|\\.)*"/g)){
   if(/^\s*:/.test(line.slice(m.index+m[0].length))){const k=JSON.parse(m[0]);need(!keys.has(k));keys.add(k);}
  }
  const cls=t.classname??t.className??'',file=t.file??'',execution=t.execution??null;
  need((cls===''||safeLabel(cls))&&(file===''||safeLabel(file))&&(t.execution===undefined||Number.isSafeInteger(execution)&&execution>=0&&execution<=10000));
  if(t.classname!==undefined&&t.className!==undefined)need(t.classname===t.className);
  const state=t.result??t.status;need(typeof state==='string'&&(testPassed(state)||testFailed(state)));if(t.result!==undefined&&t.status!==undefined)need(t.result===t.status);
  const key=JSON.stringify([cls,t.name,file,execution]);need(!rows.has(key)&&rows.size<10000);
  const status=testPassed(state)?'passed':'failed';if(status==='failed')failures++;rows.set(key,status);
 }
 need(rows.size>0&&(expected==='failure'?failures>0:failures===0));
 return [...rows].sort(([a],[b])=>a<b?-1:a>b?1:0);
}
export async function collectRepairPreview(input,webToken,transport=fetch){
 need(exact(input,'enabled origin authorization bridge_origin repository scope knowledge')&&input.enabled===true&&input.authorization==='owner-approved-sharing');
 const scope=input.scope;need(exact(scope,'provider project_id connection_id before_run_id after_run_id workflow_name job_name'));
 if(scope.provider!=='circleci')evidenceFail('repair_evidence_job_test_scope_unavailable');
 need(match(scopeId,scope.project_id)&&match(scopeId,scope.connection_id)&&match(ciId,scope.before_run_id)&&match(ciId,scope.after_run_id)&&scope.before_run_id!==scope.after_run_id&&safeLabel(scope.workflow_name)&&safeLabel(scope.job_name));
 need(match(/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/,input.repository)&&exact(input.knowledge,'category signature tool version symptom remedy limitations')&&match(text,input.knowledge.limitations)&&!sensitive.test(input.knowledge.limitations));
 const bridge=origin(input.bridge_origin),destination=origin(input.origin);need(bridge!==destination&&typeof webToken==='string'&&webToken.length>=16&&webToken.length<=512&&!/\s/.test(webToken));
 need(!JSON.stringify(input).toLowerCase().includes(webToken.toLowerCase()));
 const query=new URLSearchParams({project_id:scope.project_id,connection_id:scope.connection_id});const signal=AbortSignal.timeout(45000);
 const get=(path,q=query)=>readEvidenceJson(transport,bridge+path+'?'+q.toString(),webToken,signal);
 const readRun=async(id,status)=>circleRunEvidence(await get('/api/v1/runs/'+id),scope,id,status);
 const readTests=async(id,status)=>{const q=new URLSearchParams(query);q.set('max_chars','40000');return circleTestEvidence(await get('/api/v1/jobs/'+id+'/tests',q),scope,id,status);};
 const before=await readRun(scope.before_run_id,'failure'),after=await readRun(scope.after_run_id,'success');
 need(before.revision!==after.revision&&before.branch===after.branch&&Date.parse(before.createdAt)<Date.parse(after.createdAt)&&before.target!==after.target);
 const names=x=>x.inventory.map(row=>row.slice(0,2));need(JSON.stringify(names(before))===JSON.stringify(names(after)));
 const priorIds=new Set(before.inventory.flatMap(row=>row.slice(2,4)));need(after.inventory.every(row=>!priorIds.has(row[2])&&!priorIds.has(row[3])));
 const a=await readTests(before.target,'failure'),b=await readTests(after.target,'success');need(JSON.stringify(a.map(x=>x[0]))===JSON.stringify(b.map(x=>x[0])));
 // Re-read both run inventories and tests to reject observed drift (not an immutable snapshot).
 need(JSON.stringify(await readRun(before.id,'failure'))===JSON.stringify(before));need(JSON.stringify(await readRun(after.id,'success'))===JSON.stringify(after));
 need(JSON.stringify(await readTests(before.target,'failure'))===JSON.stringify(a));need(JSON.stringify(await readTests(after.target,'success'))===JSON.stringify(b));
 const check=scope.workflow_name+'/'+scope.job_name;
 const knowledge={...input.knowledge,verification:'Same job reported matching observed test identities and failure to success',limitations:input.knowledge.limitations+'; observed records only, independent review required'};
 const result=previewRepair({enabled:true,origin:destination,authorization:input.authorization,before:{provider:'circleci',repository:input.repository,check,revision:before.revision,run_id:before.id,result:'failure',tests_passed:false},after:{provider:'circleci',repository:input.repository,check,revision:after.revision,run_id:after.id,result:'success',tests_passed:true},knowledge});
 const prose=[result.card.signature,result.card.symptom,result.card.remedy,result.card.verification,result.card.limitations].join(' ').toLowerCase();
 const privateValues=[scope.project_id,scope.connection_id,scope.workflow_name,scope.job_name,before.branch,...before.inventory.flatMap(row=>row.slice(0,4)),...after.inventory.flatMap(row=>row.slice(0,4)),...a.flatMap(row=>JSON.parse(row[0]).slice(0,3)),webToken].filter(x=>x.length>=6);
 need(privateValues.every(x=>!prose.includes(x.toLowerCase()))&&!JSON.stringify(result).includes(webToken));
 return result;
}
async function main(){
 const [mode,input,extra]=process.argv.slice(2);
 if(mode==='review'){need(process.argv.length===4&&input);const p=privateJson(input);console.log(JSON.stringify({status:'review_required',origin:p.origin,card:p.card,digest:reviewDigest(p)},null,2));return;}
 need(process.argv.length===5&&input&&extra);
 if(mode==='preview'){const p=previewRepair(privateJson(input));savePrivate(extra,p);console.log(JSON.stringify({status:'review_required',digest:reviewDigest(p),output:'private_preview_file'}));}
 else if(mode==='prepare'){need(!process.env.ZNECT_REPAIR_TOKEN||process.env.ZNECT_REPAIR_TOKEN!==process.env.ZNECT_WEB_TOKEN);const p=await collectRepairPreview(privateJson(input),process.env.ZNECT_WEB_TOKEN);savePrivate(extra,p);console.log(JSON.stringify({status:'review_required',digest:reviewDigest(p),output:'private_preview_file'}));}
 else if(mode==='submit'){need(!process.env.ZNECT_WEB_TOKEN||process.env.ZNECT_REPAIR_TOKEN!==process.env.ZNECT_WEB_TOKEN);const result=await submitRepair(privateJson(input),extra,process.env.ZNECT_REPAIR_TOKEN);console.log(JSON.stringify(result));}
 else need(false);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(()=>{console.error('repair_contribution_rejected');process.exitCode=2;});
