// Reuse exact scoped actual SDK fixture with stricter measured manual-path budget.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [base,candidate,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(base&&candidate&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),prior=readFileSync(join(root,'streamguard-oauth-scoped-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(prior),'cfbacd0136eeeec8cd1aff115fd0315b3dec5aca');
let s=prior.toString('utf8');const a='   assert(c.result.counts.quota>b.result.counts.quota);assert(c.result.counts.admission>b.result.counts.admission);';
const b='   assert.equal(c.result.counts.session,b.result.counts.session+3);assert.equal(c.result.counts.oauthStorage,b.result.counts.oauthStorage+1);for(const k of ["quota","admission","read"])assert.equal(c.result.counts[k],b.result.counts[k]);assert.equal(c.result.observed_calls,b.result.observed_calls+4);';
assert.equal(s.split(a).length,2);s=s.replace(a,b);
const generated=join(root,'streamguard-oauth-manual-count-generated.mjs');
try{writeFileSync(generated,s,{flag:'wx'});const out=execFileSync(process.execPath,[generated,base,candidate,receipt],{encoding:'utf8',timeout:150000,maxBuffer:2*1024*1024});process.stdout.write(out);}
finally{rmSync(generated,{force:true});}
