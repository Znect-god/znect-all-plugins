// Rebase an immutable historical E9 experiment onto the reviewed E8 event identity delta.
// No historical pins or evidence rewritten; only temporary source/candidate directories are modified.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,cpSync,existsSync,mkdtempSync,rmSync,readdirSync,lstatSync,realpathSync,statSync} from 'node:fs';
import {join,resolve,dirname,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [sourceArg,destArg,mode='normal']=process.argv.slice(2);
assert(sourceArg&&destArg&&['normal','both-omitted'].includes(mode));
const source=realpathSync(sourceArg),dest=resolve(destArg),root=dirname(fileURLToPath(import.meta.url));
const rel=relative(source,dest);assert(rel&&rel.startsWith('..')&&!isAbsolute(rel)&&!existsSync(dest));
const historical='f70e26009c05fb32011ad3196e61331165f6996d',reviewed='0f94231960d082321e700d9cce8c70ca8967875c',prefix='plugins/znect-ci-bridge/';
const changes={
 'src/events.ts':['a1f263d68b67c2a05815e8f16ab5a473f75ff0ce','5483500b8d0b3d36ae3d31f8289f7a7ee530956a'],
 'src/registry.ts':['29fdc36d38678fccea78340dbbe25d882d16c5d1','a12be4a35d866a7629c870ed7caf1378f5e7407c'],
 'src/read-api.ts':['ea4cdfc5b05f186c13ca7c8223a08e9130871e65','22a92edb75723c3249c909d1c87b9b9dd11da00a']
};
const git=(...args)=>execFileSync('git',['-C',source,...args],{maxBuffer:32*1024*1024});
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),sha=b=>createHash('sha256').update(b).digest('hex');
const inventory=(rev,paths)=>new Map(git('ls-tree','-r','--full-tree','-z',rev,'--',...paths.map(p=>prefix+p)).toString().split('\0').filter(Boolean).map(row=>{
 const m=/^(100644|100755) blob ([a-f0-9]{40})\t(.+)$/.exec(row);assert(m&&m[3].startsWith(prefix),row);return [m[3].slice(prefix.length),m[2]];
}));
const inputPaths=['src','package.json','package-lock.json','tsconfig.json','wrangler.toml','wrangler.public.toml','vitest.config.ts'];
const a=inventory(historical,inputPaths),b=inventory(reviewed,inputPaths),c=inventory('HEAD',inputPaths);
assert.deepEqual(c,b);assert.equal(a.size,b.size);
let deltas=0;for(const [p,h] of b){
 assert(a.has(p));assert.equal(blob(readFileSync(join(source,p))),h,p);assert(lstatSync(join(source,p)).isFile());
 if(a.get(p)!==h){assert.deepEqual(changes[p],[a.get(p),h],p);deltas++;}
}
assert.equal(deltas,3);
function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const p=join(dir,e.name);assert(e.isFile()||e.isDirectory());return e.isDirectory()?walk(p):[relative(source,p)];});}
assert.deepEqual(walk(join(source,'src')).sort(),[...b.keys()].filter(p=>p.startsWith('src/')).sort());
// All historical E9 scripts and TS models must remain exactly the reviewed bytes.
const oldResearch=inventory(historical,['research/e9']);
for(const [p,h] of oldResearch)if(/\.(mjs|ts)$/.test(p))assert.equal(blob(readFileSync(join(source,p))),h,p);
const leaf=join(root,'streamguard-oauth-wire-intent-prepare.mjs');
assert.equal(blob(readFileSync(leaf)),'8f6c26a0b5b1aa05a319f1fbef7f7082aa417b38');
const proofFile=join(root,'streamguard-oauth-wire-intent-ci-20261206.json');
assert.equal(blob(readFileSync(proofFile)),'1cb6533a350b29750818ad3bf7b612387cf44182');
const proof=JSON.parse(readFileSync(proofFile,'utf8'));assert.equal(proof.source,historical);assert.equal(proof.run_conclusion,'success');
const expected=proof.observations.find(x=>x.kind==='streamguard-oauth-wire-intent-prepare'&&x.mode===mode);assert(expected);
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,a);return s.replace(a,b);};
function applyIdentity(s){
 s=replace(s,'readConfigText, selectProjectConnection } from "./registry";','readConfigText, selectProjectConnection, registeredCircleCiSlug } from "./registry";');
 s=replace(s,'    const event = item as Record<string, unknown>;\n    if (Object.keys(event)','    const event = item as Record<string, unknown>;\n    const registeredSlug=registeredCircleCiSlug(event.project_slug,acceptedProjectSlugs);\n    if (Object.keys(event)');
 s=replace(s,'        !acceptedProjectSlugs.has(event.project_slug) ||','        registeredSlug===undefined ||');
 return replace(s,'    parsedCursors.push(cursor);','    parsedCursors.push(cursor);\n    // Read projection only: retain SQLite row, event ID and cursor unchanged.\n    event.project_slug=registeredSlug;');
}
const oldBytes=p=>git('cat-file','blob',changes[p][0]);
const oldRead=oldBytes('src/read-api.ts');
assert.equal(blob(oldRead),changes['src/read-api.ts'][0]);
assert.equal(applyIdentity(oldRead.toString('utf8')),readFileSync(join(source,'src/read-api.ts'),'utf8'));
const temp=mkdtempSync(join(dirname(dest),'e9-historical-input-'));
try{
 for(const p of ['src','scripts','test',...inputPaths.filter(p=>p!=='src')])if(existsSync(join(source,p)))cpSync(join(source,p),join(temp,p),{recursive:true});
 for(const [p,[oldHash]] of Object.entries(changes)){const bytes=oldBytes(p);assert.equal(blob(bytes),oldHash);writeFileSync(join(temp,p),bytes);}
 for(const [p,h] of a)assert.equal(blob(readFileSync(join(temp,p))),h,p);
 const prior=JSON.parse(execFileSync(process.execPath,[leaf,temp,dest,mode],{encoding:'utf8'}));
 assert.equal(prior.mode,mode);assert.equal(prior.kind,expected.kind);assert.equal(prior.product_unchanged,true);
 assert.deepEqual(prior.pins,expected.pins);assert.deepEqual(prior.prior_candidate_sha256,expected.prior_candidate_sha256);assert.deepEqual(prior.candidate_sha256,expected.candidate_sha256);
 const rebased={};for(const p of ['src/events.ts','src/registry.ts']){
  const target=join(dest,p);assert.equal(blob(readFileSync(target)),changes[p][0]);
  const current=readFileSync(join(source,p));assert.equal(blob(current),changes[p][1]);writeFileSync(target,current);rebased[p]=sha(current);
 }
 const path=join(dest,'src/read-api.ts'),merged=applyIdentity(readFileSync(path,'utf8'));
 writeFileSync(path,merged);rebased['src/read-api.ts']=sha(merged);
 for(const [p,h] of Object.entries(expected.candidate_sha256))assert.equal(sha(readFileSync(join(dest,p))),h,p);
 for(const [p,h] of b)assert.equal(blob(readFileSync(join(source,p))),h,p);
 console.log(JSON.stringify({kind:'streamguard-oauth-wire-intent-e8-rebase',historical,reviewed,mode,changed_source_blobs:changes,old_candidate_sha256:expected.candidate_sha256,rebased_sha256:rebased,source_files_verified:b.size,historical_proof_preserved:true,temporary_copy:true,product_unchanged:true,deploy:false}));
}finally{rmSync(temp,{recursive:true,force:true});}
