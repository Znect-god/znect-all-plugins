// ContextSeal local workerd experiment: research only, no deployment.
// CPU = Linux workerd process ticks, RSS/HWM = process-level KiB, NOT hosted/isolate metrics.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {resolve,join} from "node:path";
import {tmpdir} from "node:os";
import {performance} from "node:perf_hooks";
import {build} from "esbuild";
import miniflare from "miniflare";
const {Miniflare,convertV4MiniflareOptions}=miniflare;
const [baselineArg,candidateArg,receipt]=process.argv.slice(2);
assert(process.platform==="linux"&&baselineArg&&candidateArg&&receipt,"usage: Linux baseline candidate receipt");
const roots=[resolve(baselineArg),resolve(candidateArg)];
assert.notEqual(roots[0],roots[1]);
const sha=s=>createHash("sha256").update(s).digest("hex");
const blob=s=>createHash("sha1").update("blob "+Buffer.byteLength(s)+"\0").update(s).digest("hex");
const paths=roots.map(r=>join(r,"src/security.ts"));
const baseline=readFileSync(paths[0]),candidate=readFileSync(paths[1]);
assert.equal(blob(baseline),"5cca1e49c1a61d5e9c0e02d2f166e0f86a5dacca");
assert.equal(sha(candidate),"286983637b9970968365f678a853ad4cb4998a449df16cc32f5041b878aff282");
for(const [file,expected] of Object.entries({"network-budget.ts":"80ec52a4385315875745dbf69e2ca08a78a1d814","github-actions-config.mjs":"bcc04491d226740723fbbf47b0bbb5da75087f02"}))
 for(const root of roots)assert.equal(blob(readFileSync(join(root,"src",file))),expected,file);
