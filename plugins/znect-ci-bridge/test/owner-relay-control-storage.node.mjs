import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openOwnerRelayControlStore,ownerRelayControlName,dispatchOwnerRelayControl,createOwnerRelayControlClient} from "../scripts/owner-relay-control-storage.mjs";
import {sealedPolicyDigest} from "../scripts/sealed-relay.mjs";
import {parseRelayPolicy} from "../scripts/configured-relay.mjs";

// Native SQLite physical transactions / process-style reopen witness. This
// adapter is not Workerd and does not prove CF runtime/deployment behaviour.
const hash=x=>createHash("sha256").update(x).digest("hex");
const uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const time=Date.parse("2026-01-02T12:15:00.000Z"),hour=3600000,recipe="b".repeat(40),source="a".repeat(40);
const project="example-ci",connection="example-conn",route="owner-central",repo="ExampleOrg/PrivateReports",branch="reports";
const policy={version:1,destination:{repository:repo,branch},routes:[{id:route,project_id:project,connection_id:connection,recipe_repository:"ExampleOrg/Build",targets:["linux-test"],branch_prefixes:[],branches:["main"],mode:"strict",recipe_bindings:[{recipe_sha:recipe,source_sha:source,target:"linux-test",product:{id:"example-product",repository:"ExampleOrg/Product",source_ref:"main"}}]}]};
const pair=await crypto.subtle.generateKey({name:"RSA-OAEP",modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["encrypt","decrypt"]);
const spki=Buffer.from(await crypto.subtle.exportKey("spki",pair.publicKey));
const enrollment={schema_version:1,kind:"owner_recipe_enrollment",enrollment_id:"fictional-enrollment-003",not_before:"2026-01-02T12:00:00.000Z",expires_at:"2026-01-04T12:00:00.000Z",revoked:false,policy_sha256:sealedPolicyDigest(parseRelayPolicy(JSON.stringify(policy))),bindings:[{route_id:route,recipe_sha:recipe}],recipient_spki:spki.toString("base64"),recipient_sha256:hash(spki),bridge_origin:"https://bridge.example.invalid",destination_repository:repo,destination_branch:branch};
const clone=x=>JSON.parse(JSON.stringify(x));
const canonical=x=>Array.isArray(x)?"["+x.map(canonical).join(",")+"]":x&&typeof x==="object"?"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}":JSON.stringify(x);
const payloadFor=id=>({selection:{route_id:route,recipe_sha:recipe,run_id:id},receipt:{project:{id:project,provider:"circleci"},connection:{id:connection,provider:"circleci"},project_slug:"gh/ExampleOrg/Build",run:{id,projectId:project,branch:"main",commitSha:recipe,createdAt:"2026-01-02T11:00:00.000Z",providerPhase:"ended",status:"failed"},pipeline:{id,project_slug:"gh/ExampleOrg/Build",vcs:{branch:"main",revision:recipe}}}});
async function response(challenge){
 const label=Buffer.from(canonical(challenge.header),"utf8"),nonce=Buffer.from(await crypto.subtle.decrypt({name:"RSA-OAEP",label},pair.privateKey,Buffer.from(challenge.wrapped,"base64")));
 try{return hash(Buffer.concat([label,Buffer.from([0]),nonce]));}finally{nonce.fill(0);}
}
function nativeSql(file){
 const db=new DatabaseSync(file);let failKind=null,transactions=0,rollbacks=0;
 const sql={exec(q,...args){
  if(failKind!==null&&q.startsWith("INSERT INTO owner_relay_control_v1")&&args[1]===failKind){failKind=null;throw Error("synthetic insertion failure");}
  return {toArray:()=>db.prepare(q).all(...args)};
 }};
 // Execute non-query statements only once too; CF sql.exec executes on call.
 const storage={sql:{exec(q,...args){const result=sql.exec(q,...args).toArray();return {toArray:()=>result};}},transactionSync(cb){
  transactions++;db.exec("BEGIN IMMEDIATE");
  try{const value=cb();assert.ok(!value||typeof value.then!=="function");db.exec("COMMIT");return value;}
  catch(error){rollbacks++;db.exec("ROLLBACK");throw error;}
 }};
 return {db,storage,failInsert:k=>{failKind=k;},stats:()=>({transactions,rollbacks}),close:()=>db.close()};
}
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),"znect-owner-relay-fixture-")),file=join(dir,"control.sqlite");let db=nativeSql(file),at=time;
 t.after(()=>{try{db.close();}catch{}rmSync(dir,{recursive:true,force:true});});
 const namespace={idFromName:name=>({toString:()=>hash("fictional-namespace:"+name)})};
 const options=(e=enrollment,p=policy,id)=>({state:{id:id??namespace.idFromName(ownerRelayControlName(JSON.stringify(e))),storage:db.storage},namespace,hostEnrollmentRaw:JSON.stringify(e),policyRaw:p===undefined?undefined:JSON.stringify(p),clock:()=>at});
 const open=(e=enrollment,p=policy,id)=>openOwnerRelayControlStore(options(e,p,id));
 const reboot=()=>{db.close();db=nativeSql(file);};
 return {namespace,options,open,reboot,set:x=>{at=x;},now:()=>at,failInsert:x=>db.failInsert(x),stats:()=>db.stats()};
}
async function enroll(store){
 const i=store.install(null);assert.equal(i.status,"installed");
 const c=await store.issueChallenge(),p=await response(c),l=await store.prove(c.header.challenge_id,p);
 return {digest:i.enrollment_sha256,challenge:c,proof:p,lease:l};
}
async function prepare(store,l,id=uid(1)){
 const p=payloadFor(id);return store.prepare(l.lease_id,JSON.stringify(p.selection),JSON.stringify(p.receipt));
}
test("owner control is exact isolated actor, other project and repository spelling alias cannot share DB",t=>{
 const f=fixture(t),name=ownerRelayControlName(JSON.stringify(enrollment));
 assert.match(name,/^owner-relay-control:v1:[a-f0-9]{64}$/);assert.notEqual(name,project);
 assert.throws(()=>f.open(enrollment,policy,f.namespace.idFromName(project)),/owner_relay_control_actor/);
 const s=f.open();s.install(null);
 assert.throws(()=>f.open({...enrollment,enrollment_id:"someone-else-001"}),/owner_relay_control_actor/);
 const alias={...enrollment,destination_repository:repo.toLowerCase()};
 assert.equal(ownerRelayControlName(JSON.stringify(alias)),name);
 assert.throws(()=>f.open(alias),/owner_relay_control_actor/);
 assert.equal(s.install(sealedPolicyDigest(enrollment)).status,"already_installed");
 assert.throws(()=>s.install(null),/owner_relay_control_generation_cas/);
});
test("atomic challenge consumption and custody persist across SQLite reopen, no second proof",async t=>{
 const f=fixture(t),a=f.open(),i=a.install(null);
 const c=await a.issueChallenge(),proof=await response(c);
 assert.equal(Object.keys(c).sort().join(","),"header,wrapped");
 assert.equal(JSON.stringify(c).includes(proof),false);
 f.reboot();const b=f.open(),l=await b.prove(c.header.challenge_id,proof);
 assert.equal(l.status,"proved");assert.equal(Date.parse(l.expires_at),time+hour);
 f.reboot();const d=f.open();await assert.rejects(d.prove(c.header.challenge_id,proof),/owner_relay_control_challenge/);
 const r=await prepare(d,l);assert.equal(r.status,"reserved");assert.equal(r.request.run_id,uid(1));
 assert.equal(d.assertReservation(r.logical_key,r.reservation_id,r.claim_sha256).status,"authorized");
 assert.equal(i.enrollment_sha256,sealedPolicyDigest(enrollment));
});
test("native SQL rollback on custody insertion leaves same challenge safely usable",async t=>{
 const f=fixture(t),s=f.open();s.install(null);
 const c=await s.issueChallenge(),p=await response(c);
 f.failInsert("lease");
 await assert.rejects(s.prove(c.header.challenge_id,p),/synthetic insertion failure/);assert.ok(f.stats().rollbacks>=1);
 f.reboot();const re=f.open(),l=await re.prove(c.header.challenge_id,p);assert.equal(l.status,"proved");
 await assert.rejects(re.prove(c.header.challenge_id,p));
});
test("concurrent proof and reservation duplicate are atomic, ambiguity not retried across renewal",async t=>{
 const f=fixture(t),s=f.open();s.install(null);
 const c=await s.issueChallenge(),p=await response(c);
 const proofs=await Promise.allSettled([s.prove(c.header.challenge_id,p),s.prove(c.header.challenge_id,p)]);
 assert.equal(proofs.filter(x=>x.status==="fulfilled").length,1);const l=proofs.find(x=>x.status==="fulfilled").value;
 const all=await Promise.all([prepare(s,l),prepare(s,l)]);
 assert.equal(all.filter(x=>x.status==="reserved").length,1);assert.equal(all.filter(x=>x.status==="reconcile_required").length,1);
 const r=all.find(x=>x.status==="reserved");
 assert.equal(s.recordOutcome(r.logical_key,r.reservation_id,r.claim_sha256,{status:"ambiguous"}).status,"reconcile_required");
 assert.throws(()=>s.assertReservation(r.logical_key,r.reservation_id,r.claim_sha256),/owner_relay_control_reservation_inactive/);
 f.set(time+hour+60000);f.reboot();const n=f.open(),c2=await n.issueChallenge(),l2=await n.prove(c2.header.challenge_id,await response(c2));
 const dup=await prepare(n,l2);assert.equal(dup.status,"reconcile_required");assert.equal(dup.logical_key,r.logical_key);assert.equal(dup.grant,undefined);
 const different=await prepare(n,l2,uid(2));assert.equal(different.status,"reserved");assert.notEqual(different.logical_key,r.logical_key);
});
test("revocation and exact publication tombstones survive restart and enrollment revision",async t=>{
 const f=fixture(t),s=f.open(),{digest,lease}=await enroll(s),r=await prepare(s,lease);
 const path="ci-reports/v2/"+route+"/"+r.request.request_id+".sealed-v2/manifest.json";
 const outcome={status:"published",path,commit_sha:"c".repeat(40),manifest_blob_sha:"d".repeat(40)};
 assert.throws(()=>s.recordOutcome(r.logical_key,r.reservation_id,r.claim_sha256,{...outcome,path:"foreign/report"}));
 assert.equal(s.recordOutcome(r.logical_key,r.reservation_id,r.claim_sha256,outcome).status,"published");
 assert.equal(s.recordOutcome(r.logical_key,r.reservation_id,r.claim_sha256,outcome).status,"already_published");
 assert.throws(()=>s.recordOutcome(r.logical_key,r.reservation_id,r.claim_sha256,{...outcome,commit_sha:"e".repeat(40)}));
 const r2=await prepare(s,lease,uid(2)),revoked=f.open({...enrollment,revoked:true});
 assert.equal(revoked.revoke(digest).status,"revoked");
 assert.throws(()=>s.assertReservation(r2.logical_key,r2.reservation_id,r2.claim_sha256));
 f.reboot();const again=f.open();await assert.rejects(again.issueChallenge());assert.throws(()=>again.install(digest),/owner_relay_control_generation_replay/);
 const e2={...enrollment,expires_at:"2026-01-05T12:00:00.000Z"},newStore=f.open(e2);
 assert.throws(()=>newStore.install("0".repeat(64)));assert.equal(newStore.install(digest).status,"installed");
 await assert.rejects(prepare(newStore,lease));
 const c=await newStore.issueChallenge(),l2=await newStore.prove(c.header.challenge_id,await response(c)),seen=await prepare(newStore,l2);
 assert.equal(seen.status,"already_published");assert.equal(seen.logical_key,r.logical_key);
 const unfinished=await prepare(newStore,l2,uid(2));assert.equal(unfinished.status,"reconcile_required");assert.equal(unfinished.logical_key,r2.logical_key);
});
test("expired proof/lease and policy change, foreign receipt, invalid internal RPC fail closed",async t=>{
 const f=fixture(t),s=f.open();s.install(null);const c=await s.issueChallenge(),p=await response(c);
 f.set(time+5*60*1000);await assert.rejects(s.prove(c.header.challenge_id,p));
 const c2=await s.issueChallenge(),l=await s.prove(c2.header.challenge_id,await response(c2));
 const bad=payloadFor(uid(1));bad.receipt.connection.id="foreign";
 await assert.rejects(s.prepare(l.lease_id,JSON.stringify(bad.selection),JSON.stringify(bad.receipt)));
 const changed=clone(policy);changed.routes[0].recipe_bindings[0].source_sha="f".repeat(40);
 await assert.rejects(f.open(enrollment,changed).issueChallenge());
 const r=await prepare(s,l);assert.equal(r.status,"reserved");
 f.set(Date.parse(l.expires_at));assert.throws(()=>s.assertReservation(r.logical_key,r.reservation_id,r.claim_sha256));
 await assert.rejects(prepare(s,l,uid(4)));
 const req=(u,method="POST",b={})=>new Request(u,{method,headers:{"content-type":"application/json"},...(method==="POST"?{body:JSON.stringify(b)}:{})});
 assert.equal((await dispatchOwnerRelayControl(req("https://event-store/install"),f.options())).status,404);
 assert.equal((await dispatchOwnerRelayControl(req("https://owner-relay-control/install?oops=1"),f.options())).status,404);
 assert.equal((await dispatchOwnerRelayControl(req("https://owner-relay-control/install","GET"),f.options())).status,404);
 assert.equal((await dispatchOwnerRelayControl(req("https://owner-relay-control/install","POST",{expected_previous:null,hostEnrollmentRaw:JSON.stringify(enrollment)}),f.options())).status,409);
 assert.equal((await dispatchOwnerRelayControl(req("https://owner-relay-control/challenge"),f.options(enrollment,policy,f.namespace.idFromName(project)))).status,409);
});

 
test("scheduler control persists one public challenge, current lease and pre-read dedup over exact internal client",async t=>{
 const f=fixture(t),calls=[];
 const namespace={...f.namespace,get(id){assert.equal(id.toString(),f.namespace.idFromName(ownerRelayControlName(JSON.stringify(enrollment))).toString());return {fetch(url,init){calls.push([url,init.method]);return dispatchOwnerRelayControl(new Request(url,init),f.options());}};}};
 const client=createOwnerRelayControlClient({namespace,hostEnrollmentRaw:JSON.stringify(enrollment)});
 assert.deepEqual(await client.status(),{status:"uninitialized"});
 const i=await client.install(null);assert.equal(i.status,"installed");
 assert.deepEqual(await client.status(),{status:"active",enrollment_sha256:i.enrollment_sha256,custody:null});
 const [c1,c2]=await Promise.all([client.issueChallenge(),client.issueChallenge()]);
 assert.deepEqual(c1,c2);f.reboot();
 assert.deepEqual(await client.issueChallenge(),c1);
 const l=await client.prove(c1.header.challenge_id,await response(c1));f.reboot();
 assert.deepEqual((await client.status()).custody,{lease_id:l.lease_id,expires_at:l.expires_at});
 const p=payloadFor(uid(1)),first=await client.lookup(p.selection);assert.equal(first.status,"new");
 const r=await client.prepare(l.lease_id,p.selection,p.receipt);assert.equal(r.status,"reserved");assert.equal(r.logical_key,first.logical_key);
 assert.equal(sealedPolicyDigest(r.claim),r.claim_sha256);
 assert.equal((await client.lookup(p.selection)).status,"reconcile_required");
 assert.deepEqual(await client.assertReservation(r.logical_key,r.reservation_id,r.claim_sha256),{status:"authorized"});
 assert.ok(calls.every(([u,m])=>u.startsWith("https://owner-relay-control/")&&m==="POST"));
 f.set(time+hour+60000);f.reboot();assert.equal((await client.status()).custody,null);
 const next=await client.issueChallenge();assert.notEqual(next.header.challenge_id,c1.header.challenge_id);
 assert.equal((await client.lookup(p.selection)).status,"reconcile_required");
 await assert.rejects(client.lookup({...p.selection,recipe_sha:source}));
});
