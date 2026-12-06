// Permanent/isolated direct REST client test on the actual Public bundle.
// Reuse only the pinned synthetic provider/SQLite fixture, not a modified runtime.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,rmSync} from "node:fs";
import {join,dirname,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
const [bundle,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(bundle&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),file=join(root,"streamguard-final-auth-workerd.mjs"),bytes=readFileSync(file);
assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),"3fa9aab984190e848efa7eab55ca1b4835bb8318");
let s=bytes.toString("utf8");const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("import miniflare from 'miniflare';","import miniflare from 'miniflare';\nimport {collectObservedLog} from '../../scripts/observed-log-client.mjs';");
replace("const [baselineArg,candidateArg,receipt]=process.argv.slice(2);\nassert(baselineArg&&candidateArg&&receipt);","const [baselineArg,receipt]=process.argv.slice(2);\nassert(baselineArg&&receipt);");
replace("const bundles=[resolve(baselineArg),resolve(candidateArg)],bundleHashes=bundles.map(p=>sha(readFileSync(p)));\nassert.notEqual(...bundleHashes);","const bundles=[resolve(baselineArg)],bundleHashes=bundles.map(p=>sha(readFileSync(p)));");
// The fixture's other-provider value is not a configured secret. Test explicit
// credential syntax for both providers, plus an unlabeled configured secret.
replace("const log=marker+'\\nprogress '+cc+'\\nwarning: '+gh+'\\nlast\\n';","const log=marker+'\\nprogress token='+cc+'\\nwarning: token='+gh+'\\nlast\\n';");
replace("const logResponse=async()=>{","const logResponse=async known=>{");
replace("return new FixtureResponse(log,{headers:{'content-type':'text/plain'}});","return new FixtureResponse(log+'configured fixture value '+known+'\\n'+('fixture ordinary output 🌍\\n').repeat(20),{headers:{'content-type':'text/plain'}});");
replace("if(p==='/api/v3/jobs/'+jobId+'/stdout')return await logResponse();","if(p==='/api/v3/jobs/'+jobId+'/stdout')return await logResponse(cc);");
replace("assert.equal(request.headers.get('cookie'),null);return await logResponse();","assert.equal(request.headers.get('cookie'),null);return await logResponse(gh);");
const pos=s.indexOf("const rows=[];");assert(pos>0&&s.split("const rows=[];").length===2);
s=s.slice(0,pos)+String.raw`
const rows=[],http_statuses=[];
const baseReceipt={kind:"observed-log-client-workerd",source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,http_statuses,external_network:false,hosted_verified:false,limitations:"Actual local Public Worker/SQLite, synthetic providers, bounded fixture-only fetch adapter. Not actual network latency, external ChatGPT/Work, provider completeness, hosted usage or physical cancellation."};
function makeSink(){let staged="",published=null,aborted=false;return {write(x){staged+=x;},commit(){published=staged;},abort(){staged="";aborted=true;},state:()=>({staged,published,aborted})};}
function scopeFor(s){const u=new URL(s.logPath,origin),q=u.searchParams;return {provider:s.github?"github-actions":"circleci",projectId:q.get("project_id"),connectionId:q.get("connection_id"),jobId:s.github?"gha-job:100:2:200":jobId,...(s.github?{repositoryId:123}:{step:1,execution:0,stream:"stdout"})};}
function makeFetch(a,s,before=()=>{}){
 let pages=0;
 const fetcher=async(url,init)=>{
  const u=new URL(url);assert.equal(u.origin,origin);assert.equal(u.pathname,new URL(s.logPath,origin).pathname);assert.equal(init.method,"GET");assert.equal(init.headers.Authorization,"Bearer "+s.token);assert.equal(init.redirect,"error");assert(!url.includes(s.token));
  await before(++pages);
  const r=await a.mf.dispatchFetch(url,{method:"GET",headers:{...init.headers,"cf-connecting-ip":"192.0.2.91"},signal:init.signal});
  http_statuses.push({kind:s.kind,page:pages,status:r.status});
  const reader=r.body?.getReader(),chunks=[];let total=0;
  if(reader)try{for(;;){const x=await bounded(reader.read(),"local REST response body",5000);if(x.done)break;total+=x.value.byteLength;assert(total<=120000);chunks.push(Buffer.from(x.value));}}finally{try{void reader.cancel().catch(()=>{});}catch{}reader.releaseLock();}
  return new Response([204,205,304].includes(r.status)?null:Buffer.concat(chunks,total),{status:r.status,headers:r.headers});
 };
 return {fetcher,pages:()=>pages};
}
const collect=(a,s,sink,f)=>collectObservedLog({origin,scope:scopeFor(s),token:s.token,sink,fetcher:f.fetcher,maxChars:256,maxPages:16,deadlineMs:15000});
try{
 const a=await launch(0);
 for(const kind of ["circleci-temporary","circleci-saved","github-temporary","github-saved"]){
  const s=await session(a,kind);
  reset(a);
  const reference=await a.call(s.logPath,{token:s.token});assert.equal(reference.status,200);const envelope=await reference.json(),expected=s.github?envelope.result:envelope;
  assert.equal(expected.observed_end_reached,true);assert.equal(expected.source_truncated,false);assert(expected.output.includes(marker));
  for(const secret of [cc,gh,s.token,"fixture-signature"])assert(!expected.output.includes(secret));
  reset(a);
  const normal=makeSink(),nf=makeFetch(a,s),r=await collect(a,s,normal,nf);
  assert.equal(normal.state().published,expected.output);assert.equal(r.snapshot,expected.snapshot);assert.equal(r.pages,nf.pages());assert(r.pages>1);assert.equal(r.observed_utf16_units,expected.output.length);assert.equal(r.provider_full_log_verified,false);assert.equal(a.calls.length,r.pages*(s.github?5:3));assert.deepEqual(a.rejections,[]);
  rows.push({kind,scenario:"complete_observed_view",pages:r.pages,provider_calls:a.calls.length,output_sha256:sha(normal.state().published),snapshot:r.snapshot,provider_full_log_verified:false});
  reset(a);
  const rate=makeSink(),rf=makeFetch(a,s,n=>{if(n===2)a.mode="rate";});
  await assert.rejects(collect(a,s,rate,rf),e=>e.code==="rate_limited"&&e.retryAfter===17);
  assert.equal(rf.pages(),2);assert.equal(rate.state().published,null);assert(rate.state().aborted);assert.equal(rate.state().staged,"");assert.deepEqual(a.rejections,[]);
  rows.push({kind,scenario:"rate_after_first_page",pages:rf.pages(),published:false,provider_calls:a.calls.length,retry_after:17});
  reset(a);let callsAtRevoke;
  const revoked=makeSink(),vf=makeFetch(a,s,async n=>{if(n===2){callsAtRevoke=a.calls.length;await revoke(a,s);}});
  await assert.rejects(collect(a,s,revoked,vf),{code:"access_denied"});
  assert.equal(vf.pages(),2);assert.equal(a.calls.length,callsAtRevoke);assert.equal(revoked.state().published,null);assert(revoked.state().aborted);assert.equal(revoked.state().staged,"");assert.deepEqual(a.rejections,[]);
  rows.push({kind,scenario:"revoked_between_pages",pages:vf.pages(),published:false,provider_calls:a.calls.length,provider_calls_after_revocation:0});
 }
 assert.equal(rows.length,12);const result={...baseReceipt,passed:true};writeFileSync(receipt,JSON.stringify(result,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify(result));
}catch(error){const result={...baseReceipt,passed:false,failed_after_rows:rows.length,error_class:error?.name==="AssertionError"?"assertion":error?.name==="ObservedLogError"?"collector":"execution"};writeFileSync(receipt,JSON.stringify(result,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify(result));throw error;}
finally{for(const a of active){a.providerGate.resolve();a.verifyGate.resolve();a.abortGate.resolve();}await Promise.allSettled(active.map(a=>a.mf.dispose()));rmSync(dir,{recursive:true,force:true});}
`;
const generated=join(root,"observed-log-client-generated.mjs");
try{writeFileSync(generated,s,{flag:"wx"});process.stdout.write(execFileSync(process.execPath,[generated,bundle,receipt],{encoding:"utf8",timeout:180000,maxBuffer:2*1024*1024}));}
finally{rmSync(generated,{force:true});}
