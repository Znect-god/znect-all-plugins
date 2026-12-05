// E9 research only; native differential, no network or production changes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require(process.env.E9_TYPESCRIPT||'typescript');
const root=resolve(process.argv[2]||'.'),out=mkdtempSync(join(tmpdir(),'e9-delimiter-'));
const files=['security.ts','network-budget.ts','github-actions-config.mjs','large-log.ts'];
const src=Object.fromEntries(files.map(f=>[f,readFileSync(join(root,'src',f),'utf8')]));
const blob=s=>createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0').update(s).digest('hex');
const patch=(s,a,b)=>{assert.equal(s.split(a).length,2,'patch anchor');return s.replace(a,b);};
const write=(name,s)=>writeFileSync(join(out,name.replace(/\.ts$/,'.js')),name.endsWith('.ts')?ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText.replace(/(from\s*["'])(\.\.?\/[^"']+)(["'])/g,(m,a,b,c)=>a+(/\.[a-z]+$/i.test(b)?b:b+'.js')+c):s);
let candidate=patch(src['security.ts'],'redacted = redacted.replace(quotedCredential,',"if (redacted.includes(':') || redacted.includes('=')) redacted = redacted.replace(quotedCredential,");
candidate=patch(candidate,'redacted = redacted.replace(pattern, replacement);',"if (pattern !== unquotedCredential || redacted.includes(':') || redacted.includes('=')) redacted = redacted.replace(pattern, replacement);");
candidate=patch(candidate,'for(const m of line.matchAll(quotes)){',"for(const m of (line.includes(':') || line.includes('=') ? line.matchAll(quotes) : [])){");
const pat='github_pat_'+'q'.repeat(30),secret='synthetic_fixture_private_123456789',env={CIRCLECI_TOKEN:secret,ZNECT_GITHUB_ACTIONS_CREDENTIALS:JSON.stringify({version:1,connections:[{projectId:'test-project',connectionId:'test-connection',token:pat}]}),redactionOnlySecrets:['synthetic_other_abcdef']};
const opts={version:2,view:'scan',maxChars:12000,search:'compile'};
function make(kind,size){const rows=[];let total=0,i=0;while(total<size){let line;const x=i++;
 if(kind==='plain')line=`compile ${x} src/file_${x%613}.cpp café 🚀 ${'x'.repeat(x%89)}`;
 else if(kind==='warnings')line=`warning: group_${x%700} ${'w'.repeat(x%41)}`;
 else if(kind==='dense')line=[`password=${secret}`,`Bearer ${pat}`,`api_key="${secret}"`,`https://fixture.invalid/?sig=${secret}`,`compile ${secret}`][x%5];
 else if(x%211===0)line='long line '+ 'z'.repeat(8192)+' 🚀';
 else if(x%47===0)line=`\x1b[33mwarning: ${secret}\x1b[0m synthetic_other_abcdef`;
 else if(x%17===0)line='error: undefined reference '+x;
 else if(x%13===0)line=`Authorization: Bearer ${pat}`;
 else if(x%7===0)line='warning: repeated '+(x%563);
 else line=`compile ${x} café 🚀 ${'x'.repeat(x%127)}`;
 const b=Buffer.from(line+(x%2?'\r\n':'\n'));if(total+b.length>size)break;rows.push(b);total+=b.length;
 }return Buffer.concat(rows);}
function trial(factory,bytes,step,options=opts,truncated=false){const t=performance.now(),p=factory(options,'fixture',env);for(let i=0;i<bytes.length;i+=step)p.accept(bytes.subarray(i,i+step));const report=p.finish(truncated),elapsed=performance.now()-t;for(const value of [secret,pat,'synthetic_other_abcdef'])assert(!JSON.stringify(report).includes(value));return {report,elapsed};}
const ms=n=>Math.round(n*100)/100,median=a=>{a=[...a].sort((a,b)=>a-b);return ms((a[(a.length-1)>>1]+a[a.length>>1])/2);};
try{writeFileSync(join(out,'package.json'),'{}');for(const f of files)write(f,src[f]);write('security-next.ts',candidate);write('large-log-next.ts',patch(src['large-log.ts'],'from "./security"','from "./security-next"'));
const load=async f=>(await import(pathToFileURL(join(out,f)).href)).createStreamLogProjection;
const base=await load('large-log.js'),next=await load('large-log-next.js'),rows=[];
for(const kind of ['plain','mixed','warnings','dense']){const data=make(kind,1048576),warm=trial(base,data,65536),samples=[];for(let repeat=0;repeat<3;repeat++)for(const step of [4093,65536]){const a=repeat%2?trial(next,data,step):trial(base,data,step),b=repeat%2?trial(base,data,step):trial(next,data,step),[x,y]=repeat%2?[b,a]:[a,b];assert.deepEqual(x.report,warm.report);assert.deepEqual(y.report,x.report);samples.push({step,base_ms:ms(x.elapsed),candidate_ms:ms(y.elapsed)});}rows.push({kind,bytes:data.length,lines:warm.report.observed_lines,report_hash:createHash('sha256').update(JSON.stringify(warm.report)).digest('hex'),samples,base_p50_ms:median(samples.map(x=>x.base_ms)),candidate_p50_ms:median(samples.map(x=>x.candidate_ms))});}
const bytes=Buffer.from(`first 🚀\r\n\x1b[31mwarning: ${secret}\x1b[0m\r\nAuthorization:\r\n ${pat}\r\n-----BEGIN PRIVATE KEY-----\nfixture pem\n-----END PRIVATE KEY-----\nlast 🚀\n`),controls=[];
for(const options of [opts,{version:2,view:'tail',maxChars:256},{version:2,view:'range',maxChars:256,startLine:2}])for(const truncated of [false,true]){const input=truncated?bytes.subarray(0,bytes.length-2):bytes;const a=trial(base,input,1,options,truncated).report;assert.deepEqual(trial(next,input,7,options,truncated).report,a);controls.push(options.view+':'+truncated);}
for(const [name,input] of [['invalid_utf8',Buffer.from([0xff])],['incomplete_ansi',Buffer.from('\x1b[')],['overlong_line',Buffer.from('x'.repeat(65537))],['ambiguous_credential',Buffer.from('password="open\n')],['ambiguous_pem',Buffer.from('-----BEGIN PRIVATE KEY-----\n-----END RSA PRIVATE KEY-----\n')]]){for(const f of [base,next])assert.throws(()=>trial(f,input,4093),e=>e.status===413);controls.push(name);}
console.log(JSON.stringify({kind:'native_full_projection_delimiter_gate',node:process.version,typescript:ts.version,source_blobs:Object.fromEntries(files.map(f=>[f,blob(src[f])])),rows,controls,limits:'Synthetic in-memory 1 MiB inputs; no network, Worker CPU/RSS or delivered TTFR. Candidate research only; exact reports, actual GitHub credential parser with synthetic configuration.'},null,2));
}finally{rmSync(out,{recursive:true,force:true});}
