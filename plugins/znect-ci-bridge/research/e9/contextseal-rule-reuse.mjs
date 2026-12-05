// ContextSeal: traversal-local reuse of static rules, separate from secret context.
// node contextseal-rule-reuse.mjs <Standard root> <TypeScript path> [micro|route]
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,copyFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
const root=resolve(process.argv[2]),ts=resolve(process.argv[3]),mode=process.argv[4]||'micro';
assert(['micro','route'].includes(mode));
const here=dirname(fileURLToPath(import.meta.url));
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const patch=(s,a,b)=>{assert.equal(s.split(a).length,2,'transform anchor '+a.slice(0,100));return s.replace(a,b);};
let wrapper=readFileSync(join(here,'contextseal-admission.mjs'),'utf8');
assert.equal(blob(wrapper),'9e2d3972d49c3d0f20bd26acfcebd169e35d8c65');
const original=readFileSync(join(root,'src/security.ts'),'utf8');
assert.equal(blob(original),'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca');
const start=original.indexOf('  const patterns: Array<[RegExp, string]> = ['),end=original.indexOf('\n\n  const ordered=',start);
assert(start>=0&&end>start);const oldPatterns=original.slice(start,end);
const literal=oldPatterns.replace('  const patterns: Array<[RegExp, string]> = [','  return [');
const helper='function createRedactionPatterns():Array<[RegExp,string]> {\n'+literal+'\n}\n';
// Only the candidate is transformed. Ordinary and streaming redactors retain
// their own newly constructed rule lists; the synchronous JSON visitor lazily
// owns one rule list and supplies it to prepared and uncached branches alike.
const edits=[
 ['function createKnownSecretRedactorForValues(secrets:(string|undefined)[]):(value:string)=>string {',helper+'function createKnownSecretRedactorForValues(secrets:(string|undefined)[],rules?:Array<[RegExp,string]>):(value:string)=>string {'],
 [oldPatterns,'  const patterns=rules??createRedactionPatterns();'],
 ['  let previous:(string|undefined)[]|undefined,prepared:((value:string)=>string)|undefined;','  let rules:Array<[RegExp,string]>|undefined;\n  let previous:(string|undefined)[]|undefined,prepared:((value:string)=>string)|undefined;'],
 ['return createKnownSecretRedactorForValues(current)(value);','return createKnownSecretRedactorForValues(current,rules??=createRedactionPatterns())(value);'],
 ['prepared=createKnownSecretRedactorForValues(current);previous=current;','prepared=createKnownSecretRedactorForValues(current,rules??=createRedactionPatterns());previous=current;']
];
// Insert guarded transformations into the generated micro/route harness just
// before it compiles or returns the candidate source.
const lines=edits.map(([a,b])=>mode==='micro'?'candidate=replaceOnce(candidate,'+JSON.stringify(a)+','+JSON.stringify(b)+');':'s=patch(s,'+JSON.stringify(a)+','+JSON.stringify(b)+');').join('\n');
const anchor='const dir=mkdtempSync(join(tmpdir(),\'contextseal-admission-\'));';
// The route harness has a return of its final transform; turn that into an
// assignment so the same exact guarded edits run before returning.
const routeAnchor=" return patch(s,'const safeKey=redactKnownSecrets(key,env);','const safeKey=redact(key);');";
const injection=mode==='micro'?`s=patch(s,'const compile=s=>',${JSON.stringify(lines+'\nconst compile=s=>')});`:`s=patch(s,${JSON.stringify(routeAnchor)},${JSON.stringify(" s=patch(s,'const safeKey=redactKnownSecrets(key,env);','const safeKey=redact(key);');\n"+lines+'\n return s;')});`;
wrapper=patch(wrapper,anchor,injection+'\n'+anchor);
const dir=mkdtempSync(join(tmpdir(),'contextseal-rule-reuse-'));
try{for(const n of ['json-redaction-context.mjs','json-redaction-context-route.mjs'])copyFileSync(join(here,n),join(dir,n));const file=join(dir,'adaptive.mjs');writeFileSync(file,wrapper);const r=spawnSync(process.execPath,[file,root,ts,mode],{encoding:'utf8',env:process.env,maxBuffer:4*1024*1024});if(r.stderr)process.stderr.write(r.stderr);if(r.error)throw r.error;assert.equal(r.status,0);const data=JSON.parse(r.stdout);console.log(JSON.stringify({...data,experiment:'ContextSeal cardinality admission with traversal-local static rule reuse',prior_wrapper_blob:'9e2d3972d49c3d0f20bd26acfcebd169e35d8c65',transformed_wrapper_blob:blob(wrapper)},null,2));}finally{rmSync(dir,{recursive:true,force:true});}
