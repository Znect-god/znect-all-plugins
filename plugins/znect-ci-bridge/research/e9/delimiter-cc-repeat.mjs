// E9 research: repeated CircleCI route benchmark using exact previous harness.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=resolve(process.argv[2]||'.');
const source=readFileSync(join(dirname(fileURLToPath(import.meta.url)),'delimiter-route.mjs'),'utf8');
assert.equal(createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0').update(source).digest('hex'),'e1e36e75a22b560888999e4d2fae4da89bb493f0');
const anchor='for(const [kind,size,step,credentials]';assert.equal(source.split(anchor).length,2);
const suffix=String.raw`
const med=a=>{a=[...a].sort((a,b)=>a-b);return Math.round((a[(a.length-1)>>1]+a[a.length>>1])*50)/100;};
// Balanced order within each chunk size; warm both modules first.
for(const worker of [base,next])await trial(worker,{make:()=>body('mixed',262144,4093)});
for(const [kind,size,count,credentials] of [['plain',1048576,8,env],['mixed',1048576,8,env],['warnings',1048576,8,env],['mixed',cap,4,env],['plain',262144,4,many]]){
 const samples=[];let hash;
 for(let i=0;i<count;i++){
  const step=i%2?65536:4093,reverse=Boolean((i>>1)%2),opts={make:()=>body(kind,size,step),credentials};
  const first=await trial(reverse?next:base,opts),second=await trial(reverse?base:next,opts),[a,b]=reverse?[second,first]:[first,second];
  parity(a,b);assert.equal(a.status,200);assert.equal(a.calls,3);assert.equal(a.body.source_bytes_read,size);assert.equal(a.body.source_truncated,false);
  const h=createHash('sha256').update(JSON.stringify(a.body)).digest('hex');if(hash)assert.equal(h,hash);hash=h;samples.push({step,reverse,baseline_ms:a.ms,candidate_ms:b.ms});
 }
 rows.push({kind,size,credential_count:credentials===many?200:0,samples,report_sha256:hash,baseline_p50_ms:med(samples.map(s=>s.baseline_ms)),candidate_p50_ms:med(samples.map(s=>s.candidate_ms))});console.error('pass',kind,size,count);
}
console.log(JSON.stringify({kind:'native_standard_circleci_balanced_repeat',node:process.version,typescript:ts.version,source_blobs:blobs,rows,limits:'Synthetic provider fetch and limiter; balanced order and two warmups; no live cloud CPU/RSS or external client TTFR.'},null,2));
}finally{globalThis.fetch=realFetch;rmSync(out,{recursive:true,force:true});}
`;
const dir=mkdtempSync(join(tmpdir(),'e9-cc-repeat-'));
try{const script=join(dir,'run.mjs');writeFileSync(script,source.split(anchor)[0]+suffix);const r=spawnSync(process.execPath,[script,root],{stdio:'inherit',env:process.env});if(r.error)throw r.error;process.exitCode=r.status??1;}finally{rmSync(dir,{recursive:true,force:true});}
