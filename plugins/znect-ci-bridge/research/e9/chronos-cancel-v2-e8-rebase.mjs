// Research only: compose the exact reviewed E8 delta with immutable Chronos v2.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,cpSync,existsSync,realpathSync,lstatSync} from 'node:fs';
import {join,resolve,dirname,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {change,pins} from './chronos-cancel-v2-prepare.mjs';
const [sourceArg,targetArg]=process.argv.slice(2);
assert(sourceArg&&targetArg);
const source=realpathSync(sourceArg),target=resolve(targetArg),root=dirname(fileURLToPath(import.meta.url));
const rel=relative(source,target);assert(rel&&rel.startsWith('..')&&!isAbsolute(rel)&&!existsSync(target));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(blob(readFileSync(join(root,'chronos-cancel-v2-prepare.mjs'))),'efad830cf708266276f7454cc45180d0ba54f067');
const proofFile=join(root,'chronos-cancel-v2-native-20261206.json');
assert.equal(blob(readFileSync(proofFile)),'0e4a9d402d0d035dd2aa7a4d42af0b35e3917320');
const proof=JSON.parse(readFileSync(proofFile,'utf8'));
assert.deepEqual(pins,proof.source.pins);
const ciFile=join(root,'chronos-streamguard-ci-20261206.json');
assert.equal(blob(readFileSync(ciFile)),'c769d9e2b229c453184a903b77db5062eee9c3c0');
const ci=JSON.parse(readFileSync(ciFile,'utf8'));
assert.equal(ci.chronos.conclusion,'success');assert.equal(ci.chronos.receipts.length,3);
const current={...pins,'src/read-api.ts':'22a92edb75723c3249c909d1c87b9b9dd11da00a','src/events.ts':'5483500b8d0b3d36ae3d31f8289f7a7ee530956a','src/registry.ts':'a12be4a35d866a7629c870ed7caf1378f5e7407c'};
const pairs=[
 ['readConfigText, selectProjectConnection } from "./registry";','readConfigText, selectProjectConnection, registeredCircleCiSlug } from "./registry";'],
 ['    const event = item as Record<string, unknown>;\n    if (Object.keys(event)','    const event = item as Record<string, unknown>;\n    const registeredSlug=registeredCircleCiSlug(event.project_slug,acceptedProjectSlugs);\n    if (Object.keys(event)'],
 ['        !acceptedProjectSlugs.has(event.project_slug) ||','        registeredSlug===undefined ||'],
 ['    parsedCursors.push(cursor);','    parsedCursors.push(cursor);\n    // Read projection only: retain SQLite row, event ID and cursor unchanged.\n    event.project_slug=registeredSlug;']
];
function apply(s,reverse=false){for(const [a,b] of reverse?[...pairs].reverse().map(([a,b])=>[b,a]):pairs){assert.equal(s.split(a).length,2,a);s=s.replace(a,b);}return s;}
for(const [p,h] of Object.entries(current)){const f=join(source,p);assert(lstatSync(f).isFile());assert.equal(blob(readFileSync(f)),h,p);}
const prepared={};
for(const [p,h] of Object.entries(pins)){
 const original=readFileSync(join(source,p),'utf8'),historical=p==='src/read-api.ts'?apply(original,true):original;
 assert.equal(blob(Buffer.from(historical)),h,p);
 const oldCandidate=change(p,historical);
 assert.equal(sha(oldCandidate),proof.source.candidate[p],p);
 const candidate=change(p,original);
 if(p==='src/read-api.ts'){
  assert.equal(apply(historical),original);assert.equal(apply(oldCandidate),candidate);assert.equal(apply(candidate,true),oldCandidate);
 }else assert.equal(candidate,oldCandidate);
 prepared[p]=candidate;
}
mkdirSync(target);
for(const d of ['src','scripts','test'])if(existsSync(join(source,d)))cpSync(join(source,d),join(target,d),{recursive:true});
for(const f of ['package.json','package-lock.json','tsconfig.json','wrangler.toml','wrangler.standard.toml','wrangler.public.toml','vitest.config.ts'])if(existsSync(join(source,f)))cpSync(join(source,f),join(target,f));
const candidate={};for(const [p,s] of Object.entries(prepared)){writeFileSync(join(target,p),s);candidate[p]=sha(s);}
for(const [p,h] of Object.entries(current))assert.equal(blob(readFileSync(join(source,p))),h,p);
for(const p of ['src/events.ts','src/registry.ts'])assert.equal(blob(readFileSync(join(target,p))),current[p],p);
console.log(JSON.stringify({kind:'chronos-v2-e8-rebase',historical_ci:ci.chronos.run,historical_source:ci.chronos.source_revision,pins:current,candidate,historical_candidate:proof.source.candidate,exact_commuting_delta:true,historical_proof_preserved:true,product_unchanged:true,temporary_copy:true,deploy:false}));
