// Research only: repair strict callback typing and the temporary Worker dependency closure.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,lstatSync,copyFileSync,realpathSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
const oldHash='97e6240e4f7b418bba923bd5c50cf243e2d565675511d32fd080511af62bf4fe';
const fixedHash='286983637b9970968365f678a853ad4cb4998a449df16cc32f5041b878aff282';
const [mode,source,target]=process.argv.slice(2);
assert(['mcp','worker'].includes(mode)&&source&&target,'usage: contextseal-prepare-fixed.mjs mcp|worker SOURCE EMPTY_NEW_TARGET');
const root=realpathSync(source),dest=resolve(target),helper=join(dirname(fileURLToPath(import.meta.url)),'contextseal-prepare.mjs');
assert.equal(blob(readFileSync(helper)),'af1b4631c528ab0298e32fc3fe038575892d7c19');
const require=createRequire(join(root,'package.json')),ts=require(process.env.CONTEXTSEAL_TYPESCRIPT||'typescript');
const original=readFileSync(join(root,'src/security.ts'),'utf8');
const dependencies={
 'configured-relay.d.mts':'a7066cab5100d4ea761e0bea2815ef857cf7cc00',
 'configured-relay.mjs':'12093b2cd3218129012b8aecc40aff571d247e15',
 'private-pilot-scheduler.d.mts':'51d4eb4e56884b1cd4f6e4ae2ddd2475f77425a2',
 'private-pilot-scheduler.mjs':'24690443338d12dc46eba93345d2f44bd2058977',
 'private-report-relay.d.mts':'e9bd5dfc63cadcf7a3568d653c4d95776f5bd3a5',
 'private-report-relay.mjs':'54d2e08588a82e114e76a3c6a733118d61ede607',
 'relay-product-identity.mjs':'49bbac4da64798a690646ad2cdf599b10b440e0c'
};
if(mode==='worker')for(const [name,expected] of Object.entries(dependencies)){
 const p=join(root,'scripts',name);assert(lstatSync(p).isFile());assert.equal(blob(readFileSync(p)),expected,name);
}
const child=spawnSync(process.execPath,[helper,mode,root,dest],{encoding:'utf8'});
if(child.error)throw child.error;if(child.stderr)process.stderr.write(child.stderr);assert.equal(child.status,0);
const prior=JSON.parse(child.stdout);assert.equal(prior.candidate_source_sha256,oldHash);
const file=join(dest,'src/security.ts'),old=readFileSync(file,'utf8');assert.equal(sha(old),oldHash);
const anchor='githubValues=githubActionsSecretValues';assert.equal(old.split(anchor).length,2);
const fixed=old.replace(anchor,'githubValues:(raw:SecretEnv["ZNECT_GITHUB_ACTIONS_CREDENTIALS"])=>string[]=githubActionsSecretValues');
assert.equal(sha(fixed),fixedHash);
const options={compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,strict:true}};
const beforeJS=ts.transpileModule(old,options).outputText,afterJS=ts.transpileModule(fixed,options).outputText;
assert.equal(beforeJS,afterJS,'type-only repair changed emitted JavaScript');
writeFileSync(file,fixed);
if(mode==='worker'){
 mkdirSync(join(dest,'scripts'));
 for(const [name,expected] of Object.entries(dependencies)){const p=join(dest,'scripts',name);copyFileSync(join(root,'scripts',name),p);assert.equal(blob(readFileSync(p)),expected,name);}
}
assert.equal(readFileSync(join(root,'src/security.ts'),'utf8'),original);
console.log(JSON.stringify({mode,old_candidate_source_sha256:oldHash,candidate_source_sha256:fixedHash,baseline_source_blob:blob(original),typescript:ts.version,javascript_sha256:sha(afterJS),javascript_identical:true,dependency_files:mode==='worker'?Object.keys(dependencies).length:0,temporary_copy:true,product_source_unchanged:true,deploy:false}));
