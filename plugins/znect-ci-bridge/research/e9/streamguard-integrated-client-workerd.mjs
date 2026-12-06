// Permanent integrated Worker regression: actual pinned MCP client, no product mutation.
// Test fetch is restricted to the exact fixture origin and MCP path.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [bundle,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(bundle&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),original=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(original),'928b96d84a192f061684f38bf1a1683be1cec383');
const proofPath=join(root,'streamguard-client-sdk-v3-ci-20261206.json');
assert.equal(blob(readFileSync(proofPath)),'7c8d84d40e1b2bf715653eab8191db8e5375a62d');
const proof=JSON.parse(readFileSync(proofPath,'utf8'));assert.equal(proof.run_conclusion,'success');
const expected=proof.observations.find(x=>x.kind==='streamguard-client-sdk-v3-workerd');assert.equal(expected.rows.filter(x=>x.arm==='normal').length,24);
const version=JSON.parse(readFileSync(join(root,'../../node_modules/@modelcontextprotocol/client/package.json'),'utf8')).version;assert.equal(version,'2.4.0');
let s=original.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("import miniflare from 'miniflare';","import miniflare from 'miniflare';\nimport {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';");
replace("const [baseArg,candidateArg,receipt]=process.argv.slice(2);","const [baseArg,receipt,proofFile]=process.argv.slice(2);");
replace("assert(baseArg&&candidateArg&&receipt);","assert(baseArg&&receipt&&proofFile);");
replace("const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));assert.notEqual(...bundleHashes);","const bundleHashes=[baseArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));");
const pos=s.indexOf('const rows=[];');assert(pos>0&&s.split('const rows=[];').length===2);
s=s.slice(0,pos)+String.raw`
const rows=[];
const baseReceipt={kind:'streamguard-integrated-client-workerd',source:process.env.GITHUB_SHA??null,sdk:'@modelcontextprotocol/client@2.4.0',bundle_sha256:bundleHashes,rows,external_network:false,hosted_verified:false,limitations:'Real pinned client/Streamable HTTP transport and local Worker SDK/OAuth/SQLite; test fetch dispatches only fixture path and bridges response bytes without changing JSON. Synthetic OAuth grant issued by local PKCE fixture, not SDK-driven consent or external host. Bounded response materialization in test adapter, no socket/SSE timing, hosted CPU/RAM or external ChatGPT/Work acceptance.'};
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Keep the immutable pre-catalog proof for every existing tool.
// Permit exactly the four optional catalog v2 fields and one documented sentence.
function catalogSchemaProjection(tools){
 const sorted=tools.slice().sort((x,y)=>x.name.localeCompare(y.name)),current=digest(sorted);
 const legacy=JSON.parse(JSON.stringify(sorted)),tool=legacy.find(x=>x.name==='list_job_artifacts');
 if(!tool)return {schema_sha256:current,legacy_schema_sha256:current,catalog_v2_schema_verified:false};
 const schema=tool.inputSchema,p=schema?.properties;
 assert(p&&typeof p==='object');const keys=['catalog_version','catalog_offset','catalog_limit','catalog_snapshot'];
 for(const key of keys){assert(Object.hasOwn(p,key));assert(!(schema.required??[]).includes(key));}
 assert(p.catalog_version.const===2||JSON.stringify(p.catalog_version.enum)==='[2]');
 assert.equal(p.catalog_offset.type,'integer');assert.equal(p.catalog_offset.minimum,0);assert.equal(p.catalog_offset.maximum,1000);
 assert.equal(p.catalog_limit.type,'integer');assert.equal(p.catalog_limit.minimum,1);assert.equal(p.catalog_limit.maximum,40);
 assert.equal(p.catalog_snapshot.type,'string');assert.equal(p.catalog_snapshot.pattern,'^[a-f0-9]{64}$');
 for(const key of keys){assert(!Object.hasOwn(p[key],'default'));delete p[key];}
 const addition=' Opt-in catalog_version=2 returns bounded pages; pass catalog_snapshot and next_offset for continuation, with explicit project and connection.';
 assert.equal(tool.description.split(addition).length,2);tool.description=tool.description.replace(addition,'');
 return {schema_sha256:current,legacy_schema_sha256:digest(legacy),catalog_v2_schema_verified:true};
}
const cases=['invalid-schema','missing-job','invalid-view','valid-log','catalog-recovery'];
async function makeClient(a,s,g){
 const wire=[];
 const bridge=async(input,init)=>{
  const req=new Request(input,{...init,duplex:'half'});
  assert.equal(req.url,resource,'client attempted nonfixture URL');
  assert.equal(req.headers.get('authorization'),'Bearer '+g.token,'client bearer absent');
  assert(['POST','GET','DELETE'].includes(req.method));
  let sent,requestBytes;
  if(req.body){
   requestBytes=new Uint8Array(await req.arrayBuffer());assert(requestBytes.byteLength<=65536);
   sent=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(requestBytes));
  }
  const r=await a.call('/mcp/oauth',{method:req.method,headers:Object.fromEntries(req.headers),...(requestBytes?{body:requestBytes}:{}),signal:req.signal});
  // Copy response bytes without changing payload/headers; capped for this test only.
  const chunks=[];let total=0;const reader=r.body?.getReader();
  if(reader)try{for(;;){const x=await bounded(reader.read(),'fixture client response read',5000);if(x.done)break;total+=x.value.byteLength;assert(total<=256*1024,'fixture response exceeds test cap');chunks.push(Buffer.from(x.value));}}finally{try{void reader.cancel().catch(()=>{});}catch{}reader.releaseLock();}
  const body=Buffer.concat(chunks,total),raw=body.toString('utf8');
  for(const secret of [cc,gh,s.key,g.token,'fixture-signature'])assert(!raw.includes(secret),'private value at client boundary');
  let env;try{const line=raw.split(/\r?\n/).find(x=>x.startsWith('data:'));env=JSON.parse(line?line.slice(5).trim():raw);}catch{}
  const typ=env?.result?.resultType,wireResultType=typ==='complete'||typ==='input_required'?typ:typ===undefined?'absent':'other';
  const fixedWire=Boolean(env?.jsonrpc==='2.0'&&env.id===sent?.id&&Object.keys(env).length===3&&env.result?.resultType==='complete'&&Object.keys(env.result).length===3&&env.result.isError===true&&JSON.stringify(env.result.content)==='[{"type":"text","text":"Tool execution was rejected."}]');
  wire.push({wire_result_type:wireResultType,fixed_wire:fixedWire,method:sent?.method??req.method,name:sent?.params?.name??null,status:r.status,bytes:total,marker:raw.includes(marker),protocol:req.headers.get('mcp-protocol-version'),content_type:r.headers.get('content-type')});
  return new Response([204,205,304].includes(r.status)?null:body,{status:r.status,headers:r.headers});
 };
 const cli=new Client({name:'znect-fixture-client',version:'1.0.0'},{versionNegotiation:{mode:{pin:'2026-07-28'}}});
 const transport=new StreamableHTTPClientTransport(new URL(resource),{requestInit:{headers:{authorization:'Bearer '+g.token}},fetch:bridge});
 return {cli,transport,wire};
}
function callRecord(wire,from,name){const x=wire.slice(from).filter(r=>r.method==='tools/call'&&r.name===name);assert.equal(x.length,1,'expected one actual tool call');return x[0];}
function safeResult(v,s,g){
 const raw=JSON.stringify(v);
 for(const secret of [cc,gh,s.key,g.token,'fixture-signature'])assert(!raw.includes(secret),'private client result');
 return raw;
}
async function actual(a,arm,kind){
 const s=await session(a,kind),g=await grant(a,s),{cli,transport,wire}=await makeClient(a,s,g);
 try{
  reset(a,g);
  await bounded(cli.connect(transport),'client connect',8000);
  assert.equal(cli.getProtocolEra(),'modern');
  const list=await bounded(cli.listTools(),'client tools/list',8000);assert(Array.isArray(list.tools));
  const names=list.tools.map(x=>x.name).sort();assert(names.includes(s.name)&&names.includes('list_projects'));
  assert.equal(a.calls.length,0);assert.deepEqual(a.unexpected,[]);
  const projected=catalogSchemaProjection(list.tools);if(kind.startsWith('circleci'))assert(projected.catalog_v2_schema_verified);
  rows.push({kind,arm,scenario:'connect-list',era:cli.getProtocolEra(),tools:names.length,...projected,provider_calls:0});
  for(const scenario of cases){
   reset(a,g);const before=wire.length,name=scenario==='catalog-recovery'?'list_projects':s.name;
   const args=scenario==='catalog-recovery'?{}:scenario==='invalid-schema'?{...s.args,job_id:1}:scenario==='missing-job'?Object.fromEntries(Object.entries(s.args).filter(([k])=>k!=='job_id')):scenario==='invalid-view'?{...s.args,view:'fixture-invalid-view'}:s.args;
   let result,failed=false,clientError=null;
   try{result=await bounded(cli.callTool({name,arguments:args}),'client tool call',8000);}catch(e){failed=true;const m=String(e?.message??'');clientError=/resultType/i.test(m)?'result_discriminator':/503/.test(m)?'http_unavailable':/timed out/i.test(m)?'timeout':'other';}
   const observed=callRecord(wire,before,name);
   assert.deepEqual(a.unexpected,[]);
   const row={kind,arm,scenario,status:observed.status,client_rejected:failed,client_error:clientError,wire_result_type:observed.wire_result_type,fixed_wire:observed.fixed_wire,is_error:result?.isError===true,wire_bytes:observed.bytes,wire_marker:observed.marker,provider_calls:a.calls.length};
   rows.push(row);
   if(scenario.startsWith('invalid')||scenario==='missing-job'){
    assert.equal(observed.status,200);assert.equal(observed.wire_result_type,'complete');assert(!failed,'SDK rejected valid tool-error envelope');assert(result?.isError===true);assert.equal(a.calls.length,0);assert(!observed.marker);
    const raw=safeResult(result,s,g);assert(!raw.includes(marker));
    row.fixed_error=result.content?.length===1&&result.content[0]?.type==='text'&&result.content[0].text==='Tool execution was rejected.';
    assert.equal(arm,'integrated');assert(row.fixed_error);assert(row.fixed_wire);assert.equal(result.structuredContent,undefined);
   }else if(scenario==='valid-log'){
    assert.equal(a.calls.length,kind.startsWith('github')?5:3);
    {assert.equal(observed.status,200);assert(!failed);assert(result?.isError!==true);assert(observed.marker);safeResult(result,s,g);const value=JSON.parse(result.content[0].text);assert((kind.startsWith('github')?value.result.output:value.output).includes(marker));row.payload_sha256=digest(value);}
   }else{
    assert.equal(observed.status,200);assert(!failed);assert(result?.isError!==true);assert.equal(a.calls.length,0);assert(!observed.marker);safeResult(result,s,g);row.payload_sha256=digest(JSON.parse(result.content[0].text));
   }
  }
 }finally{await cli.close();}
}
try{
 const a=await launch(baseArg);
 for(const kind of ['circleci-temporary','circleci-saved','github-temporary','github-saved'])await actual(a,'integrated',kind);
 assert.equal(rows.length,24);
 const expected=JSON.parse(readFileSync(proofFile,'utf8')).observations.find(x=>x.kind==='streamguard-client-sdk-v3-workerd').rows.filter(x=>x.arm==='normal');
 assert.equal(expected.length,24);
 for(const r of rows){
  const b=expected.find(x=>x.kind===r.kind&&x.scenario===r.scenario);assert(b);
  assert.equal(r.provider_calls,b.provider_calls);
  if(r.scenario==='connect-list'){assert.equal(r.legacy_schema_sha256,b.schema_sha256,'unexpected existing MCP schema change');assert.equal(r.tools,b.tools);if(!r.catalog_v2_schema_verified)assert.equal(r.schema_sha256,b.schema_sha256);}
  else{assert.equal(r.status,b.status);assert.equal(r.client_rejected,b.client_rejected);assert.equal(r.wire_marker,b.wire_marker);if(b.payload_sha256)assert.equal(r.payload_sha256,b.payload_sha256);if(b.fixed_error){assert(r.fixed_error);assert(r.fixed_wire);}}
 }
 const result={...baseReceipt,passed:true};writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
}catch(error){
 const result={...baseReceipt,passed:false,failed_after_rows:rows.length,error_class:error?.name==='AssertionError'?'assertion':'execution'};writeFileSync(receipt,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));throw Error('client compatibility trial failed: '+result.error_class+' after '+rows.length+' rows');
}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}
`;
const generated=join(root,'streamguard-integrated-client-generated.mjs');
try{writeFileSync(generated,s,{flag:'wx'});const out=execFileSync(process.execPath,[generated,bundle,receipt,proofPath],{encoding:'utf8',timeout:180000,maxBuffer:2*1024*1024});process.stdout.write(out);}
finally{rmSync(generated,{force:true});}
