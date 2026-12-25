import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {Buffer} from "node:buffer";
import {sealedPolicyDigest,createOwnerRecipeEnrollmentChallenge,completeOwnerRecipeEnrollmentChallenge} from "../scripts/sealed-relay.mjs";
import {parseRelayPolicy,prepareReservedOwnerEnrollmentRequest} from "../scripts/configured-relay.mjs";
let sut;try{sut=await import("../scripts/owner-enrolled-artifact.mjs");}catch(e){if(e.code!=="ERR_MODULE_NOT_FOUND")throw e;}
const need=name=>{assert.equal(typeof sut?.[name],"function","missing enrolled artifact "+name);return sut[name];};
const hash=x=>createHash("sha256").update(x).digest("hex"),gitSha=x=>createHash("sha1").update("blob "+x.length+"\0").update(x).digest("hex");
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),iso=t=>new Date(t).toISOString();
const now=Date.parse("2026-01-02T12:15:00.000Z"),recipe="b".repeat(40),source="a".repeat(40),run=uid(1),workflow=uid(2),job=uid(3);
const project="example-ci",connection="example-conn",route="owner-central",repo="ExampleOrg/PrivateReports",branch="reports";
const policy={version:1,destination:{repository:repo,branch},routes:[{id:route,project_id:project,connection_id:connection,recipe_repository:"ExampleOrg/Build",targets:["linux-test"],branch_prefixes:[],branches:["main"],mode:"strict",recipe_bindings:[{recipe_sha:recipe,source_sha:source,target:"linux-test",product:{id:"example-product",repository:"ExampleOrg/Product",source_ref:"main"}}]}]};
const policyRaw=JSON.stringify(policy),policyDigest=sealedPolicyDigest(parseRelayPolicy(policyRaw));
const pair=await crypto.subtle.generateKey({name:"RSA-OAEP",modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["encrypt","decrypt"]);
const spki=Buffer.from(await crypto.subtle.exportKey("spki",pair.publicKey));
const enrollment={schema_version:1,kind:"owner_recipe_enrollment",enrollment_id:"fictional-enrollment-artifact",not_before:iso(now-100000),expires_at:iso(now+86400000),revoked:false,policy_sha256:policyDigest,bindings:[{route_id:route,recipe_sha:recipe}],recipient_spki:spki.toString("base64"),recipient_sha256:hash(spki),bridge_origin:"https://bridge.example.invalid",destination_repository:repo,destination_branch:branch};
const hostEnrollmentRaw=JSON.stringify(enrollment),enrollmentDigest=sealedPolicyDigest(enrollment);
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":x&&typeof x==="object"?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
const challenge=await createOwnerRecipeEnrollmentChallenge({hostEnrollmentRaw,policy:parseRelayPolicy(policyRaw),clock:()=>now});
const label=Buffer.from(canonical(challenge.challenge.header)),nonce=Buffer.from(await crypto.subtle.decrypt({name:"RSA-OAEP",label},pair.privateKey,Buffer.from(challenge.challenge.wrapped,"base64")));
const hostCustodyLease=await completeOwnerRecipeEnrollmentChallenge({hostEnrollmentRaw,policy:parseRelayPolicy(policyRaw),hostChallengeState:challenge.hostState,responseSha256:hash(Buffer.concat([label,Buffer.from([0]),nonce])),clock:()=>now,consumeChallenge:async c=>({status:"consumed",claim_sha256:sealedPolicyDigest(c),consumed_at:iso(now)})});nonce.fill(0);
const selected={route_id:route,recipe_sha:recipe,run_id:run},providerReceipt={project:{id:project,provider:"circleci"},connection:{id:connection,provider:"circleci"},project_slug:"gh/ExampleOrg/Build",run:{id:run,projectId:project,branch:"main",commitSha:recipe,createdAt:iso(now-3600000),providerPhase:"ended",status:"failed"},pipeline:{id:run,project_slug:"gh/ExampleOrg/Build",vcs:{branch:"main",revision:recipe}}};
const report=await prepareReservedOwnerEnrollmentRequest({hostEnrollmentRaw,policyRaw,hostCustodyLease,selectionRaw:JSON.stringify(selected),receiptRaw:JSON.stringify(providerReceipt),clock:()=>now,reserve:async c=>({status:"reserved",logical_key:c.logical_key,claim_sha256:sealedPolicyDigest(c),reservation_id:"7".repeat(64),reserved_at:iso(now)})});
const reportPath="ci-reports/v2/"+route+"/"+report.request.request_id+".sealed-v2/manifest.json",reportCommit="1".repeat(40),reportBlob="2".repeat(40);
const reportRecord={state:"published",claim:report.claim,reservation_id:report.reservation_id,claim_sha256:report.claim_sha256,reserved_at:iso(now),manifest_path:reportPath,outcome:{status:"published",path:reportPath,commit_sha:reportCommit,manifest_blob_sha:reportBlob},ended_at:iso(now)};
const synthetic=Buffer.alloc(1024*1024+313);for(let i=0;i<synthetic.length;i++)synthetic[i]=i%251;
const grant={schema_version:1,kind:"owner_enrolled_artifact",enrollment_sha256:enrollmentDigest,policy_sha256:policyDigest,recipient_sha256:enrollment.recipient_sha256,bridge_origin:enrollment.bridge_origin,destination_repository:repo,destination_branch:branch,destination_repository_id:12345,route_id:route,recipe_sha:recipe,run_id:run,workflow_id:workflow,job_id:job,artifact_id:"artifact-001",artifact_path:"reports/test-image.png",execution:0,expected_bytes:synthetic.length,expected_sha256:hash(synthetic),report_request_id:report.request.request_id,report_commit_sha:reportCommit,report_manifest_blob_sha:reportBlob,not_before:iso(now),expires_at:iso(now+600000)};
const prepare=(options={})=>need("prepareOwnerEnrolledArtifact")({hostEnrollmentRaw,policyRaw,hostCustodyLease,hostArtifactRaw:JSON.stringify(grant),reportRecord,now,...options});
const res=ctx=>({status:"reserved",logical_key:ctx.claim.logical_key,claim_sha256:ctx.claim_sha256,reservation_id:"9".repeat(64)});
const authorize=async a=>({status:"authorized",logical_key:a.logical_key,claim_sha256:a.claim_sha256,reservation_id:a.reservation_id});
const input=(ctx,bytes=synthetic,changes={})=>({artifact_id:ctx.artifact.artifact_id,artifact_path:ctx.artifact.artifact_path,execution:ctx.artifact.execution,size:ctx.artifact.expected_bytes,project_id:project,connection_id:connection,run_id:run,workflow_id:workflow,job_id:job,body:new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=65537)c.enqueue(bytes.subarray(i,i+65537));c.close();}}),...changes});
function sealFixture(ctx,changes={}){
 const parts=new Map(),calls={opens:0,checks:0,puts:0};
 return {parts,calls,options:{authorization:ctx,reservation:res(ctx),clock:()=>now,assertReservation:async a=>{calls.checks++;return authorize(a);},openArtifact:async q=>{calls.opens++;assert.deepEqual(q,ctx.selection);return input(ctx);},putPart:async(entry,b)=>{calls.puts++;parts.set(entry.name,Buffer.from(b));},...changes}};
}
function receipt(ctx,envelope){
 const manifest=Buffer.from(JSON.stringify(envelope)+"\n");return {manifest,publication:{status:"published",path:ctx.receiver.root+"/manifest.json",commit_sha:"3".repeat(40),manifest_blob_sha:gitSha(manifest),artifact_bytes:grant.expected_bytes,artifact_sha256:grant.expected_sha256}};
}
test("owner artifact admission strictly binds current recipient, original published report, route and exact single binary",()=>{
 const a=prepare();assert.equal(a.claim.report_logical_key,report.logical_key);assert.equal(a.claim.enrollment_sha256,enrollmentDigest);assert.equal(a.claim.lease_id,hostCustodyLease.lease_id);assert.equal(a.artifact.expected_bytes,synthetic.length);assert.equal(a.artifact.expected_sha256,hash(synthetic));assert.match(a.receiver.root,/^ci-reports\/v2\/owner-central\/sealed-[a-f0-9]+\.sealed-artifact-v1-[a-f0-9]{64}$/);assert.notEqual(a.receiver.root,reportPath);
 assert.equal(a.claim_sha256,sealedPolicyDigest(a.claim));assert.equal(a.selection.job_id,job);assert.equal(a.selection.artifact_id,grant.artifact_id);assert.ok(!JSON.stringify(a.receiver.header).includes(grant.artifact_path));
 for(const bad of [{recipient_sha256:"d".repeat(64)},{policy_sha256:"d".repeat(64)},{destination_repository:"Other/Repo"},{destination_branch:"main"},{destination_repository_id:0},{route_id:"other-route"},{recipe_sha:"c".repeat(40)},{run_id:uid(4)},{artifact_path:"credentials/private-key.pem"},{artifact_path:"../evil"},{artifact_id:"https://bad.invalid"},{expected_bytes:16*1024*1024+1},{expected_sha256:null},{expires_at:iso(now+900001)},{report_commit_sha:"4".repeat(40)}])assert.throws(()=>prepare({hostArtifactRaw:JSON.stringify({...grant,...bad})}));
 for(const bad of [{state:"reserved"},{claim_sha256:"f".repeat(64)},{outcome:{...reportRecord.outcome,manifest_blob_sha:"4".repeat(40)}}])assert.throws(()=>prepare({reportRecord:{...reportRecord,...bad}}));
 assert.throws(()=>prepare({hostArtifactRaw:undefined}));assert.throws(()=>prepare({now:now+600000}));assert.throws(()=>prepare({hostCustodyLease:{...hostCustodyLease,lease_id:"f".repeat(64)}}));
 const b=prepare({hostArtifactRaw:JSON.stringify({...grant,expected_bytes:1,expected_sha256:hash(Buffer.from("x"))})});assert.equal(b.claim.logical_key,a.claim.logical_key);assert.notEqual(b.claim_sha256,a.claim_sha256);
});
test("synthetic 1 MiB+313 exact binary streams to authenticated sealed parts and receiver returns only full verified bytes",async()=>{
 const ctx=prepare(),x=sealFixture(ctx),envelope=await need("sealOwnerEnrolledArtifact")(x.options);
 assert.equal(x.calls.opens,1);assert.equal(x.calls.puts,2);assert.equal(x.parts.get("part-0000.bin").length,1024*1024+16);assert.equal(x.parts.get("part-0001.bin").length,313+16);assert.ok(!JSON.stringify(envelope).includes(grant.artifact_path));
 const r=receipt(ctx,envelope),reads=[],out=await need("openOwnerEnrolledArtifact")({expected:ctx.receiver,publication:r.publication,manifestBytes:r.manifest,privateKey:pair.privateKey,readPart:async q=>{reads.push(q);assert.equal(q.commit_sha,r.publication.commit_sha);return x.parts.get(q.path.split("/").pop());}});
 assert.deepEqual(out,synthetic);assert.equal(hash(out),grant.expected_sha256);assert.equal(reads.length,2);
 for(const bad of ["bytes","header","receipt","cipher"]){
   const manifest=bad==="bytes"?Buffer.concat([r.manifest,Buffer.from("x")]):bad==="header"?Buffer.from(JSON.stringify({...envelope,header:{...envelope.header,job_id:uid(4)}})+"\n"):r.manifest;
   const publication=bad==="receipt"?{...r.publication,artifact_sha256:"f".repeat(64)}:bad==="header"?{...r.publication,manifest_blob_sha:gitSha(manifest)}:r.publication;
   await assert.rejects(need("openOwnerEnrolledArtifact")({expected:ctx.receiver,publication,manifestBytes:manifest,privateKey:pair.privateKey,readPart:async q=>{const b=x.parts.get(q.path.split("/").pop());return bad==="cipher"?Buffer.concat([Buffer.from([b[0]^1]),b.subarray(1)]):b;}}));
 }
});
test("no provider open without exact atomic reservation; wrong artifact identity, revoked lease, overrun and wrong bytes never return manifest",async()=>{
 const ctx=prepare(),x=sealFixture(ctx);
 await assert.rejects(need("sealOwnerEnrolledArtifact")({...x.options,reservation:{...res(ctx),claim_sha256:"f".repeat(64)}}));assert.equal(x.calls.opens,0);
 const denied=sealFixture(ctx,{assertReservation:async()=>({status:"denied"})});await assert.rejects(need("sealOwnerEnrolledArtifact")(denied.options));assert.equal(denied.calls.opens,0);
 const wrong=sealFixture(ctx,{openArtifact:async()=>input(ctx,synthetic,{artifact_id:"other"})});await assert.rejects(need("sealOwnerEnrolledArtifact")(wrong.options));assert.equal(wrong.calls.puts,0);
 const wrongSize=sealFixture(ctx,{openArtifact:async()=>input(ctx,synthetic,{size:synthetic.length+1})});await assert.rejects(need("sealOwnerEnrolledArtifact")(wrongSize.options));assert.equal(wrongSize.calls.puts,0);
 const overflow=sealFixture(ctx,{openArtifact:async()=>input(ctx,Buffer.concat([synthetic,Buffer.from("x")]))});await assert.rejects(need("sealOwnerEnrolledArtifact")(overflow.options));
 const wrongBytes=sealFixture(ctx,{openArtifact:async()=>input(ctx,Buffer.alloc(synthetic.length))});await assert.rejects(need("sealOwnerEnrolledArtifact")(wrongBytes.options));
 let puts=0;const revoked=sealFixture(ctx,{assertReservation:async a=>puts?{status:"revoked"}:authorize(a),putPart:async()=>{puts++;}});await assert.rejects(need("sealOwnerEnrolledArtifact")(revoked.options));assert.equal(puts,1);
});
function gitFixture(ctx,{drift=false,publicRepo=false,failRef=false}={}){
 const calls=[],blobs=new Map(),base="a".repeat(40),baseTree="b".repeat(40),priorTree="c".repeat(40),nextTree="d".repeat(40),nextCommit="e".repeat(40);let added=[],updated=false;
 const before=[{path:"ci-reports",type:"tree",mode:"040000",sha:"6".repeat(40)},{path:"ci-reports/v2",type:"tree",mode:"040000",sha:"6".repeat(40)},{path:"ci-reports/v2/"+route,type:"tree",mode:"040000",sha:"6".repeat(40)},{path:reportPath.replace("/manifest.json",""),type:"tree",mode:"040000",sha:"6".repeat(40)},{path:reportPath,type:"blob",mode:"100644",sha:reportBlob},{path:"README.md",type:"blob",mode:"100644",sha:"6".repeat(40)}];
 const response=(v,status=200)=>Response.json(v,{status});
 const call=async(path,method="GET",body)=>{
  calls.push({path,method,body});
  if(path===""&&method==="GET")return response({id:grant.destination_repository_id,full_name:repo,private:!publicRepo,archived:false,default_branch:"main"});
  if(path==="/git/ref/heads/reports"&&method==="GET")return response({ref:"refs/heads/reports",object:{type:"commit",sha:updated?nextCommit:base}});
  if(path==="/git/commits/"+base&&method==="GET")return response({sha:base,tree:{sha:baseTree}});
  if(path==="/git/commits/"+reportCommit&&method==="GET")return response({sha:reportCommit,tree:{sha:priorTree}});
  if(path==="/git/trees/"+baseTree+"?recursive=1"&&method==="GET")return response({sha:baseTree,truncated:false,tree:before});
  if(path==="/git/trees/"+priorTree+"?recursive=1"&&method==="GET")return response({sha:priorTree,truncated:false,tree:before});
  if(path==="/git/blobs"&&method==="POST"){const b=Buffer.from(body.content,"base64"),sha=gitSha(b);blobs.set(sha,b);return response({sha},201);}
  if(path==="/git/trees"&&method==="POST"){assert.equal(body.base_tree,baseTree);added=body.tree;return response({sha:nextTree},201);}
  if(path==="/git/trees/"+nextTree+"?recursive=1"&&method==="GET"){let tree=[...before,{path:ctx.receiver.root,type:"tree",mode:"040000",sha:"8".repeat(40)},...added];if(drift)tree=tree.filter(e=>e.path!=="README.md");return response({sha:nextTree,truncated:false,tree});}
  if(path==="/git/commits"&&method==="POST"){assert.deepEqual(body.parents,[base]);assert.equal(body.tree,nextTree);return response({sha:nextCommit,tree:{sha:nextTree},parents:[{sha:base}]},201);}
  if(path==="/git/refs/heads/reports"&&method==="PATCH"){assert.deepEqual(body,{sha:nextCommit,force:false});if(failRef)throw Error("synthetic ambiguous result");updated=true;return response({ref:"refs/heads/reports",object:{sha:nextCommit}});}
  assert.fail("unexpected synthetic route "+method+" "+path);
 };
 return {call,calls,blobs,remainingRequests:()=>48-calls.length,updated:()=>updated};
}
test("artifact ciphertext only Git transaction verifies immutable report manifest and never exposes partial/ambiguous artifact",async()=>{
 const ctx=prepare(),x=gitFixture(ctx),base={authorization:ctx,reservation:res(ctx),clock:()=>now,assertReservation:authorize,openArtifact:async()=>input(ctx)};
 const result=await need("publishOwnerEnrolledArtifact")({...base,call:x.call,remainingRequests:x.remainingRequests});assert.equal(result.status,"published");assert.equal(result.path,ctx.receiver.root+"/manifest.json");assert.equal(result.artifact_sha256,grant.expected_sha256);assert.equal(x.updated(),true);
 assert.equal(x.calls.filter(c=>c.method==="PATCH").length,1);const manifestBytes=x.blobs.get(result.manifest_blob_sha),out=await need("openOwnerEnrolledArtifact")({expected:ctx.receiver,publication:result,manifestBytes,privateKey:pair.privateKey,readPart:async q=>x.blobs.get(q.blob_sha)});assert.deepEqual(out,synthetic);
 assert.ok(![...x.blobs.values()].some(b=>b.equals(synthetic)||b.equals(synthetic.subarray(0,1024*1024))));
 for(const fault of [{publicRepo:true},{drift:true},{failRef:true}]){const y=gitFixture(ctx,fault);await assert.rejects(need("publishOwnerEnrolledArtifact")({...base,call:y.call,remainingRequests:y.remainingRequests}));assert.equal(y.updated(),false);assert.equal(y.calls.filter(c=>c.method==="PATCH").length,fault.failRef?1:0);}
 const denied=gitFixture(ctx);await assert.rejects(need("publishOwnerEnrolledArtifact")({...base,call:denied.call,remainingRequests:()=>1}));assert.equal(denied.updated(),false);assert.equal(denied.calls.filter(c=>c.method!=="GET").length,0);
});

