// Extend exact previous workerd fixture, no copied product files or deployment.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [base,candidate,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(base&&candidate&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),prior=join(root,'streamguard-final-auth-workerd.mjs');
const bytes=readFileSync(prior),blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
assert.equal(blob,'3fa9aab984190e848efa7eab55ca1b4835bb8318');
let s=bytes.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("   return new FixtureResponse(log,{headers:{'content-type':'text/plain'}});",String.raw`
   const profiles={ascii:'a',cjk:'漢',emoji:'😀',escaped:'"\\',newlines:'a\n'};
   const pattern=profiles[arm.mode];
   return new FixtureResponse(pattern?log+pattern.repeat(Math.floor(32000/pattern.length)):log,{headers:{'content-type':'text/plain'}});
`);
replace("return {status:r.status,retry:r.headers.get('retry-after'),hash:sha(body),marker:body.includes(marker),count,provider_calls:a.calls.length};",
"return {status:r.status,retry:r.headers.get('retry-after'),hash:sha(body),body_bytes:Buffer.byteLength(body),marker:body.includes(marker),reused:r.headers.get('x-fixture-materialized-reused')==='1',headers:Object.fromEntries(['content-type','cache-control','referrer-policy','x-content-type-options'].map(k=>[k,r.headers.get(k)])),count,provider_calls:a.calls.length};");
replace("   rows.push({kind,scenario:'normal',baseline:b,candidate:c});",String.raw`
   assert.equal(b.reused,false);assert.equal(c.reused,true);assert.deepEqual(c.headers,b.headers);
   rows.push({kind,scenario:'normal',baseline:b,candidate:c});
   for(const profile of ['ascii','cjk','emoji','escaped','newlines']){
     reset(baseline,profile);reset(candidate,profile);
     const path=x=>x.logPath.replace('max_chars=1000','max_chars=30000');
     const old=await read(baseline,baseline.call(path(base),{token:base.token,phase:'count'}),base),nextResult=await read(candidate,candidate.call(path(next),{token:next.token,phase:'count'}),next);
     assert.equal(old.status,200,kind+' '+profile);assert.equal(nextResult.status,200);
     assert(old.marker&&nextResult.marker);assert.equal(old.hash,nextResult.hash);assert.equal(old.body_bytes,nextResult.body_bytes);
     assert.deepEqual(old.headers,nextResult.headers);assert.equal(old.provider_calls,nextResult.provider_calls);
     assert.equal(nextResult.count.session,old.count.session+1);
     assert(!old.reused&&nextResult.reused);
     rows.push({kind,scenario:'large_profile',profile,baseline:old,candidate:nextResult});
   }
`);
replace("assert(!rate.marker);assert.equal(rate.count.session,b.count.session);","assert(!rate.marker&&!rate.reused);assert.equal(rate.count.session,b.count.session);");
replace("assert.equal(result.marker,a===baseline);rows.push","assert.equal(result.marker,a===baseline);assert(!result.reused);rows.push");
replace("assert.equal(result.marker,phase==='after',phase+' no provisional payload');","assert.equal(result.marker,phase==='after',phase+' no provisional payload');assert.equal(result.reused,phase==='after');");
replace("kind:'streamguard-final-auth-workerd'","kind:'streamguard-materialized-response-workerd'");
replace("limitations:'Actual local SQLite DO and actual bundled routes; providers synthetic. Counts are observed calls at test wrappers, not platform billed subrequests. One extra verification read only on successful managed Web v2 logs. Fixture deadline is not a production policy. Injected cancellation only; no proof of provider interruption, no MCP/OAuth/direct PAT/legacy acceptance. After-read race deliberately retained as positive counterexample to instantaneous revocation.'",
"limitations:'Actual local SQLite DO and bounded v2 REST routes; synthetic providers. Research marker proves exact request-local observed Response reused without body reading or explicit reconstruction in final gate. Does not prove runtime zero-copy, peak memory, CPU or latency improvements. Existing provider/full-envelope checks retained. Race after final snapshot remains. No hosted, actual socket cancellation, billed calls, MCP, OAuth, direct PAT or legacy acceptance.'");
const path=join(root,'streamguard-materialized-response-generated.mjs');
writeFileSync(path,s,{flag:'wx'});
try{const output=execFileSync(process.execPath,[path,base,candidate,receipt],{encoding:'utf8',timeout:120000,maxBuffer:2*1024*1024});process.stdout.write(output);}
finally{rmSync(path,{force:true});}
