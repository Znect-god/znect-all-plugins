// VE-09: exact-scope, data-only checkout/config reconciliation.
// Inputs must originate from the existing authorized provider reader and
// independent immutable command pins. This helper does not authenticate
// inputs, access credentials, make requests, issue claims, or dispatch jobs.
import {verifyConfiguredRevision} from "./configured-relay.mjs";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA=/^[a-f0-9]{40}$/;
const REPO="znect-god/znect-build";
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const match=(r,x)=>typeof x==="string"&&r.test(x);
const require=(ok,code)=>{if(!ok)throw new Error("Vector checkout reconciliation: "+code);};
const missing=x=>x===undefined||x===null;
const subject=x=>typeof x==="string"&&x.length>0&&x.length<=512&&!/[\x00-\x1f\x7f]/.test(x);
const repoMatches=x=>typeof x==="string"&&x.toLowerCase()===REPO;

export function reconcileVectorCheckout({scope,projectSlug,pin,run,pipeline,values}){
 require(record(scope)&&scope.projectId==="znect-build"&&scope.connectionId==="circleci-main","scope");
 require(record(pin)&&match(UUID,pin.pipelineId)&&pin.branch==="main"&&match(SHA,pin.revision)&&subject(pin.subject),"pin");
 require(typeof projectSlug==="string"&&(/^(?:gh|github)\/znect-god\/znect-build$/i.test(projectSlug)||
    /^circleci\/[a-zA-Z0-9_-]{1,100}\/[a-zA-Z0-9_-]{1,100}$/.test(projectSlug)),"project_slug");
 require(record(run)&&run.id===pin.pipelineId&&run.projectId===scope.projectId&&record(pipeline)&&pipeline.id===pin.pipelineId&&record(values),"pipeline");
 const owner=values["pipeline.git.repo_owner"],name=values["pipeline.git.repo_name"];
 const branch=values["pipeline.git.branch"],revision=values["pipeline.git.revision"],title=values["pipeline.git.commit.subject"];
 require(values["pipeline.id"]===pin.pipelineId&&typeof owner==="string"&&typeof name==="string"&&repoMatches(owner+"/"+name),"values_repository");
 require(branch===pin.branch&&revision===pin.revision&&title===pin.subject&&
    (missing(values["pipeline.git.tag"])||values["pipeline.git.tag"]===""),"values_checkout");
 // Recover only absent catalog hints from independent provider values. Never
 // replace a contradictory hint, including an empty branch or wrong subject.
 require((missing(run.branch)||run.branch===branch)&&(missing(run.commitMessage)||run.commitMessage===title),"catalog_conflict");
 const observed={...run,branch,commitSha:missing(run.commitSha)?undefined:run.commitSha};
 // The existing relay verifier validates project slug, v2 VCS and v3 SHA
 // corroboration. Reject empty hints rather than treating them as proof.
 require(missing(run.commitSha)||(typeof run.commitSha==="string"&&/^[a-f0-9]{7,40}$/i.test(run.commitSha)),"catalog_revision");
 const resolved=verifyConfiguredRevision({run:observed,pipeline,values,route:{project_id:scope.projectId,recipe_repository:REPO},projectSlug});
 require(resolved===revision,"revision_conflict");
 // Checkout provenance is distinct from config provenance. Explicitly
 // reject contradictory config metadata and label missing fields incomplete.
 const checks=[
   ["pipeline.config.repository.name",repoMatches],
   ["pipeline.config.ref",x=>x==="refs/heads/main"],
   ["pipeline.config.sha",x=>x===revision],
   ["pipeline.config.file_path",x=>x===".circleci/config.yml"]
 ];
 for(const [key,check] of checks)if(!missing(values[key]))require(check(values[key]),"config_conflict");
 const configVerified=checks.every(([key,check])=>!missing(values[key])&&check(values[key]));
 const event=values["pipeline.event.name"];
 if(!missing(event))require(event==="push","event_conflict");
 const triggerChecks=[
   ["pipeline.event.github.after",x=>x===revision],
   ["pipeline.event.github.ref",x=>x==="refs/heads/main"],
   ["pipeline.event.github.repository.name",x=>typeof x==="string"&&x.toLowerCase()==="znect-build"],
   ["pipeline.event.github.repository.owner.login",x=>typeof x==="string"&&x.toLowerCase()==="znect-god"]
 ];
 for(const [key,check] of triggerChecks)if(!missing(values[key]))require(check(values[key]),"trigger_conflict");
 const triggerVerified=event==="push"&&triggerChecks.every(([key,check])=>!missing(values[key])&&check(values[key]));
 return Object.freeze({pipeline_id:pin.pipelineId,branch,revision,subject:title,
   checkout_verified:true,config_verified:configVerified,push_observed:event==="push",
   trigger_verified:triggerVerified,claim_eligible:false});
}
