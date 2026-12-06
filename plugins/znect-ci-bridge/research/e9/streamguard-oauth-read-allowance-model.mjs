import assert from 'node:assert/strict';
import {createFinalReadAllowance} from './streamguard-oauth-read-allowance.ts';
let checked=0;
function test(seq,max){
 const controller=new AbortController(),g=createFinalReadAllowance(max,controller.signal);let used=0,invalid=false,closed=false,aborted=false;
 for(const op of seq){
  if(op==="abort"){controller.abort();aborted=true;}
  else if(op==="close"){g.close();closed=true;}
  else if(op==="finish"){const expected=!closed&&!invalid&&!aborted&&used===max;if(g.finish()!==expected)throw Error("finish parity");closed=true;}
  else{let threw=false;try{op==="take"?g.take():g.forbid();}catch{threw=true;}const expected=op==="forbid"||closed||invalid||aborted||used>=max;if(threw!==expected)throw Error("take parity");if(expected)invalid=true;else used++;}
  if(g.used()!==used||used>max)throw Error("count parity");
 }
 checked++;
}
for(const max of [1,3,5]){
 function walk(seq){test(seq,max);if(seq.length<7)for(const e of ["take","forbid","finish","close","abort"])walk([...seq,e]);}walk([]);
}
for(const n of [0,2,4,6,NaN,Infinity,-1])assert.throws(()=>createFinalReadAllowance(n,new AbortController().signal));
console.log(JSON.stringify({kind:'streamguard-oauth-read-allowance-model',trace_cases:checked,invalid_limits:7,passed:true,hosted_verified:false}));
