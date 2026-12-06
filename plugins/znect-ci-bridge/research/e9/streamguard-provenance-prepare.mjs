// Research-only harness preparation. No change to canonical product.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,cpSync,existsSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const [source,base,strict]=process.argv.slice(2).map(p=>resolve(p));
assert(source&&base&&strict&&!existsSync(strict)&&base!==strict&&!strict.startsWith(source+'/')&&!strict.startsWith(base+'/'));
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-materialized-response-prepare.mjs');
const sha=s=>createHash('sha256').update(s).digest('hex'),blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(readFileSync(prior)),'057ac19e97f48ba77ef45eb91aa8bcf9184b9052');
const prepared=JSON.parse(execFileSync(process.execPath,[prior,source,base],{encoding:'utf8'}));
assert.equal(prepared.candidate_sha256['src/public-sessions.ts'],'02f90edba9ad06ddb1ed0c6192c92d6b4fc71bf80c3cd0d43020986e8a957601');
cpSync(base,strict,{recursive:true});
const change=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
const pins={};
for(const [dir,improved] of [[base,false],[strict,true]]){
 const path=join(dir,'src/public-sessions.ts');let s=readFileSync(path,'utf8');
 // Export exact candidate gate only in the temporary fixture bundle.
 s=change(s,' async function atomicLogRead(',' export async function atomicLogRead(');
 if(improved){
  s=change(s,'     if(response.bodyUsed||response.body?.locked)return failure(503);','     if(observations!==1||observed!==response||response.bodyUsed||response.body?.locked)return failure(503);');
 }
 writeFileSync(path,s);
 const entry=join(dir,'src/public-worker.ts');
 const entrySource=readFileSync(entry,'utf8')+'\n// Research fixture export only; not a public route.\nexport {atomicLogRead} from "./public-sessions";\n';
 writeFileSync(entry,entrySource);
 pins[improved?'strict':'baseline']={sessions:sha(s),entry:sha(entrySource)};
}
console.log(JSON.stringify({kind:'streamguard-provenance-prepare',original_candidate:prepared.candidate_sha256,pins,temporary_copy:true,product_unchanged:true,deploy:false}));
