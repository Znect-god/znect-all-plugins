// Exercise actual SDK/Worker output with successful-completion callback deliberately missing.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [base,candidate,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(base&&candidate&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),original=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(original),'928b96d84a192f061684f38bf1a1683be1cec383');
let s=original.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("const persistent=kind.endsWith('saved'),github=kind.startsWith('github');","const persistent=kind.endsWith('saved'),github=kind.startsWith('github'),manualTemp=kind==='circleci-manual-temporary';");
replace("...(persistent?{retain:true,accessToken:manual}:{})};","...(persistent?{retain:true,accessToken:manual}:manualTemp?{manualMcpToken:manual}:{})};");
replace("key=!github&&persistent?manual:data.mcpToken;","key=!github&&(persistent||manualTemp)?manual:data.mcpToken;");
replace("for(const kind of ['circleci-temporary','circleci-saved','github-temporary','github-saved']){","for(const kind of ['circleci-temporary','circleci-saved','github-temporary','github-saved','circleci-manual-temporary']){");
replace(" if(r.status===200){const rpc=", " if(r.status===503){assert.equal(JSON.parse(body).error,'oauth_final_scope_unavailable');assert(!result.invalid_token);}\n if(r.status===200){const rpc=");
replace("assert.equal(normal.status,200);assert(normal.marker);", "assert.equal(normal.status,arm==='baseline'?200:503);assert.equal(normal.marker,arm==='baseline');");
replace("     // Replay a consumed real authorization code while the provider response is",String.raw`
     reset(a,g);const catalog=await rpc(a,s,g,'list_projects',{}),catalogBody=await catalog.text();
     assert.equal(catalog.status,200);assert(!catalogBody.includes(marker));assert.equal(a.calls.length,0);
     for(const secret of [cc,gh,s.key,g.token,'fixture-signature'])assert(!catalogBody.includes(secret));
     // Replay a consumed real authorization code while the provider response is`);
replace("assert.equal(revoked.status,arm==='baseline'?200:401);assert.equal(revoked.marker,arm==='baseline');if(arm==='candidate')assert(revoked.invalid_token);", "assert.equal(revoked.status,arm==='baseline'?200:503);assert.equal(revoked.marker,arm==='baseline');");
replace("assert.equal(parent.status,arm==='baseline'?200:401);assert.equal(parent.marker,arm==='baseline');if(arm==='candidate')assert(parent.invalid_token);", "assert.equal(parent.status,arm==='baseline'?200:503);assert.equal(parent.marker,arm==='baseline');");
replace("const normal=armRows.filter(x=>x.scenario==='normal');assert.equal(normal[0].result.payload_sha256,normal[1].result.payload_sha256,kind+' normal semantic parity');", "const normal=armRows.filter(x=>x.scenario==='normal');assert.equal(normal.length,2);assert(normal[0].result.payload_sha256);assert.equal(normal[1].result.payload_sha256,undefined);");
replace("kind:'streamguard-oauth-final-workerd'", "kind:'streamguard-oauth-gate-fault-workerd'");
replace("limitations:'Actual bundled local Worker, real OAuth library and DO SQLite storage, fake provider/client. Four managed MCP connection types. Full response is buffered before repeat token and parent validation; no atomicity between checks or delivery. No external client/SSE streaming/expiry race/hosted resource or billed subrequest acceptance. Post-dispatch deadline and byte cap are fixture policies, not adopted. No production changes.'", "limitations:'Actual bundled local Worker/SQLite/OAuth with synthetic provider/client. Candidate intentionally omits successful completion in both SDK handlers; this is fault injection, not production behavior. Both markers missing, other faults, alias promotion, hosted/client and atomic revocation not tested. No production changes.'");
const generated=join(root,'streamguard-oauth-gate-fault-generated.mjs');
try{
 writeFileSync(generated,s,{flag:'wx'});
 const out=execFileSync(process.execPath,[generated,base,candidate,receipt],{encoding:'utf8',timeout:150000,maxBuffer:2*1024*1024});process.stdout.write(out);
 const result=JSON.parse(readFileSync(receipt,'utf8'));assert.equal(result.rows.length,30);
 assert.equal(result.rows.filter(x=>x.arm==='candidate'&&x.result.status===503&&!x.result.marker).length,15);
}finally{rmSync(generated,{force:true});}
