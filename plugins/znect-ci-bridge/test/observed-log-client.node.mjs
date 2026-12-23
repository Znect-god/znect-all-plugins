import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtempSync,readFileSync,existsSync,rmSync,writeFileSync,readdirSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {collectObservedLog,privateFileSink} from "../scripts/observed-log-client.mjs";
const token="fixture-web-credential-123456",origin="https://bridge.example";
const cc={provider:"circleci",projectId:"fixture-project",connectionId:"fixture-connection",jobId:"01234567-89ab-cdef-0123-456789abcdef",step:0,execution:0,stream:"stdout"};
const gh={provider:"github-actions",projectId:cc.projectId,connectionId:cc.connectionId,jobId:"gha-job:123:2:456",repositoryId:99};
const text="first\n"+"x".repeat(249)+"🌍\n"+("second line\n").repeat(45);
function fixture(scope=cc,body=text,{prefix=false,mutate=(r)=>r,statusAt=null}={}){
 const key=scope.provider==="circleci"?[scope.projectId,scope.connectionId,scope.jobId,scope.step,scope.execution,scope.stream]:["github-actions",scope.projectId,scope.connectionId,scope.repositoryId,scope.jobId,"job_combined_log"];
 const snapshot=createHash("sha256").update("cibridge-log-v2\0"+JSON.stringify(JSON.stringify(key))+"\0").update(body).update("\0"+(prefix?"1":"0")).digest("hex");
 let calls=0;
 const fetcher=async(url,init)=>{
  calls++;const u=new URL(url),q=u.searchParams;assert.equal(u.origin,origin);assert.equal(init.method,"GET");assert.equal(init.headers.Authorization,"Bearer "+token);assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");assert(!url.includes(token));
  assert.equal(q.get("project_id"),scope.projectId);assert.equal(q.get("connection_id"),scope.connectionId);assert.equal(q.get("view"),"range");assert.equal(q.get("log_version"),"2");
  const offset=Number(q.get("offset")),maxChars=Number(q.get("max_chars"));assert(maxChars>=256&&maxChars<=30000);
  if(offset)assert.equal(q.get("snapshot"),snapshot);else assert.equal(q.get("snapshot"),null);
  if(scope.provider==="circleci"){assert.equal(u.pathname,"/api/v1/jobs/"+scope.jobId+"/logs");assert.equal(q.get("step_num"),String(scope.step));assert.equal(q.get("execution"),String(scope.execution));assert.equal(q.get("stream"),scope.stream);}
  else assert.equal(u.pathname,"/api/v1/github-actions/jobs/"+scope.jobId+"/logs");
  if(statusAt&&calls===statusAt[0])return new Response("fixture-private-error",{status:statusAt[1],headers:{"retry-after":"17"}});
  let end=Math.min(offset+maxChars,body.length);if(end<body.length&&/[\uD800-\uDBFF]/.test(body[end-1]))end--;
  const r={job_id:scope.jobId,log_view_version:2,view:"range",snapshot,coordinate_space:"normalized_redacted_utf16",coverage:prefix?"bounded_provider_prefix":"provider_response_eof",provider_full_log_verified:false,source_truncated:prefix,source_byte_cap:25*1024*1024,source_bytes_read:Buffer.byteLength(body),observed_utf16_units:body.length,observed_lines:body?body.split("\n").length-Number(body.endsWith("\n")):0,effective_max_chars:maxChars,normalization:"streamed_terminal_controls_removed_crlf_to_lf_credentials_redacted_partial_final_line_omitted",stateless_refetch:true,max_line_units:65536,output:body.slice(offset,end),offset,end_offset:end,start_line:1,end_line:1,next_offset:end<body.length?end:null,observed_end_reached:end===body.length,truncated:prefix||offset>0||end<body.length};
  const common={project_id:scope.projectId,connection_id:scope.connectionId,read_only:true,data_trust:"untrusted_ci_output"};
  const v=scope.provider==="circleci"?{...common,step_num:scope.step,execution:scope.execution,stream:scope.stream,...r}:{...common,provider:"github-actions",result:{run_id:"gha-run:123:2",log_scope:"job_combined_log",step_logs_verified:false,...r}};
  return new Response(JSON.stringify(mutate(v,calls)),{headers:{"content-type":"application/json"}});
 };
 return {fetcher,snapshot,calls:()=>calls};
}
function sink(){let staged="",published=null,aborts=0;return {write(s){staged+=s;},commit(){published=staged;},abort(){staged="";aborts++;},state:()=>({staged,published,aborts})};}
const run=(f,s,scope=cc,options={})=>collectObservedLog({origin,scope,token,sink:s,fetcher:f.fetcher,maxChars:256,...options});
for(const scope of [cc,gh])test(scope.provider+" exact observed Unicode log and snapshot",async()=>{const f=fixture(scope),s=sink(),r=await run(f,s,scope);assert.equal(s.state().published,text);assert.equal(r.snapshot,f.snapshot);assert.equal(r.pages,f.calls());assert(r.pages>1);assert.equal(r.complete_observed_view,true);assert.equal(r.provider_full_log_verified,false);assert.equal(r.source_bytes_read_sum,Buffer.byteLength(text)*r.pages);});
test("empty observed log",async()=>{const s=sink(),f=fixture(cc,"");const r=await run(f,s);assert.equal(r.pages,1);assert.equal(s.state().published,"");});
test("prefix requires explicit opt-in and never claims complete provider log",async()=>{let s=sink();await assert.rejects(run(fixture(cc,text,{prefix:true}),s),{code:"bounded_prefix_requires_opt_in"});assert.equal(s.state().published,null);s=sink();const r=await run(fixture(cc,text,{prefix:true}),s,cc,{allowPrefix:true});assert.equal(r.coverage,"bounded_provider_prefix");assert.equal(r.provider_full_log_verified,false);});
const bad=[
 ["foreign scope",v=>({...v,connection_id:"other-connection"}),"scope_mismatch"],
 ["foreign attempt",(v)=>({...v,execution:1}),"scope_mismatch"],
 ["wrong log version",v=>({...v,log_view_version:1}),"invalid_view"],
 ["false completeness",v=>({...v,provider_full_log_verified:true}),"invalid_view"],
 ["offset gap",v=>({...v,offset:v.offset+1}),"invalid_coordinates"],
 ["wrong end",v=>({...v,end_offset:v.end_offset+1}),"invalid_coordinates"],
 ["wrong cursor",v=>({...v,next_offset:999}),"invalid_continuation"],
 ["missing progress",v=>({...v,output:"",end_offset:v.offset,next_offset:v.offset}),"invalid_continuation"],
 ["unpaired UTF16",v=>({...v,output:"\ud800"+v.output.slice(1)}),"invalid_coordinates"],
 ["credential echo",v=>({...v,metadata:token}),"credential_echo"],
 ["tampered output",(v,n)=>n===1?({...v,output:"X"+v.output.slice(1)}):v,"snapshot_integrity_failed"],
 ["second page snapshot change",(v,n)=>n===2?{...v,snapshot:"a".repeat(64)}:v,"snapshot_changed"]
];
for(const [name,mutate,code] of bad)test(name+" leaves no published data",async()=>{const s=sink();await assert.rejects(run(fixture(cc,text,{mutate}),s),{code});assert.equal(s.state().published,null);assert.equal(s.state().staged,"");assert.equal(s.state().aborts,1);});
for(const [status,code] of [[401,"access_denied"],[409,"snapshot_changed"],[429,"rate_limited"],[503,"bridge_response_unavailable"]])test("HTTP "+status+" after first part",async()=>{const f=fixture(cc,text,{statusAt:[2,status]}),s=sink();await assert.rejects(run(f,s),e=>e.code===code&&(status!==429||e.retryAfter===17));assert.equal(f.calls(),2);assert.equal(s.state().published,null);assert.equal(s.state().staged,"");});
test("page and cumulative reservation stop before next request",async()=>{for(const opts of [{maxPages:1},{maxSourceBytes:25*1024*1024}]){const f=fixture(),s=sink();await assert.rejects(run(f,s,cc,opts),{code:"client_budget_exhausted"});assert.equal(f.calls(),1);assert.equal(s.state().published,null);}});
test("body limit and non-JSON",async()=>{for(const [body,type,code] of [["x".repeat(85001),"application/json","response_limit"],["bad","text/html","invalid_response_type"],["{","application/json","invalid_response_json"]]){const s=sink();await assert.rejects(run({fetcher:async()=>new Response(body,{headers:{"content-type":type}})},s),{code});assert.equal(s.state().published,null);}});
test("pre-cancel and hung fetch deadline",async()=>{const c=new AbortController();c.abort();let s=sink(),f=fixture();await assert.rejects(run(f,s,cc,{signal:c.signal}),{code:"cancelled_or_deadline"});assert.equal(f.calls(),0);s=sink();const keep=setInterval(()=>{},100);try{await assert.rejects(run({fetcher:()=>new Promise(()=>{})},s,cc,{deadlineMs:25}),{code:"cancelled_or_deadline"});}finally{clearInterval(keep);}assert.equal(s.state().published,null);});
test("unsafe origin and malformed scope perform zero requests",async()=>{const f=fixture(),s=sink();await assert.rejects(run(f,s,cc,{origin:"http://bridge.example"}),{code:"invalid_origin"});await assert.rejects(run(f,s,{...cc,jobId:"../../x"}),{code:"invalid_scope"});assert.equal(f.calls(),0);});
test("private file sink atomic no-clobber and cleanup",async()=>{const dir=mkdtempSync(join(tmpdir(),"cibridge-log-client-"));try{const output=join(dir,"log.txt"),s=privateFileSink(output);assert(!existsSync(output));await run(fixture(),s);assert.equal(readFileSync(output,"utf8"),text);assert.equal(statSync(output).mode&0o777,0o600);assert.deepEqual(readdirSync(dir),["log.txt"]);const other=privateFileSink(output);await assert.rejects(run(fixture(cc,"other"),other),{code:"client_collection_failed"});assert.equal(readFileSync(output,"utf8"),text);assert.deepEqual(readdirSync(dir),["log.txt"]);const bad=join(dir,"bad.txt");await assert.rejects(run(fixture(cc,text,{statusAt:[2,401]}),privateFileSink(bad)),{code:"access_denied"});assert(!existsSync(bad));assert.deepEqual(readdirSync(dir),["log.txt"]);}finally{rmSync(dir,{recursive:true,force:true});}});

