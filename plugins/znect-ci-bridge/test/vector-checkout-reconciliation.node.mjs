import {test} from "node:test";
import assert from "node:assert/strict";
const sha="a".repeat(40),source="b".repeat(40),runId="123e4567-e89b-42d3-a456-426614174001",wf="123e4567-e89b-42d3-a456-426614174002";
// VE-09: exercise the exact Vector scope without altering the generic relay.
import {reconcileVectorCheckout} from "../scripts/vector-checkout-reconciliation.mjs";
const vectorFixture=()=>({
 scope:{projectId:"znect-build",connectionId:"circleci-main"},
 projectSlug:"circleci/orgFixture/projectFixture",
 pin:{pipelineId:runId,branch:"main",revision:sha,subject:"Vector fixture command"},
 run:{id:runId,projectId:"znect-build"},
 pipeline:{id:runId,project_slug:"circleci/orgFixture/projectFixture"},
 values:{"pipeline.id":runId,"pipeline.git.repo_owner":"Znect-god","pipeline.git.repo_name":"znect-build",
 "pipeline.git.branch":"main","pipeline.git.revision":sha,"pipeline.git.commit.subject":"Vector fixture command",
 "pipeline.git.tag":"","pipeline.config.repository.name":"Znect-god/znect-build","pipeline.config.ref":"refs/heads/main",
 "pipeline.config.sha":sha,"pipeline.config.file_path":".circleci/config.yml","pipeline.event.name":"push","pipeline.event.github.after":sha,"pipeline.event.github.ref":"refs/heads/main",
 "pipeline.event.github.repository.name":"znect-build","pipeline.event.github.repository.owner.login":"Znect-god"}
});
test("Vector checkout resolves absent v3 metadata only from independently pinned values",()=>{
 const f=vectorFixture(),v=reconcileVectorCheckout(f);
 assert.deepEqual(v,{pipeline_id:runId,branch:"main",revision:sha,subject:f.pin.subject,checkout_verified:true,config_verified:true,push_observed:true,trigger_verified:true,claim_eligible:false});
 assert(Object.isFrozen(v));assert.equal(f.run.branch,undefined);
});
test("Vector checkout confirms abbreviated SHA and named project without changing generic verifier",()=>{
 const f=vectorFixture();f.projectSlug="gh/Znect-god/znect-build";f.pipeline.project_slug="github/znect-god/znect-build";
 f.pipeline.vcs={branch:"main",revision:sha};f.run={...f.run,branch:"main",commitSha:sha.slice(0,8),commitMessage:f.pin.subject};
 assert.equal(reconcileVectorCheckout(f).revision,sha);
});
test("Vector checkout does not promote absent config or push provenance",()=>{
 const f=vectorFixture();delete f.values["pipeline.config.sha"];delete f.values["pipeline.event.name"];
 const v=reconcileVectorCheckout(f);assert.equal(v.checkout_verified,true);assert.equal(v.config_verified,false);assert.equal(v.push_observed,false);assert.equal(v.trigger_verified,false);assert.equal(v.claim_eligible,false);
});
for(const [name,mutate] of [
 ["wrong connection",f=>f.scope.connectionId="other"],
 ["wrong pin",f=>f.pin.revision=sha.slice(0,8)],
 ["wrong pipeline",f=>f.pipeline.id=wf],
 ["wrong project slug",f=>f.pipeline.project_slug="circleci/orgFixture/other"],
 ["wrong run scope",f=>f.run.projectId="other"],
 ["wrong values ID",f=>f.values["pipeline.id"]=wf],
 ["wrong repository",f=>f.values["pipeline.git.repo_name"]="znect-pro"],
 ["missing revision",f=>delete f.values["pipeline.git.revision"]],
 ["short revision",f=>f.values["pipeline.git.revision"]=sha.slice(0,8)],
 ["wrong branch",f=>f.values["pipeline.git.branch"]="other"],
 ["wrong checkout subject",f=>f.values["pipeline.git.commit.subject"]="Other command"],
 ["tag checkout",f=>f.values["pipeline.git.tag"]="v1"],
 ["conflicting catalog branch",f=>f.run.branch="other"],
 ["empty catalog branch",f=>f.run.branch=""],
 ["conflicting catalog revision",f=>f.run.commitSha=source],
 ["empty catalog revision",f=>f.run.commitSha=""],
 ["conflicting catalog subject",f=>f.run.commitMessage="Other command"],
 ["conflicting v2 branch",f=>f.pipeline.vcs={branch:"other"}],
 ["conflicting v2 SHA",f=>f.pipeline.vcs={revision:source}],
 ["foreign config repo",f=>f.values["pipeline.config.repository.name"]="Znect-god/znect-pro"],
 ["foreign config branch",f=>f.values["pipeline.config.ref"]="refs/heads/other"],
 ["different config SHA",f=>f.values["pipeline.config.sha"]=source],
 ["different config path",f=>f.values["pipeline.config.file_path"]=".circleci/other.yml"],
 ["non-push event",f=>f.values["pipeline.event.name"]="api"],
 ["different push SHA",f=>f.values["pipeline.event.github.after"]=source],
 ["different push ref",f=>f.values["pipeline.event.github.ref"]="refs/heads/other"],
 ["foreign push repo",f=>f.values["pipeline.event.github.repository.name"]="znect-pro"],
 ["foreign push owner",f=>f.values["pipeline.event.github.repository.owner.login"]="other"]
])test("Vector checkout refuses "+name,()=>{
 const f=vectorFixture();mutate(f);assert.throws(()=>reconcileVectorCheckout(f));
});

test("Vector checkout does not infer a missing push field from checkout",()=>{const f=vectorFixture();delete f.values["pipeline.event.github.after"];const v=reconcileVectorCheckout(f);assert.equal(v.push_observed,true);assert.equal(v.trigger_verified,false);assert.equal(v.claim_eligible,false);});
