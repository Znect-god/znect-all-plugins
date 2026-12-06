// Reproduce the exact archived E9 research; never modify the staged product.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync,symlinkSync,existsSync,readdirSync,cpSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [source,destination,flag]=process.argv.slice(2);assert(source&&destination&&(flag===undefined||flag==='--typecheck'));
const root=resolve(source),out=resolve(destination);assert(!existsSync(out)&&out!==root&&!out.startsWith(root+'/'));
const archive=fileURLToPath(new URL('./streamguard-cycle-20261206.tar.xz',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(readFileSync(archive)),'edee70ebde7d294c5c5e9d74917d376daa2271d332e9ae8f51e2efd25de3e19c');
const files={'streamguard-adapter-backpressure-native.mjs':'a5bdc0aa9a5ef8b3af584953da7d8f4b15d964c5b21092e620dafacc8f1d1df2','streamguard-privacy-fixedpoint-native.mjs':'a26897afc005880ef819a09d00e3f615ea81d2bdaa18a9701c381d12567e4ed1','streamguard-revocation-budget-model.mjs':'949aa851bb81c58fe381181c053affab7237a4e8117172256fe7dece60241416','fixedpoint.json':'a557d96eabf0796f2597870cb629ccf341bdf4596cce21ecfa15915926c5f8e3','revocation.json':'217e5c3bb9fe6673c625554c43481e8579a9b40448215bfde5fe3a684c965ab3','adapter.json':'2ddc00f97dfd03788c312a1df040b11ff92cb169cf7e64ca04e534d889715f0d'};
const dir=mkdtempSync(join(tmpdir(),'streamguard-cycle-'));
try{
 assert.deepEqual(execFileSync('tar',['-tJf',archive],{encoding:'utf8'}).trim().split('\n').sort(),Object.keys(files).sort());
 execFileSync('tar',['-xJf',archive,'-C',dir,'--no-same-owner','--no-same-permissions']);
 assert.deepEqual(readdirSync(dir).sort(),Object.keys(files).sort());for(const [p,h] of Object.entries(files))assert.equal(sha(readFileSync(join(dir,p))),h);
 mkdirSync(out,{recursive:true});const replay=[];
 for(const [script,receipt] of [['streamguard-privacy-fixedpoint-native.mjs','fixedpoint.json'],['streamguard-revocation-budget-model.mjs','revocation.json'],['streamguard-adapter-backpressure-native.mjs','adapter.json']]){
  const args=script.includes('budget-model')?[join(dir,script)]:['--experimental-transform-types',join(dir,script),root];
  const raw=execFileSync(process.execPath,args,{encoding:'utf8',timeout:120000,maxBuffer:1024*1024});const actual=JSON.parse(raw),expected=JSON.parse(readFileSync(join(dir,receipt),'utf8'));
  const omitNode=({node,...rest})=>rest;assert.deepEqual(omitNode(actual),omitNode(expected),script);writeFileSync(join(out,receipt),raw,{flag:'wx'});replay.push({script,receipt_sha256:sha(raw),exact_except_node:true});
 }
 let typecheck='not_requested';if(flag==='--typecheck'){
  const candidate=join(dir,'candidate');const prepared=execFileSync(process.execPath,[join(dir,'streamguard-adapter-backpressure-native.mjs'),'--prepare',root,candidate],{encoding:'utf8',timeout:30000});assert.deepEqual(JSON.parse(prepared),JSON.parse(readFileSync(join(dir,'adapter.json'),'utf8')).prepared);
  assert(!existsSync(join(candidate,'scripts')));cpSync(join(root,'scripts'),join(candidate,'scripts'),{recursive:true});
  symlinkSync(join(root,'node_modules'),join(candidate,'node_modules'),'dir');const tsc=join(candidate,'node_modules','typescript','bin','tsc');execFileSync(process.execPath,[tsc,'--noEmit'],{cwd:candidate,timeout:120000,stdio:'inherit'});typecheck=JSON.parse(readFileSync(join(candidate,'node_modules','typescript','package.json'),'utf8')).version;
 }
 const result={kind:'streamguard-cycle-replay',node:process.version,archive_sha256:sha(readFileSync(archive)),replay,typecheck,temporary_copy:true,hosted_verified:false};writeFileSync(join(out,'replay.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{rmSync(dir,{recursive:true,force:true});}
