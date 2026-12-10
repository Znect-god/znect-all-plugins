// One-time owner-authorized read of the exact previously verified Pro run.
// Only RSA-OAEP/AES-GCM ciphertext leaves the protected runner. No plaintext
// artifact, key export, provider dispatch, grant, Cloudflare mutation or arbitrary target.
import {readFileSync,writeFileSync,mkdirSync,lstatSync,realpathSync} from "node:fs";
import {join,resolve} from "node:path";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash,createPublicKey,createCipheriv,createDecipheriv,randomBytes,publicEncrypt,privateDecrypt,generateKeyPairSync,constants} from "node:crypto";
import {cloud,client} from "../../plugins/znect-ci-bridge/deploy/public/legacy-update.mjs";
import {verifyConfiguredRevision} from "../../plugins/znect-ci-bridge/scripts/configured-relay.mjs";
import {readAuthorizedRunExport} from "../../plugins/znect-ci-bridge/scripts/observed-log-client.mjs";
import {verifyExportedRunReport} from "../../plugins/znect-ci-bridge/scripts/observed-run-report.mjs";
const repo="Znect-god/znect-all-plugins",branch="ci-bridge-2.0",path=".github/znect-cloudflare-request.json",marker="native-owner-pro-encrypted-session-20261210-01";
const source="86de9bc7bbe881a2ef358cfa99069c21873c05e9",version="40ba1633-2327-4233-bedd-57210023f36f",deployment="85893960-8e90-4f89-8343-22e66e676fba";
const expectedRun="c7bd0981-50e2-4129-af1f-8d7d046a62fc",expectedBytes=27044,expectedSha="f64133fd10999a349935b853395f845d2874d2ec2683400fc9f6b3f0361ffcc8";
const recipientSPKI="MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEArySP+CDt9SrT64ThtlJR9fcqi/YcOhlqw9YTIiJ1Vbwp+P5ep5TucnonBxtEbl5DOjJIw6SIQPc0wRIBgWtwDzMAldQlZ/GUflHI2mGedMZRXIJPWhQpe1GPYdyC9kqmlRXptESkcCjEbXGIhbO9ZJffGkgzDQqqh4hry4hKGAZb0n6AmlYwtuiqhO6PZlwjOGwBUZZwhCcRchJ/M3gysfOGl49DzkhNVMC00LdQZ8sm9RbYyjJMFwHPsNr2VV1f4P7MDknINEmV7pQnAPWH2oHhW7XmuF3XBzU4+s1r6hzd0P9Y5qPaZAyagChF6Mb9HKYedNo340kNJ1/c6r9eQAV+QvfxtISf4DwIfspVfi+uomMm3FP/35lW3vYJBmZMeauMAPAJ4uMeK2Zx7VMTsocb/cQRmNB60WxaFIlOixnmsCVTPb79mIOMCSfA+yjjWSr4q5e0zqKnXms0YaMOH/yKOFnQdNVclkbAhSdRdzbZStBspxvlosfSHC6B37LNAgMBAAE=";
const recipientFingerprint="af4ffea60ac39d29b7282cb3eb6329af66d2136d897d36fd7d9c539fbbab0a94";
const origin="https://znect-ci-bridge.znect699.workers.dev",projectId="znect-build",connectionId="circleci-main";
const recipe="d4c583bdd7ea5fa9fd32535135bc9ceea2a9ce3b",proSource="96f93dd04a17aeca4d93a1ce912f1df49802e7d2",currentPro="99ef5bfc45b6c97bd3031c321035a60667bf559a";
const workflow="e731f850-91ae-47e3-8229-19a8548ff3c8",job="d4e87273-0076-4759-b52f-ef2aed87e343",uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const need=(v,code)=>{if(!v)throw Error(code);};
const git=args=>execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:20000,env:{PATH:process.env.PATH,HOME:process.env.HOME,LC_ALL:"C",GIT_TERMINAL_PROMPT:"0"}}).trim();
function guard(){
 const q=JSON.parse(readFileSync(path,"utf8")),head=git(["rev-parse","HEAD"]),age=Date.now()/1000-Number(git(["log","-1","--format=%ct"]));
 need(Object.keys(q).sort().join(",")==="operation,request_id"&&q.operation==="native_owner_pro_encrypted_read"&&q.request_id===marker&&process.env.GITHUB_ACTIONS==="true"&&process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REPOSITORY_ID==="1454349357"&&process.env.GITHUB_REF==="refs/heads/"+branch&&process.env.GITHUB_EVENT_NAME==="push"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.GITHUB_ACTOR==="Znect-god"&&process.env.GITHUB_SHA===head&&age>=-30&&age<=1800&&git(["diff","--name-only","HEAD^","HEAD"])===path&&git(["ls-remote","https://github.com/"+repo+".git","refs/heads/"+branch])===head+"\trefs/heads/"+branch,"context_denied");
 need(git(["diff","--name-only",source,head,"--","plugins/znect-ci-bridge/src","plugins/znect-ci-bridge/scripts","plugins/znect-ci-bridge/deploy","plugins/znect-ci-bridge/package.json","plugins/znect-ci-bridge/package-lock.json"])==="","runtime_source_changed");
}
const bounded=async(r,max=1048576)=>{if(!r.ok){const status=r.status;await r.body?.cancel();throw Error("provider_http_"+status);}let n=0;const chunks=[];for await(const b of r.body){n+=b.length;need(n<=max,"response_limit");chunks.push(b);}return JSON.parse(Buffer.concat(chunks).toString("utf8"));};

