// Actual SDK error-only projection trial; baseline and both observation modes.
// Synthetic providers only; no external network, no deployment.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [base,normal,fault,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(base&&normal&&fault&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),original=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(original),'928b96d84a192f061684f38bf1a1683be1cec383');
let s=original.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("const [baseArg,candidateArg,receipt]=process.argv.slice(2);","const [baseArg,candidateArg,faultArg,receipt]=process.argv.slice(2);");
replace("assert(baseArg&&candidateArg&&receipt);","assert(baseArg&&candidateArg&&faultArg&&receipt);");
replace("const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));assert.notEqual(...bundleHashes);","const bundleHashes=[baseArg,candidateArg,faultArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));assert.equal(new Set(bundleHashes).size,3);");
const pos=s.indexOf('const rows=[];');assert(pos>0);
s=s.slice(0,pos)+[
"const rows=[];",
"function rawCall(a,s,g,body,header=s.name,accept='application/json, text/event-stream'){return a.call('/mcp/oauth',{method:'POST',headers:{authorization:'Bearer '+g.token,'content-type':'application/json',accept,'MCP-Protocol-Version':'2026-07-28','Mcp-Method':'tools/call','Mcp-Name':header},body});}",
"function message(s,name=s.name,args=s.args){return JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args,_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}}}});}",
"function padded(raw,n){const size=Buffer.byteLength(raw);assert(size<=n);return raw+' '.repeat(n-size);}",
"function scenarios(s){const raw=message(s),name=JSON.stringify(s.name),catalog=message(s,'list_projects',{});",
" const escaped=raw.replace('\"name\":'+name,'\"name\":\"'+s.name.slice(0,-1)+'\\\\u'+s.name.charCodeAt(s.name.length-1).toString(16).padStart(4,'0')+'\"');assert.notEqual(escaped,raw);",
" const dupLog=raw.replace('\"name\":'+name,'\"name\":\"list_projects\",\"name\":'+name);assert.notEqual(dupLog,raw);",
" const dupCatalog=catalog.replace('\"name\":\"list_projects\"','\"name\":'+name+',\"name\":\"list_projects\"');assert.notEqual(dupCatalog,catalog);",
" const invalidUtf=Buffer.concat([Buffer.from(raw.slice(0,-1)+',\"fixture\":\"'),Buffer.from([0xff]),Buffer.from('\"}')]);",
" return [{id:'ordinary',body:raw,policy:'guarded'},{id:'escaped_name',body:escaped,policy:'guarded'},{id:'duplicate_last_log',body:dupLog,policy:'guarded'},{id:'duplicate_last_catalog',body:dupCatalog,policy:'catalog',header:'list_projects'},{id:'claimed_log_header_catalog',body:catalog,policy:'header_mismatch'},{id:'claimed_catalog_header_log',body:raw,policy:'header_mismatch',header:'list_projects'},{id:'exact_byte_cap',body:padded(raw,65536),policy:'guarded'},{id:'above_byte_cap',body:padded(raw,65537),policy:'cap'},{id:'invalid_schema',body:message(s,s.name,{...s.args,job_id:1}),policy:'invalid'},{id:'missing_job',body:message(s,s.name,{...s.args,job_id:undefined}),policy:'invalid'},{id:'invalid_view',body:message(s,s.name,{...s.args,view:'fixture-invalid-view'}),policy:'invalid'},{id:'malformed_json',body:raw.slice(0,-1),policy:'invalid'},{id:'batch',body:'['+raw+']',policy:'uncertain'},{id:'invalid_utf8',body:invalidUtf,policy:'uncertain'},{id:'sse_only',body:raw,policy:'transport',accept:'text/event-stream'}];}",
"async function observe(a,s,g,x){reset(a,g);const r=await bounded(rawCall(a,s,g,x.body,x.header,x.accept),x.id),body=await r.text();assert.deepEqual(a.unexpected,[]);for(const secret of [cc,gh,s.key,g.token,'fixture-signature'])assert(!body.includes(secret));",
" let payload,error_shape='none',fixed_error=false;const line=body.split(/\\r?\\n/).find(x=>x.startsWith('data:'));try{const envelope=JSON.parse(line?line.slice(5).trim():body);const keys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.prototype.hasOwnProperty.call(v,x));if(envelope?.jsonrpc==='2.0'&&envelope.id===1){if(keys(envelope,['jsonrpc','id','error'])&&keys(envelope.error,['code','message'])&&envelope.error.code===-32602&&typeof envelope.error.message==='string'){error_shape='invalid_params';fixed_error=envelope.error.message==='Invalid tool arguments.';}else if(keys(envelope,['jsonrpc','id','result'])&&(keys(envelope.result,['content','isError'])||envelope.result&&typeof envelope.result._meta==='object'&&envelope.result._meta!==null&&!Array.isArray(envelope.result._meta)&&Object.keys(envelope.result).length===4&&Object.prototype.hasOwnProperty.call(envelope.result,'content')&&Object.prototype.hasOwnProperty.call(envelope.result,'isError')&&!Object.keys(envelope.result).some(k=>['structuredContent','result','error','data','__proto__','constructor','prototype'].includes(k)))&&envelope.result.isError===true&&Array.isArray(envelope.result.content)&&envelope.result.content.length===1&&keys(envelope.result.content[0],['type','text'])&&envelope.result.content[0].type==='text'&&typeof envelope.result.content[0].text==='string'){error_shape='tool_error';fixed_error=keys(envelope.result,['content','isError'])&&envelope.result.content[0].text==='Tool execution was rejected.';}else if(envelope.error||envelope.result?.isError===true)error_shape='other_error';}if(envelope?.result?.content?.[0]?.text)payload=createHash('sha256').update(JSON.stringify(JSON.parse(envelope.result.content[0].text))).digest('hex');}catch{}",
" return {status:r.status,marker:body.includes(marker),provider_calls:a.calls.length,content_type:r.headers.get('content-type'),error_shape,fixed_error,...(payload?{payload_sha256:payload}:{})};}",
"try{",
" const arms=[['baseline',await launch(baseArg)],['candidate',await launch(candidateArg)],['both_omitted',await launch(faultArg)]];",
" for(const kind of ['circleci-temporary','github-saved']){",
"  const contexts=[];for(const [arm,a] of arms){const s=await session(a,kind),g=await grant(a,s);contexts.push({arm,a,s,g});}",
"  const count=scenarios(contexts[0].s).length;",
"  for(let i=0;i<count;i++){const pair=[];for(const {arm,a,s,g} of contexts){const x=scenarios(s)[i],result=await observe(a,s,g,x);pair.push({kind,arm,scenario:x.id,policy:x.policy,result});}",
"   const [b,n,f]=pair.map(x=>x.result),policy=pair[0].policy;",
"   if(policy==='guarded'){assert.equal(b.status,200);assert(b.marker);assert.equal(n.status,200);assert(n.marker);assert.equal(n.payload_sha256,b.payload_sha256);assert.equal(n.provider_calls,b.provider_calls);assert.equal(f.status,503);assert(!f.marker);assert.equal(f.provider_calls,b.provider_calls);}",
"   else if(policy==='catalog'){for(const r of [b,n,f]){assert.equal(r.status,200);assert(!r.marker);assert.equal(r.provider_calls,0);}assert.equal(n.payload_sha256,b.payload_sha256);assert.equal(f.payload_sha256,b.payload_sha256);}",
"   else if(policy==='cap'){for(const r of [n,f]){assert.equal(r.status,413);assert(!r.marker);assert.equal(r.provider_calls,0);}}",
"   else if(policy==='invalid'||policy==='uncertain'){for(const r of [n,f])assert(!r.marker);if(['invalid_schema','missing_job','invalid_view'].includes(pair[0].scenario)){for(const r of [b,n,f])assert.equal(r.provider_calls,0);assert.equal(b.status,200);assert.equal(b.error_shape,'tool_error');if(b.status===200&&['invalid_params','tool_error'].includes(b.error_shape)){for(const r of [n,f]){assert.equal(r.status,200);assert.equal(r.error_shape,b.error_shape);assert(r.fixed_error);}}else{for(const r of [n,f])assert(r.status!==200||r.fixed_error);}}}",
"   else{assert(!f.marker);if(n.marker){assert(b.marker);assert.equal(n.payload_sha256,b.payload_sha256);assert.equal(n.provider_calls,b.provider_calls);}}",
"   rows.push(...pair);",
"  }",
" }",
" assert.equal(rows.length,90);",
" const result={kind:'streamguard-oauth-error-projection-v2-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,hosted_verified:false,external_network:false,limitations:'Real local pinned MCP/OAuth SDK and exact wire bytes. Recognized error-only envelopes are projected to fixed text; unsupported shapes remain denied. No raw error messages retained, no general client compatibility. No hosted CPU/RAM, true disconnect, absolute provenance or production acceptance. Duplicate JSON members follow pinned runtime semantics; no external parser guarantee.'};",
" writeFileSync(receipt,JSON.stringify(result,null,2)+'\\n',{flag:'wx'});console.log(JSON.stringify(result));",
"}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}"
].join('\n')+'\n';
const generated=join(root,'streamguard-oauth-error-projection-v2-generated.mjs');
try{writeFileSync(generated,s,{flag:'wx'});const out=execFileSync(process.execPath,[generated,base,normal,fault,receipt],{encoding:'utf8',timeout:180000,maxBuffer:2*1024*1024});process.stdout.write(out);}
finally{rmSync(generated,{force:true});}
