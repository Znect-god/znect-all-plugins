// E9 research only. Exact source transpilation with test-only phase instrumentation.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require(process.env.E9_TYPESCRIPT||'typescript');
const root=resolve(process.argv[2]||'.'),out=mkdtempSync(join(tmpdir(),'e9-projection-'));
const files=['security.ts','network-budget.ts','github-actions-config.mjs','large-log.ts'];
const src=Object.fromEntries(files.map(f=>[f,readFileSync(join(root,'src',f),'utf8')]));
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const write=(name,s)=>writeFileSync(join(out,name.replace(/\.ts$/,'.js')),name.endsWith('.ts')?ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/(from\s*["'])(\.\.?\/[^"']+)(["'])/g,(m,a,b,c)=>a+(/\.[a-z]+$/i.test(b)?b:b+'.js')+c):s);
const replace=(s,a,b)=>{assert.equal(s.split(a).length,2,'instrumentation anchor');return s.replace(a,b);};
let [prefix,part]=src['large-log.ts'].split('export function createStreamLogProjection');assert(part);
const instrument=(s,a,b,k)=>replace(s,a,b+'const __'+k+'=performance.now();');
let prof=part;
prof=replace(prof,'const redact=createStreamingLineRedactor(env);','const __p={decode:0,process:0,emit:0,redact:0,hash:0,tail:0,scan:0,group:0};const redact=createStreamingLineRedactor(env);');
prof=replace(prof,'function emitLine(raw:string,newline:boolean){','function emitLine(raw:string,newline:boolean){const __emit=performance.now();try{');
prof=replace(prof,'  let rangeClosed=false;','  }finally{__p.emit+=performance.now()-__emit;}\n  }\n  let rangeClosed=false;');
// Move the original emitLine closing brace inside the inserted try/finally.
prof=replace(prof,'    }\n  }\n  }finally{__p.emit','    }\n  }finally{__p.emit');
prof=replace(prof,'try{clean=redact(raw);}','try{const __r=performance.now();clean=redact(raw);__p.redact+=performance.now()-__r;}');
prof=replace(prof,'hashWindow+=part;if(hashWindow.length>=65536){digest.update(hashWindow);hashWindow="";}','const __h=performance.now();hashWindow+=part;if(hashWindow.length>=65536){digest.update(hashWindow);hashWindow="";}__p.hash+=performance.now()-__h;');
prof=replace(prof,'keepTail(part,line);','const __t=performance.now();keepTail(part,line);__p.tail+=performance.now()-__t;');
prof=replace(prof,'if(options.view==="scan"){','if(options.view==="scan"){const __s=performance.now();');
prof=replace(prof,'if(kind==="warning"){','if(kind==="warning"){const __g=performance.now();try{');
prof=replace(prof,'groups.set(message,add(groups.get(message),at));','groups.set(message,add(groups.get(message),at));}finally{__p.group+=performance.now()-__g;}');
prof=replace(prof,'      }\n    }\n  }finally{__p.emit','      }\n      __p.scan+=performance.now()-__s;\n    }\n  }finally{__p.emit');
prof=replace(prof,'function process(text:string) {','function process(text:string) {const __n=performance.now();try{');
prof=replace(prof,'  function accept(bytes:Uint8Array){','  finally{__p.process+=performance.now()-__n;}\n  }\n  function accept(bytes:Uint8Array){');
prof=replace(prof,'try{process(decoder.decode(bytes,{stream:true}));}','try{const __d=performance.now();const text=decoder.decode(bytes,{stream:true});__p.decode+=performance.now()-__d;process(text);}');
prof=replace(prof,'process(decoder.decode());','const __d=performance.now();const text=decoder.decode();__p.decode+=performance.now()-__d;process(text);');
prof=replace(prof,'digest.update(hashWindow).update("\\0"+(truncated?"1":"0"));hashWindow="";\n      const snapshot=digest.digest("hex");','const __h=performance.now();digest.update(hashWindow).update("\\0"+(truncated?"1":"0"));hashWindow="";\n      const snapshot=digest.digest("hex");__p.hash+=performance.now()-__h;');
prof=replace(prof,'return {accept,finish};','return {accept,finish,profile:()=>({...__p})};');
const old='if(message.length>2048||(!groups.has(message)&&groups.size>=groupCapacity)){warningUngrouped++;continue;}\n          groups.set(message,add(groups.get(message),at));';
const candidate=replace(part,old,'if(message.length>2048){warningUngrouped++;continue;}\n          const previous=groups.get(message);\n          if(previous===undefined&&groups.size>=groupCapacity){warningUngrouped++;continue;}\n          groups.set(message,add(previous,at));');
const secret='fixture_secret_do_not_disclose_0123456789',env={CIRCLECI_TOKEN:secret,redactionOnlySecrets:['fixture_other_abcdefgh']};
const MiB=1048576,hash=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex'),ms=n=>Math.round(n*100)/100;
function make(kind,size){const rows=[];let total=0,i=0;while(total<size){let line;const x=i++;
 if(kind==='plain')line=`compile ${x} src/file_${x%613}.cpp café 🚀 ${'x'.repeat(x%89)}`;
 else if(kind==='warnings')line=`warning: group_${x%700} ${'w'.repeat(x%41)}`;
 else if(x%211===0)line='long line '+ 'z'.repeat(8192)+' 🚀';
 else if(x%47===0)line=`\x1b[33mwarning: ${secret}\x1b[0m fixture_other_abcdefgh`;
 else if(x%17===0)line='error: undefined reference '+x;
 else if(x%13===0)line='Authorization: Bearer synthetic_1234567890';
 else if(x%7===0)line='warning: repeated '+(x%563);
 else line=`compile ${x} café 🚀 ${'x'.repeat(x%127)}`;
 const b=Buffer.from(line+(x%2?'\r\n':'\n'));if(total+b.length>size)break;rows.push(b);total+=b.length;
 }return Buffer.concat(rows);}
