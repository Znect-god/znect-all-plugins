// Research only: exact native read handler, fake upstream, no deployment.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,cpSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
const root=resolve(process.argv[2]);
const pins={'src/read-api.ts':'ea4cdfc5b05f186c13ca7c8223a08e9130871e65','src/network-budget.ts':'80ec52a4385315875745dbf69e2ca08a78a1d814','src/providers/circleci.ts':'4cfeab524e8e2d8e0c8e32945d1bd32c0c2dd737','src/circleci-v3.ts':'9e739a3202013279951a65f17f8bde8846cd26f6','src/security.ts':'5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca'};
const sha=s=>createHash('sha256').update(s).digest('hex');
for(const [p,h] of Object.entries(pins)){const b=readFileSync(join(root,p));assert.equal(createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex'),h,p);}
const dir=mkdtempSync(join(tmpdir(),'chronos-adaptive-'));
writeFileSync(join(dir,'hook.mjs'),`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&s.startsWith('.')&&!/\\.[a-z]+$/i.test(s))return n(s+'.ts',c);throw e;}}`);
register(pathToFileURL(join(dir,'hook.mjs')));
const source=readFileSync(join(root,'src/read-api.ts'),'utf8'),arms=['eager','fixed3','fixed6','adaptive'];
function patch(s,a,b){assert.equal(s.split(a).length,2,a);return s.replace(a,b);}
function candidate(kind){if(kind==='eager')return source;let s=patch(source,'const workflowReports = await Promise.all(inspected.map(async (workflow) => {','const inspectWorkflow = async (workflow: (typeof inspected)[number]) => {');
const cap=kind==='fixed6'?6:3,adapt=kind==='adaptive';
return patch(s,'      }));\n      const jobsTruncated = workflowReports.some',`      };
      const workflowReports: Awaited<ReturnType<typeof inspectWorkflow>>[] = new Array(inspected.length);
      let nextIndex=0, window=${cap};
      const active=new Set<Promise<void>>();
      while(nextIndex<inspected.length||active.size){
        while(nextIndex<inspected.length&&active.size<window){
          const i=nextIndex++;
          const task:Promise<void>=inspectWorkflow(inspected[i]).then(result=>{
            workflowReports[i]=result;
            ${adapt?'window=result.jobs_status==="available"?Math.min(6,window+1):Math.max(1,Math.floor(window/2));':''}
          }).finally(()=>{active.delete(task);});
          active.add(task);
        }
        if(active.size)await Promise.race(active);
      }
      const jobsTruncated = workflowReports.some`);}
const uuid=n=>'123e4567-e89b-42d3-a456-'+String(n).padStart(12,'0');
const pid=uuid(1),rid=uuid(2),workflows=Array.from({length:10},(_,i)=>({id:uuid(10+i),references:{run:{id:rid}},attributes:{name:'workflow-'+i,phase:'ended',current_outcome:'success'}}));
const run={id:rid,references:{project:{id:pid}},attributes:{phase:'ended',current_outcome:'success'}};
const token='fixture-circle-token',env={CIRCLECI_TOKEN:token,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:'fixture',name:'Fixture',repositories:[{fullName:'example/fixture'}],connections:[{id:'circle',provider:'circleci',projectSlug:'gh/example/fixture'}]}]})};
const url='https://bridge.invalid/api/v1/runs/'+rid+'?project_id=fixture&connection_id=circle',realFetch=globalThis.fetch;
const cases=[['empty',0],['single',1],['healthy',10],['skewed',10],['early429',10],['late429',10],['outage',10],['foreign',10],['byte-pressure',10],['abort',10]];
async function trial(api,mode,count){let active=0,peak=0,throttled=false,after429=0,afterAbort=0,error;const calls=[],abort=new AbortController();
 globalThis.fetch=async(input,init)=>{try{const u=new URL(String(input));assert.equal(u.origin,'https://circleci.com');assert.equal(init.method,'GET');assert.equal(new Headers(init.headers).get('authorization'),'Bearer '+token);const p=u.pathname;calls.push(p+u.search);
 if(p==='/api/v3/projects')return Response.json({data:[{id:pid,attributes:{slug:'gh/example/fixture'}}]});if(p==='/api/v3/runs')return Response.json({data:[run],page:{next:null}});if(p==='/api/v3/runs/'+rid)return Response.json({data:run});if(p==='/api/v3/workflows')return Response.json({data:workflows.slice(0,count),page:{next:null}});
 assert.equal(p,'/api/v3/jobs');const i=workflows.findIndex(w=>w.id===u.searchParams.get('filter[workflow_id]'));assert(i>=0&&i<count);if(throttled)after429++;if(abort.signal.aborted)afterAbort++;active++;peak=Math.max(peak,active);
 try{if(mode==='abort'&&i===0)abort.abort();const limited=(mode==='early429'&&i===0)||(mode==='late429'&&i===6);const delay=limited?1:mode==='skewed'?(i<3?35:3):5+(i*7)%11;await new Promise(r=>setTimeout(r,delay));if(limited){throttled=true;return new Response('',{status:429,headers:{'retry-after':'17'}});}if(mode==='outage'&&i===2)return new Response('',{status:503});return Response.json({data:[{id:uuid(100+i),references:{project:{id:mode==='foreign'&&i===1?uuid(999):pid},workflow:{id:workflows[i].id}},attributes:{name:'job-'+i,phase:'completed',outcome:'success'}}],...(mode==='byte-pressure'?{padding:'x'.repeat(900000)}:{})});}finally{active--;}
 }catch(e){error=e;throw e;}};
 try{const start=performance.now(),res=await api.handleReadOnlyRequest(new Request(url,{signal:abort.signal}),env),raw=await res.text();const wall=performance.now()-start;if(error)throw error;assert(!raw.includes(token));assert.equal(active,0);assert.equal(after429,0);const j=JSON.parse(raw);const rate=mode.endsWith('429');assert.equal(res.status,rate?429:200);if(rate)assert.equal(res.headers.get('retry-after'),'17');else{assert(j.network_budget.requests_used<=40);assert(j.network_budget.buffered_bytes<=8*1024*1024);assert.deepEqual(j.workflows.map(w=>w.workflow.id),workflows.slice(0,count).map(w=>w.id));for(let i=0;i<count;i++)for(const job of j.workflows[i].jobs)assert.equal(job.id,uuid(100+i));if(mode==='byte-pressure'||mode==='foreign'||mode==='outage')assert.equal(j.diagnostics_summary.incomplete,true);}
 return {status:res.status,retry:res.headers.get('retry-after'),hash:sha(raw),calls:calls.length,callset:sha(JSON.stringify([...calls].sort())),peak,after429,afterAbort,wall_ms:wall,available:rate?null:j.workflows.filter(w=>w.jobs_status==='available').length,available_ids:rate?[]:j.workflows.filter(w=>w.jobs_status==='available').map(w=>w.workflow.id),budget:rate?null:j.network_budget};
 }finally{globalThis.fetch=realFetch;}}
