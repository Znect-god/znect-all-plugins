import assert from 'node:assert/strict';
import {classifyOAuthIntent,wireDecision} from './streamguard-oauth-wire-intent.ts';
const rpc=(name,args)=>JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}});
const cases=[
 [rpc('get_job_logs',{log_version:2}),'guarded'],
 [rpc('get_job_logs',{log_version:'2'}),'uncertain'],
 [rpc('get_job_logs',{log_version:1}),'uncertain'],
 [rpc('get_job_logs',{log_version:null}),'uncertain'],
 [rpc('get_job_logs',{}),'other'],
 [rpc('get_job_logs',null),'uncertain'],
 [rpc('github_actions_get_job_logs',{}),'guarded'],
 [rpc('github_actions_get_job_logs',undefined),'guarded'],
 [rpc('list_projects',{}),'other'],
 [JSON.stringify({jsonrpc:'2.0',method:'tools/list',id:1}),'other'],
 [JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'}),'other'],
 ['{"jsonrpc":"2.0","method":"tools/call","params":{"name":"get_job_lo\\u0067s","arguments":{"log_version":2}}}','guarded'],
 ['{"jsonrpc":"2.0","method":"tools/call","params":{"name":"list_projects","name":"get_job_logs","arguments":{"log_version":2}}}','guarded'],
 ['{"jsonrpc":"2.0","method":"tools/call","params":{"name":"get_job_logs","name":"list_projects","arguments":{"log_version":2}}}','other'],
 ['{"jsonrpc":"2.0","method":"tools/call","params":{"name":"get_job_logs","arguments":{"log_version":1,"log_version":2}}}','guarded'],
 ['{"jsonrpc":"2.0","method":"tools/call","params":{"name":"get_job_logs","arguments":{"log_version":2,"log_version":1}}}','uncertain'],
 ['{"jsonrpc":"2.0","method":"tools/call","params":{"__proto__":{"name":"get_job_logs"}}}','uncertain'],
 ['{"jsonrpc":"2.0","method":"tools/call","params":null}','uncertain'],
 ['{"jsonrpc":"2.0","method":"tools/call","params":{"name":1}}','uncertain'],
 ['{"method":"tools/call","params":{"name":"get_job_logs"}}','uncertain'],
 ['[]','uncertain'],['[{}]','uncertain'],['null','uncertain'],['','uncertain'],['{','uncertain']
];
for(const [raw,expected] of cases)assert.equal(classifyOAuthIntent(raw),expected);
let count=0;
for(const i of ['guarded','other','uncertain'])for(const d of ['pass','verify','deny'])for(const status of [200,202,400,401,429,503])for(const failed of [false,true]){
 const expected=d==='verify'?i==='guarded'&&status===200&&!failed:d==='deny'?false:status!==200||i==='other'||i==='guarded'&&failed;
 assert.equal(wireDecision(i,d,status,failed),expected);count++;
}
console.log(JSON.stringify({kind:'streamguard-oauth-wire-intent-model',classification_cases:cases.length,decision_cases:count,passed:true,hosted_verified:false}));
