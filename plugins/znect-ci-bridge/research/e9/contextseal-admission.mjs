// ContextSeal experimental cardinality admission; no runtime installation.
// node contextseal-admission.mjs <Standard root> <path to typescript> [micro|route]
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
const root=resolve(process.argv[2]),ts=resolve(process.argv[3]),mode=process.argv[4]||'micro';
assert(['micro','route'].includes(mode));
const here=dirname(fileURLToPath(import.meta.url));
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const patch=(s,a,b)=>{assert.equal(s.split(a).length,2,'missing/duplicate transform anchor: '+a.slice(0,100));return s.replace(a,b);};
const name=mode==='micro'?'json-redaction-context.mjs':'json-redaction-context-route.mjs';
let s=readFileSync(join(here,name),'utf8');
assert.equal(blob(s),mode==='micro'?'95c603feb3ad2e87d6d9c348da25ad1fefc02e29':'062a20795b0af16e4bf120dc436406ebfcae9008');
// Admit cached contexts only for >=8 distinct recognized GitHub secrets. This is
// deliberately not a count of configured connections (malformed/escaped data can differ).
// Never skip extraction or masking; keep the original per-key reads/order.
s=patch(s,`    if(!githubReady||raw!==previousRaw){previousGithub=githubActionsSecretValues(raw);previousRaw=raw;githubReady=true;}
    return previousGithub;`, `    if(githubReady&&raw===previousRaw)return previousGithub;
    const values=githubActionsSecretValues(raw);
    githubReady=values.length>=8;
    previousRaw=githubReady?raw:undefined;
    previousGithub=githubReady?values:[];
    return values;`);
s=patch(s,`    const current=secretValues(env,githubValues);
    if(!prepared`, `    const current=secretValues(env,githubValues);
    if(!githubReady){previous=undefined;prepared=undefined;return createKnownSecretRedactorForValues(current)(value);}
    if(!prepared`);
if(mode==='micro'){
 s=patch(s,`const envs=[{},`, `const envs=[{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(7)},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(8)},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(9)}, {},`);
 // Retain original indexed fixtures by putting the extra cases at the end instead.
 s=patch(s,`const envs=[{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(7)},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(8)},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(9)}, {},`, `const envs=[{},`);
 s=patch(s,`redactionOnlySecrets:[known]}];`, `redactionOnlySecrets:[known]},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(7)},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(8)},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(9)}];`);
 s=patch(s,`assert.deepEqual(volatile(b),volatile(a));`, `assert.deepEqual(volatile(b),volatile(a));
 const crossing=(redact)=>{let n=0;const trace=[];const counts=[7,8,9,1,50,0,8];const e={get CIRCLECI_TOKEN(){trace.push('circle');return known;},get ZNECT_GITHUB_ACTIONS_CREDENTIALS(){trace.push('github');return config(counts[n++%counts.length]);},get redactionOnlySecrets(){trace.push('extras');return [escaped];}};return {output:redact({a:gh(7),b:gh(8),c:gh(49),d:known,inner:[escaped,gh(2),gh(0),gh(1)]},e),trace};};
 assert.deepEqual(crossing(b),crossing(a));
 // Keys and values use the same path; test malformed and duplicate raw credentials at/over boundary.
 for(const count of [7,8,9,50]){const raw=config(count);for(const data of [raw,raw.slice(0,-1),raw.replace('project-1','project-0')])eq({a:gh(count-1),[gh(count-1)]:known},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:data});}
 `);
 s=patch(s,`['medium-200',fixture(60),envs[3]],['dense-200',fixture(180),envs[3]]`, `...([4,7,8,9,16,32,50,200].map(n=>['medium-'+n,fixture(60),{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(n),CIRCLECI_TOKEN:known}]))`);
 s=patch(s,`decision:'Keep exact revalidated candidate research-only pending route parity, independent security and hosted measurements.'`, `threshold_crossing_control:true,malformed_and_duplicate_raw_controls:12,decision:'Research-only adaptive admission; compare host CPU and wall time, no live guarantee.'`);
}else{
 // Earlier candidate hash assertion is replaced with the exact adaptive hash emitted by micro test.
 const expected=process.env.CONTEXTSEAL_ADAPTIVE_SHA256;assert(/^[a-f0-9]{64}$/.test(expected||''));
 s=patch(s,`assert.equal(candidateHash,'5b40807fdcb7c9d6ac317e281ad4cd9a0515ada328cfc2f1c1eabbb0eacf53b3')`, `assert.equal(candidateHash,'${expected}')`);
 s=patch(s,`[['cc',0],['cc',1],['cc',50],['compact',0],['compact',50],['gh',1],['gh',50],['compare',1],['compare',50]]`, `[['cc',0],['cc',1],['cc',7],['cc',8],['cc',9],['cc',50],['compact',0],['compact',8],['compact',50],['gh',1],['gh',7],['gh',8],['gh',50],['compare',1],['compare',8],['compare',50]]`);
}
const dir=mkdtempSync(join(tmpdir(),'contextseal-admission-'));
try{const file=join(dir,'experiment.mjs');writeFileSync(file,s);const args=['--expose-gc',file,root,...(mode==='micro'?[ts]:[])];const child=spawnSync(process.execPath,args,{encoding:'utf8',env:{...process.env,E9_TYPESCRIPT:ts},maxBuffer:4*1024*1024});if(child.error)throw child.error;if(child.stderr)process.stderr.write(child.stderr);assert.equal(child.status,0);const result=JSON.parse(child.stdout);console.log(JSON.stringify({experiment:'ContextSeal cardinality admission >=8 recognized GH secrets',mode,base_harness_blob:mode==='micro'?'95c603feb3ad2e87d6d9c348da25ad1fefc02e29':'062a20795b0af16e4bf120dc436406ebfcae9008',transformed_harness_blob:blob(s),...result},null,2));}finally{rmSync(dir,{recursive:true,force:true});}