import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openOwnerRelayControlStore,ownerRelayControlName,dispatchOwnerRelayControl,createOwnerRelayControlClient} from "../scripts/owner-relay-control-storage.mjs";
let scheduler;try{scheduler=await import("../scripts/owner-enrolled-artifact-scheduler.mjs");}catch(e){if(e.code!=="ERR_MODULE_NOT_FOUND")throw e;}
const needScheduler=name=>{assert.equal(typeof scheduler?.[name],"function","missing enrolled artifact scheduler "+name);return scheduler[name];};
function artifactSql(file){
 const db=new DatabaseSync(file);let failKind=null,rollbacks=0;
 const storage={sql:{exec(q,...args){if(failKind&&q.startsWith("INSERT INTO owner_relay_control_v1")&&args[1]===failKind){failKind=null;throw Error("synthetic insertion failure");}const out=db.prepare(q).all(...args);return {toArray:()=>out};}},transactionSync(cb){db.exec("BEGIN IMMEDIATE");try{const v=cb();assert.ok(!v||typeof v.then!=="function");db.exec("COMMIT");return v;}catch(e){rollbacks++;db.exec("ROLLBACK");throw e;}}};
 return {storage,close:()=>db.close(),failInsert:k=>{failKind=k;},rollbacks:()=>rollbacks};
}
async function actorFixture(t){
 const dir=mkdtempSync(join(tmpdir(),"znect-owner-artifact-native-")),file=join(dir,"state.sqlite");let db=artifactSql(file),at=now,hostArtifactRaw;
 t.after(()=>{try{db.close();}catch{}rmSync(dir,{recursive:true,force:true});});
 const namespace={idFromName:name=>({toString:()=>hash("artifact-namespace:"+name)})};
 const options=()=>({state:{id:namespace.idFromName(ownerRelayControlName(hostEnrollmentRaw)),storage:db.storage},namespace,hostEnrollmentRaw,policyRaw,hostArtifactRaw,clock:()=>at});
 const open=()=>openOwnerRelayControlStore(options()),store=open();store.install(null);
 const c=await store.issueChallenge(),l=Buffer.from(canonical(c.header)),n=Buffer.from(await crypto.subtle.decrypt({name:"RSA-OAEP",label:l},pair.privateKey,Buffer.from(c.wrapped,"base64")));
 const proven=await store.prove(c.header.challenge_id,hash(Buffer.concat([l,Buffer.from([0]),n])));n.fill(0);
 const actualReport=await store.prepare(proven.lease_id,JSON.stringify(selected),JSON.stringify(providerReceipt)),p="ci-reports/v2/"+route+"/"+actualReport.request.request_id+".sealed-v2/manifest.json";
 store.recordOutcome(actualReport.logical_key,actualReport.reservation_id,actualReport.claim_sha256,{status:"published",path:p,commit_sha:reportCommit,manifest_blob_sha:reportBlob});
 const actualGrant={...grant,report_request_id:actualReport.request.request_id};
 const setGrant=v=>{hostArtifactRaw=v===undefined?undefined:JSON.stringify(v);};setGrant(actualGrant);
 const auth=()=>need("prepareOwnerEnrolledArtifact")({hostEnrollmentRaw,policyRaw,hostCustodyLease:open().get("lease:"+proven.lease_id),hostArtifactRaw,reportRecord:open().get("reservation:"+actualReport.logical_key),now:at});
 namespace.get=actorId=>({fetch:(url,init)=>dispatchOwnerRelayControl(new Request(url,init),{...options(),state:{id:actorId,storage:db.storage}})});
 const client=()=>createOwnerRelayControlClient({namespace,hostEnrollmentRaw});
 const reboot=()=>{db.close();db=artifactSql(file);};
 return {open,auth,client,actualGrant,reportPath:p,setGrant,reboot,leaseId:proven.lease_id,clock:()=>at,setTime:v=>{at=v;},failInsert:k=>db.failInsert(k),rollbacks:()=>db.rollbacks()};
}
test("physical SQLite artifact reservation uses current trusted host config, exact published report, atomic single reserve and permanent dedup",async t=>{
 const f=await actorFixture(t),s=f.open();
 f.failInsert("artifact");assert.throws(()=>s.prepareArtifact(f.leaseId));assert.ok(f.rollbacks()>=1);
 f.reboot();const a=f.open().prepareArtifact(f.leaseId);assert.equal(a.status,"reserved");assert.equal(a.logical_key,a.authorization.claim.logical_key);assert.equal(a.claim_sha256,a.authorization.claim_sha256);const status=f.open().status();
 const reconstructed=need("rehydrateOwnerEnrolledArtifact")({authorization:a.authorization,hostEnrollmentRaw,policyRaw,hostArtifactRaw:JSON.stringify(f.actualGrant),hostCustody:status.custody,now});
 assert.deepEqual(reconstructed,a.authorization);assert.equal(f.open().assertArtifactReservation(a.logical_key,a.reservation_id,a.claim_sha256).status,"authorized");
 assert.equal(f.open().prepareArtifact(f.leaseId).status,"reconcile_required");
 f.setGrant({...f.actualGrant,expected_sha256:"f".repeat(64)});assert.throws(()=>f.open().assertArtifactReservation(a.logical_key,a.reservation_id,a.claim_sha256));assert.equal(f.open().prepareArtifact(f.leaseId).status,"reconcile_required");
 f.setGrant(undefined);assert.throws(()=>f.open().prepareArtifact(f.leaseId));assert.throws(()=>f.open().assertArtifactReservation(a.logical_key,a.reservation_id,a.claim_sha256));
 f.setGrant(f.actualGrant);const p={status:"published",path:a.authorization.receiver.root+"/manifest.json",commit_sha:"3".repeat(40),manifest_blob_sha:"4".repeat(40),artifact_bytes:grant.expected_bytes,artifact_sha256:grant.expected_sha256};
 assert.throws(()=>f.open().recordArtifactOutcome(a.logical_key,a.reservation_id,a.claim_sha256,{...p,artifact_sha256:"f".repeat(64)}));
 assert.equal(f.open().recordArtifactOutcome(a.logical_key,a.reservation_id,a.claim_sha256,p).status,"published");
 f.reboot();assert.equal(f.open().prepareArtifact(f.leaseId).status,"already_published");assert.throws(()=>f.open().assertArtifactReservation(a.logical_key,a.reservation_id,a.claim_sha256));
});
test("artifact authorization rehydration refuses forged host snapshot, inactive custody and explicit revocation",async t=>{
 const f=await actorFixture(t),s=f.open(),a=s.prepareArtifact(f.leaseId),status=s.status(),base={authorization:a.authorization,hostEnrollmentRaw,policyRaw,hostArtifactRaw:JSON.stringify(f.actualGrant),hostCustody:status.custody,now};
 for(const bad of [{authorization:{...a.authorization,recipient_spki:"forged"}},{hostCustody:{...status.custody,lease_id:"f".repeat(64)}},{authorization:{...a.authorization,selection:{...a.authorization.selection,job_id:uid(4)}}},{authorization:{...a.authorization,receiver:{...a.authorization.receiver,root:"foreign"}}},{hostArtifactRaw:undefined}])assert.throws(()=>need("rehydrateOwnerEnrolledArtifact")({...base,...bad}));
 assert.equal(s.revoke(enrollmentDigest).status,"revoked");assert.throws(()=>s.assertArtifactReservation(a.logical_key,a.reservation_id,a.claim_sha256));
});
test("fixed artifact Git adapter accepts only exact approved repository and paths, monolithic request cap never reset",async()=>{
 const ctx=prepare(),wire=[];let provider=0;
 const client=need("createOwnerArtifactGitClient")({authorization:ctx,githubToken:"fixture-publisher",providerRequests:()=>provider,fetchImpl:async(url,init)=>{wire.push({url,method:init.method,redirect:init.redirect,auth:init.headers.Authorization});return Response.json({ok:true});}});
 assert.equal(client.remainingRequests(),44);await client.call("");assert.equal(client.remainingRequests(),43);assert.equal(wire[0].url,"https://api.github.com/repos/"+repo);assert.equal(wire[0].method,"GET");assert.equal(wire[0].redirect,"error");assert.equal(wire[0].auth,"Bearer fixture-publisher");
 for(const bad of [["https://foreign.invalid"],["/contents/foreign","PUT",{}],["/git/refs/heads/main","PATCH",{sha:"a".repeat(40),force:false}],["/git/refs/heads/reports","PATCH",{sha:"a".repeat(40),force:true}]])await assert.rejects(client.call(...bad));
 assert.equal(wire.length,1);provider=13;assert.equal(client.remainingRequests(),30);provider=14;assert.throws(()=>client.remainingRequests());provider=12;assert.throws(()=>client.remainingRequests());
});
test("actual SQLite actor + trusted scheduler + fixed mocked provider/Git source path delivers exact ciphertext once without network",async t=>{
 const f=await actorFixture(t),ctx=f.auth(),git=gitFixtureForActor(ctx,f.reportPath),wire=[];let provider=0,opens=0,cap=40;
 const args={hostEnrollmentRaw,policyRaw,hostArtifactRaw:JSON.stringify(f.actualGrant),clock:f.clock,control:f.client(),githubToken:"fixture-publisher",providerRequests:()=>provider,restrictProviderRequests:async maximum=>{assert.equal(maximum,13);cap=maximum;return {max_provider_requests:maximum};},openArtifact:async q=>{assert.deepEqual(q,ctx.selection);assert.equal(cap,13);provider+=3;opens++;return input(ctx);},fetchImpl:async(url,init)=>{assert.ok(url.startsWith("https://api.github.com/repos/"+repo));assert.equal(init.redirect,"error");assert.equal(init.headers.Authorization,"Bearer fixture-publisher");wire.push({url,method:init.method});return git.call(url.slice(("https://api.github.com/repos/"+repo).length),init.method,init.body===undefined?undefined:JSON.parse(init.body));}};
 const out=await needScheduler("runOwnerEnrolledArtifactPass")(args);assert.deepEqual(out,{status:"artifact_published",consumed:true});assert.equal(opens,1);assert.equal(git.updated(),true);
 const stored=f.open().get("artifact:"+ctx.claim.logical_key);assert.equal(stored.state,"published");assert.equal(stored.outcome.artifact_sha256,grant.expected_sha256);assert.equal(stored.outcome.path,ctx.receiver.root+"/manifest.json");
 const binary=await need("openOwnerEnrolledArtifact")({expected:ctx.receiver,publication:stored.outcome,manifestBytes:git.blobs.get(stored.outcome.manifest_blob_sha),privateKey:pair.privateKey,readPart:async q=>git.blobs.get(q.blob_sha)});assert.deepEqual(binary,synthetic);
 f.reboot();const before=wire.length;assert.equal((await needScheduler("runOwnerEnrolledArtifactPass")({...args,control:f.client(),providerRequests:()=>0})).consumed,false);assert.equal(wire.length,before);assert.equal(opens,1);
});
function gitFixtureForActor(ctx,actualReportPath){
 const g=gitFixture(ctx);
 if(actualReportPath===reportPath)return g;
 // The mock Git tree generator uses the earlier independent synthetic report.
 // Replace that exact fixture path with the separately published actor record.
 const call=async(path,method="GET",body)=>{
  const response=await g.call(path,method,body);
  if(method==="GET"&&path.startsWith("/git/trees/")&&response.ok){const v=await response.json();if(Array.isArray(v.tree)){v.tree=v.tree.map(x=>({...x,path:x.path===reportPath?actualReportPath:x.path===reportPath.replace("/manifest.json","")?actualReportPath.replace("/manifest.json",""):x.path}));}return Response.json(v,{status:response.status});}
  return response;
 };
 return {...g,call};
}