const hz=Number(execFileSync("getconf",["CLK_TCK"],{encoding:"utf8"}).trim());
assert(Number.isSafeInteger(hz)&&hz>0);
function workerdChildren(){
 const rows=execFileSync("ps",["-eo","pid=,ppid=,comm="],{encoding:"utf8"}).trim().split("\n").map(line=>line.trim().split(/\s+/));
 const found=new Set([process.pid]);
 for(let changed=true;changed;){changed=false;for(const [pid,ppid] of rows)if(found.has(+ppid)&&!found.has(+pid)){found.add(+pid);changed=true;}}
 return rows.filter(([pid,,name])=>found.has(+pid)&&name==="workerd").map(([pid])=>+pid);
}
function resources(pid){
 const stat=readFileSync("/proc/"+pid+"/stat","utf8");
 const fields=stat.slice(stat.lastIndexOf(")")+2).trim().split(/\s+/);
 const ticks=Number(fields[11])+Number(fields[12]),start=fields[19];
 const status=readFileSync("/proc/"+pid+"/status","utf8");
 const field=name=>Number(status.match(new RegExp("^"+name+":\\s+(\\d+)\\s+kB$","m"))?.[1]);
 const rss=field("VmRSS"),hwm=field("VmHWM");
 assert(Number.isSafeInteger(ticks)&&ticks>=0&&start&&Number.isFinite(rss)&&Number.isFinite(hwm));
 return {ticks,start,rss_kib:rss,hwm_kib:hwm};
}
const known="fixture_known_123456789";
const gh=i=>"ghs_"+String(i).padStart(3,"0")+"_"+("x".repeat(20))+"."+("y".repeat(20))+"."+("z".repeat(20));
const config=n=>JSON.stringify({version:1,connections:Array.from({length:n},(_,i)=>({projectId:"project-"+i,connectionId:"connection-"+i,token:gh(i)}))});
const fixture=n=>({service:"znect-ci-bridge",jobs:Array.from({length:60},(_,i)=>({id:"job-"+i,status:i%3?"success":"failed",stdout:"compile café 🚀 "+i,stderr:i%3?"":"error: fixture "+i,details:{attempt:1,message:n?"fixture "+gh(i%n)+" "+known:"fixture ordinary "+i},artifacts:["results/test.xml","report.json"]}))});
const profiles=[{name:"absent",n:0,env:{},iterations:32},...([1,7,8,50,200].map(n=>({name:"configured-"+n,n,env:{CIRCLECI_TOKEN:known,ZNECT_GITHUB_ACTIONS_CREDENTIALS:config(n)},iterations:n>=50?4:16})))];
const dir=mkdtempSync(join(tmpdir(),"contextseal-workerd-")),arms=[],rows=[];
let external=0;
try{
 for(let k=0;k<2;k++){
  const entry="import {redactJsonData} from "+JSON.stringify(paths[k])+";\nexport default {async fetch(request){if(request.method!=='POST'||new URL(request.url).pathname!=='/benchmark')return new Response('',{status:404});const {value,env,iterations}=await request.json();if(!Number.isSafeInteger(iterations)||iterations<1||iterations>32)return new Response('',{status:400});let text='';for(let i=0;i<iterations;i++)text=JSON.stringify(redactJsonData(value,env));return new Response(text,{headers:{'content-type':'application/json'}});}};";
  const bundle=await build({stdin:{contents:entry,resolveDir:roots[k],loader:"js"},bundle:true,format:"esm",platform:"neutral",target:"es2022",external:["node:*"],write:false});
  assert.equal(bundle.outputFiles.length,1);
  const path=join(dir,k?"candidate.mjs":"baseline.mjs");
  writeFileSync(path,bundle.outputFiles[0].contents);
  const prior=new Set(workerdChildren());
  const mf=new Miniflare(convertV4MiniflareOptions({modules:[{type:"ESModule",path}],modulesRoot:dir,compatibilityDate:"2026-11-11",compatibilityFlags:["nodejs_compat"],outboundService:()=>{external++;return new Response("denied",{status:403});},cf:false}));
  const arm={mf,bundle_sha256:sha(bundle.outputFiles[0].contents)};arms.push(arm);
  const response=await mf.dispatchFetch("https://fixture.example/benchmark",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({value:{ok:true},env:{},iterations:1})});
  assert.equal(response.status,200);assert.equal(await response.text(),'{"ok":true}');
  const children=workerdChildren().filter(pid=>!prior.has(pid));
  assert.equal(children.length,1,"cannot attribute workerd process uniquely");
  arm.pid=children[0];arm.identity=resources(arm.pid).start;
 }
 assert.notEqual(arms[0].pid,arms[1].pid);
 async function sample(arm,p,iterations){
  const payload=JSON.stringify({value:fixture(p.n),env:p.env,iterations});
  const a=resources(arm.pid),begin=performance.now();
  const response=await arm.mf.dispatchFetch("https://fixture.example/benchmark",{method:"POST",headers:{"content-type":"application/json"},body:payload});
  assert.equal(response.status,200);
  const output=await response.text(),wall=performance.now()-begin,b=resources(arm.pid);
  assert.equal(a.start,arm.identity);assert.equal(b.start,arm.identity);assert(b.ticks>=a.ticks);
  if(p.n){assert(!output.includes(known));for(let i=0;i<Math.min(p.n,60);i++)assert(!output.includes(gh(i)));}
  return {output,metrics:{wall_ms:wall,cpu_ticks:b.ticks-a.ticks,process_rss_before_kib:a.rss_kib,process_rss_after_kib:b.rss_kib,process_lifetime_hwm_kib:b.hwm_kib}};
 }
 for(const p of profiles){
  let reference;
  for(let i=0;i<2;i++)for(const k of i?[1,0]:[0,1]){
   const result=await sample(arms[k],p,1);reference??=result.output;assert.equal(result.output,reference);
  }
  const pairs=[];
  for(let i=0;i<6;i++){
   const pair={candidate_first:Boolean(i%2)};
   for(const k of i%2?[1,0]:[0,1]){
    const result=await sample(arms[k],p,p.iterations);assert.equal(result.output,reference);pair[k?"candidate":"baseline"]=result.metrics;
   }
   pairs.push(pair);
  }
  const median=v=>{const x=[...v].sort((a,b)=>a-b);return (x[2]+x[3])/2;};
  const summary=Object.fromEntries(["baseline","candidate"].map(k=>{const ticks=pairs.reduce((n,x)=>n+x[k].cpu_ticks,0);return [k,{wall_median_ms_per_redaction:median(pairs.map(x=>x[k].wall_ms))/p.iterations,process_cpu_ticks_total:ticks,process_cpu_ms_per_redaction:ticks*1000/hz/(pairs.length*p.iterations),cpu_low_resolution:ticks<20,process_lifetime_hwm_kib:pairs.at(-1)[k].process_lifetime_hwm_kib}];}));
  rows.push({profile:p.name,configured_connections:p.n,input_bytes:Buffer.byteLength(JSON.stringify(fixture(p.n))),output_sha256:sha(reference),iterations_per_arm:p.iterations,pairs,summary});
 }
 assert.equal(external,0);
 assert.equal(blob(readFileSync(paths[0])),blob(baseline));assert.equal(sha(readFileSync(paths[1])),sha(candidate));
 const result={kind:"contextseal-local-workerd-redaction",source_revision:process.env.GITHUB_SHA??null,node:process.version,baseline_source_blob:blob(baseline),candidate_source_sha256:sha(candidate),bundles:arms.map(a=>a.bundle_sha256),clock_ticks_per_second:hz,external_network_requests:external,rows,limitations:"Synthetic direct redaction and JSON serialization in local workerd with HTTP dispatch; not full API routes, provider/client delivery, Cloudflare billed isolate CPU or isolate memory. Process RSS and lifetime HWM include runtime overhead and earlier profiles; never interpret as per-request peak memory. Wall includes local dispatch. Six balanced pairs; tick quantization and shared runner noise; no p95 or production gate."};
 writeFileSync(receipt,JSON.stringify(result,null,2)+"\n",{flag:"wx"});
 console.log(JSON.stringify({kind:result.kind,source_revision:result.source_revision,profiles:rows.map(({profile,summary})=>({profile,summary})),pairs:rows.reduce((n,r)=>n+r.pairs.length,0),external_network_requests:external,hosted_verified:false}));
}finally{try{await Promise.allSettled(arms.map(a=>a.mf.dispose()));}finally{rmSync(dir,{recursive:true,force:true});}}