test("wrong registered GitHub repository ID fails final snapshot check",async()=>{const f=fixture(gh),s=sink();await assert.rejects(run(f,s,{...gh,repositoryId:100}),{code:"snapshot_integrity_failed"});assert.equal(s.state().published,null);});
test("caller scope mutation cannot change a running request identity",async()=>{const f=fixture(),scope={...cc},s=sink();await run({fetcher:async(...a)=>{const r=await f.fetcher(...a);scope.execution=99;return r;}},s,scope);assert.equal(s.state().published,text);});
test("invalid configuration also clears private staging",async()=>{const s=sink();await assert.rejects(run(fixture(),s,cc,{origin:"http://bridge.example"}),{code:"invalid_origin"});assert.equal(s.state().aborts,1);});
test("hung response stream aborts and does not publish",async()=>{const s=sink();let cancelled=false;const keep=setInterval(()=>{},100);try{const stream=new ReadableStream({pull(){return new Promise(()=>{});},cancel(){cancelled=true;}});await assert.rejects(run({fetcher:async()=>new Response(stream,{headers:{"content-type":"application/json"}})},s,cc,{deadlineMs:35}),{code:"cancelled_or_deadline"});assert(cancelled);}finally{clearInterval(keep);}assert.equal(s.state().published,null);});

