// E9 isolated research, no production imports or network.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
function experiment(security,clock=Date.now){
 const eq=(a,b,m)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(m)};
 const start=security.indexOf("const credentialSuffix ="),end=security.indexOf("// Redact data, not serialized JSON syntax.");
 if(start<0||end<=start)throw Error("source anchors");
 let source=security.slice(start,end);
 const patch=(s,a,b)=>{if(s.split(a).length!==2)throw Error("anchor "+a);return s.replace(a,b)};
 for(const [a,b] of [["function secretValues(env:SecretEnv):(string|undefined)[]","function secretValues(env)"],["export function redactKnownSecrets(value:string,env:SecretEnv):string","function redactKnownSecrets(value,env)"],["function createKnownSecretRedactor(env:SecretEnv):(value:string)=>string","function createKnownSecretRedactor(env)"],["new Set<string>()","new Set()"],["const patterns: Array<[RegExp, string]>","const patterns"],["prefix:string, value:string","prefix, value"],["return (value:string)=>","return (value)=>"],["export function createStreamingLineRedactor(env:SecretEnv):(line:string)=>string","function createStreamingLineRedactor(env)"],["let pem:string|null","let pem"]])source=patch(source,a,b);
 const build=(s,timing)=>new Function("githubActionsSecretValues","timing",s+"\nreturn {stream:createStreamingLineRedactor,ordinary:createKnownSecretRedactor};")((v)=>{if(v!==undefined)throw Error("fixture does not supply GitHub JSON credentials");return []},timing);
 const original=build(source);
 // Conservative gate: quoted/unquoted assignment regexes necessarily contain ASCII ':' or '='.
 // No other rules are skipped, and each gate inspects the current input after earlier replacements.
 const quotedAnchor="redacted = redacted.replace(quotedCredential,";
 let candidate=patch(source,quotedAnchor,"if (redacted.includes(':') || redacted.includes('=')) "+quotedAnchor);
 candidate=patch(candidate,"redacted = redacted.replace(pattern, replacement);","if (pattern !== unquotedCredential || redacted.includes(':') || redacted.includes('=')) redacted = redacted.replace(pattern, replacement);");
 candidate=patch(candidate,"for(const m of line.matchAll(quotes)){","for(const m of (line.includes(':') || line.includes('=') ? line.matchAll(quotes) : [])){");
 const optimized=build(candidate);
 // Group instrumentation, not a production proposal. Millisecond clock aggregate.
 let instrumented=patch(source,"let redacted=value;","let redacted=value; let t=timing.now();");
 instrumented=patch(instrumented,quotedAnchor,"timing.add('known',t); t=timing.now(); "+quotedAnchor);
 instrumented=patch(instrumented,"for (const [pattern, replacement] of patterns) {","timing.add('quoted',t); let index=0; for (const [pattern, replacement] of patterns) { t=timing.now();");
 instrumented=patch(instrumented,"redacted = redacted.replace(pattern, replacement);","redacted = redacted.replace(pattern, replacement); timing.add(index===patterns.length-1?'unquoted':'other_patterns',t);index++;");
 instrumented=patch(instrumented,"let privateLine=pem!==null;","let t=timing.now(); let privateLine=pem!==null;");
 instrumented=patch(instrumented,"const header=/","timing.add('pem',t);t=timing.now();const header=/");
 instrumented=patch(instrumented,"quotes.lastIndex=0;","timing.add('headers',t);t=timing.now();quotes.lastIndex=0;");
 instrumented=patch(instrumented,"if(privateLine)return","timing.add('quote_validation',t);if(privateLine)return");
 const env={CIRCLECI_TOKEN:"fixture_known_123456789",WEB_ACCESS_TOKEN:"fixture_quoted_\"value",redactionOnlySecrets:["fixture_other_abcdefgh","fixture_known_123","[REDACTED]"]};
 // Include an adversarial known replacement string to ensure the candidate never gates on stale input.
 const envs=[{},env,{redactionOnlySecrets:[":","=","[REDACTED]","a=b","a:b"]},{redactionOnlySecrets:["🚀","=x","\""]}];
 const fixtures=["ordinary compiler output","warning: undefined reference","password=synthetic-password","password : 'synthetic secret'","api_token=\"unterminated","API-TOKEN\t=\t\"escaped\\\" value\"","foo-bar-secret = value","Bearer synthetic_token","Basic YWJjZGVmZ2hpamts","ghp_"+"x".repeat(25),"https://fixture.invalid/?sig=synthetic-signature","Authorization: Bearer synthetic","Cookie: synthetic","fixture_known_123456789","fixture_quoted_\\\"value","fixture_other_abcdefgh","[REDACTED]","café 🚀","x".repeat(65536),"_".repeat(4096),"foo-".repeat(1024),"x".repeat(8192)+":",":","=","","a=b","a:b","password\u212a=abc","token\u017f=xyz","a\0b","line\r\nsecret=x"];
 const sequences=[["-----BEGIN PRIVATE KEY-----","synthetic body","-----END PRIVATE KEY-----","done"],["Authorization:"," folded","done"],["Bearer","","synthetic continuation","done"],["-----BEGIN PRIVATE KEY-----","-----END RSA PRIVATE KEY-----"],["password=\"unterminated"],["token='escape\\'"],["Authorization:","password=\"unterminated"],["-----BEGIN PRIVATE KEY-----","password=\"unterminated"],["-----BEGIN PRIVATE KEY-----","-----BEGIN PRIVATE KEY-----"],["Cookie: value"," folded"," folded","done"]];
 const evalSeq=(factory,env,lines)=>{const f=factory(env),out=[];try{for(const l of lines)out.push(f(l));return {out}}catch(e){return {out,error:e.message}}};
 let checks=0;for(const e of envs){for(const l of fixtures){eq(evalSeq(original.stream,e,[l]),evalSeq(optimized.stream,e,[l]),"stream fixture");eq(original.ordinary(e)(l),optimized.ordinary(e)(l),"ordinary fixture");checks+=2}for(const seq of sequences){eq(evalSeq(original.stream,e,seq),evalSeq(optimized.stream,e,seq),"state sequence");checks++}}
 const atoms=["foo","token","PASSWORD","api-key","secret","abc","'","\"","\\",":","="," ","\t","-","_","🚀","Bearer","Basic","[REDACTED]","fixture_known_123456789","authorization","?sig=","ghp_","123","\r","\n"];
 let seed=42711;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 for(let i=0;i<6000;i++){const e=envs[i%envs.length],line=Array.from({length:1+rnd(22)},()=>atoms[rnd(atoms.length)]).join("");eq(evalSeq(original.stream,e,[line]),evalSeq(optimized.stream,e,[line]),"fuzz stream "+i);eq(original.ordinary(e)(line),optimized.ordinary(e)(line),"fuzz ordinary "+i);checks+=2;}
 // Timing on realistic normalized synthetic lines without pathological env.
 const testEnv={CIRCLECI_TOKEN:"fixture_known_123456789",WEB_ACCESS_TOKEN:"fixture_quoted_\"value",redactionOnlySecrets:["fixture_other_abcdefgh"]};
 const plain=i=>`[${i}] compiling module_${i%619}.cpp café 🚀 ${"x".repeat(i%83)}`;
 const warn=i=>`warning: fixture ${i%620} ${i%3===0?"undefined reference":"unused variable"} ${"y".repeat(i%73)}`;
 const secret=i=>fixtures[2+i%14];
 const profiles={plain:Array.from({length:6000},(_,i)=>plain(i)),mixed:Array.from({length:6000},(_,i)=>i%17===0?["password=synthetic","Bearer synthetic","fixture_known_123456789","https://fixture.invalid/?sig=synthetic","api_token='synthetic value'"][i%5]:i%5===0?warn(i):plain(i)),warnings:Array.from({length:6000},(_,i)=>warn(i)),dense:Array.from({length:6000},(_,i)=>["password=synthetic","Bearer synthetic","fixture_known_123456789","https://fixture.invalid/?sig=synthetic","api_token='synthetic value'","Authorization: synthetic"][i%6])};
 const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)],results={};
 for(const [name,lines] of Object.entries(profiles)){
   const baseline=lines.map(original.stream(testEnv)),cmp=lines.map(optimized.stream(testEnv));eq(baseline,cmp,"profile parity");
   const phases={},timing={now:clock,add:(k,t)=>{phases[k]=(phases[k]||0)+clock()-t}},profiled=build(instrumented,timing);
   eq(lines.map(profiled.stream(testEnv)),baseline,"instrumentation parity");
   const samples={baseline:[],candidate:[]},expected=baseline.reduce((a,x)=>a+x.length,0);
   for(let repeat=0;repeat<5;repeat++)for(const [k,f] of (repeat%2?[["candidate",optimized],["baseline",original]]:[["baseline",original],["candidate",optimized]])){const redact=f.stream(testEnv),t=clock();let units=0;for(const line of lines)units+=redact(line).length;samples[k].push(clock()-t);eq(units,expected,"timed parity");}
   results[name]={lines:lines.length,checks_with_delimiters:lines.filter(l=>l.includes(":")||l.includes("=")).length,samples_ms:samples,p50_ms:{baseline:median(samples.baseline),candidate:median(samples.candidate)},instrumented_phase_ms:phases};
 }
 return {kind:"guarded_exact_security_source_slice_delimiter_gate",fixture_and_fuzz_comparisons:checks,timed_profile_lines:24000,results,limitations:"V8 isolate Date.now coarse clock, instrumentation overhead; synthetic normalized lines, no real secrets, no GitHub credential JSON, complete projection, Node/Worker CPU or RSS. Candidate not integrated. Gate checks current post-replacement text; multiline validation gate checks original line."};
}
console.log(JSON.stringify(experiment(readFileSync(resolve(process.argv[2]||'.','src/security.ts'),'utf8')),null,2));
