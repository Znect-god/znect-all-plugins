// Real isolated OAuth/SQLite state transitions after the SDK error.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync,mkdtempSync,mkdirSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [normal,fault,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(normal&&fault&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),original=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs')),counter=readFileSync(join(root,'streamguard-oauth-count-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(original),'928b96d84a192f061684f38bf1a1683be1cec383');assert.equal(blob(counter),'8f6ccd090de52660792137db0140c3f19c89957b');
const c=counter.toString('utf8'),first=c.indexOf('const wrapper=String.raw')+'const wrapper=String.raw'.length,last=c.indexOf('\nlet s=bytes.toString',first);
assert(first>0&&last>first);const wrapper=Function('return String.raw'+c.slice(first,last).trimEnd().replace(/;$/,''))();
let s=original.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("import {resolve,dirname} from 'node:path';","import {resolve,dirname,join} from 'node:path';");
replace("const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));","const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(join(dirname(resolve(p)),'product.js'))).digest('hex'));");
replace("const options={modules:[{type:'ESModule',path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),","const options={modules:[{type:'ESModule',path:resolve(bundle)},{type:'ESModule',path:join(dirname(resolve(bundle)),'product.js')}],modulesRoot:dirname(resolve(bundle)),");
replace("if(u.href===client)return json(",String.raw`if(u.href==='https://late-boundary.example/hold'){
    assert.equal(request.headers.get('authorization'),null);
    assert.equal(request.headers.get('cookie'),null);
    assert.equal(a.mode,'held');a.started.resolve();await a.gate.promise;return new FixtureResponse('release');
   }
   if(u.href===client)return json(`);