test("invalid server range and execution bounds denied before network",async()=>{const f=fixture(),s=sink();await assert.rejects(run(f,s,cc,{maxChars:255}),{code:"invalid_client_options"});await assert.rejects(run(f,s,cc,{maxChars:30001}),{code:"invalid_client_options"});await assert.rejects(run(f,s,{...cc,execution:10001}),{code:"invalid_scope"});assert.equal(f.calls(),0);});

test("Web credential accidentally used as URL scope or host is rejected before transport",async()=>{for(const opts of [{scope:{...cc,projectId:token}},{scope:{...cc,connectionId:token}},{origin:"https://"+token+".example"},{origin:"https://Fixture-Web-Credential-123456.example",token:"Fixture-Web-Credential-123456"}]){const f=fixture(),s=sink();await assert.rejects(collectObservedLog({origin,scope:cc,token,sink:s,fetcher:f.fetcher,maxChars:256,...opts}),{code:"credential_in_target"});assert.equal(f.calls(),0);assert.equal(s.state().published,null);assert.equal(s.state().aborts,1);}});

// E9.5 avoid guaranteed-impossible collection, preserving the original limit.
test("impossible page budget stops after the first validated page without staging",async()=>{
 for(const scope of [cc,gh]){
  const body="x".repeat(1025),f=fixture(scope,body),s=sink();let writes=0;const write=s.write;s.write=x=>{writes++;write(x);};
  await assert.rejects(run(f,s,scope,{maxPages:4}),{code:"client_budget_exhausted"});assert.equal(f.calls(),1);assert.equal(writes,0);assert.equal(s.state().published,null);assert.equal(s.state().aborts,1);
  const exact=fixture(scope,"x".repeat(1024)),ok=sink();const r=await run(exact,ok,scope,{maxPages:4});assert.equal(r.pages,4);assert.equal(exact.calls(),4);assert.equal(ok.state().published,"x".repeat(1024));
 }
});
test("large observed log that cannot fit maximum page allowance uses only one provider read",async()=>{
 const body="x".repeat(128*30000+1),f=fixture(cc,body),s=sink();
 await assert.rejects(run(f,s,cc,{maxChars:30000,maxPages:128,maxSourceBytes:1024*1024*1024}),{code:"client_budget_exhausted"});assert.equal(f.calls(),1);assert.equal(s.state().published,null);
});
test("optimistic page lower bound does not change valid Unicode boundaries or exact empty results",async()=>{
 const body="x".repeat(255)+"🌍"+"y".repeat(255),f=fixture(cc,body),s=sink();const r=await run(f,s,cc,{maxPages:3});assert.equal(r.pages,3);assert.equal(s.state().published,body);
 const empty=fixture(gh,""),out=sink();const e=await run(empty,out,gh,{maxPages:1});assert.equal(e.pages,1);assert.equal(out.state().published,"");
});

