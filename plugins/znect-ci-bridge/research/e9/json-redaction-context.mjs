// E9 research only: compare unsafe fixed context with revalidated traversal-local redactor reuse.
// Usage: node --expose-gc json-redaction-context.mjs <exact Standard source root> [typescript module path]
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require(process.argv[3]||'typescript');
const root=resolve(process.argv[2]||'.');
const expected={'security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca','network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814','github-actions-config.mjs':'bcc04491d226740723fbbf47b0bbb5da75087f02'};
const gitBlob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const sha=s=>createHash('sha256').update(s).digest('hex');
const raw=Object.fromEntries(Object.keys(expected).map(p=>{const b=readFileSync(join(root,'src',p));assert.equal(gitBlob(b),expected[p],p);return [p,b.toString('utf8')]}));
function replaceOnce(s,a,b){assert.equal(s.split(a).length,2,'source transform anchor');return s.replace(a,b)}
const original=raw['security.ts'];
// First candidate freezes the effective secret set, and is intentionally rejected by a control.
let frozen=replaceOnce(original,'  const sensitive=sensitiveField;\n  function visit','  const sensitive=sensitiveField;\n  let prepared:((value:string)=>string)|undefined;\n  const redact=(value:string)=>(prepared??=createKnownSecretRedactor(env))(value);\n  function visit');
frozen=replaceOnce(frozen,'if(typeof node==="string")return redactKnownSecrets(node,env);','if(typeof node==="string")return redact(node);');
frozen=replaceOnce(frozen,'const safeKey=redactKnownSecrets(key,env);','const safeKey=redact(key);');
// Second candidate rereads all effective secret values in original access order.
// Cache only a single exact raw GitHub configuration and a single exact effective
// secret sequence for the duration of this synchronous call; no global or cross-request cache.
let candidate=replaceOnce(original,'function secretValues(env:SecretEnv):(string|undefined)[] {','function secretValues(env:SecretEnv,githubValues=githubActionsSecretValues):(string|undefined)[] {');
candidate=replaceOnce(candidate,'...githubActionsSecretValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS)','...githubValues(env.ZNECT_GITHUB_ACTIONS_CREDENTIALS)');
candidate=replaceOnce(candidate,'  const secrets=secretValues(env);\n  // Replace overlapping','  return createKnownSecretRedactorForValues(secretValues(env));\n}\nfunction createKnownSecretRedactorForValues(secrets:(string|undefined)[]):(value:string)=>string {\n  // Replace overlapping');
candidate=replaceOnce(candidate,'  const sensitive=sensitiveField;\n  function visit',`  const sensitive=sensitiveField;
  let previousRaw:string|undefined,githubReady=false,previousGithub:string[]=[];
  const githubValues=(raw:string|undefined)=>{
    if(!githubReady||raw!==previousRaw){previousGithub=githubActionsSecretValues(raw);previousRaw=raw;githubReady=true;}
    return previousGithub;
  };
  let previous:(string|undefined)[]|undefined,prepared:((value:string)=>string)|undefined;
  const redact=(value:string)=>{
    const current=secretValues(env,githubValues);
    if(!prepared||!previous||current.length!==previous.length||current.some((s,i)=>s!==previous![i])){
      prepared=createKnownSecretRedactorForValues(current);previous=current;
    }
    return prepared(value);
  };
  function visit`);
