import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync} from "node:crypto";
import {parseRelayPolicy,ownerEnrollmentLogicalKey} from "../scripts/configured-relay.mjs";
import {createOwnerRecipeEnrollmentChallenge,sealedPolicyDigest} from "../scripts/sealed-relay.mjs";
import {createOwnerRelayMailbox} from "../scripts/owner-relay-mailbox.mjs";
import {selectOwnerEnrollmentTerminal} from "../scripts/owner-relay-terminal-selection.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex"),gitSha=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const now=Date.parse("2026-01-02T12:00:00.000Z"),recipe="a".repeat(40),otherRecipe="a".repeat(7)+"b".repeat(33),source="c".repeat(40),routeId="owner-central",repo="ExampleOrg/PrivateReports",branch="reports";
const policy={version:1,destination:{repository:repo,branch},routes:[{id:routeId,project_id:"example-ci",connection_id:"example-conn",recipe_repository:"ExampleOrg/Build",targets:["linux-test"],branch_prefixes:[],branches:["main"],mode:"strict",recipe_bindings:[{recipe_sha:recipe,source_sha:source,target:"linux-test",product:{id:"example-product",repository:"ExampleOrg/Product",source_ref:"work"}},{recipe_sha:otherRecipe,source_sha:"d".repeat(40),target:"linux-test",product:{id:"example-other",repository:"ExampleOrg/Other",source_ref:"work"}}]}]};
const key=generateKeyPairSync("rsa",{modulusLength:3072,publicExponent:65537}),spki=key.publicKey.export({type:"spki",format:"der"});
const normalized=parseRelayPolicy(JSON.stringify(policy)),enrollment={schema_version:1,kind:"owner_recipe_enrollment",enrollment_id:"mailbox-test-enrollment",not_before:"2026-01-02T11:00:00.000Z",expires_at:"2026-01-04T11:00:00.000Z",revoked:false,policy_sha256:sealedPolicyDigest(normalized),bindings:normalized.routes[0].recipe_bindings.map(p=>({route_id:routeId,recipe_sha:p.recipe_sha})),recipient_spki:spki.toString("base64"),recipient_sha256:hash(spki),bridge_origin:"https://bridge.example.invalid",destination_repository:repo,destination_branch:branch};
const digest=sealedPolicyDigest(enrollment),root="ci-reports/control/"+enrollment.enrollment_id+"/"+digest;
const raw=JSON.stringify(enrollment),policyRaw=JSON.stringify(policy),clone=x=>JSON.parse(JSON.stringify(x));
function fixture({drift=false,badBlob=false,redirect=false,provider=0,selectTerminal}={}){
 const files=new Map(),calls=[];let metaReads=0,writes=0;
 const set=(path,value)=>{const b=Buffer.from(JSON.stringify(value)+"\n");files.set(path,b);};
 const fetchImpl=async(url,o)=>{
  const u=new URL(url),p=u.pathname.slice(("/repos/"+repo).length);calls.push([p,o.method]);
  assert.equal(u.origin,"https://api.github.com");assert.ok(u.pathname.startsWith("/repos/"+repo));assert.equal(o.redirect,"manual");
  const headers=new Headers(o.headers);assert.equal(headers.get("authorization"),"Bearer synthetic-publisher");assert.equal(headers.has("circle-token"),false);
  if(redirect)return new Response(null,{status:302,headers:{location:"https://example.invalid"}});
  if(p===""){const change=drift&&++metaReads>=2;return Response.json({full_name:repo,private:!change,visibility:change?"public":"private",archived:false,default_branch:"main"});}
  if(p==="/branches/"+branch)return Response.json({name:branch});
  assert.ok(p.startsWith("/contents/"+root+"/"));const path=p.slice("/contents/".length);
  if(o.method==="GET"){assert.equal(u.searchParams.get("ref"),branch);const b=files.get(path);if(!b)return new Response(null,{status:404});return Response.json({type:"file",path,encoding:"base64",size:b.length,sha:badBlob?"0".repeat(40):gitSha(b),content:b.toString("base64")});}
  assert.equal(o.method,"PUT");assert.equal(files.has(path),false);const body=JSON.parse(o.body),b=Buffer.from(body.content,"base64");assert.equal(body.branch,branch);assert.equal(body.sha,undefined);writes++;files.set(path,b);return Response.json({content:{path,sha:gitSha(b)},commit:{sha:"e".repeat(40)}},{status:201});
 };
 const mailbox=createOwnerRelayMailbox({hostEnrollmentRaw:raw,policyRaw,clock:()=>now,githubToken:"synthetic-publisher",providerRequests:()=>provider,fetchImpl,selectTerminal});
 return {files,calls,set,mailbox,get writes(){return writes;}};
}
const generated=await createOwnerRecipeEnrollmentChallenge({hostEnrollmentRaw:raw,policy:normalized,clock:()=>now});
const challenge={enrollment_sha256:digest,challenge:generated.challenge,challenge_sha256:sealedPolicyDigest(generated.challenge)};
const challengePath=root+"/challenges/"+generated.challenge.header.challenge_id+".json",proofPath=root+"/proofs/"+generated.challenge.header.challenge_id+".json",selectionPath=root+"/selection.json";
const proof={version:1,kind:"owner_recipe_recipient_proof",enrollment_sha256:digest,challenge_id:generated.challenge.header.challenge_id,recipient_sha256:enrollment.recipient_sha256,response_sha256:"f".repeat(64)};
const meta={enrollment_sha256:digest,challenge_id:proof.challenge_id,recipient_sha256:proof.recipient_sha256};
const selection={version:1,kind:"owner_recipe_report_selection",enrollment_sha256:digest,route_id:routeId,recipe_sha:recipe,run_id:uid(1)};
test("actual private Contents mailbox adapter publishes only exact encrypted challenge create-only, idempotent on repeat",async()=>{
 const x=fixture(),a=await x.mailbox.putChallenge(challenge);assert.equal(a.status,"stored");assert.equal(x.writes,1);
 const stored=x.files.get(challengePath).toString("utf8");assert.ok(!stored.includes(generated.hostState.response_sha256));assert.ok(!stored.includes("PRIVATE KEY"));assert.deepEqual(JSON.parse(stored).challenge,generated.challenge);
 assert.equal((await x.mailbox.putChallenge(challenge)).status,"already_exists");assert.equal(x.writes,1);
 x.set(proofPath,proof);x.set(selectionPath,selection);
 assert.deepEqual(await x.mailbox.readProof(meta),proof);
 assert.deepEqual(await x.mailbox.readSelection({enrollment_sha256:digest,bindings:enrollment.bindings}),selection);
 assert.equal(x.mailbox.githubRequestsUsed(),x.calls.length);
 assert.ok(x.calls.every(([p])=>p===""||p==="/branches/"+branch||p.startsWith("/contents/"+root+"/")));
});
test("private mailbox rejects privacy drift/redirect/collision/bad blob and arbitrary proof/selection",async()=>{
 const drift=fixture({drift:true});await assert.rejects(drift.mailbox.putChallenge(challenge),/owner_relay_mailbox_destination/);assert.equal(drift.writes,0);
 const redirect=fixture({redirect:true});await assert.rejects(redirect.mailbox.putChallenge(challenge),/owner_relay_mailbox_redirect/);assert.equal(redirect.writes,0);
 const collision=fixture();collision.set(challengePath,{bad:"foreign private object"});await assert.rejects(collision.mailbox.putChallenge(challenge),/owner_relay_mailbox_collision/);assert.equal(collision.writes,0);
 const bad=fixture({badBlob:true});bad.set(proofPath,proof);await assert.rejects(bad.mailbox.readProof(meta),/owner_relay_mailbox_file/);
 const foreign=fixture();foreign.set(proofPath,{...proof,recipient_sha256:"0".repeat(64)});await assert.rejects(foreign.mailbox.readProof(meta),/owner_relay_mailbox_proof/);
 foreign.set(selectionPath,{...selection,recipe_sha:"0".repeat(40)});await assert.rejects(foreign.mailbox.readSelection({enrollment_sha256:digest,bindings:enrollment.bindings}),/sealed_enrollment_selection/);
 foreign.set(selectionPath,{...selection,destination:"Other/Repo"});await assert.rejects(foreign.mailbox.readSelection({enrollment_sha256:digest,bindings:enrollment.bindings}),/owner_relay_mailbox_selection/);
 await assert.rejects(foreign.mailbox.readProof({...meta,challenge_id:"../foreign"}));assert.equal(foreign.writes,0);
 // Provider's own 40-request hard maximum rejects an already invalid count
 // before any Git dispatch. A distinct valid count exercises the combined
 // 48-request ceiling, including the initial private checks and write.
 const exhausted=fixture({provider:47});await assert.rejects(exhausted.mailbox.putChallenge(challenge),/owner_relay_mailbox_budget/);assert.equal(exhausted.calls.length,0);assert.equal(exhausted.writes,0);
 const combined=fixture({provider:40});assert.equal((await combined.mailbox.putChallenge(challenge)).status,"stored");assert.equal(combined.calls.length,6);assert.equal(combined.writes,1);
 combined.set(proofPath,proof);combined.set(selectionPath,selection);
 assert.deepEqual(await combined.mailbox.readProof(meta),proof);
 assert.deepEqual(await combined.mailbox.readSelection({enrollment_sha256:digest,bindings:enrollment.bindings}),selection);
 assert.equal(combined.calls.length,8);
 await assert.rejects(combined.mailbox.readProof(meta),/owner_relay_mailbox_budget/);
 assert.equal(combined.calls.length,8);assert.equal(combined.writes,1);
});
test("explicit automatic mailbox selection verifies private destination and ignores manual selection file",async()=>{
 let selected=0;const x=fixture({selectTerminal:async ctx=>{selected++;assert.equal(sealedPolicyDigest(ctx.enrollment),digest);return {route_id:routeId,recipe_sha:recipe,run_id:uid(3)};}});
 x.set(selectionPath,{...selection,run_id:uid(9)});
 const result=await x.mailbox.readSelection({enrollment_sha256:digest,bindings:enrollment.bindings});
 assert.equal(selected,1);assert.equal(result.run_id,uid(3));assert.ok(x.calls.every(([p])=>!p.includes("selection.json")));assert.equal(x.writes,0);
 const drift=fixture({redirect:true,selectTerminal:async()=>{throw Error("unexpected provider select");}});await assert.rejects(drift.mailbox.readSelection({enrollment_sha256:digest,bindings:enrollment.bindings}),/owner_relay_mailbox_redirect/);
});
test("automatic terminal selection reads one approved binding, oldest eligible undelivered, rejects ambiguous prefix and stale/foreign",async()=>{
 const bindings=[...enrollment.bindings].sort((a,b)=>(a.route_id+":"+a.recipe_sha).localeCompare(b.route_id+":"+b.recipe_sha)),selected=bindings[Math.floor(now/120000)%bindings.length],expected=selected.recipe_sha;
 const make=(n,age,patch={})=>({id:uid(n),projectId:normalized.routes[0].project_id,branch:"main",commitSha:expected.slice(0,8),createdAt:new Date(now-age).toISOString(),providerPhase:"ended",status:"failed",...patch});
 const rows=[make(5,2000),make(2,4000),make(3,3000),make(4,5000,{commitSha:"a".repeat(7)}),make(7,86400000),make(8,6000,{providerPhase:"started",status:"running"}),make(9,7000,{branch:"foreign"})];
 const checked=[];let reads=0;
 const invoke=(data=rows,t=now,customLookup)=>selectOwnerEnrollmentTerminal({enrollment,policy:normalized,now:t,readRuns:async r=>{reads++;assert.equal(r.id,routeId);return {project:{id:r.project_id,provider:"circleci"},runs:data};},lookup:customLookup??(async s=>{checked.push(s);return {logical_key:ownerEnrollmentLogicalKey(enrollment,s),status:s.run_id===uid(2)?"already_published":s.run_id===uid(3)?"reconcile_required":"new"};})});
 const next=await invoke();assert.equal(reads,1);assert.deepEqual(next,{route_id:routeId,recipe_sha:expected,run_id:uid(5)});assert.deepEqual(checked.map(s=>s.run_id),[uid(2),uid(3),uid(5)]);
 await assert.rejects(invoke([make(1,1000,{projectId:"foreign"})]),/owner_relay_terminal_selection/);
 await assert.rejects(invoke([make(1,1000),make(1,2000)]),/owner_relay_terminal_selection/);
 const rotated=bindings[Math.floor((now+120000)/120000)%bindings.length];
 const other=await invoke([make(10,1000,{commitSha:rotated.recipe_sha})],now+120000,async s=>({status:"new",logical_key:ownerEnrollmentLogicalKey(enrollment,s)}));assert.equal(other.recipe_sha,rotated.recipe_sha);assert.notEqual(rotated.recipe_sha,expected);
 assert.equal(await invoke([make(4,1000,{commitSha:"a".repeat(7)})]),null);
});