const pos=s.indexOf('const rows=[];');assert(pos>0&&s.split('const rows=[];').length===2);
s=s.slice(0,pos)+String.raw`
const rows=[];
const baseReceipt={kind:'streamguard-late-error-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,external_network:false,hosted_verified:false,limitations:'Real local pinned SDK/OAuth/SQLite, synthetic grants and providers, fixture pause after actual SDK error. Binding counts are observed per-request calls, not billing or CPU. Fixed error may complete after revocation, never data or success. Not atomic revocation, real client or disconnect.'};
function invalidCall(a,s,g,id){return a.call('/mcp/oauth',{method:'POST',headers:{authorization:'Bearer '+g.token,'content-type':'application/json',accept:'application/json, text/event-stream','MCP-Protocol-Version':'2026-07-28','Mcp-Method':'tools/call','Mcp-Name':s.name},body:JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name:s.name,arguments:{...s.args,job_id:1},_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}}})});}
async function fixedResult(a,s,g,p,id){
 const r=await bounded(p,'invalid SDK response',8000),body=await bounded(r.text(),'body',2000);
 assert.deepEqual(a.unexpected,[]);
 for(const secret of [cc,gh,s.key,g.token,'fixture-signature','fixture-private-late-error',marker])assert(!body.includes(secret));
 let envelope;try{envelope=JSON.parse(body);}catch{}
 const fixed=envelope?.jsonrpc==='2.0'&&envelope?.id===id&&JSON.stringify(envelope.result)===JSON.stringify({content:[{type:'text',text:'Tool execution was rejected.'}],isError:true});
 if(r.status===200){assert(fixed);assert.equal(r.headers.get('cache-control'),'no-store');}
 else{assert([401,503].includes(r.status));assert(!fixed);}
 const counts=Object.fromEntries(['session','oauthStorage','quota','admission','read'].map(k=>{const h=r.headers.get('x-fixture-'+k);assert(h!==null);const v=Number(h);assert(Number.isSafeInteger(v)&&v>=0);return [k,v];}));
 return {status:r.status,fixed_error:fixed,bytes:Buffer.byteLength(body),counts};
}
async function denyLater(a,s,g){
 const n=a.calls.length,res=await rpc(a,s,g);assert.equal(res.status,401);await res.body?.cancel();assert.equal(a.calls.length,n);return res.status;
}
async function held(a,s,g,kind,arm,scenario,control){
 reset(a,g,'held');let completed=false;const started=performance.now();
 const pending=invalidCall(a,s,g,'late-fixed-error');pending.then(()=>{completed=true;},()=>{completed=true;});
 let mutationStatus=null,nextStatus=null,gateTime=null;
 try{
  await bounded(a.started.promise,'SDK error body reached fixture gate',3000);
  assert(!completed,'response completed before gate');
  assert.equal(a.calls.length,0);
  const t=performance.now();
  if(scenario==='grant-revoked'){
   const res=await exchange(a,g.code);mutationStatus=res.status;assert.equal(mutationStatus,400);await res.body?.cancel();
   nextStatus=await denyLater(a,s,g);
  }else if(scenario==='parent-revoked'){
   await revoke(a,s);mutationStatus=204;nextStatus=await denyLater(a,s,g);
  }
  gateTime=Math.round(performance.now()-t);
  assert(!completed,'response completed before release');
 }finally{a.gate.resolve();}
 const result=await fixedResult(a,s,g,pending,'late-fixed-error');
 const row={kind,arm,scenario,result,mutation_status:mutationStatus,next_valid_request_status:nextStatus,elapsed_ms:Math.round(performance.now()-started),gate_ms:gateTime,provider_calls:a.calls.length};
 rows.push(row);
 assert.equal(row.provider_calls,0);
 if(scenario==='held-control'){assert.equal(result.status,200);assert(result.fixed_error);}
 // No additional storage/limiter reads in the pending request for the fixed-error branch.
 assert.deepEqual(result.counts,control.counts);
 return row;
}
try{
 for(const [arm,bundle] of [['normal',baseArg],['both-omitted',candidateArg]])for(const kind of ['circleci-temporary','circleci-saved','github-temporary','github-saved']){
  const a=await launch(bundle);
  try{
   const s=await session(a,kind),g=await grant(a,s);
   reset(a,g);
   const control=await fixedResult(a,s,g,invalidCall(a,s,g,1),1);
   rows.push({kind,arm,scenario:'ordinary',result:control,provider_calls:a.calls.length});
   assert.equal(control.status,200);assert(control.fixed_error);assert.equal(a.calls.length,0);assert.equal(control.counts.oauthStorage,1);
   await held(a,s,g,kind,arm,'held-control',control);
   await held(a,s,g,kind,arm,'grant-revoked',control);
   // New genuine consent proves the original parent survived grant-only revocation.
   const g2=await grant(a,s);reset(a,g2);
   const cat=await rpc(a,s,g2,'list_projects',{});assert.equal(cat.status,200);await cat.body?.cancel();assert.equal(a.calls.length,0);
   await held(a,s,g2,kind,arm,'parent-revoked',control);
  }finally{a.gate.resolve();await a.mf.dispose();active.splice(active.indexOf(a),1);}
 }
 assert.equal(rows.length,32);
 const result={...baseReceipt,passed:true};writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}catch(error){
 const result={...baseReceipt,passed:false,failed_after_rows:rows.length,error_class:error?.name==='AssertionError'?'assertion':'execution'};writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));throw error;
}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}
`;
const tmp=mkdtempSync(join(tmpdir(),'streamguard-late-error-'));
const generated=join(root,'streamguard-late-error-generated.mjs');
try{
 const wrappers=[normal,fault].map((p,i)=>{const dir=join(tmp,String(i));mkdirSync(dir);copyFileSync(p,join(dir,'product.js'));const w=join(dir,'wrapper.mjs');writeFileSync(w,wrapper);return w;});
 writeFileSync(generated,s,{flag:'wx'});
 const out=execFileSync(process.execPath,[generated,...wrappers,receipt],{encoding:'utf8',timeout:180000,maxBuffer:2*1024*1024});process.stdout.write(out);
}finally{rmSync(generated,{force:true});rmSync(tmp,{recursive:true,force:true});}