function providerArtifactFixture(overrides={}){
 const ctx=prepare(),q=ctx.selection,calls=[],guards=[];const baseJob={id:job,projectId:project,runId:run,workflowId:workflow,status:"failed"},entry={id:q.artifact_id,jobId:job,path:q.artifact_path,execution:q.execution,size:q.expected_bytes};
 const mkStream=()=>({path:q.artifact_path,execution:q.execution,size:q.expected_bytes,body:input(ctx).body});
 const adapter={provider:"circleci",listJobs:async(scope,r,w)=>{calls.push("jobs");assert.deepEqual(scope,{projectId:project,connectionId:connection});assert.equal(r,run);assert.equal(w,workflow);return [baseJob];},getJob:async(scope,j)=>{calls.push("job");assert.equal(j,job);return baseJob;},listArtifactInventory:async(scope,j)=>{calls.push("inventory");assert.equal(j,job);return {items:[entry],paginationVerified:true};},openArtifactStream:async(scope,j,p,e,signal)=>{calls.push("stream");assert.equal(j,job);assert.equal(p,q.artifact_path);assert.equal(e,q.execution);assert.ok(signal instanceof AbortSignal);return mkStream();},...overrides.adapter};
 const context={project:{id:project},connection:{id:connection,projectSlug:"gh/ExampleOrg/Build"},scope:{projectId:project,connectionId:connection},budget:{snapshot:()=>({limit_reached:false})},adapter,...overrides.context};
 const args={selection:q,route:parseRelayPolicy(policyRaw).routes[0],context,clock:()=>now,signal:new AbortController().signal,guard:async()=>{guards.push(calls.length);},pathAllowed:()=>true,readProviderReceipt:async(sel,r,guard)=>{calls.push("receipt");assert.deepEqual(sel,selected);assert.equal(r.id,route);await guard();return providerReceipt;},...overrides.args};
 return {ctx,q,calls,guards,args,entry,baseJob,mkStream};
}
test("trusted provider artifact adapter independently revalidates terminal recipe, job membership, complete inventory and opaque exact size",async()=>{
 const x=providerArtifactFixture(),v=await needScheduler("openOwnerEnrolledArtifactProvider")(x.args);
 assert.deepEqual(x.calls,["receipt","jobs","job","inventory","stream"]);assert.ok(x.guards.length>=10);
 assert.equal(v.artifact_id,x.q.artifact_id);assert.equal(v.artifact_path,x.q.artifact_path);assert.equal(v.size,x.q.expected_bytes);assert.equal(v.execution,x.q.execution);
 assert.deepEqual(Buffer.from(await new Response(v.body).arrayBuffer()),synthetic);
});
test("provider artifact adapter fails before stream for wrong terminal/recipe/job, incomplete or ambiguous inventory, unsafe coordinate or revoked guard",async()=>{
 const base=providerArtifactFixture();
 const cases=[
  {args:{readProviderReceipt:async()=>({...providerReceipt,pipeline:{...providerReceipt.pipeline,vcs:{branch:"main",revision:"f".repeat(40)}}})}},
  {args:{readProviderReceipt:async()=>({...providerReceipt,run:{...providerReceipt.run,providerPhase:"running"}})}},
  {adapter:{listJobs:async()=>[{...base.baseJob,runId:uid(4)}]}},
  {adapter:{getJob:async()=>({...base.baseJob,workflowId:uid(4)})}},
  {adapter:{listArtifactInventory:async()=>({items:[base.entry],paginationVerified:false})}},
  {adapter:{listArtifactInventory:async()=>({items:[base.entry,{...base.entry,id:"other"}],paginationVerified:true})}},
  {adapter:{listArtifactInventory:async()=>({items:[{...base.entry,size:base.entry.size+1}],paginationVerified:true})}},
  {args:{pathAllowed:()=>false}},
  {args:{guard:async()=>{throw Error("revoked");}}}
 ];
 for(const bad of cases){const x=providerArtifactFixture(bad);await assert.rejects(needScheduler("openOwnerEnrolledArtifactProvider")(x.args));assert.equal(x.calls.includes("stream"),false);}
 const wrong=providerArtifactFixture({adapter:{openArtifactStream:async()=>({...base.mkStream(),execution:1})}});await assert.rejects(needScheduler("openOwnerEnrolledArtifactProvider")(wrong.args));
});
test("artifact tick is explicit default-off, at most one third of enrolled ticks and never a legacy tick",()=>{
 const f=needScheduler("shouldRunOwnerEnrolledArtifactTick"),base={enrolledTick:true,enabled:"true",hostArtifactRaw:"synthetic"};
 const start=Date.parse("2026-01-02T12:00:00.000Z"),times=Array.from({length:6},(_,i)=>start+i*60000);
 assert.deepEqual(times.filter(t=>f({...base,now:t})),[times[4]]);
 for(const t of times){assert.equal(f({...base,enabled:undefined,now:t}),false);assert.equal(f({...base,hostArtifactRaw:undefined,now:t}),false);assert.equal(f({...base,enrolledTick:false,now:t}),false);}
});

test("portable artifact suite launcher preserves Node 22.12 and pre-23.4 SQLite flag without flagging newer runtimes",async()=>{
 const launch=await import("../scripts/test-owner-enrolled-artifact.mjs");
 const file="/fixture/test.mjs";
 assert.deepEqual(launch.artifactTestArgs("22.12.0",file),["--experimental-sqlite","--test",file]);
 assert.deepEqual(launch.artifactTestArgs("22.13.0",file),["--test",file]);
 assert.deepEqual(launch.artifactTestArgs("23.3.0",file),["--experimental-sqlite","--test",file]);
 assert.deepEqual(launch.artifactTestArgs("23.4.0",file),["--test",file]);
 assert.deepEqual(launch.artifactTestArgs("24.24.0",file),["--test",file]);
 assert.throws(()=>launch.artifactTestArgs("22.11.0",file));
});
