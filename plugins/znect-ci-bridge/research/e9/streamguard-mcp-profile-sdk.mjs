// Real pinned SDK request handler and actual shared read API, synthetic provider only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createMcpHandler} from '@modelcontextprotocol/server';
const [baseArg,candidateArg,receipt]=process.argv.slice(2);
assert(baseArg&&candidateArg&&receipt);
const load=async path=>(await import(pathToFileURL(join(resolve(path),'editions/mcp/src/server.ts')).href)).buildServer;
const baseline=await load(baseArg),candidate=await load(candidateArg);
const cc='fixture-circle-token',gh='github_pat_fixture_read_only',mcp='fixture-mcp-key';
const pid='123e4567-e89b-42d3-a456-426614174000',jid='123e4567-e89b-42d3-a456-426614174003',wid='123e4567-e89b-42d3-a456-426614174002';
const ccEnv={CIRCLECI_TOKEN:cc,MCP_ACCESS_TOKEN:mcp,ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:'forge',name:'Forge',repositories:[{fullName:'Example/Forge'}],connections:[{id:'circle',provider:'circleci',projectSlug:'gh/Example/Forge'}]}]})};
const ghEnv={CIRCLECI_TOKEN:'',MCP_ACCESS_TOKEN:mcp,ZNECT_GITHUB_ACTIONS_ENABLED:'true',ZNECT_GITHUB_ACTIONS_CREDENTIALS:JSON.stringify({version:1,connections:[{projectId:'forge',connectionId:'github-ci',token:gh}]}),ZNECT_PROJECT_REGISTRY:JSON.stringify({version:1,projects:[{id:'forge',name:'Forge',repositories:[{fullName:'Example/Forge'}],connections:[{id:'github-ci',provider:'github-actions',repository:'Example/Forge',repositoryId:123}]}]})};
const run={id:100,run_attempt:2,workflow_id:5,repository:{id:123,full_name:'example/forge'},status:'completed',conclusion:'failure',head_sha:'a'.repeat(40),head_branch:'main'};
const job={id:200,run_id:100,run_attempt:2,status:'completed',conclusion:'success',steps:[{number:1,name:'Test',status:'completed',conclusion:'success'}]};
const handlers={};
for(const [provider,env] of [['circleci',ccEnv],['github',ghEnv]])handlers[provider]=[baseline,candidate].map(build=>createMcpHandler(()=>build(env)));
let mode='normal',raw='',calls=[],unexpected=[];
const original=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 try{
 const u=new URL(String(input)),p=u.pathname,h=new Headers(init?.headers);assert.equal(init?.method,'GET');calls.push(u.origin+p);
 const output=()=>mode==='rate'?new Response('private provider error',{status:429,headers:{'retry-after':'17'}}):new Response(raw,{headers:{'content-type':'text/plain'}});
 if(u.origin==='https://circleci.com'){
   assert.equal(h.get('authorization'),'Bearer '+cc);
   if(p==='/api/v3/projects')return Response.json({data:[{id:pid,attributes:{slug:'gh/Example/Forge'}}]});
   if(p==='/api/v3/jobs/'+jid)return Response.json({data:{id:jid,references:{project:{id:pid},workflow:{id:wid}},attributes:{name:'build',outcome:'failed'}}});
   if(p==='/api/v3/jobs/'+jid+'/stdout')return output();
 }
 if(u.origin==='https://api.github.com'){
   assert.equal(h.get('authorization'),'Bearer '+gh);
   const suffix=p.toLowerCase().replace('/repos/example/forge','');
   if(suffix==='')return Response.json({id:123,full_name:'Example/Forge'});
   if(suffix==='/actions/runs/100/attempts/2')return Response.json(run);
   if(suffix==='/actions/jobs/200')return Response.json(job);
   if(suffix==='/actions/jobs/200/logs')return mode==='rate'?output():new Response(null,{status:302,headers:{location:'https://productionresultssa1.blob.core.windows.net/logs/job.txt?sig=fixture-signature'}});
 }
 if(u.origin==='https://productionresultssa1.blob.core.windows.net'){assert.equal(p,'/logs/job.txt');assert.equal(h.get('authorization'),null);assert.equal(h.get('cookie'),null);return output();}
 throw Error('unexpected fixture route');
 }catch(e){unexpected.push(e.name);return Response.json({error:'fixture rejected'},{status:500});}
};
const hash=s=>createHash('sha256').update(s).digest('hex');
const bytes=s=>Buffer.byteLength(s,'utf8');
async function rpc(handler,method,params={}){
 calls=[];unexpected=[];
 const req=new Request('http://127.0.0.1:8788/mcp',{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream','MCP-Protocol-Version':'2026-07-28','Mcp-Method':method,...(typeof params.name==='string'?{'Mcp-Name':params.name}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:{...params,_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}}})});
 const response=await handler.fetch(req);assert.equal(response.status,200);const wire=await response.text();assert.deepEqual(unexpected,[]);
 for(const secret of [cc,gh,mcp,'fixture-signature','private provider error'])assert(!wire.includes(secret));
 const payload=JSON.parse(wire.split(/\r?\n/).find(x=>x.startsWith('data:'))?.slice(5).trim()??wire);
 return {payload,wire,wire_bytes:bytes(wire),wire_hash:hash(wire),content_type:response.headers.get('content-type'),provider_calls:calls.length};
}
function normalized(r){assert(!r.payload.error);const result=r.payload.result;assert.equal(result.isError??false,false);const text=JSON.parse(result.content[0].text);if(result.structuredContent)assert.deepEqual(result.structuredContent,text);return text;}
const rows=[],negatives=[],schemas=[];
try{
 for(const provider of ['circleci','github']){
   const [a,b]=handlers[provider],name=provider==='circleci'?'get_job_logs':'github_actions_get_job_logs',args={project_id:'forge',connection_id:provider==='circleci'?'circle':'github-ci',job_id:provider==='circleci'?jid:'gha-job:100:2:200',view:'range',max_chars:30000,...(provider==='circleci'?{step_num:1,log_version:2}:{})};
   const listedA=(await rpc(a,'tools/list')).payload.result.tools,listedB=(await rpc(b,'tools/list')).payload.result.tools;
   assert.deepEqual(listedA.map(x=>x.name).sort(),listedB.map(x=>x.name).sort());
   const target=listedB.find(x=>x.name===name),old=listedA.find(x=>x.name===name);assert(target.inputSchema.properties.response_profile);assert(!old.inputSchema.properties.response_profile);
   assert(!(target.inputSchema.required??[]).includes('response_profile'));
   for(const tool of listedA.filter(x=>x.name!==name))assert.deepEqual(listedB.find(x=>x.name===tool.name),tool);
   schemas.push({provider,tools:listedA.length,only_target_schema_changed:true,profile_optional:true});
   const call=(h,extra={})=>rpc(h,'tools/call',{name,arguments:{...args,...extra}});
   for(const [profile,pattern] of [['ascii','a'],['cjk','漢'],['emoji','😀'],['escaped','"\\'],['newlines','a\n']]){
     mode='normal';const secret=provider==='circleci'?cc:gh;
     raw='fixture-start '+secret+'\n'+pattern.repeat(Math.floor(32000/pattern.length))+'\nfixture-end\n';
     const old=await call(a),same=await call(b),compact=await call(b,{response_profile:'text-v1'});
     const x=normalized(old),y=normalized(same),z=normalized(compact);
     assert.deepEqual(y,x);assert.deepEqual(z,x);assert.deepEqual(same.payload,old.payload);assert(old.payload.result.structuredContent&&same.payload.result.structuredContent);assert(!Object.hasOwn(compact.payload.result,'structuredContent'));
     assert.equal(old.provider_calls,provider==='circleci'?3:5);assert.equal(same.provider_calls,old.provider_calls);assert.equal(compact.provider_calls,old.provider_calls);
     assert(compact.wire_bytes<old.wire_bytes);assert.equal(compact.content_type,old.content_type);
     const output=provider==='circleci'?x.output:x.result.output;assert(output.startsWith('fixture-start [REDACTED]'));assert(output.length<=30000);
     rows.push({provider,profile,view:'range',source_units:raw.length,output_units:output.length,normalized_sha256:hash(JSON.stringify(x)),baseline_wire_bytes:old.wire_bytes,candidate_default_wire_bytes:same.wire_bytes,text_profile_wire_bytes:compact.wire_bytes,content_type:old.content_type,default_wire_exact:same.wire===old.wire,provider_calls:old.provider_calls});
   }
   raw='first\nerror: test failed\nlast\n';mode='normal';
   for(const view of ['scan','tail']){
     const old=await call(a,{view}),same=await call(b,{view}),compact=await call(b,{view,response_profile:'text-v1'});const x=normalized(old);assert.deepEqual(normalized(same),x);assert.deepEqual(normalized(compact),x);assert.deepEqual(old.payload,same.payload);assert(!Object.hasOwn(compact.payload.result,'structuredContent'));assert.equal(compact.provider_calls,old.provider_calls);rows.push({provider,profile:'diagnostic',view,baseline_wire_bytes:old.wire_bytes,candidate_default_wire_bytes:same.wire_bytes,text_profile_wire_bytes:compact.wire_bytes,content_type:old.content_type,default_wire_exact:same.wire===old.wire,provider_calls:old.provider_calls});
   }
   for(const [scenario,extra] of [['foreign_scope',{project_id:'foreign'}],['invalid_snapshot',{snapshot:'bad'}],['invalid_profile',{response_profile:'unknown'}],['wide_limit',{max_chars:64000}]]){
     const result=await call(b,{response_profile:'text-v1',...extra});assert(result.payload.error||result.payload.result.isError);assert.equal(result.provider_calls,0);negatives.push({provider,scenario,provider_calls:0});
   }
   if(provider==='circleci'){
     const result=await call(b,{response_profile:'text-v1',log_version:undefined,view:undefined});assert(result.payload.result.isError);assert.equal(result.provider_calls,0);negatives.push({provider,scenario:'legacy_profile_refused',provider_calls:0});
   }
   mode='rate';const err=await call(a),errDefault=await call(b),errProfile=await call(b,{response_profile:'text-v1'});assert(err.payload.result.isError);assert.deepEqual(errDefault.payload,err.payload);assert.deepEqual(errProfile.payload,err.payload);assert.equal(err.provider_calls,errProfile.provider_calls);negatives.push({provider,scenario:'429_error_parity',provider_calls:err.provider_calls});
 }
 const result={kind:'streamguard-mcp-profile-sdk',source:process.env.GITHUB_SHA??null,sdk:'@modelcontextprotocol/server@2.4.0',schemas,rows,negatives,external_network:false,limitations:'Actual createMcpHandler.fetch and SDK response bytes; no socket, stdio, external AI client or hosted acceptance. Explicit temporary profile text-v1 only; no widening of existing v2 caps. Defaults and errors preserved, no production adoption. Byte savings are not latency/CPU/memory measurements.'};
 writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}finally{globalThis.fetch=original;}
