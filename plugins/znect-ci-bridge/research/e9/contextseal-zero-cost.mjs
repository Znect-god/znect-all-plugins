// ContextSeal focused sustained measurements of zero recognized GH secrets.
// This experiment reuses the exact parser-reuse candidate, with no forced GC
// between timed arms. It is not a new algorithm or a Worker resource receipt.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
const require=createRequire(import.meta.url),ts=require(resolve(process.argv[3]));
const root=resolve(process.argv[2]);
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
const expected={'security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca','network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814','github-actions-config.mjs':'bcc04491d226740723fbbf47b0bbb5da75087f02'};
const raw=Object.fromEntries(Object.keys(expected).map(p=>{const s=readFileSync(join(root,'src',p),'utf8');assert.equal(blob(s),expected[p]);return [p,s]}));
const patch=(s,a,b)=>{assert.equal(s.split(a).length,2);return s.replace(a,b);};
let candidate=raw['security.ts'];
candidate=patch(candidate,'function secretValues(env:SecretEnv):(string|undefined)[] {','function secretValues(env:SecretEnv,githubValues=githubActionsSecretValues):(string|undefined)[] {');
candidate=patch(candidate,'...githubActionsSecretValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS)','...githubValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS)');
candidate=patch(candidate,'  const secrets=secretValues(env);\n  // Replace overlapping','  return createKnownSecretRedactorForValues(secretValues(env));\n}\nfunction createKnownSecretRedactorForValues(secrets:(string|undefined)[]):(value:string)=>string {\n  // Replace overlapping');
candidate=patch(candidate,'  const sensitive=sensitiveField;\n  function visit',`  const sensitive=sensitiveField;
  let previousRaw:string|undefined,githubReady=false,previousGithub:string[]=[];
  const githubValues=(raw:string|undefined)=>{
    if(githubReady&&raw===previousRaw)return previousGithub;
    const values=githubActionsSecretValues(raw);
    githubReady=true;
    previousRaw=raw;
    previousGithub=values;
    return values;
  };
  let previous:(string|undefined)[]|undefined,prepared:((value:string)=>string)|undefined;
  const redact=(value:string)=>{
    const current=secretValues(env,githubValues);
    if(previousGithub.length<8){previous=undefined;prepared=undefined;return createKnownSecretRedactorForValues(current)(value);}
    if(!prepared||!previous||current.length!==previous.length||current.some((s,i)=>s!==previous![i])){
      prepared=createKnownSecretRedactorForValues(current);previous=current;
    }
    return prepared(value);
  };
  function visit`);
candidate=patch(candidate,'if(typeof node==="string")return redactKnownSecrets(node,env);','if(typeof node==="string")return redact(node);');
candidate=patch(candidate,'const safeKey=redactKnownSecrets(key,env);','const safeKey=redact(key);');
assert.equal(sha(candidate),'97e6240e4f7b418bba923bd5c50cf243e2d565675511d32fd080511af62bf4fe');
const compile=s=>ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replaceAll('"./network-budget"','"./network-budget.mjs"');
const dir=mkdtempSync(join(tmpdir(),'contextseal-zero-cost-'));
try{
 writeFileSync(join(dir,'network-budget.mjs'),compile(raw['network-budget.ts']));writeFileSync(join(dir,'github-actions-config.mjs'),raw['github-actions-config.mjs']);writeFileSync(join(dir,'original.mjs'),compile(raw['security.ts']));writeFileSync(join(dir,'candidate.mjs'),compile(candidate));
 const a=(await import(pathToFileURL(join(dir,'original.mjs')).href)).redactJsonData,b=(await import(pathToFileURL(join(dir,'candidate.mjs')).href)).redactJsonData;
 const known='fixture_known_123456789';
 const fixture=n=>({service:'znect-ci-bridge',project:{id:'fixture',provider:'circleci'},jobs:Array.from({length:n},(_,i)=>({id:'job-'+i,status:i%3?'success':'failed',workflow:'compile',stdout:i%5?'compile fixture café 🚀 '+i:'password=synthetic '+known,stderr:i%3?'':'error: undefined reference '+i,details:{token_count:i,attempt:1,message:'fixture '+known},artifacts:['results/test.xml','report.json']})),coverage:{incomplete:false,observed:n}});
 const empty=JSON.stringify({version:1,connections:[]});
 const profiles=[['absent-small',2,800,{}],['absent-medium',60,50,{}],['circle-only-medium',60,50,{CIRCLECI_TOKEN:known}],['empty-config-medium',60,50,{CIRCLECI_TOKEN:known,ZNECT_GITHUB_ACTIONS_CREDENTIALS:empty}],['malformed-empty-medium',60,50,{CIRCLECI_TOKEN:known,ZNECT_GITHUB_ACTIONS_CREDENTIALS:'{"connections":['}]];
 const median=v=>[...v].sort((a,b)=>a-b)[Math.floor(v.length/2)];const rows=[];
 for(const [name,n,iterations,env] of profiles){const value=fixture(n),reference=JSON.stringify(a(value,env));assert.equal(JSON.stringify(b(value,env)),reference);if(env.CIRCLECI_TOKEN)assert(!reference.includes(known));
  for(let i=0;i<Math.max(20,iterations/4);i++){a(value,env);b(value,env)}
  const samples=[];
  for(let i=0;i<8;i++){const reverse=Boolean(i%2),sample={reverse};for(const [k,f] of reverse?[['candidate',b],['baseline',a]]:[['baseline',a],['candidate',b]]){const cpu=process.cpuUsage(),start=performance.now();let output;for(let j=0;j<iterations;j++)output=JSON.stringify(f(value,env));const elapsed=performance.now()-start,used=process.cpuUsage(cpu);assert.equal(output,reference);sample[k+'_ms']=elapsed/iterations;sample[k+'_cpu_ms']=(used.user+used.system)/1000/iterations;sample[k+'_user_cpu_ms']=used.user/1000/iterations;sample[k+'_system_cpu_ms']=used.system/1000/iterations;}samples.push(sample)}
  const medianOf=k=>median(samples.map(s=>s[k]));rows.push({name,iterations,samples,input_bytes:Buffer.byteLength(JSON.stringify(value)),output_sha256:sha(reference),median_ms:{baseline:medianOf('baseline_ms'),candidate:medianOf('candidate_ms')},median_host_cpu_ms:{baseline:medianOf('baseline_cpu_ms'),candidate:medianOf('candidate_cpu_ms')},median_host_user_cpu_ms:{baseline:medianOf('baseline_user_cpu_ms'),candidate:medianOf('candidate_user_cpu_ms')},median_host_system_cpu_ms:{baseline:medianOf('baseline_system_cpu_ms'),candidate:medianOf('candidate_system_cpu_ms')}});console.error('PASS',name);
 }
 console.log(JSON.stringify({kind:'contextseal-zero-recognized-secrets-sustained',node:process.version,typescript:ts.version,source_blobs:expected,candidate_source_sha256:sha(candidate),pairs_per_profile:8,forced_gc:false,rows,limitations:'One process; eight balanced order pairs, upper median, batch amortization; host process CPU includes natural GC/JIT, not Worker isolate; exact synthetic data only. No actual provider or route acceptance.'},null,2));
}finally{rmSync(dir,{recursive:true,force:true})}