const modules={},hashes={},rows=[];
const median=a=>{const s=[...a].sort((a,b)=>a-b);return(s[s.length/2-1]+s[s.length/2])/2;};
try{for(const kind of arms){const target=join(dir,kind),s=candidate(kind);hashes[kind]=sha(s);cpSync(join(root,'src'),join(target,'src'),{recursive:true});writeFileSync(join(target,'package.json'),' {"type":"module"}');writeFileSync(join(target,'src/read-api.ts'),s);modules[kind]=await import(pathToFileURL(join(target,'src/read-api.ts')));}
 for(const [mode,count] of cases){const samples=[];for(let i=-1;i<8;i++){const order=arms.map((_,j)=>arms[(j+((i+1)%4))%4]),pair={};for(const kind of order){const r=await trial(modules[kind],mode,count);assert(r.peak<=(kind==='eager'?10:kind==='fixed3'?3:6));pair[kind]=r;}
 for(const kind of arms.slice(1)){const a=pair.eager,b=pair[kind];assert.equal(a.status,b.status);assert.equal(a.retry,b.retry);if(mode!=='byte-pressure')assert.equal(a.hash,b.hash,mode+'/'+kind);if(!mode.endsWith('429')&&mode!=='byte-pressure')assert.equal(a.callset,b.callset);}
 if(i>=0)samples.push(pair);}
 const summary=Object.fromEntries(arms.map(k=>[k,{wall_median_ms:median(samples.map(p=>p[k].wall_ms)),calls:samples.map(p=>p[k].calls),max_peak:Math.max(...samples.map(p=>p[k].peak)),max_afterAbort:Math.max(...samples.map(p=>p[k].afterAbort)),available:samples.map(p=>p[k].available),matching_eager_body:samples.filter(p=>p[k].hash===p.eager.hash).length}]));rows.push({mode,count,summary,samples});console.error('PASS',mode,JSON.stringify(summary));}
 assert.equal(readFileSync(join(root,'src/read-api.ts'),'utf8'),source);
 console.log(JSON.stringify({kind:'chronos-adaptive-native-handler',node:process.version,pins,hashes,arms,rows,limitations:'Native shared read handler, fake upstream; no workerd/live network. Eight counterbalanced rounds per case, warmup excluded. Timings include local fake delay and parsing; no p95. Budget saturation can change partial results. Caller abort not wired into this CircleCI route; fixture observes dispatch after abort, does not prove network cancellation. No production change.'},null,2));
}finally{globalThis.fetch=realFetch;rmSync(dir,{recursive:true,force:true});}
