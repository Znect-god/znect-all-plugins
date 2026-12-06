// Real local SDK/Worker lifecycle and final parent read faults. Synthetic credentials only.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync,copyFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [base,candidate,receipt]=process.argv.slice(2).map(p=>resolve(p));assert(base&&candidate&&receipt);
const root=dirname(fileURLToPath(import.meta.url)),original=readFileSync(join(root,'streamguard-oauth-final-workerd.mjs'));
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
assert.equal(blob(original),'928b96d84a192f061684f38bf1a1683be1cec383');
const tmp=mkdtempSync(join(tmpdir(),'streamguard-oauth-lifecycle-'));
const wrapper=[
 "import product from './product.js';export * from './product.js';",
 "export default {async fetch(request,env,ctx){",
 " if(new URL(request.url).pathname!=='/mcp/oauth')return product.fetch(request,env,ctx);",
 " const fault=request.headers.get('x-fixture-parent-fault')||'';",
 " let reads=0,injected=0;const ns=env.PUBLIC_SESSION_STORE;",
 " const wrapped={idFromName:n=>ns.idFromName(n),get:id=>({fetch:async(url,init)=>{",
 "  const path=new URL(typeof url==='string'?url:url.url).pathname;",
 "  const method=init?.method||(typeof url==='string'?'GET':url.method)||'GET';",
 "  if((path==='/session'||path==='/connection')&&method==='GET'&&++reads===2&&fault){",
 "   injected++;if(fault==='unavailable')return new Response(null,{status:503});",
 "   if(fault==='throw')throw Error('fixture parent fault');",
 "   if(fault==='malformed')return Response.json({envelope:null});",
 "   if(fault==='expired-record'){const real=await ns.get(id).fetch(url,init);const data=await real.json();return Response.json({...data,expires:Date.now()-1});}",
 "   throw Error('unknown fixture fault');",
 "  }return ns.get(id).fetch(url,init);",
 " }})};",
 " const headers=new Headers(request.headers);headers.delete('x-fixture-parent-fault');",
 " const response=await product.fetch(new Request(request,{headers}),{...env,PUBLIC_SESSION_STORE:wrapped},ctx);",
 " const output=new Response(response.body,response);output.headers.set('x-fixture-parent-reads',String(reads));output.headers.set('x-fixture-injected',String(injected));return output;",
 "}};"
].join('\n');
let s=original.toString('utf8');
const replace=(a,b)=>{assert.equal(s.split(a).length,2,a);s=s.replace(a,b);};
replace("import {resolve,dirname} from 'node:path';","import {resolve,dirname,join} from 'node:path';");
replace("const options={modules:[{type:'ESModule',path:resolve(bundle)}],modulesRoot:dirname(resolve(bundle)),","const options={modules:[{type:'ESModule',path:resolve(bundle)},{type:'ESModule',path:join(dirname(resolve(bundle)),'product.js')}],modulesRoot:dirname(resolve(bundle)),");
replace("const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'));","const bundleHashes=[baseArg,candidateArg].map(p=>createHash('sha256').update(readFileSync(join(dirname(resolve(p)),'product.js'))).digest('hex'));");
replace("const persistent=kind.endsWith('saved'),github=kind.startsWith('github');","const persistent=kind.endsWith('saved'),github=kind.startsWith('github'),manualTemp=kind==='circleci-manual-temporary';");
replace("...(persistent?{retain:true,accessToken:manual}:{})};","...(persistent?{retain:true,accessToken:manual}:manualTemp?{manualMcpToken:manual}:{})};");
replace("key=!github&&persistent?manual:data.mcpToken;","key=!github&&(persistent||manualTemp)?manual:data.mcpToken;");
replace("return {kind,path,key,revokeKey:github||persistent?key:data.webToken,name,args};","return {kind,path,key,revokeKey:github||persistent?key:data.webToken,name,args,webKey:data.webToken,generatedKey:data.mcpToken};");
replace("function rpc(a,s,g,name=s.name,args=s.args){","function rpc(a,s,g,name=s.name,args=s.args,fault=''){");
replace("'Mcp-Name':name},body:","'Mcp-Name':name,...(fault?{'x-fixture-parent-fault':fault}:{})},body:");
replace(" if(r.status===200){const rpc=", " result.parent_reads=Number(r.headers.get('x-fixture-parent-reads'));result.injected=Number(r.headers.get('x-fixture-injected'));\n if(r.status===200){const rpc=");
const pos=s.indexOf('const rows=[];');assert(pos>0);s=s.slice(0,pos)+[
"const rows=[],controls=[];",
"async function denyOld(a,s,g,arm,scenario){reset(a,g);const res=await rpc(a,s,g,'list_projects',{}),body=await res.text();assert.equal(res.status,401);assert(!body.includes(marker));assert.equal(a.calls.length,0);controls.push({arm,scenario,status:res.status,provider_calls:0});}",
"async function normal(a,s,g,arm,scenario){reset(a,g);const result=await read(a,rpc(a,s,g),s,g);assert.equal(result.status,200);assert(result.marker);assert.equal(result.injected,0);controls.push({arm,scenario,result});}",
"async function save(a,key,webKey){const payload=webKey?{accessToken:key,retain:true}:{circleToken:cc,projects:[{name:'Forge',repository:'https://github.com/Example/Forge',circleProject:slug}],accessToken:key,retain:true};const res=await a.call('/public/connection/mcp',{method:'POST',headers:{origin,'content-type':'application/json',...(webKey?{authorization:'Bearer '+webKey}:{})},body:JSON.stringify(payload)});assert.equal(res.status,201);await res.body?.cancel();}",
"try{",
" const baseline=await launch(baseArg),candidate=await launch(candidateArg);",
" for(const [a,arm] of [[baseline,'baseline'],[candidate,'candidate']]){",
"  for(const kind of ['circleci-manual-temporary','circleci-saved']){",
"   const s=await session(a,kind),g=await grant(a,s);reset(a,g,'delayed');const pending=rpc(a,s,g);await bounded(a.started.promise,'provider before lifecycle change');",
"   if(kind==='circleci-manual-temporary'){assert(s.webKey&&s.generatedKey);await save(a,s.key,s.webKey);}else{await revoke(a,s);await save(a,s.key);}",
"   const calls=a.calls.length;a.gate.resolve();const result=await read(a,pending,s,g);assert.equal(result.provider_calls,calls);assert.equal(result.status,arm==='baseline'?200:401);assert.equal(result.marker,arm==='baseline');if(arm==='candidate')assert(result.invalid_token);",
"   const scenario=kind==='circleci-manual-temporary'?'alias_promotion':'saved_replacement';rows.push({kind,arm,scenario,result});await denyOld(a,s,g,arm,scenario+'_old_grant');",
"   const fresh={...s,kind:'circleci-saved',path:'/public/connection/mcp',revokeKey:s.key},g2=await grant(a,fresh);await normal(a,fresh,g2,arm,scenario+'_new_grant');",
"   if(kind==='circleci-manual-temporary'){const oldSource={...s,key:s.generatedKey},g3=await grant(a,oldSource);await normal(a,oldSource,g3,arm,'source_generated_capability_still_valid');await revoke(a,s);await normal(a,fresh,g2,arm,'saved_independent_of_source_revoke');}",
"  }",
"  for(const kind of ['circleci-temporary','github-temporary']){",
"   const s=await session(a,kind),g=await grant(a,s);",
"   for(const fault of ['unavailable','throw','malformed','expired-record']){reset(a,g);const result=await read(a,rpc(a,s,g,s.name,s.args,fault),s,g);const expected=arm==='baseline'?200:fault==='expired-record'?401:503;assert.equal(result.status,expected,kind+' '+fault);assert.equal(result.marker,arm==='baseline');assert.equal(result.parent_reads,arm==='baseline'?1:2);assert.equal(result.injected,arm==='baseline'?0:1);assert.equal(result.provider_calls,kind.startsWith('github')?5:3);if(expected===401)assert(result.invalid_token);rows.push({kind,arm,scenario:'parent_read_'+fault,result});}",
"   await normal(a,s,g,arm,'normal_after_transient_fault_'+kind);",
"  }",
" }",
" assert.equal(rows.length,20);assert.equal(controls.length,16);",
" assert.equal(rows.filter(x=>x.arm==='candidate'&&!x.result.marker).length,10);",
" const result={kind:'streamguard-oauth-lifecycle-workerd',source:process.env.GITHUB_SHA??null,bundle_sha256:bundleHashes,rows,controls,hosted_verified:false,external_network:false,limitations:'Actual local Worker/SQLite/OAuth SDK with synthetic provider. Actual API alias promotion and same-key saved recreation. Final parent read failures injected in request-local binding wrapper; expired-record is synthetic returned metadata, not natural elapsed expiry. No legacy locator, OAuth storage fault, clock, client, hosted, budget or atomic delivery acceptance.'};",
" writeFileSync(receipt,JSON.stringify(result,null,2)+'\\n',{flag:'wx'});console.log(JSON.stringify(result));",
"}finally{for(const a of active)a.gate.resolve();await Promise.allSettled(active.map(a=>a.mf.dispose()));}"
].join('\n')+'\n';
const generated=join(root,'streamguard-oauth-lifecycle-generated.mjs');
try{
 const wrappers=[base,candidate].map((p,i)=>{const dir=join(tmp,String(i));mkdirSync(dir);copyFileSync(p,join(dir,'product.js'));const w=join(dir,'wrapper.mjs');writeFileSync(w,wrapper);return w;});
 writeFileSync(generated,s,{flag:'wx'});
 const out=execFileSync(process.execPath,[generated,...wrappers,receipt],{encoding:'utf8',timeout:150000,maxBuffer:2*1024*1024});process.stdout.write(out);
}finally{rmSync(generated,{force:true});rmSync(tmp,{recursive:true,force:true});}
