// Trusted bounded selection of one terminal run for an existing exact approved
// immutable binding. Candidate short revisions only narrow selection; the
// existing independent full-revision receipt must still verify identity.
import {ownerEnrollmentLogicalKey} from "./configured-relay.mjs";
const terminal=new Set(["success","succeeded","failed","failure","canceled","cancelled","not_run"]);
const uuid=x=>typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const need=(v,code="owner_relay_terminal_selection")=>{if(!v)throw Error(code);};
const iso=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x;
export async function selectOwnerEnrollmentTerminal({enrollment,policy,now,readRuns,lookup}){
 need(Array.isArray(enrollment?.bindings)&&enrollment.bindings.length>0&&enrollment.bindings.length<=16&&Number.isSafeInteger(now)&&now>=0&&typeof readRuns==="function"&&typeof lookup==="function");
 // One binding per scheduled enrollment tick. Stable ordering and half-minute
 // index offset avoid starving even-sized sets when legacy/enrollment alternate.
 const bindings=[...enrollment.bindings].sort((a,b)=>(a.route_id+":"+a.recipe_sha).localeCompare(b.route_id+":"+b.recipe_sha));
 const binding=bindings[Math.floor(now/120000)%bindings.length],route=policy.routes.find(r=>r.id===binding.route_id);
 need(route?.mode==="strict"&&route.branches?.length===1&&route.branch_prefixes.length===0&&route.recipe_bindings?.filter(b=>b.recipe_sha===binding.recipe_sha).length===1);
 const result=await readRuns(route);
 need(result?.project?.id===route.project_id&&result.project.provider==="circleci"&&result.response_truncated!==true&&Array.isArray(result.runs)&&result.runs.length<=30);
 const seen=new Set(),candidates=[];
 for(const run of result.runs){
  need(uuid(run?.id)&&run.projectId===route.project_id&&!seen.has(run.id));seen.add(run.id);
  if(run.providerPhase!=="ended"||!terminal.has(run.status)||run.branch!==route.branches[0]||!iso(run.createdAt))continue;
  const time=Date.parse(run.createdAt);if(time>now||now-time>=86400000)continue;
  if(typeof run.commitSha!=="string"||!/^[a-f0-9]{7,40}$/.test(run.commitSha))continue;
  const matching=route.recipe_bindings.filter(b=>b.recipe_sha.startsWith(run.commitSha));
  if(matching.length!==1||matching[0].recipe_sha!==binding.recipe_sha)continue;
  candidates.push({run_id:run.id,time});
 }
 // Oldest observable within the bounded 30-row sample first. No claim this is
 // a complete provider inventory. Skip prior durable delivery/reservation
 // without reading detailed provider metadata each time.
 candidates.sort((a,b)=>a.time-b.time||a.run_id.localeCompare(b.run_id));
 for(const candidate of candidates){
  const selection={route_id:route.id,recipe_sha:binding.recipe_sha,run_id:candidate.run_id},key=ownerEnrollmentLogicalKey(enrollment,selection);
  const prior=await lookup(selection);
  need(prior?.logical_key===key&&["new","already_published","reconcile_required"].includes(prior.status));
  if(prior.status==="new")return selection;
 }
 return null;
}
