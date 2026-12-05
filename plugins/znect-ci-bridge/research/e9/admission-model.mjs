// E9 isolated research model; not imported by runtime, no network/credentials.
function simulate(tasks,{parallel=3,headers=6,requests=40,byteLimit=8*1024*1024,deadline=60000,priority=false}={}){
 const fail=()=>{throw Error("invalid_fixture")};
 if(![parallel,headers,requests,byteLimit,deadline].every(x=>Number.isSafeInteger(x)&&x>0)||headers>6||tasks.length>100)fail();
 const ids=new Set();
 const pending=tasks.map((t,i)=>{
  if(typeof t.id!=="string"||!t.id||ids.has(t.id)||![t.header,t.body,t.bytes].every(x=>Number.isSafeInteger(x)&&x>=0)||t.header<1||![200,429,503].includes(t.status??200))fail();
  ids.add(t.id);return {...t,status:t.status??200,order:i};
 });
 if(priority)pending.sort((a,b)=>Number(!!b.critical)-Number(!!a.critical)||a.order-b.order);
 let now=0,used=0,reserved=0,spent=0,peakActive=0,peakHeaders=0,peakReserved=0,stop=null,firstUseful=null;
 const active=[],results=[],starts=[];
 function countHeaders(){return active.filter(x=>x.phase==="headers").length;}
 function add(){
  while(!stop&&pending.length&&active.length<parallel&&countHeaders()<headers){
   if(used>=requests){stop="requests";break;}
   const t=pending[0];
   if(t.bytes>byteLimit-spent){stop="bytes";break;}
   if(t.bytes>byteLimit-spent-reserved)break;
   pending.shift();used++;reserved+=t.bytes;starts.push({id:t.id,at:now});
   active.push({...t,phase:"headers",at:now+t.header});
   peakActive=Math.max(peakActive,active.length);peakHeaders=Math.max(peakHeaders,countHeaders());peakReserved=Math.max(peakReserved,reserved);
  }
 }
 while(true){
  add();if(!active.length)break;
  const next=Math.min(...active.map(x=>x.at));
  if(next>=deadline){now=deadline;stop="deadline";for(const t of active){reserved-=t.bytes;results.push({id:t.id,order:t.order,outcome:"deadline"});}active.length=0;break;}
  now=next;
  // Process all simultaneous completions before admitting any new work.
  for(const t of active.filter(x=>x.at===now&&x.phase==="headers")){
   if(t.status!==200){active.splice(active.indexOf(t),1);reserved-=t.bytes;results.push({id:t.id,order:t.order,outcome:"http_"+t.status});if(t.status===429)stop="rate_limit";}
   else{t.phase="body";t.at=now+t.body;}
  }
  for(const t of active.filter(x=>x.at===now&&x.phase==="body")){
   active.splice(active.indexOf(t),1);reserved-=t.bytes;spent+=t.bytes;
   results.push({id:t.id,order:t.order,outcome:"ok"});if(t.critical&&firstUseful===null)firstUseful=now;
  }
 }
 if(pending.length&&!stop)stop="bytes";
 return {elapsed_ms:now,first_critical_complete_ms:firstUseful,requests_started:used,bytes_completed:spent,peak_active:peakActive,peak_waiting_headers:peakHeaders,peak_reserved_bytes:peakReserved,stop,complete:!stop&&results.length===tasks.length&&results.every(t=>t.outcome==="ok"),results:results.sort((a,b)=>a.order-b.order).map(({order,...t})=>t),not_started:pending.sort((a,b)=>a.order-b.order).map(t=>t.id),starts};
}

function experiment(){
 const eq=(x,y)=>{if(JSON.stringify(x)!==JSON.stringify(y))throw Error("assertion_failure");};const ok=x=>{if(!x)throw Error("assertion_failure");};
 const tasks=Array.from({length:10},(_,i)=>({id:"job"+i,header:[180,70,120,240,90,160,40,130,80,60][i],body:[30,50,90,40,100,60,30,40,80,20][i],bytes:64*1024,critical:i===7}));
 const configs={serial:{parallel:1},eager:{parallel:10},bounded:{parallel:3},priority:{parallel:3,priority:true}};
 const runs=Object.fromEntries(Object.entries(configs).map(([k,v])=>[k,simulate(tasks,v)]));
 for(const r of Object.values(runs)){ok(r.complete);eq(r.requests_started,10);eq(r.bytes_completed,655360);eq(r.results,runs.serial.results);ok(r.peak_waiting_headers<=6);}
 ok(runs.priority.first_critical_complete_ms<runs.bounded.first_critical_complete_ms);ok(runs.priority.peak_active<=3);
 const throttle=simulate([{id:"a",header:10,body:0,bytes:1,status:429},{id:"b",header:10,body:20,bytes:1},{id:"c",header:1,body:1,bytes:1}],{parallel:2});eq(throttle.stop,"rate_limit");eq(throttle.requests_started,2);eq(throttle.not_started,["c"]);ok(!throttle.complete);
 const bounded=simulate([{id:"a",header:1,body:8,bytes:7},{id:"b",header:1,body:1,bytes:7}],{byteLimit:10});eq(bounded.stop,"bytes");eq(bounded.requests_started,1);eq(bounded.peak_reserved_bytes,7);
 const req=simulate(tasks,{requests:2});eq(req.requests_started,2);eq(req.stop,"requests");ok(!req.complete);
 const timeout=simulate(tasks,{deadline:50});eq(timeout.elapsed_ms,50);eq(timeout.stop,"deadline");ok(!timeout.complete);
 const outage=simulate([{id:"a",header:1,body:0,bytes:1,status:503}],{});ok(!outage.complete);eq(outage.results,[{id:"a",outcome:"http_503"}]);
 const empty=simulate([]);ok(empty.complete);eq(empty.requests_started,0);
 let rejected=false;try{simulate([tasks[0],tasks[0]])}catch{rejected=true;}ok(rejected);
 // Deterministic stress of differing latency profiles and budgets.
 let checks=0;for(let seed=1;seed<=200;seed++){
  const ts=Array.from({length:1+seed%10},(_,i)=>({id:"t"+i,header:1+(seed*13+i*19)%120,body:(seed*17+i*23)%100,bytes:1+(seed*11+i*7)%1024,critical:i===seed%10}));
  const serial=simulate(ts,{parallel:1}),candidate=simulate(ts,{parallel:3,priority:true});
  ok(candidate.complete&&serial.complete);eq(candidate.results,serial.results);eq(candidate.bytes_completed,serial.bytes_completed);eq(candidate.requests_started,serial.requests_started);ok(candidate.peak_active<=3&&candidate.peak_waiting_headers<=6);checks++;
 }
 const summary=Object.fromEntries(Object.entries(runs).map(([k,{elapsed_ms,first_critical_complete_ms,requests_started,bytes_completed,peak_active,peak_waiting_headers,peak_reserved_bytes}])=>[k,{elapsed_ms,first_critical_complete_ms,requests_started,bytes_completed,peak_active,peak_waiting_headers,peak_reserved_bytes}]));
 return {kind:"deterministic_virtual_time_simulation_not_runtime_benchmark",scenario:summary,stress_profiles_passed:checks,negative_controls:["429","bytes","requests","deadline","503","empty","duplicate_id"],limitations:"Known fixture byte envelopes; no actual network, CPU, Worker RSS, auth, redaction, streaming or live TTFR. In-flight work may finish after a 429; no new work admitted."};
}

console.log(JSON.stringify(experiment(),null,2));
