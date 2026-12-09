// Read-only bounded telemetry of the current native owner scheduler.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {cloud,deployment} from '../deploy/public/legacy-update.mjs';
const requestId='native-browser-delivery-audit-20261209-01';
const path='.github/znect-cloudflare-request.json';
const name='znect-ci-bridge',version='7f8c7c95-f26b-490a-9597-04d38b5e3806',active='bcd16d4b-8104-4131-9e4c-cf87effc420f';
const submitted=Date.parse('2026-12-09T11:31:03Z');
const statuses=['disabled','no_request','outside_window','already_exists','published','ambiguous_run','missing_revision','revision_mismatch','awaiting_run','awaiting_terminal','unknown_status','failed'];
const need=(v,c)=>{if(!v)throw Error(c);};
export function summarize(result,{from,to}){
 const rows=result?.events?.events;need(Array.isArray(rows)&&rows.length<=50,'telemetry_shape');
 const counts=Object.fromEntries(statuses.map(s=>[s,0]));let matched=0,unclassified=0,excluded=0;
 for(const e of rows){
  const w=e?.['$workers'];
  if(!Number.isSafeInteger(e?.timestamp)||e.timestamp<from||e.timestamp>to||w?.scriptName!==name||w.scriptVersion?.id!==version||!['cron','scheduled'].includes(w.eventType)||w.preview||w.truncated===true){excluded++;continue;}
  matched++;
  const messages=[e.source,e?.['$metadata']?.message];
  const found=statuses.filter(s=>messages.some(x=>x==='configured-private-relay: '+s));
  if(found.length===1)counts[found[0]]++;else unclassified++;
 }
 return {matched_events:matched,unclassified,excluded,limit_reached:rows.length===50,status_counts:counts,aggregate_only:true};
}
export function window(now){need(Number.isSafeInteger(now)&&now>submitted,'time_invalid');return {from:Math.max(submitted,now-900000),to:now};}
async function query(credentials,range){
 const filter=(key,value)=>({key,value,type:'string',operation:'eq'});
 const body={queryId:'native-browser-relay-delivery-audit',timeframe:range,dry:true,limit:50,view:'events',parameters:{filters:[filter('$workers.scriptName',name),filter('$workers.scriptVersion.id',version),{kind:'group',filterCombination:'or',filters:[filter('$workers.eventType','cron'),filter('$workers.eventType','scheduled')]}],filterCombination:'and'}};
 const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+credentials.account+'/workers/observability/telemetry/query',{method:'POST',headers:{Authorization:'Bearer '+credentials.token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
 if(!r.ok){await r.body?.cancel();throw Error('telemetry_http_'+r.status);}
 const chunks=[];let n=0;for await(const x of r.body){n+=x.length;need(n<=1000000,'telemetry_limit');chunks.push(x);}
 const d=JSON.parse(Buffer.concat(chunks).toString('utf8'));need(d.success===true,'telemetry_rejected');return summarize(d.result,range);
}
function selfTest(){
 const from=submitted,to=from+30000,w={'$workers':{scriptName:name,scriptVersion:{id:version},eventType:'cron',preview:false,truncated:false}},row={...w,timestamp:from+1000,source:'configured-private-relay: ambiguous_run'};
 const d=summarize({events:{events:[row,{...row,source:'configured-private-relay: failed'},{...row,source:'PRIVATE_FIXTURE'},{...row,timestamp:from-1},{...row,'$workers':{...w['$workers'],scriptVersion:{id:'foreign'}}}]}},{from,to});
 assert.equal(d.matched_events,3);assert.equal(d.status_counts.ambiguous_run,1);assert.equal(d.status_counts.failed,1);assert.equal(d.unclassified,1);assert.equal(d.excluded,2);assert.ok(!JSON.stringify(d).includes('PRIVATE_FIXTURE'));assert.throws(()=>summarize({events:{events:Array(51).fill(row)}},{from,to}));assert.deepEqual(window(from+1000),{from,to:from+1000});assert.equal(window(from+1000000).from,from+100000);assert.throws(()=>window(from-1));console.log('NATIVE_RELAY_AUDIT_FIXTURES PASS (10 checks)');
}
async function main(){
 if(process.argv[2]==='--self-test')return selfTest();need(process.argv.length===2,'arguments_denied');
 const q=JSON.parse(readFileSync(path,'utf8'));need(q&&Object.keys(q).sort().join(',')==='operation,request_id'&&q.operation==='inspect'&&q.request_id===requestId,'request_denied');
 const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000}).trim();
 const head=git(['rev-parse','HEAD']),age=Date.now()/1000-Number(git(['log','-1','--format=%ct']));
 need(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='Znect-god/znect-all-plugins'&&process.env.GITHUB_REF==='refs/heads/ci-bridge-2.0'&&process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_RUN_ATTEMPT==='1'&&process.env.GITHUB_SHA===head&&age>=-30&&age<=3600&&git(['diff','--name-only','HEAD^','HEAD'])===path,'context_denied');
 const credentials={account:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_API_TOKEN},get=cloud(credentials);
 const verify=async()=>{const d=deployment(await get('/deployments?per_page=1'));need(d.version===version&&d.deployment===active,'allocation_changed');};
 await verify();const result=await query(credentials,window(Date.now()));await verify();
 console.log('NATIVE_RELAY_DELIVERY_AUDIT '+JSON.stringify({...result,cloud_writes:0}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('NATIVE_RELAY_DELIVERY_AUDIT_FAILED '+(/^[a-z0-9_]{1,80}$/.test(e?.message??'')?e.message:'audit_failed'));process.exitCode=1;});
