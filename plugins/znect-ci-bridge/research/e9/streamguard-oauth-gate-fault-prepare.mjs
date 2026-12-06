// Deliberate fault in a temporary research bundle only. Never deploy.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [source,dest]=process.argv.slice(2).map(p=>resolve(p));assert(source&&dest);
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-oauth-gate-prepare.mjs');
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(readFileSync(prior)),'f104d73f69e1b9f8b08ea0b1e9559635b8d77a2c');
const first=JSON.parse(execFileSync(process.execPath,[prior,source,dest],{encoding:'utf8'}));
assert.equal(first.candidate_sha256['src/index.ts'],'ae464b105af56b6feed0b80e8d641a4fdb97c4a49a82f1359d412cd18b0142cc');
assert.equal(first.candidate_sha256['src/github-actions-mcp.ts'],'e7effc5d76458092b3afb45e5268c7e49e147477295190c5c459d803100e9937');
const changed={};
for(const [p,a,b] of [
 ['src/index.ts','if(bounded)env.onBoundedOAuthLog?.("circleci",result.isError?"error":"success");','if(bounded&&result.isError)env.onBoundedOAuthLog?.("circleci","error");'],
 ['src/github-actions-mcp.ts','env.onBoundedOAuthLog?.("github-actions",result.isError?"error":"success");','if(result.isError)env.onBoundedOAuthLog?.("github-actions","error");']
]){
 const f=join(dest,p),s=readFileSync(f,'utf8');assert.equal(s.split(a).length,2,p);
 const t=s.replace(a,b);writeFileSync(f,t);changed[p]=createHash('sha256').update(t).digest('hex');
}
console.log(JSON.stringify({kind:'streamguard-oauth-gate-fault-prepare',fault:'omit successful completion only',prior:first.candidate_sha256,candidate_sha256:changed,temporary_copy:true,product_unchanged:true,deploy:false}));