// A fetcher may resolve after the monotonic deadline but before the timer callback.
// Discard the response even when no reader was acquired and no data was staged.
for(const scope of [cc,gh])for(const status of [200,429])test(scope.provider+" discards late HTTP "+status+" body before parsing",async t=>{
 let clock=0,calls=0,cancelled=0;const s=sink();
 t.mock.method(performance,"now",()=>clock);
 const fetcher=async()=>{calls++;clock=120001;return new Response(new ReadableStream({cancel(){cancelled++;}}),{status,headers:{"content-type":"application/json"}});};
 await assert.rejects(run({fetcher},s,scope,{deadlineMs:120000}),{code:"cancelled_or_deadline"});
 assert.equal(calls,1);assert.equal(cancelled,1);assert.deepEqual(s.state(),{staged:"",published:null,aborts:1});
});

test("range line totals are recomputed across page boundaries for CircleCI and GitHub",async()=>{
 const body="x".repeat(255)+"\n😀\nlast";
 for(const scope of [cc,gh]){
  const good=fixture(scope,body),published=sink(),r=await run(good,published,scope);
  assert.equal(good.calls(),2);assert.equal(r.observed_lines,3);assert.equal(published.state().published,body);
  const bad=fixture(scope,body,{mutate:v=>scope.provider==="circleci"?{...v,observed_lines:v.observed_lines+1}:{...v,result:{...v.result,observed_lines:v.result.observed_lines+1}}}),staged=sink();
  await assert.rejects(run(bad,staged,scope),{code:"snapshot_integrity_failed"});
  assert.equal(bad.calls(),2);assert.equal(staged.state().published,null);assert.equal(staged.state().staged,"");assert.equal(staged.state().aborts,1);
 }
});
test("raw terminal controls on a later page discard the prior private staging",async()=>{
 for(const scope of [cc,gh]){
  const f=fixture(scope,"x".repeat(256)+"\u001b[31mERROR\rhidden\n"),s=sink();
  await assert.rejects(run(f,s,scope),{code:"invalid_view"});assert.equal(f.calls(),2);
  assert.equal(s.state().published,null);assert.equal(s.state().staged,"");assert.equal(s.state().aborts,1);
 }
});

test("range metadata with ambiguous duplicate execution never stages or publishes output",async()=>{
 const f=fixture(),s=sink();
 const fetcher=async(...args)=>{
  const response=await f.fetcher(...args),raw=await response.text();
  return new Response(raw.replace('"execution":0','"execution":1,"execu\\u0074ion":0'),{headers:{"content-type":"application/json"}});
 };
 await assert.rejects(run({fetcher},s),{code:"invalid_response_json"});
 assert.deepEqual(s.state(),{staged:"",published:null,aborts:1});
 assert.equal(f.calls(),1);
});

