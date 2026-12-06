import assert from 'node:assert/strict';
import {createOAuthLogGate,matchesOAuthParent} from './streamguard-oauth-gate.ts';
const providers=['circleci','github-actions'],phases=['begin','success','error'],statuses=[200,401,429,503];
let cases=0;
for(const expected of providers){
 const events=providers.flatMap(p=>phases.map(phase=>[p,phase]));
 function check(seq){
  const gate=createOAuthLogGate(expected);for(const event of seq)gate.mark(...event);
  for(const status of statuses){
   const same=seq.every(([p])=>p===expected),trace=seq.map(([,phase])=>phase).join(',');
   const oracle=seq.length===0||same&&trace==='begin,error'?'pass':same&&trace==='begin,success'&&status===200?'verify':'deny';
   assert.equal(gate.decision(status),oracle,JSON.stringify({expected,seq,status}));cases++;
  }
  if(seq.length<4)for(const e of events)check([...seq,e]);
 }
 check([]);
}
let parentCases=0;
for(const provider of providers)for(const expiry of [null,100,200])for(const ep of [undefined,...providers])for(const ee of [undefined,null,100,200]){
 const oracle=ep===undefined&&ee===undefined||ep===provider&&ee===expiry;
 assert.equal(matchesOAuthParent(ep,ee,provider,expiry),oracle);parentCases++;
}
console.log(JSON.stringify({kind:'streamguard-oauth-gate-model',trace_status_cases:cases,parent_binding_cases:parentCases,passed:true,hosted_verified:false}));
