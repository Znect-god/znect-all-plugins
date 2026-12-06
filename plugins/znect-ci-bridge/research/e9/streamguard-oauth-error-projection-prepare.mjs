// Isolated candidate on the verified E8 rebase, retaining every guarded success check.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [source,dest]=process.argv.slice(2,4).map(p=>resolve(p)),mode=process.argv[4]??'normal';
assert(source&&dest&&['normal','both-omitted'].includes(mode));
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-oauth-wire-intent-e8-rebase.mjs');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(blob(readFileSync(prior)),'eca50e0a69ab75a510b02a21f72b991b1de3ed17');
const result=JSON.parse(execFileSync(process.execPath,[prior,source,dest,mode],{encoding:'utf8'}));
assert.equal(result.kind,'streamguard-oauth-wire-intent-e8-rebase');assert.equal(result.mode,mode);assert.equal(result.source_files_verified,62);assert(result.historical_proof_preserved);
const path=join(dest,'src/public-oauth.ts');let s=readFileSync(path,'utf8');
assert.equal(sha(s),'bfe8ecc5119bbcc718287d0af6ac5171497674f2286993f324928f9f82aed04e');
const module=join(root,'streamguard-oauth-error-projection.ts');copyFileSync(module,join(dest,'src/streamguard-oauth-error-projection.ts'));
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
s='import {requestId,projectUnobservedError} from "./streamguard-oauth-error-projection";\n'+s;
replace('    if(!consistent(decision)||!wireDecision(intent,decision,response.status,gate.observedFailure())){',[
'    // Only the otherwise-denied idle guarded 200 branch may project a fixed error.',
'    // No original response text, success result, metadata or provider data is returned.',
'    if(intent==="guarded"&&decision==="pass"&&consistent(decision)&&!gate.observedFailure()&&response.status===200&&wire){',
'      const deny=()=>fail(503,"oauth_final_scope_unavailable");',
'      const discard=()=>{try{void response.body?.cancel().catch(()=>{});}catch{}};',
'      try{',
'        const id=requestId(new TextDecoder("utf-8",{fatal:true}).decode(wire));',
'        if(id===undefined||!/^application\\/json(?:;|$)/i.test(response.headers.get("content-type")||"")||!response.body||r.signal.aborted){discard();return deny();}',
'        const cap=8192,buffer=new Uint8Array(cap);let offset=0;',
'        const read=await consumeBoundedBytes(response,cap,new NetworkBudget({requests:1,bytes:cap,ms:1000}),x=>{buffer.set(x,offset);offset+=x.byteLength;},r.signal);',
'        if(read.truncated||r.signal.aborted||!validGrant(c.props)||!consistent("pass")||gate.decision(response.status)!=="pass"||gate.observedFailure())return deny();',
'        const projected=projectUnobservedError(id,new TextDecoder("utf-8",{fatal:true}).decode(buffer.subarray(0,offset)));',
'        if(!projected)return deny();',
'        return new Response(projected.body,{status:200,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}});',
'      }catch{discard();return deny();}',
'    }',
'    if(!consistent(decision)||!wireDecision(intent,decision,response.status,gate.observedFailure())){'
].join('\n'));
writeFileSync(path,s);
console.log(JSON.stringify({kind:'streamguard-oauth-error-projection-prepare',mode,prior_rebased_sha256:result.rebased_sha256,prior_oauth_sha256:result.old_candidate_sha256['src/public-oauth.ts'],candidate_sha256:sha(s),projection_module_sha256:sha(readFileSync(module)),response_cap:8192,response_deadline_ms:1000,temporary_copy:true,product_unchanged:true,deploy:false}));