const opts={version:2,view:'scan',maxChars:12000,search:'compile'};
function trial(factory,bytes,step,options=opts,truncated=false){const t=performance.now(),p=factory(options,'fixture',env);for(let i=0;i<bytes.length;i+=step)p.accept(bytes.subarray(i,i+step));const report=p.finish(truncated),elapsed=performance.now()-t;assert(!JSON.stringify(report).includes(secret));assert(!JSON.stringify(report).includes('fixture_other_abcdefgh'));assert(!JSON.stringify(report).includes('synthetic_1234567890'));return {report,elapsed,profile:p.profile?.()};}
try{writeFileSync(join(out,'package.json'),'{"type":"module"}');for(const f of files)write(f,src[f]);write('profile.ts',prefix+'export function createStreamLogProjection'+prof);write('candidate.ts',prefix+'export function createStreamLogProjection'+candidate);
const load=async f=>(await import(pathToFileURL(join(out,f)).href)).createStreamLogProjection;
const base=await load('large-log.js'),profile=await load('profile.js'),next=await load('candidate.js'),rows=[];
for(const kind of ['plain','mixed','warnings'])for(const size of [MiB,2*MiB]){const data=make(kind,size);const warm=trial(base,data,65536),samples=[];for(let repeat=0;repeat<2;repeat++)for(const step of [4093,65536]){const a=repeat%2?trial(next,data,step):trial(base,data,step),b=repeat%2?trial(base,data,step):trial(next,data,step),p=trial(profile,data,step);const [x,y]=repeat%2?[b,a]:[a,b];assert.deepEqual(x.report,warm.report);assert.deepEqual(y.report,x.report);assert.deepEqual(p.report,x.report);const q=p.profile;samples.push({step,base_ms:ms(x.elapsed),candidate_ms:ms(y.elapsed),profile_ms:ms(p.elapsed),decode_ms:ms(q.decode),normalize_exclusive_ms:ms(q.process-q.emit),redaction_ms:ms(q.redact),hash_ms:ms(q.hash),tail_ms:ms(q.tail),diagnostics_ms:ms(q.scan),group_within_diagnostics_ms:ms(q.group),other_emit_ms:ms(q.emit-q.redact-q.hash-q.tail-q.scan)});}rows.push({kind,bytes:data.length,lines:warm.report.observed_lines,report_hash:hash(warm.report),samples});}
const bytes=Buffer.from('first 🚀\r\n\x1b[31mwarning: '+secret+'\x1b[0m\r\nlast 🚀\n');const controls=[];
for(const options of [opts,{version:2,view:'tail',maxChars:256},{version:2,view:'range',maxChars:256,startLine:2}])for(const truncated of [false,true]){const input=truncated?bytes.subarray(0,bytes.length-2):bytes;const a=trial(base,input,1,options,truncated).report;for(const f of [profile,next])assert.deepEqual(trial(f,input,7,options,truncated).report,a);controls.push(options.view+':'+truncated);}
for(const [name,input] of [['invalid_utf8',Buffer.from([0xff])],['incomplete_ansi',Buffer.from('\x1b[')],['overlong_line',Buffer.from('x'.repeat(65537))],['ambiguous_credential',Buffer.from('password="open\n')]]){for(const f of [base,profile,next])assert.throws(()=>trial(f,input,4093),e=>e.status===413);controls.push(name);}
console.log(JSON.stringify({kind:'exact_native_node_full_projection_differential',node:process.version,typescript:ts.version,source_blobs:Object.fromEntries(files.map(f=>[f,blob(src[f])])),rows,controls,limits:'Synthetic in-memory input; no network or Worker. Instrumentation timings include overhead and nested group time; final hash spans finalization. Two repetitions per chunk size; no hosted CPU/RSS or delivered TTFR.'},null,2));
}finally{rmSync(out,{recursive:true,force:true});}