candidate=replaceOnce(candidate,'if(typeof node==="string")return redactKnownSecrets(node,env);','if(typeof node==="string")return redact(node);');
candidate=replaceOnce(candidate,'const safeKey=redactKnownSecrets(key,env);','const safeKey=redact(key);');
const compile=s=>ts.transpileModule(s,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replaceAll('"./network-budget"','"./network-budget.mjs"');
const dir=mkdtempSync(join(tmpdir(),'znect-json-redact-'));
try{
 writeFileSync(join(dir,'network-budget.mjs'),compile(raw['network-budget.ts']));writeFileSync(join(dir,'github-actions-config.mjs'),raw['github-actions-config.mjs']);writeFileSync(join(dir,'original.mjs'),compile(original));writeFileSync(join(dir,'candidate.mjs'),compile(candidate));writeFileSync(join(dir,'frozen.mjs'),compile(frozen));
 const a=(await import(pathToFileURL(join(dir,'original.mjs')).href)).redactJsonData,b=(await import(pathToFileURL(join(dir,'candidate.mjs')).href)).redactJsonData,f=(await import(pathToFileURL(join(dir,'frozen.mjs')).href)).redactJsonData;
 const known='fixture_known_123456789',escaped='fixture_"quoted\\value\n',overlap=known+'_long',gh=i=>'ghs_'+String(i).padStart(3,'0')+'_'+('x'.repeat(20))+'.'+('y'.repeat(20))+'.'+('z'.repeat(20));
 const config=n=>JSON.stringify({version:1,connections:Array.from({length:n},(_,i)=>({projectId:'project-'+i,connectionId:'connection-'+i,token:gh(i)}))});
 const envs=[{}, {CIRCLECI_TOKEN:known,WEB_ACCESS_TOKEN:escaped,redactionOnlySecrets:[overlap,'[REDACTED]']},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(1)},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(200),CIRCLECI_TOKEN:known},{ZNECT_GITHUB_ACTIONS_CREDENTIALS:'{"broken":"'+gh(3)+'"',redactionOnlySecrets:[known]}];
 const deep=depth=>{let v='nested';for(let i=0;i<depth;i++)v={level:v};return v;};
 const controls=[null,undefined,123,true,NaN,Infinity,-0,'',[],{},[undefined,'x',known],JSON.parse('{"__proto__":{"polluted":true},"constructor":"safe"}'),{[known]:'first',[overlap]:'second',password:{hidden:'opaque'},token_count:2},{[known]:'first','[REDACTED]':'second'},deep(79),deep(80),deep(81),deep(85),{escaped,quote:'api_token="unclosed',pem:'-----BEGIN PRIVATE KEY-----\nfixture\n-----END PRIVATE KEY-----',header:'Authorization: Bearer synthetic',url:'https://fixture.invalid/?sig=synthetic',folded:'Cookie: fixture'},[,'sparse',null]];
 let seed=18714291;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 const atoms=['ordinary','warning: undefined reference','password','password=synthetic','api_token="two words"',known,escaped,overlap,gh(2),'__proto__','constructor','[REDACTED]','🚀 café','\u0000','Bearer fixture','https://fixture.invalid/?sig=synthetic','token_count',''];
 const str=()=>Array.from({length:1+rnd(4)},()=>atoms[rnd(atoms.length)]).join(rnd(2)?' ':'');
 function random(depth){if(depth<1)return rnd(3)?str():[null,1,false][rnd(3)];const n=rnd(5);if(n===0)return Array.from({length:rnd(5)},()=>random(depth-1));if(n===1){const obj=Object.create(null);for(let i=0,len=rnd(5);i<len;i++)obj[str()]=random(depth-1);return obj;}return n===2?str():[null,1,false][rnd(3)];}
 let comparisons=0;function eq(input,env){const left=a(input,env),right=b(input,env);assert.deepEqual(right,left);assert.equal(JSON.stringify(right),JSON.stringify(left));comparisons++;return JSON.stringify(left);}
 for(const env of envs)for(const value of controls)eq(value,env);
 for(let i=0;i<1500;i++)eq(random(4),envs[i%envs.length]);
 for(let i=0;i<30;i++){const value={marker:known,github:gh(2)};const env=i%2?{CIRCLECI_TOKEN:known}:{ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(4)};const result=eq(value,env);assert(!result.includes(i%2?known:gh(2)));}
 assert.equal(({}).polluted,undefined);
 // Test rejected applicability: arbitrary user-code getters can alter a live environment mid-traversal.
 function live(redact){const e={CIRCLECI_TOKEN:known};const value={first:known,nested:{get second(){e.CIRCLECI_TOKEN='changed_fixture_secret_098765';return e.CIRCLECI_TOKEN;}}};return redact(value,e);}
 const mutableBaseline=live(a),mutableFrozen=live(f),mutableCandidate=live(b);assert.equal(mutableBaseline.nested.second,'[REDACTED]');assert.notEqual(mutableFrozen.nested.second,mutableBaseline.nested.second);assert.deepEqual(mutableCandidate,mutableBaseline);
 const dynamic=(redact,mode)=>{let calls=0;const trace=[];let current=known,raw=config(1),extras=[known];const e={get CIRCLECI_TOKEN(){trace.push('circle');return current;},get ZNECT_GITHUB_ACTIONS_CREDENTIALS(){trace.push('github');return raw;},get redactionOnlySecrets(){trace.push('extras');return extras;}};const value={initial:known,nested:{get second(){calls++;if(mode===0){current='changed_fixture_secret_098765';return current;}if(mode===1){raw=config(4);return gh(3);}extras[0]='array_changed_fixture_098765';return extras[0];}},get last(){calls++;return 'last';}};const output=redact(value,e);return {output,trace,calls};};
 for(let mode=0;mode<3;mode++){const left=dynamic(a,mode),right=dynamic(b,mode);assert.deepEqual(right,left);assert.equal(right.output.nested.second,'[REDACTED]');}
 // Rapid raw-config changes (including invalid configuration) and per-read getter access order.
 const volatile=(redact)=>{let n=0;const trace=[];const e={get CIRCLECI_TOKEN(){trace.push('circle');return n%2?known:overlap;},get ZNECT_GITHUB_ACTIONS_CREDENTIALS(){trace.push('github');return n++%3?config(4):'{"bad":"'+gh(3)+'"';},get redactionOnlySecrets(){trace.push('extras');return [escaped];}};return {output:redact({a:known,b:overlap,c:gh(3),d:escaped,inner:[known,gh(2)]},e),trace};};
 assert.deepEqual(volatile(b),volatile(a));
 const fixture=n=>({service:'znect-ci-bridge',project:{id:'fixture',provider:'circleci'},jobs:Array.from({length:n},(_,i)=>({id:'job-'+i,status:i%3?'success':'failed',workflow:'compile',stdout:i%5?'compile fixture café 🚀 '+i:'password=synthetic '+known,stderr:i%3?'':'error: undefined reference '+i,details:{token_count:i,attempt:1,credential:gh(i%200),message:'fixture '+escaped},artifacts:['results/test.xml','report.json']})),coverage:{incomplete:false,observed:n}});
 const workloads=[['small-0',fixture(2),envs[0]],['medium-0',fixture(60),envs[0]],['medium-1',fixture(60),envs[2]],['medium-200',fixture(60),envs[3]],['dense-200',fixture(180),envs[3]]];
 const median=v=>[...v].sort((a,b)=>a-b)[Math.floor(v.length/2)];const rows=[];
 for(const [name,value,env] of workloads){const reference=eq(value,env);const iterations=name==='small-0'?100:name==='dense-200'?1:3;const samples=[];for(let i=0;i<2;i++){a(value,env);b(value,env)}for(let i=0;i<7;i++){const row={order:i%2?'candidate-first':'baseline-first'};for(const [k,f] of (i%2?[['candidate',b],['baseline',a]]:[['baseline',a],['candidate',b]])){global.gc?.();const cpu=process.cpuUsage(),start=performance.now();let output;for(let j=0;j<iterations;j++)output=JSON.stringify(f(value,env));row[k+'_ms']=(performance.now()-start)/iterations;const used=process.cpuUsage(cpu);row[k+'_cpu_ms']=(used.user+used.system)/1000/iterations;assert.equal(output,reference);}samples.push(row);}rows.push({name,input_bytes:Buffer.byteLength(JSON.stringify(value)),output_bytes:Buffer.byteLength(reference),output_sha256:sha(reference),iterations,samples,median_ms:{baseline:median(samples.map(x=>x.baseline_ms)),candidate:median(samples.map(x=>x.candidate_ms))},median_host_cpu_ms:{baseline:median(samples.map(x=>x.baseline_cpu_ms)),candidate:median(samples.map(x=>x.candidate_cpu_ms))}});}
 console.log(JSON.stringify({kind:'exact_native_structured_redaction_context_experiment',node:process.version,typescript:ts.version,source_blobs:expected,candidate_source_sha256:sha(candidate),fixture_and_fuzz_comparisons:comparisons,mutable_environment_controls:{frozen_candidate_rejected:true,revalidated_candidate_matches:true,mutation_cases:4,getter_order_matches:true,decision:'Keep exact revalidated candidate research-only pending route parity, independent security and hosted measurements.'},rows,limitations:'Synthetic plain data and synthetic credentials only; timings include JSON stringify, host process CPU not Worker isolate; no provider network, actual delivery, memory or independent security review. Research only.'},null,2));
}finally{rmSync(dir,{recursive:true,force:true})}