const hash=b=>createHash("sha256").update(b).digest("hex");
function recipient(der,fingerprint){
 need(Buffer.isBuffer(der)&&der.length<1024&&hash(der)===fingerprint,"recipient_identity");
 const key=createPublicKey({key:der,format:"der",type:"spki"});
 need(key.asymmetricKeyType==="rsa"&&key.asymmetricKeyDetails?.modulusLength===3072&&key.asymmetricKeyDetails?.publicExponent===65537n&&key.export({format:"der",type:"spki"}).equals(der),"recipient_key_invalid");return key;
}
function seal(raw,der,fingerprint,request){
 need(Buffer.isBuffer(raw)&&raw.length>0&&raw.length<=64*1024*1024,"payload_size");
 const pub=recipient(der,fingerprint),header={schema_version:1,kind:"znect_owner_report_session_envelope",algorithm:"RSA-OAEP-3072+AES-256-GCM",request_id:request,recipient_sha256:fingerprint,payload_bytes:raw.length,payload_sha256:hash(raw)};
 const key=randomBytes(32),nonce=randomBytes(12);
 try{
  const c=createCipheriv("aes-256-gcm",key,nonce);c.setAAD(Buffer.from(JSON.stringify(header),"utf8"));
  const body=Buffer.concat([c.update(raw),c.final()]),tag=c.getAuthTag();
  const wrapped=publicEncrypt({key:pub,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},key);
  return {header,wrapped_key:wrapped.toString("base64"),nonce:nonce.toString("base64"),tag:tag.toString("base64"),ciphertext:body.toString("base64")};
 }finally{key.fill(0);}
}
function openFixture(e,privateKey){
 const key=privateDecrypt({key:privateKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:"sha256"},Buffer.from(e.wrapped_key,"base64"));
 try{const d=createDecipheriv("aes-256-gcm",key,Buffer.from(e.nonce,"base64"));d.setAAD(Buffer.from(JSON.stringify(e.header),"utf8"));d.setAuthTag(Buffer.from(e.tag,"base64"));return Buffer.concat([d.update(Buffer.from(e.ciphertext,"base64")),d.final()]);}finally{key.fill(0);}
}
function selfTest(){
 const actual=Buffer.from(recipientSPKI,"base64");recipient(actual,recipientFingerprint);
 const {publicKey,privateKey}=generateKeyPairSync("rsa",{modulusLength:3072}),der=publicKey.export({format:"der",type:"spki"}),fp=hash(der),raw=Buffer.from("synthetic report only");
 const e=seal(raw,der,fp,"fixture");assert(openFixture(e,privateKey).equals(raw));
 assert(!JSON.stringify(e).includes(raw.toString()));assert.equal(e.header.payload_sha256,hash(raw));
 assert.throws(()=>seal(raw,der,"0".repeat(64),"fixture"),/recipient_identity/);
 assert.throws(()=>openFixture({...e,header:{...e.header,request_id:"foreign"}},privateKey));
 const bad=Buffer.from(e.ciphertext,"base64");bad[0]^=1;assert.throws(()=>openFixture({...e,ciphertext:bad.toString("base64")},privateKey));
 const wrong=generateKeyPairSync("rsa",{modulusLength:3072}).privateKey;assert.throws(()=>openFixture(e,wrong));
 console.log("ZNECT_ENCRYPTED_HANDOFF_FIXTURES 7/7 PASS");
}
async function exactWire(r){
 need(r.headers.get("x-znect-report-bytes")===String(expectedBytes)&&r.headers.get("x-znect-report-sha256")===expectedSha,"historical_report_pin");
 let n=0;const chunks=[];for await(const b of r.body??[]){n+=b.length;need(n<=expectedBytes,"wire_size");chunks.push(b);}
 const raw=Buffer.concat(chunks);need(raw.length===expectedBytes&&hash(raw)===expectedSha,"wire_integrity");return raw;
}
function writeEncrypted(raw){
 const root=resolve(process.env.RUNNER_TEMP??""),st=lstatSync(root);
 need(root.startsWith("/")&&st.isDirectory()&&!st.isSymbolicLink()&&realpathSync(root)===root,"runner_temp");
 const envelope=seal(raw,Buffer.from(recipientSPKI,"base64"),recipientFingerprint,marker);
 const out=join(root,"znect-encrypted-pro-report");mkdirSync(out,{mode:0o700});
 const bytes=Buffer.from(JSON.stringify(envelope)+"\n","utf8");
 writeFileSync(join(out,"report.sealed.json"),bytes,{mode:0o600,flag:"wx"});
 return {encrypted_bytes:bytes.length,encrypted_sha256:hash(bytes),recipient_sha256:recipientFingerprint,ciphertext_only:true};
}

