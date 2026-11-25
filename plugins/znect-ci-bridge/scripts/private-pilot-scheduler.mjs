// Optional, expiring single-pilot selector. No network or writes unless enabled.
const SHA=/^[a-f0-9]{40}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUEST=/^[a-z0-9][a-z0-9-]{7,79}$/;
const BRANCH="work/forge-0.7.0-apk-artifact";
const MAX_WINDOW=24*60*60*1000;
const TERMINAL=new Set(["success","succeeded","failed","failure","canceled","cancelled","not_run"]);
const rec=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export function parsePilot(raw,now) {
  if(typeof raw!=="string"||raw.length>2048||!Number.isFinite(now))throw Error("Invalid pilot configuration.");
  let r;try{r=JSON.parse(raw);}catch{throw Error("Invalid pilot configuration.");}
  const keys=["request_id","project_id","build_target","recipe_sha","source_sha","recipe_branch","not_before","expires_at"];
  if(!rec(r)||Object.keys(r).length!==keys.length||Object.keys(r).some(k=>!keys.includes(k))||
     r.project_id!=="znect-forge"||r.build_target!=="android-debug"||
     typeof r.request_id!=="string"||!REQUEST.test(r.request_id)||
     (r.recipe_branch!==BRANCH&&(!/^forge-[a-z0-9][a-z0-9-]{2,73}$/.test(r.request_id)||r.recipe_branch!=="requests/forge/"+r.request_id)&&
      !(/^forge-acceptance-[0-9]{8}$/.test(r.request_id)&&r.recipe_branch==="work/forge-0.7.0-once-"+r.request_id.slice(-8)))||
     typeof r.recipe_sha!=="string"||!SHA.test(r.recipe_sha)||typeof r.source_sha!=="string"||!SHA.test(r.source_sha))throw Error("Invalid pilot configuration.");
  if(typeof r.not_before!=="string"||typeof r.expires_at!=="string")throw Error("Invalid pilot window.");
  const start=Date.parse(r.not_before),end=Date.parse(r.expires_at);
  if(!Number.isFinite(start)||!Number.isFinite(end)||new Date(start).toISOString()!==r.not_before||
    new Date(end).toISOString()!==r.expires_at||end<=start||end-start>MAX_WINDOW)throw Error("Invalid pilot window.");
  if(now<start||now>=end)return null;
  return r;
}
export async function pollPilot({enabled,config,now,readRuns,publish}) {
  if(enabled!==true)return {status:"disabled"};
  const pilot=parsePilot(config,now);
  if(!pilot)return {status:"outside_window"};
  const data=await readRuns();
  if(!rec(data)||data.project?.id!=="znect-build"||data.project?.provider!=="circleci"||
     data.response_truncated===true||!Array.isArray(data.runs)||data.runs.length>30)throw Error("Invalid scoped run list.");
  const start=Date.parse(pilot.not_before),end=Date.parse(pilot.expires_at);
  // Missing revision is not a match; never infer identity from a title or timestamp.
  const matches=data.runs.filter(run=>rec(run)&&run.projectId==="znect-build"&&run.commitSha===pilot.recipe_sha&&
    run.branch===pilot.recipe_branch&&typeof run.createdAt==="string"&&Number.isFinite(Date.parse(run.createdAt))&&
    Date.parse(run.createdAt)>=start&&Date.parse(run.createdAt)<end&&Date.parse(run.createdAt)<=now);
  if(matches.length===0){
    const candidates=data.runs.filter(run=>rec(run)&&run.projectId==="znect-build"&&run.branch===pilot.recipe_branch&&
      typeof run.createdAt==="string"&&Number.isFinite(Date.parse(run.createdAt))&&Date.parse(run.createdAt)>=start&&
      Date.parse(run.createdAt)<end&&Date.parse(run.createdAt)<=now);
    // Only diagnose missing identity; never authorize by branch/time alone.
    return {status:candidates.some(run=>typeof run.commitSha!=="string"||!SHA.test(run.commitSha))?
      "missing_recipe_revision":candidates.length?"recipe_revision_mismatch":"awaiting_exact_run"};
  }
  if(matches.length!==1||typeof matches[0].id!=="string"||!UUID.test(matches[0].id))return {status:"ambiguous_run"};
  if(!TERMINAL.has(matches[0].status))return {status:"awaiting_terminal"};
  const request={request_id:pilot.request_id,project_id:pilot.project_id,build_target:pilot.build_target,
    recipe_sha:pilot.recipe_sha,source_sha:pilot.source_sha,run_id:matches[0].id};
  const result=await publish(request);
  return {status:result.published===true?"published":result.reason==="already_exists"?"already_exists":"not_published"};
}
