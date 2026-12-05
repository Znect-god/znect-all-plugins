// ContextSeal: separate exact raw-parser reuse from prepared-context admission.
// node contextseal-parser-reuse.mjs <Standard root> <TypeScript path> [micro|route]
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
// Always reuse the single exact parsed raw value within the traversal, even
// below the prepared-context threshold. No secret-sequence reuse below 8;
// preserve the original order of all environment property accesses.
wrapper=patch(wrapper,'githubReady=values.length>=8;\n    previousRaw=githubReady?raw:undefined;\n    previousGithub=githubReady?values:[];','githubReady=true;\n    previousRaw=raw;\n    previousGithub=values;');
wrapper=patch(wrapper,'if(!githubReady){previous=undefined;prepared=undefined;return createKnownSecretRedactorForValues(current)(value);}','if(previousGithub.length<8){previous=undefined;prepared=undefined;return createKnownSecretRedactorForValues(current)(value);}');
const dir=mkdtempSync(join(tmpdir(),'contextseal-parser-reuse-'));
try{for(const n of ['json-redaction-context.mjs','json-redaction-context-route.mjs'])copyFileSync(join(here,n),join(dir,n));const file=join(dir,'adaptive.mjs');writeFileSync(file,wrapper);const r=spawnSync(process.execPath,[file,root,ts,mode],{encoding:'utf8',env:process.env,maxBuffer:4*1024*1024});if(r.stderr)process.stderr.write(r.stderr);if(r.error)throw r.error;assert.equal(r.status,0);const data=JSON.parse(r.stdout);console.log(JSON.stringify({...data,experiment:'ContextSeal exact parser reuse independent of cardinality admission',prior_wrapper_blob:'9e2d3972d49c3d0f20bd26acfcebd169e35d8c65',transformed_wrapper_blob:blob(wrapper)},null,2));}finally{rmSync(dir,{recursive:true,force:true});}
