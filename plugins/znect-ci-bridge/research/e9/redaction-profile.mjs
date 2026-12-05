// E9 isolated research; no runtime imports, network, or real credentials.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
function run(security,large,clock=Date.now){
 const eq=(a,b,m)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(m)};
 const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);if(i<0||j<=i)throw Error("source anchor mismatch");return s.slice(i,j)};
 let source=cut(security,"const credentialSuffix =","// Redact data, not serialized JSON syntax.");
 const edits=[["function secretValues(env:SecretEnv):(string|undefined)[]","function secretValues(env)"],["export function redactKnownSecrets(value:string,env:SecretEnv):string","function redactKnownSecrets(value,env)"],["function createKnownSecretRedactor(env:SecretEnv):(value:string)=>string","function createKnownSecretRedactor(env)"],["new Set<string>()","new Set()"],["const patterns: Array<[RegExp, string]>","const patterns"],["prefix:string, value:string","prefix, value"],["return (value:string)=>","return (value)=>"],["export function createStreamingLineRedactor(env:SecretEnv):(line:string)=>string","function createStreamingLineRedactor(env)"],["let pem:string|null","let pem"]];
 for(const [a,b] of edits){if(source.split(a).length!==2)throw Error("type-erasure anchor mismatch: "+a);source=source.replace(a,b)}
 const build=s=>new Function("githubActionsSecretValues",s+"\nreturn createStreamingLineRedactor;")((v)=>{if(v!==undefined)throw Error("credential JSON unsupported by isolated fixture");return []});
 const baseline=build(source),old='redacted = redacted.split(secret).join("[REDACTED]");';
 if(source.split(old).length!==2)throw Error("candidate anchor mismatch");
 const candidate=build(source.replace(old,'if (redacted.includes(secret)) redacted = redacted.split(secret).join("[REDACTED]");'));
 let patterns=cut(large.slice(large.indexOf("export function createStreamLogProjection")),"const patterns:[string,RegExp][]=","const groupLimit").replace("const patterns:[string,RegExp][]=","const patterns=");
 const matchPatterns=new Function(patterns+"return patterns;")();
 const known="fixture_known_1234567890",escaped="fixture_quoted_\"value",other="fixture_other_abcdefgh";
 const env={CIRCLECI_TOKEN:known,WEB_ACCESS_TOKEN:escaped,redactionOnlySecrets:[other,"fixture_known_123"]};
 const plain=i=>`[${i}] compiling src/module_${i%701}.cpp café 🚀 ${"x".repeat(i%83)}`;
 const warning=i=>`warning: fixture ${i%620} ${i%3===0?"undefined reference":"unused variable"} ${"y".repeat(i%73)}`;
 const secret=i=>[`${known} ${other}`,`value ${escaped}`,`value ${JSON.stringify(escaped).slice(1,-1)}`,`Authorization: Bearer fixture_bearer_0123456789`,`api_token="fixture value 123"`,`https://fixture.invalid/?sig=fixture_signature`,`password=fixture_password`,`ghp_${"a".repeat(25)}`][i%8];
 const profiles={plain:Array.from({length:20000},(_,i)=>plain(i)),mixed:Array.from({length:20000},(_,i)=>i%17===0?secret(i):i%5===0?warning(i):i%13===0?`error: build stopped ${i}`:plain(i)),warnings:Array.from({length:20000},(_,i)=>warning(i)),secret_dense:Array.from({length:20000},(_,i)=>secret(i))};
 const stateCases=[
 {lines:["-----BEGIN PRIVATE KEY-----","fixture_pem_body","-----END PRIVATE KEY-----","normal"],expected:["[REDACTED PRIVATE KEY]","[REDACTED PRIVATE KEY]","[REDACTED PRIVATE KEY]","normal"]},
 {lines:["Authorization:"," fixture_folded","normal"],expected:["Authorization:","[REDACTED]","normal"]},
 {lines:["Bearer","fixture_continuation","normal"],expected:["Bearer","[REDACTED]","normal"]},
 {lines:["api_token=\"unterminated"],error:"Ambiguous multiline credential."},
 {lines:["-----BEGIN PRIVATE KEY-----","-----BEGIN RSA PRIVATE KEY-----"],error:"Ambiguous multiline private key."},
 {lines:[known,other,escaped,JSON.stringify(escaped).slice(1,-1)],expected:Array(4).fill("[REDACTED]")}
 ];
 const evaluate=(factory,lines)=>{const f=factory(env);try{return {output:lines.map(f)}}catch(e){return {error:e.message}}};
 for(const c of stateCases){const b=evaluate(baseline,c.lines),n=evaluate(candidate,c.lines);eq(b,n,"stateful parity");if(c.error)eq(b.error,c.error,"expected fail closed");else eq(b.output,c.expected,"expected state output")}
 const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)],results={};
 for(const [name,lines] of Object.entries(profiles)){
   const b=evaluate(baseline,lines),c=evaluate(candidate,lines);eq(b,c,"profile parity "+name);
   if(!b.output||b.output.some(x=>[known,other,escaped,"fixture_password","fixture_signature","fixture_bearer_0123456789"].some(v=>x.includes(v))))throw Error("synthetic secret leaked");
   const times={baseline:[],candidate:[],diagnostic_match_only:[]},expected=b.output.reduce((a,x)=>a+x.length,0);
   for(let repeat=0;repeat<5;repeat++){
     for(const [key,factory] of (repeat%2?[["candidate",candidate],["baseline",baseline]]:[["baseline",baseline],["candidate",candidate]])){
       const f=factory(env),t=clock();let units=0;for(const line of lines)units+=f(line).length;times[key].push(clock()-t);eq(units,expected,"length parity");
     }
     const t=clock();let count=0;for(const line of b.output)for(const [,re] of matchPatterns)if(line.search(re)>=0)count++;times.diagnostic_match_only.push(clock()-t);
     if(name==="warnings"&&count<lines.length)throw Error("match sanity");
   }
   results[name]={lines:lines.length,utf16_units:lines.reduce((a,x)=>a+x.length,0),samples_ms:times,p50_ms:Object.fromEntries(Object.entries(times).map(([k,a])=>[k,median(a)]))};
 }
 return {kind:"isolated_exact_source_slice_redaction_microbenchmark",parity_lines:80000,state_controls:stateCases.length,results,limitations:"Type annotations erased at guarded anchors; undefined GitHub credential JSON only; synthetic normalized lines, no decoder/terminal normalization, hash, grouping, transport or hosted CPU/RSS; 1ms wall clock; candidate not integrated. No runtime edits."};
}
const root=resolve(process.argv[2]||'.');
console.log(JSON.stringify(run(readFileSync(resolve(root,'src/security.ts'),'utf8'),readFileSync(resolve(root,'src/large-log.ts'),'utf8')),null,2));
