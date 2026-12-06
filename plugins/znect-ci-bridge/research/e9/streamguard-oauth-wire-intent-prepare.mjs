// Research only; exact prior allowance candidate + bounded wire intent witness.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [source,dest]=process.argv.slice(2,4).map(p=>resolve(p)),mode=process.argv[4]??'normal';
assert(source&&dest&&['normal','both-omitted'].includes(mode));
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-oauth-read-allowance-prepare.mjs');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(blob(readFileSync(prior)),'a904714f72d8868ff33fae0d640ac6f2681ebbd5');
const first=JSON.parse(execFileSync(process.execPath,[prior,source,dest],{encoding:'utf8'}));
assert.equal(sha(readFileSync(join(dest,'src/public-oauth.ts'))),'217bb9fb61fc98ff6b85967c75c3885237d45622f5bd3308771074b37cd35e27');
copyFileSync(join(root,'streamguard-oauth-wire-intent.ts'),join(dest,'src/streamguard-oauth-wire-intent.ts'));
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const changed={},patch=(p,fn)=>{const f=join(dest,p),s=fn(readFileSync(f,'utf8'));writeFileSync(f,s);changed[p]=sha(s);};
patch('src/streamguard-oauth-gate.ts',s=>replace(s,'  decision(status: number):','  observedFailure(){return state==="failed";},\n  decision(status: number):'));
patch('src/public-oauth.ts',s=>{
 s='import {classifyOAuthIntent,wireDecision,type OAuthWireIntent} from "./streamguard-oauth-wire-intent";\n'+s;
 s=replace(s,'    const inner=new Request(cfg.origin+"/mcp",{method:r.method,headers:h,...(r.method==="POST"?{body:r.body}:{}),signal:r.signal});',[
 '    let intent:OAuthWireIntent="other",wire:Uint8Array<ArrayBuffer>|undefined;',
 '    if(r.method==="POST"){',
 '      if(!r.body)return fail(400,"invalid_request");',
 '      const cap=64*1024,buf=new Uint8Array(cap);let offset=0;',
 '      try{',
 '       const read=await consumeBoundedBytes(new Response(r.body),cap,new NetworkBudget({requests:1,bytes:cap,ms:5000}),x=>{buf.set(x,offset);offset+=x.byteLength;},r.signal);',
 '       if(read.truncated)return fail(413,"oauth_request_too_large");',
 '       wire=buf.slice(0,offset);',
 '       try{intent=classifyOAuthIntent(new TextDecoder("utf-8",{fatal:true}).decode(wire));}catch{intent="uncertain";}',
 '      }catch{return fail(503,"oauth_request_unavailable");}',
 '    }',
 '    const inner=new Request(cfg.origin+"/mcp",{method:r.method,headers:h,...(wire?{body:wire}:{}),signal:r.signal});'
 ].join('\n'));
 s=replace(s,'    if(!consistent(decision)){','    if(!consistent(decision)||!wireDecision(intent,decision,response.status,gate.observedFailure())){');
 return replace(s,'      if(gate.decision(response.status)!=="verify"||!consistent("verify")||parentChecks!==1)return unavailable();','      if(gate.decision(response.status)!=="verify"||!consistent("verify")||!wireDecision(intent,"verify",response.status,gate.observedFailure())||parentChecks!==1)return unavailable();');
});
if(mode==='both-omitted')patch('src/public-worker.ts',s=>{
 s=replace(s,'   onBoundedOAuthLog:delegation?.expectedRevision?delegation.onBoundedOAuthLog:undefined,','   onBoundedOAuthLog:undefined,');
 return replace(s,'   onMaterializedOAuthLog:delegation?.expectedRevision?delegation.onMaterializedOAuthLog:undefined,','   onMaterializedOAuthLog:undefined,');
});
for(const [p,h] of Object.entries(first.pins))assert.equal(blob(readFileSync(join(source,p))),h);
console.log(JSON.stringify({kind:'streamguard-oauth-wire-intent-prepare',mode,prior_candidate_sha256:first.candidate_sha256,candidate_sha256:changed,wire_cap:65536,wire_deadline_ms:5000,temporary_copy:true,product_unchanged:true,deploy:false}));