async function main(){
 if(process.argv[2]==="--self-test")return selfTest();
 need(process.argv.length===2,"argument_denied");guard();
 recipient(Buffer.from(recipientSPKI,"base64"),recipientFingerprint);
 const receipt={product:"znect-pro",source:proSource,current_candidate:currentPro,recipe,workflow,job,report_verified:false,current_candidate_verified:false,cloud_writes:0,provider_dispatches:0,raw_report_exported:false,private_publication:false};
 let stage="baseline";
 try{
  const get=cloud({account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN});
  const active=async()=>{const d=(await get("/deployments?per_page=1")).deployments?.[0];need(d?.id===deployment&&d.versions?.length===1&&d.versions[0].version_id===version&&d.versions[0].percentage===100,"owner_allocation_changed");};
  await active();
  const web=process.env.LEGACY_WEB_ACCEPTANCE_TOKEN,mcp=process.env.LEGACY_MCP_ACCEPTANCE_TOKEN,provider=process.env.CIRCLECI_ACCEPTANCE_TOKEN;
  need(/^[a-f0-9]{64}$/.test(web??"")&&/^[a-f0-9]{64}$/.test(mcp??"")&&web!==mcp&&!!provider,"credentials_unavailable");
  const c=client(origin,web,mcp),info=await c.call("/api/v1/bridge",web);
  need(info.product_version==="2.0.0"&&info.full_run_export?.format==="observed-run-export-v1"&&info.full_run_export.one_lease_per_report===true&&!info.artifact_download,"report_capability");
  stage="provider_identity";
  const providerRead=async p=>bounded(await fetch("https://circleci.com/api/v2/"+p,{method:"GET",headers:{"Circle-Token":provider,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)}),262144);
  const w=await providerRead("workflow/"+workflow);need(w.id===workflow&&uuid.test(w.pipeline_id??"")&&w.name==="pro-product-one-shot"&&w.status==="success","workflow_identity");
  const j=await providerRead("workflow/"+workflow+"/job");
  // The v2 response independently corroborates the exact job; the v3
  // report inventory must independently prove enumeration and completion.
  // An omitted v2 cursor is not treated as proof of end-of-pagination.
  receipt.v2_job_shape={items:Array.isArray(j.items),count:Array.isArray(j.items)?j.items.length:null,cursor:j.next_page_token===null?"end":j.next_page_token===undefined?"omitted":"present",id_match:j.items?.[0]?.id===job,name_match:j.items?.[0]?.name==="pro-product-acceptance",status_success:j.items?.[0]?.status==="success"};
  need(Array.isArray(j.items)&&j.items.length===1,"v2_job_count");
  need(j.next_page_token===null||j.next_page_token===undefined,"v2_job_cursor_present");
  need(j.items[0].id===job,"v2_job_id");
  need(j.items[0].name==="pro-product-acceptance","v2_job_name");
  need(j.items[0].status==="success","v2_job_status");
  need(w.pipeline_id===expectedRun,"run_identity");const runId=expectedRun,qs=new URLSearchParams({project_id:projectId,connection_id:connectionId}),runPath="/api/v1/runs/"+runId;
  const detail=await c.call(runPath+"?"+qs,web),pipeline=await providerRead("pipeline/"+runId),values=await providerRead("pipeline/"+runId+"/values");
  need(detail.project?.id===projectId&&detail.connection?.id===connectionId&&detail.run?.id===runId&&detail.run.branch==="main"&&detail.run.providerPhase==="ended"&&["success","succeeded"].includes(detail.run.status)&&Array.isArray(detail.workflows)&&detail.workflows.length===1&&detail.workflows[0].workflow?.id===workflow&&detail.workflows[0].jobs?.length===1&&detail.workflows[0].jobs[0].id===job,"bridge_inventory");
  need(verifyConfiguredRevision({run:detail.run,pipeline,values,route:{project_id:projectId,recipe_repository:"Znect-god/znect-build"},projectSlug:w.project_slug??pipeline.project_slug})===recipe,"recipe_identity");
  receipt.independent_revision_verified=true;receipt.run_id=runId;
  stage="report";
  let raw;const scope={provider:"circleci",projectId,connectionId,runId};
  const wire=await readAuthorizedRunExport({origin,scope,token:web,signal:AbortSignal.timeout(150000),fetcher:async(url,options)=>{
   need(url===origin+runPath+"/report-export?"+qs&&options.method==="GET"&&options.redirect==="error","report_path_denied");
   const r=await fetch(url,options);receipt.report_http=r.status;
   if(!r.ok){let n=0;const chunks=[];try{for await(const b of r.body??[]){n+=b.length;if(n>4096)throw Error("bounded_error");chunks.push(b);}const code=JSON.parse(Buffer.concat(chunks).toString("utf8"))?.error;receipt.report_error=["report_admission_unavailable","report_collection_incomplete","report_capacity_exceeded","report_read_failed","report_run_not_terminal","scope_not_found","report_export_not_enabled","report_quota_exhausted","circleci_rate_limited"].includes(code)?code:"unclassified";}catch{receipt.report_error="unclassified";}return new Response(null,{status:r.status,headers:r.headers});}
   raw=await exactWire(r.clone());return r;
  }});
  const report=verifyExportedRunReport(wire.value,{origin,projectId,connectionId,runId,token:web});
  need(report.jobs.length===1&&report.jobs[0].id===job&&report.jobs[0].workflowId===workflow&&["success","succeeded"].includes(report.run_status),"report_identity");
  const logs=report.jobs.flatMap(j=>j.actions.flatMap(a=>a.streams));
  need(report.coverage.actions_observed===5&&logs.length===10&&logs.length===report.coverage.streams_read&&report.jobs[0].artifacts.inventory_verified===true&&report.jobs[0].artifacts.observed_count===1&&report.jobs[0].tests.truncated===false&&logs.reduce((n,x)=>n+Buffer.byteLength(x.text),0)===21817,"coverage_mismatch");
  need(Buffer.isBuffer(raw)&&raw.length===wire.bytes&&wire.sha256===expectedSha&&hash(raw)===expectedSha,"wire_integrity");
  const clean=new TextDecoder("utf-8",{fatal:true}).decode(raw);
  for(const secret of [web,mcp,provider,process.env.CLOUDFLARE_API_TOKEN]){need(typeof secret==="string"&&secret.length>0&&!clean.includes(secret)&&!JSON.stringify(report).includes(secret),"credential_echo");}
  await active();guard();
  stage="encrypt";const encrypted=writeEncrypted(raw);raw.fill(0);
  Object.assign(receipt,encrypted,{report_verified:true,complete:true,wire_bytes:wire.bytes,wire_sha256:wire.sha256,jobs:1,actions:report.coverage.actions_observed,streams:logs.length,log_bytes:logs.reduce((n,x)=>n+Buffer.byteLength(x.text),0),artifact_entries:report.jobs[0].artifacts.observed_count,provider_requests:report.provider_requests,provider_full_log_verified:false,artifact_contents_verified:false});
 }catch(e){receipt.complete=false;receipt.failure_stage=stage;receipt.failure=/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"operation_failed";}
 console.log("ZNECT_ENCRYPTED_PRO_REPORT_RECEIPT "+JSON.stringify(receipt));if(!receipt.complete)process.exitCode=1;
}
main().catch(e=>{console.error("ZNECT_ENCRYPTED_PRO_REPORT_FAILED "+(/^[a-z0-9_]{1,100}$/.test(e?.message??"")?e.message:"context_denied"));process.exitCode=1;});
