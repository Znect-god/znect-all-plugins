import assert from 'node:assert/strict';
import {requestId,projectUnobservedError} from '../src/streamguard-oauth-error-projection.ts';
import {createOAuthLogGate,matchesOAuthParent} from '../src/streamguard-oauth-gate.ts';
import {createFinalReadAllowance} from '../src/streamguard-oauth-read-allowance.ts';
import {classifyOAuthIntent,wireDecision} from '../src/streamguard-oauth-wire-intent.ts';
const req=id=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call'});
const err=(id=1,extra={})=>({jsonrpc:'2.0',id,error:{code:-32602,message:'fixture-private-value'},...extra});
const tool=(id=1,extra={})=>({jsonrpc:'2.0',id,result:{content:[{type:'text',text:'fixture-private-value'}],isError:true,...extra}});
const cases=[
 [1,tool(1,{resultType:'complete'}),'tool_error'],
 [1,tool(1,{resultType:'complete',_meta:{fixture:'fixture-private-value'}}),'tool_error'],
 ['id-1',tool('id-1',{resultType:'complete',_meta:{'io.modelcontextprotocol/serverInfo':{name:'fixture-private-value',version:'1'}}}),'tool_error'],
 [1,tool(1,{resultType:'input_required',_meta:{}}),undefined],
 [1,tool(1,{resultType:'task',_meta:{}}),undefined],
 [1,tool(1,{resultType:'fixture-private-value',_meta:{}}),undefined],
 [1,tool(1,{resultType:null,_meta:{}}),undefined],
 [1,tool(1,{resultType:'complete',_meta:null}),undefined],
 [1,tool(1,{resultType:'complete',_meta:[]}),undefined],
 [1,tool(1,{resultType:'complete',_meta:{},structuredContent:{secret:1}}),undefined],
 [1,tool(1,{resultType:'complete',_meta:{},extension:1}),undefined],
 [1,tool(1,{resultType:'complete',isError:false}),undefined],
 [1,tool(1,{resultType:'complete',content:[{type:'text',text:'x',_meta:{}}]}),undefined],
 [1,tool(1,{resultType:'complete',content:[{type:'text',text:'x'},{type:'text',text:'y'}]}),undefined],
 [1,'{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"x"}],"isError":true,"resultType":"complete","__proto__":{}}}',undefined],
 [1,err(),'invalid_params'],['x-2',err('x-2'),'invalid_params'],[0,err(0),'invalid_params'],
 [1,tool(),'tool_error'],
 [1,tool(1,{_meta:{fixture:'fixture-private-value'},extension:{value:'fixture-private-value'}}),undefined],
 [1,tool(1,{_meta:{},extension:'fixture-private-value'}),undefined],
 [1,tool(1,{_meta:{},extension:null}),undefined],
 [1,tool(1,{_meta:{},extension:[],isError:false}),undefined],
 [1,tool(1,{_meta:{},extension:1,structuredContent:{secret:1}}),undefined],
 [1,tool(1,{_meta:{},structuredContent:{secret:1}}),undefined],
 [1,tool(1,{_meta:{},data:{secret:1}}),undefined],
 [1,tool(1,{_meta:{},constructor:1}),undefined],
 [1,tool(1,{_meta:{},error:1}),undefined],
 [1,tool(1,{_meta:{},result:1}),undefined],
 [1,tool(1,{_meta:{},prototype:1}),undefined],
 [1,tool(1,{_meta:null,extension:1}),undefined],
 [1,tool(1,{_meta:[],extension:1}),undefined],
 [1,tool(1,{_meta:{}}),undefined],
 [1,tool(1,{extension:1}),undefined],
 [1,tool(1,{_meta:{},extension:1,second:2}),undefined],
 [1,tool(1,{_meta:{},extension:1,content:[{type:'text',text:'x',annotations:{}}]}),undefined],
 [1,tool(1,{_meta:{},extension:1,content:[{type:'image',text:'x'}]}),undefined],
 [1,'{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"fixture-private-value"}],"isError":true,"_meta":{},"__proto__":{}}}',undefined],
 [1,tool(1,{_meta:{},extension:1,content:[{type:'text',text:'x'},{type:'text',text:'y'}]}),undefined],
['x-2',tool('x-2'),'tool_error'],
 [1,err('1'),undefined],[1,err(2),undefined],[undefined,err(),undefined],[null,err(null),undefined],
 ['a\n',err('a\n'),undefined],['x'.repeat(129),err('x'.repeat(129)),undefined],
 [1,{...err(),error:{code:-32603,message:'x'}},undefined],[1,{...err(),error:{code:-32602,message:'x',data:'secret'}},undefined],
 [1,err(1,{result:{content:[]}}),undefined],[1,err(1,{extra:1}),undefined],
 [1,tool(1,{isError:false}),undefined],[1,tool(1,{structuredContent:{secret:'x'}}),undefined],
 [1,tool(1,{content:[{type:'text',text:'x',extra:'secret'}]}),undefined],
 [1,tool(1,{content:[{type:'text',text:'x'},{type:'text',text:'y'}]}),undefined],
 [1,tool(1,{content:[{type:'resource',text:'x'}]}),undefined],
 [1,{jsonrpc:'2.0',id:1,result:{content:[{type:'text',text:'log data'}]}},undefined],
 [1,[err()],undefined],[1,null,undefined],[1,'{',undefined],
 [1,{jsonrpc:'1.0',id:1,error:{code:-32602,message:'x'}},undefined]
];
for(const [id,value,expected] of cases){
 const result=projectUnobservedError(id,typeof value==='string'?value:JSON.stringify(value));
 assert.equal(result?.kind,expected);
 if(result){assert(!result.body.includes('fixture-private-value'));const out=JSON.parse(result.body);assert.equal(out.id,id);if(result.kind==='tool_error'){const modern=typeof value==='object'&&value?.result?.resultType==='complete';assert.deepEqual(out.result,{content:[{type:'text',text:'Tool execution was rejected.'}],isError:true,...(modern?{resultType:'complete'}:{})});}}
}
const ids=[[req(1),1],[req('id-1'),'id-1'],[req(null),undefined],[req('x\n'),undefined],[req(1.5),undefined],[req('x'.repeat(129)),undefined],['{}',undefined],['[{}]',undefined],['{',undefined],[JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'}),undefined]];
for(const [raw,expected] of ids)assert.equal(requestId(raw),expected);
console.log(JSON.stringify({kind:'streamguard-oauth-error-projection-v3-model',projection_cases:cases.length,id_cases:ids.length,passed:true,hosted_verified:false}));

let helperCases=0;
function check(name,fn){fn();helperCases++;}
check('normal provenance',()=>{const g=createOAuthLogGate('circleci');assert.equal(g.decision(200),'pass');g.mark('circleci','begin');assert.equal(g.decision(200),'deny');g.mark('circleci','success');assert.equal(g.decision(200),'verify');assert.equal(g.decision(503),'deny');});
check('foreign/duplicate/missing provenance',()=>{for(const marks of [[['github-actions','begin']],[['circleci','success']],[['circleci','begin'],['circleci','begin']],[['circleci','begin'],['circleci','success'],['circleci','success']]]){const g=createOAuthLogGate('circleci');for(const [p,phase] of marks)g.mark(p,phase);assert.equal(g.decision(200),'deny');}});
check('observed failure',()=>{const g=createOAuthLogGate('github-actions');g.mark('github-actions','begin');g.mark('github-actions','error');assert(g.observedFailure());assert.equal(g.decision(200),'pass');});
check('exact parent',()=>{assert(matchesOAuthParent('circleci',null,'circleci',null));assert(matchesOAuthParent(undefined,undefined,'circleci',null));assert(!matchesOAuthParent('circleci',1,'circleci',2));assert(!matchesOAuthParent('circleci',undefined,'circleci',null));assert(!matchesOAuthParent('circleci',null,'github-actions',null));});
for(const n of [1,3,5])check('exact allowance '+n,()=>{const a=createFinalReadAllowance(n,new AbortController().signal);for(let i=0;i<n;i++)a.take();assert.equal(a.used(),n);assert(a.finish());assert(!a.finish());assert.throws(()=>a.take());});
check('allowance incomplete or invalid',()=>{const s=new AbortController().signal;assert.throws(()=>createFinalReadAllowance(2,s));const a=createFinalReadAllowance(3,s);a.take();assert(!a.finish());const b=createFinalReadAllowance(1,s);b.take();assert.throws(()=>b.take());assert(!b.finish());const c=createFinalReadAllowance(1,s);assert.throws(()=>c.forbid());assert(!c.finish());});
check('allowance abort',()=>{const c=new AbortController(),a=createFinalReadAllowance(1,c.signal);c.abort();assert.throws(()=>a.take());assert(!a.finish());});
const intent=(name,args)=>classifyOAuthIntent(JSON.stringify({jsonrpc:'2.0',method:'tools/call',params:{name,arguments:args}}));
check('wire classification',()=>{assert.equal(intent('get_job_logs',{log_version:2}),'guarded');assert.equal(intent('get_job_logs',{log_version:1}),'uncertain');assert.equal(intent('get_job_logs',{}),'other');assert.equal(intent('github_actions_get_job_logs',{}),'guarded');assert.equal(intent('list_projects',{}),'other');assert.equal(classifyOAuthIntent('{'),'uncertain');});
check('wire decision',()=>{assert(!wireDecision('guarded','pass',200,false));assert(wireDecision('guarded','pass',200,true));assert(wireDecision('guarded','verify',200,false));assert(!wireDecision('guarded','verify',200,true));assert(!wireDecision('other','verify',200,false));assert(!wireDecision('uncertain','pass',200,false));assert(wireDecision('other','pass',200,false));assert(!wireDecision('other','deny',503,false));});
console.log(JSON.stringify({kind:'streamguard-integrated-helper-model',helper_cases:helperCases,passed:true}));
