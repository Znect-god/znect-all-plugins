import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync,writeFileSync,mkdtempSync,cpSync,rmSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
const root=resolve(process.argv[2]);
const pin={'src/read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65','src/network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814','src/providers/circleci.ts':'4cfeab524e8e2d8e0c8e32945d1bd32c0c2dd737','src/circleci-v3.ts':'9e739a3202013279951a65f17f8bde8846cd26f6','src/security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca'};
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
for(const [p,h] of Object.entries(pin))assert.equal(blob(readFileSync(join(root,p))),h,p);
const dir=mkdtempSync(join(tmpdir(),'chronos-actual-'));
const hook=`export async function resolve(specifier,context,next){try{return await next(specifier,context)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\\.[a-z]+$/i.test(specifier))return next(specifier+'.ts',context);throw e;}}`;
writeFileSync(join(dir,'hook.mjs'),hook);register(pathToFileURL(join(dir,'hook.mjs')));
const code=readFileSync(join(root,'src/read-api.ts'),'utf8');
function patch(s,a,b){assert.equal(s.split(a).length,2);return s.replace(a,b);}
let changed=patch(code,'const workflowReports = await Promise.all(inspected.map(async (workflow) => {','const inspectWorkflow = async (workflow: (typeof inspected)[number]) => {');
changed=patch(changed,'      }));\n      const jobsTruncated = workflowReports.some','      };\n      const workflowReports: Awaited<ReturnType<typeof inspectWorkflow>>[] = new Array(inspected.length);\n      let nextIndex = 0;\n      await Promise.all(Array.from({length:Math.min(3, inspected.length)}, async () => {\n        while(nextIndex < inspected.length){const i=nextIndex++;workflowReports[i]=await inspectWorkflow(inspected[i]);}\n      }));\n      const jobsTruncated = workflowReports.some');
const candidate_sha256=createHash('sha256').update(changed).digest('hex');
const realFetch=globalThis.fetch;
const uuid=n=>'123e4567-e89b-42d3-a456-'+String(n).padStart(12,'0');
const pid=uuid(1),rid=uuid(2),workflows=Array.from({length:10},(_,i)=>({id:uuid(10+i),references:{run:{id:rid}},attributes:{name:'workflow-'+i,phase:'ended',current_outcome:'success'}}));
const run={id:rid,references:{project:{id:pid}},attributes:{phase:'ended',current_outcome:'success'}};
const token='fixture-circle-token',env={CIRCLECI_TOKEN:token,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:'fixture',name:'Fixture',repositories:[{fullName:'example/fixture'}],connections:[{id:'circle',provider:'circleci',projectSlug:'gh/example/fixture'}]}]})};
const path='https://bridge.invalid/api/v1/runs/'+rid+'?project_id=fixture&connection_id=circle';
async function trial(api,mode='ok',count=10){let active=0,peak=0,throttled=false,after429=0,error;const calls=[];globalThis.fetch=async(input,init)=>{try{const u=new URL(String(input));assert.equal(u.origin,'https://circleci.com');assert.equal(init.method,'GET');assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+token);const p=u.pathname;calls.push(p+u.search);if(p==='/api/v3/projects')return Response.json({data:[{id:pid,attributes:{slug:'gh/example/fixture'}}]});if(p==='/api/v3/runs')return Response.json({data:[run],page:{next:null}});if(p==='/api/v3/runs/'+rid)return Response.json({data:run});if(p==='/api/v3/workflows')return Response.json({data:workflows.slice(0,count),page:{next:null}});assert.equal(p,'/api/v3/jobs');const i=workflows.findIndex(w=>w.id===u.searchParams.get('filter[workflow_id]'));assert(i>=0&&i<count);if(throttled)after429++;active++;peak=Math.max(peak,active);try{await new Promise(r=>setTimeout(r,mode==='rate'&&i===0?1:10+(i*7)%23));if(mode==='rate'&&i===0){throttled=true;return new Response('',{status:429,headers:{'retry-after':'17'}});}if(mode==='outage'&&i===2)return new Response('',{status:503});return Response.json({data:[{id:uuid(100+i),references:{project:{id:mode==='foreign'&&i===1?uuid(999):pid},workflow:{id:workflows[i].id}},attributes:{name:'job-'+i,phase:'completed',outcome:'success'}}]});}finally{active--;}}catch(e){error=e;throw e;}};try{const start=performance.now(),res=await api.handleReadOnlyRequest(new Request(path),env),raw=await res.text();if(error)throw error;assert(!raw.includes(token));assert.equal(active,0);return {status:res.status,retry:res.headers.get('retry-after'),raw,ms:performance.now()-start,peak,calls,after429};}finally{globalThis.fetch=realFetch;}}
const out=[];
try{for(const [label,s] of [['baseline',code],['candidate',changed]]){const target=join(dir,label);cpSync(join(root,'src'),join(target,'src'),{recursive:true});writeFileSync(join(target,'package.json'),'{"type":"module"}');writeFileSync(join(target,'src/read-api.ts'),s);out.push(await import(pathToFileURL(join(target,'src/read-api.ts'))));}
const rows=[];for(const [mode,count] of [['ok',0],['ok',1],['ok',3],['ok',10],['outage',10],['foreign',10],['rate',10]]){const a=await trial(out[0],mode,count),b=await trial(out[1],mode,count);assert.equal(a.status,b.status);assert.equal(a.raw,b.raw);assert.equal(a.retry,b.retry);assert(b.peak<=3);assert.equal(b.after429,0);if(mode!=='rate')assert.deepEqual([...a.calls].sort(),[...b.calls].sort());else{assert.equal(b.status,429);assert.equal(b.retry,'17');assert(b.calls.length<a.calls.length);}
if(mode==='foreign'||mode==='outage'){const j=JSON.parse(b.raw);assert.equal(j.diagnostics_summary.incomplete,true);assert.equal(j.workflows[mode==='foreign'?1:2].jobs_status,'unavailable');}
rows.push({mode,count,status:a.status,baseline_peak:a.peak,candidate_peak:b.peak,baseline_calls:a.calls.length,candidate_calls:b.calls.length,baseline_ms:a.ms,candidate_ms:b.ms,output_sha256:createHash('sha256').update(a.raw).digest('hex'),candidate_after_429:b.after429});}
console.log(JSON.stringify({kind:'chronos-bounded-fanout-native-route-research',node:process.version,source_pins:pin,candidate_sha256,rows,limitations:'Native shared read handler, intercepted providers, one trial per case. Latency not a benchmark. Candidate changes admission order under constrained budgets; no proof of full equivalence or production readiness.'},null,2));
}finally{globalThis.fetch=realFetch;rmSync(dir,{recursive:true,force:true});}