test("CircleCI range accepts an exact valid 30,000-unit localized log exceeding 85,000 wire bytes",async()=>{
 const body="界".repeat(30000),f=fixture(cc,body),s=sink();
 const r=await run(f,s,cc,{maxChars:30000,maxPages:1});
 assert.equal(r.pages,1);assert.equal(r.observed_utf16_units,30000);
 assert.ok(r.response_bytes>85000);assert.equal(f.calls(),1);
 assert.equal(s.state().published,body);
});
test("CircleCI range keeps the server's 85,000 decoded-unit envelope bound",async()=>{
 for(const size of [85000,85001]){
  const body="界".repeat(1000),f=fixture(cc,body),s=sink();
  const fetcher=async(...args)=>{
   const response=await f.fetcher(...args),data=await response.json();
   data.fixture_padding="";
   const len=JSON.stringify(data).length;
   data.fixture_padding="界".repeat(size-len);
   const raw=JSON.stringify(data);
   assert.equal(raw.length,size);assert.ok(Buffer.byteLength(raw)>85000&&Buffer.byteLength(raw)<=255000);
   return new Response(raw,{headers:{"content-type":"application/json"}});
  };
  if(size===85000){
   const r=await run({fetcher},s,cc,{maxChars:30000,maxPages:1});
   assert.equal(r.pages,1);assert.equal(s.state().published,body);
  }else{
   await assert.rejects(run({fetcher},s,cc,{maxChars:30000,maxPages:1}),{code:"response_limit"});
   assert.deepEqual(s.state(),{staged:"",published:null,aborts:1});
  }
  assert.equal(f.calls(),1);
 }
});
test("GitHub Actions range still uses its unchanged 120,000 UTF-8 byte limit",async()=>{
 const f=fixture(gh,"界".repeat(30000)),s=sink(),r=await run(f,s,gh,{maxChars:30000,maxPages:1});
 assert.ok(r.response_bytes>85000&&r.response_bytes<=120000);
 const over=fixture(gh,"ok"),out=sink();
 const fetcher=async(...args)=>{
  const response=await over.fetcher(...args),data=await response.json();data.fixture_padding="";
  data.fixture_padding="x".repeat(120001-Buffer.byteLength(JSON.stringify(data)));
  return new Response(JSON.stringify(data),{headers:{"content-type":"application/json"}});
 };
 await assert.rejects(run({fetcher},out,gh,{maxChars:30000,maxPages:1}),{code:"response_limit"});
 assert.deepEqual(out.state(),{staged:"",published:null,aborts:1});
});

test("range EOF cannot be published with an explicitly exhausted provider budget",async()=>{
 for(const scope of [cc,gh])for(const at of [1,2]){
  const body="x".repeat(300),f=fixture(scope,body,{mutate:(v,n)=>n===at?{...v,network_budget:{limit_reached:true,reason:"bytes"}}:v}),s=sink();
  let writes=0;const write=s.write;s.write=x=>{writes++;write(x);};
  await assert.rejects(run(f,s,scope),{code:"invalid_view"});assert.equal(f.calls(),at);assert.equal(writes,at-1);assert.deepEqual(s.state(),{staged:"",published:null,aborts:1});
 }
});
test("an explicitly bounded prefix may be collected after provider byte exhaustion only by opt-in",async()=>{
 for(const scope of [cc,gh]){
  const body="x".repeat(300),f=fixture(scope,body,{prefix:true,mutate:v=>({...v,network_budget:{limit_reached:true,reason:"bytes"}})}),s=sink();
  const r=await run(f,s,scope,{allowPrefix:true});assert.equal(r.coverage,"bounded_provider_prefix");assert.equal(r.provider_full_log_verified,false);assert.equal(s.state().published,body);
  const denied=fixture(scope,body,{prefix:true,mutate:v=>({...v,network_budget:{limit_reached:true,reason:"bytes"}})}),out=sink();
  await assert.rejects(run(denied,out,scope),{code:"bounded_prefix_requires_opt_in"});assert.equal(denied.calls(),1);assert.equal(out.state().published,null);
 }
});
